import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  createEditor,
  deleteChartObject,
  isChartObjectDeletionAvailable,
  listChartObjectDeletionTargets,
} from '../../packages/core/dist/index.js';
import { createReaderRuntimeFactory } from '../../packages/core/dist/runtime.js';

const binary = await readFile(process.env.HWPJS_TEST_WASM);
assert.equal(createHash('sha256').update(binary).digest('hex'), process.env.HWPJS_TEST_WASM_SHA256);
assert.deepEqual(
  await readFile(new URL('../../packages/core/dist/hwpjs.wasm', import.meta.url)),
  binary,
);
const wasmModule = await WebAssembly.compile(binary);
for (const { format, fixture, targetKey, nodeKey } of [
  {
    format: 'hwp5',
    fixture: 'hwp5-editable-dual-axis-combo.hwp',
    targetKey: 'hwp5ChartTargets',
    nodeKey: 'controlNode',
  },
  {
    format: 'hwpx',
    fixture: 'chart-create-barChart.hwpx',
    targetKey: 'chartTargets',
    nodeKey: 'wrapper',
  },
]) {
  test(
    format + ' Core deletion publishes a new snapshot and retains exact undo and redo',
    async () => {
      const dir = new URL('../../apps/docs/docs/public/editor/fixtures/', import.meta.url);
      const input = await readFile(new URL(fixture, dir));
      const editor = createEditor({ runtimeFactory: createReaderRuntimeFactory({ wasmModule }) });
      const save = async () => (await editor.save({ allowStaleLayout: true })).bytes;
      try {
        await editor.load(input, { format });
        const before = editor.getEditorState();
        assert.equal(before.content.chartObjectDeletionAvailable, true);
        const [chart] = before.content[targetKey];
        assert(chart);
        const original = await save();
        assert.equal(isChartObjectDeletionAvailable(before), true);
        const [target] = listChartObjectDeletionTargets(before);
        assert.deepEqual(target, {
          kind: format === 'hwp5' ? 'hwp5-chart' : 'chart',
          section: chart.section,
          [nodeKey]: chart[nodeKey],
        });
        assert(Object.isFrozen(target));
        await assert.rejects(
          deleteChartObject(editor, target, {
            ...before.token,
            operationRevision: before.token.operationRevision + 1,
          }),
          /StaleChartDeleteTarget/u,
        );
        await assert.rejects(
          deleteChartObject(editor, { ...target, [nodeKey]: chart[nodeKey] + 1 }, before.token),
          /StaleChartDeleteTarget/u,
        );
        assert.deepEqual(await save(), original);
        const result = await deleteChartObject(editor, target, before.token);
        assert.equal(result.status, 'committed-with-snapshot', result.error);
        assert.equal(result.state.content[targetKey]?.length ?? 0, 0);
        assert.deepEqual(listChartObjectDeletionTargets(result.state), []);
        const removed = await save();
        assert.notDeepEqual(removed, original);
        assert.equal((await editor.undo()).status, 'committed-with-snapshot');
        assert.deepEqual(await save(), original);
        assert.equal((await editor.redo()).status, 'committed-with-snapshot');
        assert.deepEqual(await save(), removed);
        await editor.load(removed, { format });
        assert.equal(editor.getEditorState().content[targetKey]?.length ?? 0, 0);
      } finally {
        await editor.dispose();
      }
    },
  );
}
