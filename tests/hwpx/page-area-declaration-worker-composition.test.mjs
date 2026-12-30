import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { execFileSync } from '../../tools/oracle-process.mjs';
import { layoutPageContent } from '../../web/preview/page-content-layout.mjs';
import { createTextStyle } from '../../web/preview/text-style.mjs';
import { trackedHwpxFiles } from '../../tools/hwpx-corpus-files.mjs';

test(
  'derived real HWPX duplicate footer declarations compose with fresh native coordinates through history',
  { skip: !process.env.HWPJS_TEST_WASM },
  async (t) => {
    const input = execFileSync(
      'python3',
      [
        '-B',
        '-c',
        `
import io,sys,zipfile,xml.etree.ElementTree as E
p="{http://www.hancom.co.kr/hwpml/2011/paragraph}"
source=zipfile.ZipFile(sys.argv[1]); output=io.BytesIO()
with zipfile.ZipFile(output,"w") as target:
 for item in source.infolist():
  data=source.read(item.filename)
  if item.filename=="Contents/section0.xml":
   root=E.fromstring(data); count=0
   for element in root.iter():
    if element.tag in (p+"header",p+"footer"):
     element.tag=p+"footer"; element.set("applyPageType","BOTH"); count+=1
   if count!=2: raise ValueError("Expected two source declarations")
   data=E.tostring(root,encoding="utf-8",xml_declaration=True)
  target.writestr(item,data)
sys.stdout.buffer.write(output.getvalue())
`,
        'legacy/rust/crates/hwp-core/tests/fixtures/headerfooter.hwpx',
      ],
      { timeout: 30000 },
    );
    const original = Buffer.from(input),
      wasm = readFileSync(process.env.HWPJS_TEST_WASM),
      exports = WebAssembly.Module.exports;
    assert.ok(
      exports(new WebAssembly.Module(wasm)).some(
        (row) => row.name === 'hwpx_edit_page_area_declarations',
      ),
    );
    const previousSelf = globalThis.self,
      previousFetch = globalThis.fetch,
      replies = [];
    let legacy = true;
    WebAssembly.Module.exports = (module) =>
      exports(module).filter((row) => !legacy || row.name !== 'hwpx_edit_page_area_declarations');
    globalThis.self = { postMessage: (reply) => replies.push(reply) };
    globalThis.fetch = async () => new Response(wasm);
    t.after(() => {
      WebAssembly.Module.exports = exports;
      globalThis.self = previousSelf;
      globalThis.fetch = previousFetch;
    });
    await import('../../web/preview/reader-worker.mjs?declared-footer-composition=' + Date.now());
    const send = async (data) => {
      await self.onmessage({ data });
      assert.equal(replies.length, 1);
      const reply = replies.shift();
      assert.equal(reply.error, undefined);
      return reply;
    };
    const inspect = (content) => {
      const before = JSON.stringify(content);
      const layout = layoutPageContent(content, (text) => ({ width: text.length * 8, height: 16 }));
      assert.equal(layout.state, 'paginated', layout.error);
      assert.equal(layout.pageAreaSelectionPolicy, 'rhwp-declaration-start');
      const flows = content.paragraphFlows.filter((row) => row.host === 'footer');
      const owners = [...new Set(flows.map((row) => row.page_area.owner_node))];
      assert.equal(owners.length, 2);
      const expected = flows
        .filter((row) => row.page_area.owner_node === owners.at(-1))
        .map((row) => row.paragraph);
      const rendered = [
        ...new Set(
          layout.rows.filter((row) => row.pageArea === 'footer').map((row) => row.paragraph),
        ),
      ];
      assert.deepEqual(rendered, expected);
      assert.equal(JSON.stringify(content), before);
      return layout;
    };
    try {
      const old = await send({ kind: 'load', format: 'hwpx', bytes: input });
      assert.equal(
        layoutPageContent(old.content, () => ({ width: 8, height: 16 })).error,
        'AmbiguousPageAreaOwner',
      );
      legacy = false;
      inspect((await send({ kind: 'load', format: 'hwpx', bytes: input })).content);
      const before = (await send({ kind: 'enable' })).content;
      inspect(before);
      const split = (
        await send({
          kind: 'split',
          origin: 'canvas',
          section: 0,
          paragraph: 1,
          atUnit: 0,
          deletedUnits: 0,
        })
      ).content;
      inspect(split);
      const undone = (await send({ kind: 'undo' })).content;
      inspect(undone);
      assert.deepEqual(undone.pageAreaDeclarations, before.pageAreaDeclarations);
      const redone = (await send({ kind: 'redo' })).content;
      inspect(redone);
      assert.deepEqual(redone.pageAreaDeclarations, split.pageAreaDeclarations);
      const saved = (await send({ kind: 'save' })).bytes;
      inspect((await send({ kind: 'load', format: 'hwpx', bytes: saved })).content);
      assert.deepEqual(input, original);
      // The portable inputs are minimal contracts for individual parsers.
      // Verify their exact bytes and diagnostics separately from full documents.
      const fragments = new Map([
        ['background.hwpx', 'MissingStyleAttribute'],
        ['chart.hwpx', 'MissingReferenceList'],
        ['runless.hwpx', 'MissingParagraphShapeReference'],
      ]);
      const pinned = JSON.parse(
        readFileSync('tools/testing/portable_five/expected-sha256.json', 'utf8'),
      ).generatedFiles;
      const prefix = 'src/testing/fixtures/portable-five/';
      let loaded = 0,
        refused = 0,
        partial = 0,
        chartDocuments = 0;
      for (const path of trackedHwpxFiles()) {
        const bytes = readFileSync(path);
        const name = path.startsWith(prefix) ? path.slice(prefix.length) : null;
        if (fragments.has(name))
          assert.equal(
            createHash('sha256').update(bytes).digest('hex'),
            pinned.find((row) => row.path === name)?.sha256,
            path,
          );
        await self.onmessage({ data: { kind: 'load', format: 'hwpx', bytes } });
        assert.equal(replies.length, 1);
        const reply = replies.shift();
        if (fragments.has(name)) {
          assert.equal(reply.error, fragments.get(name), path);
          partial++;
          continue;
        }
        if (reply.error) {
          assert.equal(path, 'legacy/rust/crates/hwp-core/tests/fixtures/password-12345.hwpx');
          assert.equal(reply.error, 'EncryptedDocument', path);
          refused++;
          continue;
        }
        const resources = new Map();
        for (const { section, wrapper } of reply.content.chartTargets ?? []) {
          const resource = await send({ kind: 'chart-display', section, wrapper });
          assert.equal(resource.chart?.kind, 'chart_display', path);
          resources.set(`${section}:${wrapper}`, { value: resource.chart });
        }
        if (resources.size) chartDocuments++;
        const style = createTextStyle(reply.content, '16px sans-serif');
        const layout = layoutPageContent(
          reply.content,
          (text, p, u, k) => ({
            width: text.length * 8,
            height: style.fontHeight(p, u, k),
          }),
          20000,
          { chartDisplay: (section, wrapper) => resources.get(`${section}:${wrapper}`) },
        );
        assert.equal(layout.state, 'paginated', path + ':' + layout.error);
        loaded++;
      }
      assert.equal(partial, fragments.size);
      assert.equal(refused, 1);
      assert.ok(chartDocuments > 0);
      t.diagnostic(
        JSON.stringify({
          loaded,
          chartDocuments,
          refused,
          partial,
          scope: 'tracked fixed-metric page availability, not all editing or Hancom equality',
        }),
      );
    } finally {
      await self.onmessage({ data: { kind: 'load', format: 'close-audit', bytes: [] } });
    }
  },
);

