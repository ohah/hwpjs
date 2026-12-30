import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createReaderRuntime } from '../../web/preview/reader-runtime.mjs';
import { layoutPageContent } from '../../web/preview/page-content-layout.mjs';
import { decodeParagraphFlow } from '../../js/hwpx-page-settings.mjs';

const fixture = fileURLToPath(
  new URL('../../apps/docs/docs/public/editor/fixtures/chart-data-edit.hwpx', import.meta.url),
);
const sample = (repeatColumn = false) =>
  execFileSync('python3', [
    '-I',
    '-c',
    `
import io, sys, zipfile, re
out = io.BytesIO()
with zipfile.ZipFile(sys.argv[1]) as source, zipfile.ZipFile(out, 'w') as target:
    for part in source.infolist():
        data = source.read(part)
        if part.filename == "Contents/section0.xml":
            text = data.decode()
            first = text[:text.index("<hp:p ")]
            settings = re.search("<hp:secPr .*?</hp:secPr>", text, re.S)[0]
            settings = re.sub('<hp:pagePr [^>]+>', '<hp:pagePr landscape="WIDELY" width="59528" height="84188" gutterType="LEFT_ONLY">', settings)
            settings = re.sub('<hp:margin [^>]+/>', '<hp:margin header="2834" footer="2834" gutter="0" left="5669" right="5669" top="4251" bottom="4251"/>', settings)
            parts = []
            for i in range(35):
                column = '<hp:ctrl><hp:colPr id="" type="NEWSPAPER" layout="LEFT" colCount="1" sameSz="1" sameGap="0"><hp:colSz width="48188" gap="0"/></hp:colPr></hp:ctrl>' if i==28 and sys.argv[2]=='1' else ''
                lead = 3000 if i==28 else 1200
                parts.append(f'<hp:p id="{i+1}" paraPrIDRef="0" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0"><hp:run charPrIDRef="0">{settings if i==0 else column}<hp:t>문단{i:02}</hp:t></hp:run><hp:linesegarray><hp:lineseg textpos="0" vertpos="{i*1200}" vertsize="1200" textheight="1200" baseline="1020" spacing="{lead}" horzpos="0" horzsize="48188" flags="393216"/></hp:linesegarray></hp:p>')
            data = (first + ''.join(parts) + '</hs:sec>').encode()
        target.writestr(part,data)
sys.stdout.buffer.write(out.getvalue())
`,
    fixture,
    repeatColumn ? '1' : '0',
  ]);

const layout = (content) =>
  layoutPageContent(content, (text) => ({ width: text.length * 7, height: 1000 / 75 }));
test('complete HWPX lines fit by ink, advance by saved height and retain only unchanged owners', async (t) => {
  const wasmModule = await WebAssembly.compile(
    await readFile(
      process.env.HWPJS_TEST_WASM ??
        new URL('../../apps/docs/docs/public/editor/hwpjs/hwpjs.wasm', import.meta.url),
    ),
  );
  const open = async (bytes) => {
    const runtime = createReaderRuntime({ wasmModule });
    t.after(() => runtime.dispose());
    const send = async (message) => {
      const response = await runtime.request(message);
      assert.equal(response.error, undefined);
      return response;
    };
    const { content } = await send({ kind: 'load', format: 'hwpx', bytes });
    return { content, send };
  };
  const bytes = sample();
  const { content, send } = await open(bytes);
  const initial = layout(content);
  assert.equal(initial.state, 'paginated', initial.error);
  assert.deepEqual(
    initial.pages.map((p) => initial.rows.filter((r) => r.pageOrdinal === p.ordinal).length),
    [29, 6],
  );
  assert.equal(initial.rows[28].height, 56);
  assert.equal(initial.rows[28].pageFitHeight, 16);
  assert.equal(initial.rows[28].textHeight, 1000 / 75);
  assert.ok(Math.abs(initial.rows[28].textTop - (200 / 75) * 0.85) < 1e-8);
  assert.equal(initial.rows[29].y, initial.pages[1].page.y);
  const enabled = await send({ kind: 'enable' });
  assert.equal(layout(enabled.content).pages.length, 2);
  const edit = await send({
    kind: 'splice',
    section: 0,
    paragraph: 1,
    startUnit: 1,
    endUnit: 2,
    text: 'X',
  });
  const changed = layout(edit.content);
  assert.equal(changed.pages.length, 2);
  assert.equal(changed.rows[1].text, '문X01');
  assert.ok(changed.rows[1].height < 32);
  assert.equal(changed.rows[0].height, 32);
  assert.equal(changed.rows[2].height, 32);
  const saved = await send({ kind: 'save', allowStaleLayout: true });
  const reopened = layout((await open(saved.bytes)).content);
  const rowInfo = (doc) => doc.rows.map((r) => [r.text, r.height, r.y, r.pageOrdinal]);
  assert.deepEqual(rowInfo(reopened), rowInfo(changed));
  assert.deepEqual(rowInfo(layout((await send({ kind: 'undo' })).content)), rowInfo(initial));
  assert.deepEqual(rowInfo(layout((await send({ kind: 'redo' })).content)), rowInfo(changed));
  for (const key of ['width', 'height', 'spacing']) {
    const copy = structuredClone(content);
    copy.paragraphFlows[3].stored_single_line[key] = -1;
    assert.equal(layout(copy).pages.length, 1);
    assert.throws(
      () => decodeParagraphFlow(new TextEncoder().encode(JSON.stringify(copy.paragraphFlows))),
      /InvalidParagraphFlow/,
    );
  }
  // Ordinary heights and their 160% style already agree. Retain the renderer’s metrics
  // when conversion preserved that redundant measurement with the paragraph.
  const ordinary = structuredClone(content);
  for (const flow of ordinary.paragraphFlows) flow.stored_single_line.spacing = 720;
  const noCache = structuredClone(content);
  for (const flow of noCache.paragraphFlows) delete flow.stored_single_line;
  assert.equal(layout(noCache).pages.length, 1);
  assert.deepEqual(rowInfo(layout(ordinary)), rowInfo(layout(noCache)));
});

