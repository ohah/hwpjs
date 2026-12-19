import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createHwpxEditor } from '../../js/hwpx-editor.mjs';
import { createMemory } from '../../js/wasm-memory.mjs';

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const wasmPath = process.env.HWPJS_CHART_TITLE_WASM;
const expectedSha = process.env.HWPJS_CHART_TITLE_WASM_SHA256;

test(
  'guarded HWPX chart title with the public authored fixture',
  {
    skip: !(wasmPath && expectedSha),
  },
  async (t) => {
    const fixture = (name) =>
      readFile(
        new URL(`../../apps/docs/docs/public/editor/fixtures/${name}.hwpx`, import.meta.url),
      ).then(Uint8Array.from.bind(Uint8Array));
    const original = await fixture('chart-data-edit');
    assert.equal(
      createHash('sha256').update(original).digest('hex'),
      '37d006a817c5a15b4ff6cd3696e6e78511c353a5cd29f34939eceb7e854a90a2',
    );
    const bytes = await readFile(wasmPath);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), expectedSha);
    const module = await WebAssembly.compile(bytes);
    const instantiate = WebAssembly.instantiate;
    let wasm;
    const spy = t.mock.method(WebAssembly, 'instantiate', async (...args) => {
      const instance = await instantiate(...args);
      wasm = instance.exports;
      return instance;
    });
    const editor = await createHwpxEditor(module);
    spy.mock.restore();
    const memory = createMemory(wasm);
    const capture = (wrapper) => {
      const status = wasm.hwpx_edit_chart_title_capture(0, wrapper);
      if (status === 0) throw memory.error();
      assert.equal(status, 1);
      try {
        const result = JSON.parse(
          decoder.decode(memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len())),
        );
        assert.deepEqual(Object.keys(result).sort(), ['schemaVersion', 'title', 'witness']);
        assert.equal(result.schemaVersion, 1);
        assert.equal(result.witness.length, 32);
        assert.ok(
          result.witness.every((byte) => Number.isInteger(byte) && byte >= 0 && byte <= 255),
        );
        return result;
      } finally {
        wasm.hwpx_edit_output_free();
      }
    };
    const apply = (wrapper, receipt, title) =>
      memory.withBytes(Uint8Array.from(receipt.witness), (witness, witnessLen) =>
        memory.withBytes(encoder.encode(title), (text, textLen) =>
          wasm.hwpx_edit_chart_title_apply(0, wrapper, witness, witnessLen, text, textLen),
        ),
      );

    const zipOracle = (mode, input) =>
      execFileSync(
        'python3',
        [
          '-c',
          `
import base64, io, json, sys, zipfile
mode = sys.argv[1]
chart = 'Chart/chart1.xml'
ole = 'BinData/chart1.ole'
section = 'Contents/section0.xml'
manifest = 'Contents/content.hpf'
if mode == 'compare':
    doc = json.load(sys.stdin)
    a, b = [zipfile.ZipFile(io.BytesIO(base64.b64decode(doc[k]))) for k in ('before', 'after')]
    assert a.namelist() == b.namelist()
    assert all(a.read(k) == b.read(k) for k in a.namelist() if k not in (chart, ole))
    before = a.read(chart)
    old = b'<a:t>' + doc['old'].encode() + b'</a:t>'
    new = b'<a:t>' + doc['escaped'].encode() + b'</a:t>'
    assert before.count(old) == 1
    assert b.read(chart) == before.replace(old, new)
    assert b.read(ole).count(b.read(chart)) == 1
else:
    source = zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read()))
    result = io.BytesIO()
    with zipfile.ZipFile(result, 'w') as target:
        for info in source.infolist():
            data = source.read(info)
            if mode == 'mismatch' and info.filename == ole:
                xml = source.read(chart)
                assert data.count(xml) == 1
                data = data.replace(xml, b' ' + xml[1:])
            if mode == 'locked' and info.filename == section:
                start = data.index(b'<hp:chart ')
                end = data.index(b'>', start)
                assert b'lock="0"' in data[start:end]
                data = data[:start] + data[start:end].replace(b'lock="0"', b'lock="1"') + data[end:]
            if mode == 'external' and info.filename == manifest:
                start = data.index(b'<opf:item id="chartXml"')
                end = data.index(b'/>', start)
                data = data[:end] + b' isEmbeded="0"' + data[end:]
            target.writestr(info, data)
    sys.stdout.buffer.write(result.getvalue())
`,
          mode,
        ],
        { input },
      );

    try {
      assert.equal(wasm.hwpx_edit_chart_title_version(), 1);
      editor.open(original);
      const wrapper = editor.chartNodes(0)[0];
      assert.equal(wasm.hwpx_edit_chart_title_capture(0, wrapper), 0, 'managed history required');
      editor.enableHistoryDefault();
      const before = editor.chartDisplay(0, wrapper);
      const count = wasm.hwpx_edit_history_revision_count();
      const receipt = capture(wrapper);
      assert.equal(receipt.title, '차트 데이터 편집 예제');
      assert.equal(apply(wrapper, receipt, receipt.title), 2);
      assert.equal(apply(wrapper, { witness: receipt.witness.slice(1) }, receipt.title), 0);
      assert.match(memory.error().message, /InvalidChartTitleWitness/);
      assert.equal(apply(wrapper, receipt, '\0'), 0);
      assert.match(memory.error().message, /InvalidXmlCharacter/);
      assert.equal(wasm.hwpx_edit_history_revision_count(), count);
      assert.deepEqual(editor.save(), original);

      const title = '  제목 😀 <&> _x0041_\n다음 줄  ';
      const firstReceipt = capture(wrapper);
      const firstStatus = apply(wrapper, firstReceipt, title);
      assert.equal(firstStatus, 1, firstStatus === 0 ? memory.error().message : undefined);
      const first = editor.save();
      zipOracle(
        'compare',
        JSON.stringify({
          before: Buffer.from(original).toString('base64'),
          after: Buffer.from(first).toString('base64'),
          old: receipt.title,
          escaped: '  제목 😀 &lt;&amp;&gt; _x0041_\n다음 줄  ',
        }),
      );
      assert.equal(wasm.hwpx_edit_history_revision_count(), count + 1);
      const after = editor.chartDisplay(0, wrapper);
      assert.deepEqual(after.points, before.points);
      assert.deepEqual(after.series_text, before.series_text);
      assert.deepEqual(
        after.rich_text,
        before.rich_text.map((entry) =>
          entry.owner_role === 'chart_title' ? { ...entry, text: title } : entry,
        ),
      );
      assert.equal(apply(wrapper, firstReceipt, title), 0, 'even an unchanged request revalidates');
      assert.match(memory.error().message, /StaleChartTitle/);
      assert.equal(editor.undo(), true);
      assert.deepEqual(editor.save(), original);
      assert.equal(apply(wrapper, firstReceipt, receipt.title), 0, 'undo cannot revive a receipt');
      assert.equal(editor.redo(), true);
      assert.deepEqual(editor.save(), first);

      const next = capture(wrapper);
      assert.equal(next.title, title);
      assert.equal(apply(wrapper, next, ''), 1);
      const second = editor.save();
      assert.equal(capture(wrapper).title, '');
      assert.equal(editor.undo(), true);
      assert.deepEqual(editor.save(), first);
      assert.equal(editor.redo(), true);
      assert.deepEqual(editor.save(), second);

      editor.open(second);
      editor.enableHistoryDefault();
      const reopened = editor.chartNodes(0)[0];
      const fresh = capture(reopened);
      assert.equal(fresh.title, '');
      assert.equal(apply(reopened, next, ''), 0);
      assert.equal(apply(reopened, fresh, '새 제목'), 1);
      assert.equal(capture(reopened).title, '새 제목');

      for (const [mode, error] of [
        ['locked', /ProtectedChartTitleOwner/],
        ['mismatch', /ChartRepresentationMismatch/],
        ['external', /UnsupportedChartSeriesOwner/],
      ]) {
        const rejected = Uint8Array.from(zipOracle(mode, original));
        editor.open(rejected);
        editor.enableHistoryDefault();
        assert.throws(() => capture(editor.chartNodes(0)[0]), error);
        assert.deepEqual(editor.save(), rejected);
      }

      const untitled = await fixture('chart-create-barChart');
      editor.open(untitled);
      editor.enableHistoryDefault();
      assert.throws(() => capture(editor.chartNodes(0)[0]), /UnsupportedChartTitle/);
      assert.deepEqual(editor.save(), untitled);
    } finally {
      editor.close();
    }
  },
);

