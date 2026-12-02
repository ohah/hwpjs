import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createHwpxEditor } from '../../js/hwpx-editor.mjs';
import { createMemory } from '../../js/wasm-memory.mjs';

const wasmPath = process.env.HWPJS_RENAME_WASM;
const expectedSha = process.env.HWPJS_RENAME_WASM_SHA256;
const fixture = process.env.HWPJS_RENAME_COMBO;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

test(
  'guarded HWPX combo series rename through the optional WASM exports',
  {
    skip: !(wasmPath && expectedSha && fixture),
  },
  async (t) => {
    const wasmBytes = await readFile(wasmPath);
    assert.equal(createHash('sha256').update(wasmBytes).digest('hex'), expectedSha);
    const original = Uint8Array.from(await readFile(fixture));
    const compiled = await WebAssembly.compile(wasmBytes);
    const instantiate = WebAssembly.instantiate;
    let wasm;
    const spy = t.mock.method(WebAssembly, 'instantiate', async (...args) => {
      const instance = await instantiate(...args);
      wasm = instance.exports;
      return instance;
    });
    const editor = await createHwpxEditor(compiled);
    spy.mock.restore();
    const memory = createMemory(wasm);
    const capture = (target) => {
      const status = wasm.hwpx_edit_chart_series_rename_capture(...target);
      if (status === 0) throw memory.error();
      assert.equal(status, 1);
      try {
        const bytes = memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len());
        const receipt = JSON.parse(decoder.decode(bytes));
        assert.equal(receipt.schemaVersion, 1);
        assert.equal(receipt.witness.length, 32);
        assert.ok(
          receipt.witness.every((byte) => Number.isInteger(byte) && byte >= 0 && byte <= 255),
        );
        return receipt;
      } finally {
        wasm.hwpx_edit_output_free();
      }
    };
    const apply = (target, receipt, name) =>
      memory.withBytes(Uint8Array.from(receipt.witness), (digest, digestSize) =>
        memory.withBytes(encoder.encode(name), (text, textSize) =>
          wasm.hwpx_edit_chart_series_rename_apply(...target, digest, digestSize, text, textSize),
        ),
      );
    try {
      assert.equal(wasm.hwpx_edit_chart_series_rename_version(), 1);
      editor.open(original);
      editor.enableHistoryDefault();
      const wrapper = editor.chartNodes(0)[0];
      const display = () => editor.chartDisplay(0, wrapper);
      const before = display();
      const barPlot = before.plots.find(({ kind }) => kind === 'barChart');
      const linePlot = before.plots.find(({ kind }) => kind === 'lineChart');
      const row = barPlot.series_nodes[0];
      const target = [0, wrapper, barPlot.node, row];
      const peer = [0, wrapper, linePlot.node, linePlot.series_nodes[0]];
      assert.throws(
        () => capture([0, wrapper, linePlot.node, row]),
        /UnsupportedChartSeriesRenameLabel/,
      );
      const revision = wasm.hwpx_edit_history_revision();
      const count = wasm.hwpx_edit_history_revision_count();
      const receipt = capture(target);
      const peerReceipt = capture(peer);
      assert.equal(
        receipt.name,
        before.series_text.find(({ series_node }) => series_node === row).text,
      );
      assert.equal(apply(peer, receipt, peerReceipt.name), 0);
      assert.match(memory.error().message, /StaleChartSeriesRename/);
      assert.equal(apply(target, receipt, receipt.name), 2);
      assert.equal(wasm.hwpx_edit_history_revision(), revision);
      assert.equal(wasm.hwpx_edit_history_revision_count(), count);
      assert.deepEqual(editor.save(), original);

      const newName = '이름 😀 <&> _x0041_';
      assert.equal(apply(target, receipt, newName), 1);
      assert.equal(wasm.hwpx_edit_history_revision_count(), count + 1);
      const renamed = editor.save();
      const after = display();
      assert.deepEqual(
        after.series_text,
        before.series_text.map((label) =>
          label.series_node === row ? { ...label, text: newName } : label,
        ),
      );
      assert.deepEqual(after.points, before.points);
      assert.equal(apply(target, receipt, newName), 0);
      assert.match(memory.error().message, /StaleChartSeriesRename/);
      assert.equal(editor.undo(), true);
      assert.deepEqual(editor.save(), original);
      assert.equal(apply(target, receipt, receipt.name), 0, 'undo does not revive a receipt');
      assert.equal(editor.redo(), true);
      assert.deepEqual(editor.save(), renamed);

      const changedReceipt = capture(target);
      assert.equal(changedReceipt.name, newName);
      assert.equal(apply(target, changedReceipt, newName), 2);
      assert.equal(wasm.hwpx_edit_history_revision_count(), count + 1);

      const secondName = '다시 변경';
      assert.equal(apply(target, changedReceipt, secondName), 1);
      const secondSaved = editor.save();
      assert.equal(capture(target).name, secondName);
      assert.equal(capture(peer).name, peerReceipt.name);
      assert.deepEqual(display().points, before.points);
      assert.equal(editor.undo(), true);
      assert.deepEqual(editor.save(), renamed);
      assert.equal(editor.redo(), true);
      assert.deepEqual(editor.save(), secondSaved);

      const reopenReceipt = capture(target);
      editor.open(secondSaved);
      editor.enableHistoryDefault();
      assert.equal(apply(target, reopenReceipt, secondName), 0, 'reopen invalidates receipts');
      assert.match(memory.error().message, /StaleChartSeriesRename/);
      assert.equal(capture(target).name, secondName);
      assert.equal(capture(peer).name, peerReceipt.name);
      assert.deepEqual(editor.save(), secondSaved);
    } finally {
      editor.close();
    }
  },
);