test('worker patches and a full read agree on original line ownership through a split and undo', async (t) => {
  const { createWorkerReaderDataRuntime } =
    await import('../../packages/core/src/internal/worker-reader-data-runtime.ts');
  const { applyContentPatch } = await import('../../packages/core/src/internal/content-sharing.ts');
  const wasmModule = await WebAssembly.compile(
    await readFile(
      process.env.HWPJS_TEST_WASM ??
        new URL('../../apps/docs/docs/public/editor/hwpjs/hwpjs.wasm', import.meta.url),
    ),
  );
  const runtime = createWorkerReaderDataRuntime({ wasmModule });
  t.after(() => runtime.dispose());
  const send = async (message) => {
    const reply = await runtime.request(message);
    assert.equal(reply.error, undefined);
    return reply;
  };
  await send({ kind: 'load', format: 'hwpx', bytes: sample() });
  let current = (await send({ kind: 'enable' })).content;
  for (const [message, count] of [
    [{ kind: 'splice', section: 0, paragraph: 1, startUnit: 1, endUnit: 2, text: 'X' }, 34],
    [{ kind: 'split', section: 0, paragraph: 5, atUnit: 1, endUnit: 1 }, 0],
    [{ kind: 'undo' }, 34],
    [{ kind: 'undo' }, 35],
    [{ kind: 'redo' }, 34],
    [{ kind: 'redo' }, 0],
  ]) {
    const reply = await send(message);
    const shared = runtime.sharedContent(reply);
    const patch = structuredClone(shared.patch);
    const applied = patch ? applyContentPatch(current, patch) : current;
    current = (await send({ kind: 'refresh' })).content;
    assert.equal(current.paragraphFlows.filter((f) => f.stored_single_line).length, count);
    assert.deepEqual(
      JSON.parse(JSON.stringify(applied.paragraphFlows)),
      JSON.parse(JSON.stringify(current.paragraphFlows)),
    );
    assert.deepEqual(reply.content.paragraphFlows, current.paragraphFlows);
  }
});