test(
  'HWPX chart title presence preserves the chart and its paired resource through history',
  { skip: !(wasmPath && expectedSha) },
  async () => {
    const original = Uint8Array.from(
      await readFile(
        new URL(
          '../../apps/docs/docs/public/editor/fixtures/hwpx-editable-chart-title.hwpx',
          import.meta.url,
        ),
      ),
    );
    const bytes = await readFile(wasmPath);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), expectedSha);
    const editor = await createHwpxEditor(await WebAssembly.compile(bytes));
    const replacement = '  다시 붙인 제목 😀 <&> _x0041_  ';

    try {
      editor.open(original);
      editor.enableHistoryDefault();
      const wrapper = editor.chartNodes(0)[0];
      const capture = () => editor.captureHwpxChartTitle(0, wrapper);
      const clear = capture();
      assert.equal(clear.titleCanChangePresence, true);
      assert.equal(clear.title, '  제목 😀  _x0041_ & <끝>  ');
      const cleared = editor.editHwpxChartTitle(clear, { expected: clear.title, value: null });
      assert.equal(cleared.application, 'applied', cleared.error);
      const without = editor.save();
      assert.equal(capture().title, null);

      const add = capture();
      assert.equal(add.titleCanChangePresence, true);
      const added = editor.editHwpxChartTitle(add, { expected: null, value: replacement });
      assert.equal(added.application, 'applied', added.error);
      const withTitle = editor.save();
      assert.equal(capture().title, replacement);

      assert.equal(editor.undo(), true);
      assert.deepEqual(editor.save(), without);
      assert.equal(editor.undo(), true);
      assert.deepEqual(editor.save(), original);
      assert.equal(editor.redo(), true);
      assert.deepEqual(editor.save(), without);
      assert.equal(editor.redo(), true);
      assert.deepEqual(editor.save(), withTitle);

      for (const [document, title] of [
        [without, null],
        [withTitle, replacement],
      ]) {
        editor.open(document);
        editor.enableHistoryDefault();
        assert.equal(editor.captureHwpxChartTitle(0, editor.chartNodes(0)[0]).title, title);
        assert.deepEqual(editor.save(), document);
      }

      execFileSync(
        'python3',
        [
          '-c',
          `
import base64, io, json, sys, zipfile
payload = json.load(sys.stdin)
original, without, added = [zipfile.ZipFile(io.BytesIO(base64.b64decode(b))) for b in payload]
chart = 'Chart/hwpjs-created-0.xml'
ole = 'BinData/hwpjs-created-chart-0.ole'
before_xml, no_title_xml, new_xml = [doc.read(chart) for doc in (original, without, added)]
for doc in (without, added):
    assert doc.namelist() == original.namelist()
    assert all(doc.read(n) == original.read(n) for n in doc.namelist() if n not in (chart, ole))
    assert doc.read(ole).count(doc.read(chart)) == 1
for titled in (before_xml, new_xml):
    start = titled.index(b'<c:title>')
    end = titled.index(b'</c:title>', start) + len(b'</c:title>')
    assert titled[:start] + titled[end:] == no_title_xml
assert '  다시 붙인 제목 😀 &lt;&amp;&gt; _x0041_  '.encode() in new_xml
`,
        ],
        {
          input: JSON.stringify(
            [original, without, withTitle].map((b) => Buffer.from(b).toString('base64')),
          ),
        },
      );
    } finally {
      editor.close();
    }
  },
);