test(
  'HWPX Core uses owned guarded rename captures through real Worker and WASM',
  {
    skip: !(wasmPath && expectedSha && fixture),
  },
  async () => {
    const { createEditor } = await import('../../packages/core/src/editor/create-editor.ts');
    const { createReaderRuntimeFactory } =
      await import('../../packages/core/src/runtime/reader-runtime.ts');
    const { createHwpxChartSeriesRenameEditor } =
      await import('../../packages/core/src/commands/hwpx-chart-series-rename.ts');
    const bytes = await readFile(wasmPath);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), expectedSha);
    const original = Uint8Array.from(await readFile(fixture));
    const wasmModule = await WebAssembly.compile(bytes);
    const editor = createEditor({ runtimeFactory: createReaderRuntimeFactory({ wasmModule }) });
    const port = createHwpxChartSeriesRenameEditor(editor);
    try {
      await editor.load(original, { format: 'hwpx', editable: true });
      const select = async (kind) => {
        const state = editor.getEditorState();
        const [target] = state.content.chartTargets;
        const found = await port.discover({ state, target });
        assert.ok(found);
        const plot = found.plots.find((row) => row.kind === kind);
        assert.ok(plot);
        return { found, plot, series: plot.series[0] };
      };
      const { found, plot, series } = await select('lineChart');
      assert.equal(await port.capture(found, { ...plot }, series), null);
      assert.equal(await port.capture(found, plot, { ...series }), null);
      const capture = await port.capture(found, plot, series);
      assert.equal(capture?.name, series.name);
      assert.equal(port.current(capture), true);
      await assert.rejects(
        port.apply({ ...capture }, { expected: capture.name, value: 'wrong owner' }),
        /StaleChartSeriesRename/,
      );
      await assert.rejects(
        port.apply(capture, { expected: 'stale', value: '' }),
        /InvalidChartSeriesAddress/,
      );
      const result = await port.apply(capture, {
        expected: capture.name,
        value: '추세 <&> _x0041_ 😀',
      });
      assert.equal(result.status, 'committed-with-snapshot');
      assert.equal(port.current(capture), false);
      const edited = (await editor.save()).bytes;
      assert.notDeepEqual(edited, original);
      const recaptured = await select('lineChart');
      assert.equal(recaptured.series.name, '추세 <&> _x0041_ 😀');
      const noOp = await port.capture(recaptured.found, recaptured.plot, recaptured.series);
      const same = await port.apply(noOp, { expected: noOp.name, value: noOp.name });
      assert.equal(same.status, 'known-no-op');
      assert.deepEqual((await editor.save()).bytes, edited);
      await editor.undo();
      assert.deepEqual((await editor.save()).bytes, original);
      await editor.redo();
      assert.deepEqual((await editor.save()).bytes, edited);
      await editor.load(edited, { format: 'hwpx', editable: true });
      assert.equal((await select('lineChart')).series.name, recaptured.series.name);
    } finally {
      editor.dispose();
    }
  },
);