test('HWP5 reads one-line metrics from unchanged records, retaining the section and column units', async (t) => {
  const wasmModule = await WebAssembly.compile(
    await readFile(
      process.env.HWPJS_TEST_WASM ??
        new URL('../../apps/docs/docs/public/editor/hwpjs/hwpjs.wasm', import.meta.url),
    ),
  );
  const { convertHwpxToHwp5 } = await import('../../js/hwpx-convert.mjs');
  const { decodeHwp5ParagraphFlow } = await import('../../js/hwp5-flow-sources.mjs');
  const { layoutHwp5PageContent } = await import('../../web/preview/hwp5-page-layout.mjs');
  const converted = await convertHwpxToHwp5(wasmModule, sample());
  const runtime = createReaderRuntime({ wasmModule });
  t.after(() => runtime.dispose());
  const send = async (message) => {
    const result = await runtime.request(message);
    assert.equal(result.error, undefined);
    return result;
  };
  const { content } = await send({ kind: 'load', format: 'hwp5', bytes: converted.bytes });
  const project = (value) =>
    layoutHwp5PageContent(value, (text) => ({ width: text.length * 7, height: 1000 / 75 }));
  const doc = project(content);
  assert.equal(doc.state, 'paginated', doc.error);
  const rows = content.currentParagraphFlows;
  assert.equal(rows.filter((r) => r.stored_single_line).length, 35);
  assert.deepEqual(rows[28].stored_single_line, { height: 1200, spacing: 3000, width: 48188 });
  assert.deepEqual(
    doc.pages.map((page) => doc.rows.filter((row) => row.pageOrdinal === page.ordinal).length),
    [29, 6],
  );
  assert.equal(doc.rows[28].height, 56);
  assert.equal(doc.rows[29].y, doc.pages[1].page.y);
  assert.equal(doc.rows[0].text, content.paragraphs[0].text);
  const noLines = structuredClone(content);
  for (const row of noLines.currentParagraphFlows) delete row.stored_single_line;
  assert.equal(project(noLines).pages.length, 1);
  for (const patch of [
    { spacing: -1 },
    { height: 0 },
    { width: 0 },
    { height: 0x7fffffff, spacing: 1 },
  ]) {
    const bad = structuredClone(rows);
    Object.assign(bad[1].stored_single_line, patch);
    assert.throws(
      () => decodeHwp5ParagraphFlow(new TextEncoder().encode(JSON.stringify(bad))),
      /InvalidHwp5ParagraphFlow/,
    );
  }
  await send({ kind: 'enable' });
  const changed = (
    await send({ kind: 'splice', section: 0, paragraph: 1, startUnit: 1, endUnit: 2, text: 'X' })
  ).content;
  assert.equal(changed.paragraphs[1].text, '문X01');
  assert.equal(changed.currentParagraphFlows[1].stored_single_line, undefined);
  assert.equal(project(changed).rows[2].height, 32);
  assert.ok(project(changed).rows[1].height < 32);
  const restored = (await send({ kind: 'undo' })).content;
  assert.equal(project(restored).rows[1].height, 32);
  const redo = (await send({ kind: 'redo' })).content;
  assert.equal(redo.paragraphs[1].text, '문X01');
  const saved = await send({ kind: 'save', allowStaleLayout: true });
  const other = createReaderRuntime({ wasmModule });
  t.after(() => other.dispose());
  const opened = await other.request({ kind: 'load', format: 'hwp5', bytes: saved.bytes });
  assert.equal(opened.error, undefined);
  assert.equal(opened.content.paragraphs[1].text, '문X01');
  const geometry = (value) =>
    project(value).rows.map((row) => [row.text, row.height, row.pageOrdinal]);
  assert.deepEqual(geometry(opened.content), geometry(changed));
});

test('HWP5 keeps single-line advances across another one-column declaration at the paragraph start', async (t) => {
  const wasmModule = await WebAssembly.compile(
    await readFile(
      process.env.HWPJS_TEST_WASM ??
        new URL('../../apps/docs/docs/public/editor/hwpjs/hwpjs.wasm', import.meta.url),
    ),
  );
  const { convertHwpxToHwp5 } = await import('../../js/hwpx-convert.mjs');
  const { layoutHwp5PageContent } = await import('../../web/preview/hwp5-page-layout.mjs');
  const converted = await convertHwpxToHwp5(wasmModule, sample(true));
  const runtime = createReaderRuntime({ wasmModule });
  t.after(() => runtime.dispose());
  const send = async (message) => {
    const result = await runtime.request(message);
    assert.equal(result.error, undefined);
    return result.content;
  };
  const content = await send({ kind: 'load', format: 'hwp5', bytes: converted.bytes });
  const project = (value) =>
    layoutHwp5PageContent(value, (text) => ({ width: text.length * 7, height: 1000 / 75 }));
  assert.deepEqual(
    content.columnSources.map((c) => [c.current_paragraph, c.count]),
    [
      [0, 1],
      [28, 1],
    ],
  );
  const initial = project(content);
  assert.equal(initial.rows[28].height, 56);
  assert.equal(initial.rows[29].pageOrdinal, 1);
  assert.equal(initial.rows[28].text, '\ufffc문단28');
  for (const change of [{ control_node: 1 }, { kind: 'section' }, { current_unit: 8 }]) {
    const copy = structuredClone(content);
    Object.assign(copy.paragraphs[28].structuralAnchors[0], change);
    assert.equal(project(copy).rows[28].height, 1600 / 75);
  }
  await send({ kind: 'enable' });
  const edit = await send({
    kind: 'splice',
    section: 0,
    paragraph: 28,
    // The column mark is one display unit and eight native UTF-16 units.
    startUnit: 8,
    endUnit: 9,
    text: 'X',
  });
  assert.equal(edit.currentParagraphFlows[28].stored_single_line, undefined);
  const changed = project(edit);
  assert.equal(changed.rows[28].text, '\ufffcX단28');
  assert.equal(changed.rows[28].height, 1600 / 75);
  assert.equal(changed.rows[27].height, 32);
  assert.equal(project(await send({ kind: 'undo' })).rows[28].height, 56);
  assert.equal(project(await send({ kind: 'redo' })).rows[28].height, 1600 / 75);
  const saved = await runtime.request({ kind: 'save', allowStaleLayout: true });
  assert.equal(saved.error, undefined);
  const other = createReaderRuntime({ wasmModule });
  t.after(() => other.dispose());
  const opened = await other.request({ kind: 'load', format: 'hwp5', bytes: saved.bytes });
  assert.equal(opened.error, undefined);
  const reopened = project(opened.content);
  const summary = (doc) => doc.rows.map((r) => [r.text, r.height, r.pageOrdinal]);
  assert.deepEqual(summary(reopened), summary(changed));
});