test(
  'Korean bar title can be deleted, transposed and restored in the same session',
  { skip: !(wasmPath && expectedSha) },
  async () => {
    const bytes = await readFile(wasmPath);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), expectedSha);
    const editor = await createHwpxEditor(await WebAssembly.compile(bytes));
    try {
      for (const name of ['chart-data-edit', 'hwpx-table-insert-default-border']) {
        const original = Uint8Array.from(
          await readFile(
            new URL(`../../apps/docs/docs/public/editor/fixtures/${name}.hwpx`, import.meta.url),
          ),
        );
        editor.open(original);
        editor.enableHistoryDefault();
        const [wrapper] = editor.chartNodes(0);
        const capture = () => editor.captureHwpxChartTitle(0, wrapper);
        const initial = capture();
        assert.equal(initial.titleCanChangePresence, true);
        assert.equal(initial.title, '차트 데이터 편집 예제');
        const change = { expected: initial.title, value: null };
        assert.equal(editor.editHwpxChartTitle(initial, change).nativeCode, 1);
        assert.throws(() => editor.editHwpxChartTitle(initial, change), /StaleChartTitleCapture/);
        const empty = editor.save();
        assert.equal(capture().title, null);
        const direction = editor.captureChartBarDirection({ section: 0, wrapper });
        assert.equal(
          editor.applyChartBarDirection(direction.leaseKey, { expected: 'col', value: 'bar' })
            .nativeCode,
          1,
        );
        const transposed = editor.save();
        const text = ' 가로 막대 😀 & <비교> ';
        assert.equal(
          editor.editHwpxChartTitle(capture(), { expected: null, value: text }).nativeCode,
          1,
        );
        const restored = editor.save();
        for (const state of [transposed, empty, original]) {
          assert.equal(editor.undo(), true);
          assert.deepEqual(editor.save(), state);
        }
        for (const state of [empty, transposed, restored]) {
          assert.equal(editor.redo(), true);
          assert.deepEqual(editor.save(), state);
        }
        for (const [state, title, orientation] of [
          [empty, null, 'col'],
          [transposed, null, 'bar'],
          [restored, text, 'bar'],
        ]) {
          editor.open(state);
          editor.enableHistoryDefault();
          assert.equal(capture().title, title);
          const current = editor.captureChartBarDirection({ section: 0, wrapper });
          assert.equal(current.direction, orientation);
          editor.releaseChartBarDirection(current.leaseKey);
          assert.deepEqual(editor.save(), state);
        }
      }
    } finally {
      editor.close();
    }
  },
);
