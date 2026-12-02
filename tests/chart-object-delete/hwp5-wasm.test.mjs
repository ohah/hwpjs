import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { HWP5_CHART_DELETE_ABI } from '../../js/abi-schema.mjs';
import { createExperimentalHwp5Editor } from '../../js/hwp5-editor.mjs';
import { createMemory } from '../../js/wasm-memory.mjs';

const path = process.env.HWPJS_TEST_WASM;
const hash = process.env.HWPJS_TEST_WASM_SHA256;
assert(path && /^[a-f0-9]{64}$/u.test(hash ?? ''), 'ExplicitCandidateWasmAndShaRequired');
const binary = await readFile(path);
assert.equal(createHash('sha256').update(binary).digest('hex'), hash);
const module = await WebAssembly.compile(binary);
const fixture = (axis) =>
  readFile(
    new URL(
      `../../tools/pages-demo/fixtures/hwp5-editable-${axis}-axis-combo.hwp`,
      import.meta.url,
    ),
  );

for (const axis of ['shared', 'dual']) {
  test(`HWP5 ${axis} chart deletion uses one history step and survives save/reopen`, async () => {
    const input = await fixture(axis);
    const editor = await createExperimentalHwp5Editor(module, input);
    try {
      assert.equal(editor.supportsChartDeletionAbi(), true);
      editor.enableHistoryV2();
      const [chart] = editor.hwp5ChartCandidates().candidates;
      const save = () => Buffer.from(editor.save({ allowStaleLayout: true }).bytes);
      const original = save();
      const revision = editor.historyRevision();
      const result = editor.deleteChartObject(chart.section, chart.owner.control_node);
      assert.equal(result.application, 'applied', result.error);
      assert.equal(editor.historyRevision(), revision + 1);
      assert.equal(editor.hwp5ChartCandidates().candidates.length, 0);
      const edited = save();
      assert.notDeepEqual(edited, original);
      await editor.undo();
      assert.deepEqual(save(), original);
      await editor.redo();
      assert.deepEqual(save(), edited);
      const fresh = await createExperimentalHwp5Editor(module, edited);
      try {
        assert.equal(fresh.hwp5ChartCandidates().candidates.length, 0);
        assert.deepEqual(Buffer.from(fresh.save().bytes), edited);
      } finally {
        fresh.close();
      }
    } finally {
      editor.close();
    }
  });
}

test('HWP5 WASM refuses a chart lease from a prior open instance', async () => {
  const input = await fixture('shared');
  const editor = await createExperimentalHwp5Editor(module, input);
  const [chart] = editor.hwp5ChartCandidates().candidates;
  editor.close();
  const { exports: wasm } = await WebAssembly.instantiate(module);
  const memory = createMemory(wasm);
  for (const [name, signature] of Object.entries(HWP5_CHART_DELETE_ABI))
    assert.equal(wasm[name].length, signature.params.length);
  const open = () => {
    assert.equal(memory.withBytes(input, wasm.hwp5_edit_open), 1);
    assert.equal(
      memory.withBytes(new TextEncoder().encode('{}'), wasm.hwp5_edit_history_enable_options),
      1,
    );
  };
  try {
    open();
    assert.equal(wasm.hwp5_edit_chart_delete_capture(chart.section, chart.owner.control_node), 1);
    const lease = memory.copy(wasm.hwp5_edit_output_ptr(), wasm.hwp5_edit_output_len());
    wasm.hwp5_edit_output_free();
    wasm.hwp5_edit_close();
    open();
    assert.equal(memory.withBytes(lease, wasm.hwp5_edit_delete_chart), 0);
    assert.match(memory.error().message, /StaleChartDeleteCapture/u);
  } finally {
    wasm.hwp5_edit_close();
  }
});