test(
  'paired footer PAGE and pageNum keep their source without changing body numbering',
  { skip: !process.env.HWPJS_TEST_WASM },
  async () => {
    const { createHwpxEditor } = await import('../../js/hwpx-editor.mjs');
    const editor = await createHwpxEditor(readFileSync(process.env.HWPJS_TEST_WASM));
    try {
      for (const field of ['PAGE', 'PICTURE']) {
        const input = execFileSync(
          'python3',
          [
            '-I',
            '-S',
            '-c',
            `
import io,sys,zipfile,xml.etree.ElementTree as E
p="{http://www.hancom.co.kr/hwpml/2011/paragraph}"
source=zipfile.ZipFile(sys.argv[1]); out=io.BytesIO()
with zipfile.ZipFile(out,'w') as target:
 for item in source.infolist():
  data=source.read(item)
  if item.filename=='Contents/section0.xml':
   doc=E.fromstring(data)
   def ctrl(parent,name,attrs):
    run=E.SubElement(parent,p+'run',{'charPrIDRef':'0'})
    E.SubElement(E.SubElement(run,p+'ctrl'),p+name,attrs)
   footer=doc.find('.//'+p+'footer/'+p+'subList/'+p+'p')
   footer[:]=[]
   ctrl(footer,'autoNum',{'num':'1','numType':sys.argv[2]})
   ctrl(footer,'pageNum',{'pos':'BOTTOM_CENTER','formatType':'DIGIT','sideChar':'-'})
   ctrl(doc.find(p+'p'),'pageNum',{'pos':'TOP_RIGHT','formatType':'DIGIT','sideChar':''})
   data=E.tostring(doc,encoding='utf-8',xml_declaration=True)
  target.writestr(item,data)
sys.stdout.buffer.write(out.getvalue())
`,
            'legacy/rust/crates/hwp-core/tests/fixtures/headerfooter.hwpx',
            field,
          ],
          { timeout: 30000 },
        );
        editor.open(input);
        const [section] = editor.pageNumberDisplaySource().sections;
        assert.deepEqual(
          [section.position, ...section.laterPositions].map((v) => v.position),
          field === 'PAGE' ? ['TOP_RIGHT'] : ['TOP_RIGHT', 'BOTTOM_CENTER'],
        );
        const saved = editor.save();
        assert.deepEqual(Buffer.from(saved), Buffer.from(input));
        editor.open(saved);
        assert.deepEqual(editor.pageNumberDisplaySource().sections, [section]);
      }
    } finally {
      editor.close();
    }
  },
);
