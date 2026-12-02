import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createHwpxEditor } from '../../js/hwpx-editor.mjs';
import { createEditor } from '../../packages/core/src/editor/create-editor.ts';
import { createHwpxChartCategoryStructureEditor } from '../../packages/core/src/commands/hwpx-chart-category-structure.ts';
import { createReaderRuntimeFactory } from '../../packages/core/src/runtime.ts';

async function pinned(path, sha) {
  assert(path && /^[a-f0-9]{64}$/u.test(sha ?? ''), 'ExplicitArtifactAndShaRequired');
  const bytes = await readFile(path);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), sha);
  return bytes;
}

test('HWPX dual-axis categories through actual SDK, Core and reader runtime', async () => {
  const wasmModule = await WebAssembly.compile(
    await pinned(process.env.HWPJS_TEST_WASM, process.env.HWPJS_TEST_WASM_SHA256),
  );
  const hwp = await pinned(process.env.HWPJS_TEST_RIGHT, process.env.HWPJS_TEST_RIGHT_SHA256);
  const sdk = await createHwpxEditor(wasmModule);
  const editor = createEditor({ runtimeFactory: createReaderRuntimeFactory({ wasmModule }) });
  try {
    sdk.open(hwp);
    sdk.enableHistoryV2();
    const wrapper = sdk.chartNodes(0).find(
      (node) =>
        sdk
          .chartDisplay(0, node)
          .plots.map(({ kind }) => kind)
          .join(',') === 'barChart,lineChart',
    );
    assert(Number.isInteger(wrapper));
    const target = { section: 0, wrapper };
    const native = sdk.captureChartCategoryStructure(target);
    assert.equal(sdk.releaseChartCategoryStructure(native.leaseKey), true);
    await editor.load(hwp, { format: 'hwpx' });
    const original = (await editor.save()).bytes;
    const port = createHwpxChartCategoryStructureEditor(editor);
    assert.equal(port.available(), true);
    const c = await port.capture(target);
    assert.equal(Object.hasOwn(c, 'leaseKey'), false);
    assert.deepEqual(c.series, native.series);
    const label = '  범주 😀 <&>  ';
    const add = {
      add: {
        label,
        values: c.series.map(({ idx }, i) => ({ idx, value: i ? '1200.50' : '-0' })).reverse(),
      },
    };
    await assert.rejects(port.apply({ ...c }, add), /StaleChartSeriesCapture/);
    await assert.rejects(
      port.apply(c, { remove: { ordinal: 1, expectedLabel: 'wrong' } }),
      /StaleChartCategoryLabel/,
    );
    assert.equal(port.current(c), true);
    const added = await port.apply(c, add);
    assert.equal(added.status, 'committed-with-snapshot', added.error);
    const saved = (await editor.save()).bytes;
    assert.notDeepEqual(saved, original);
    sdk.open(saved);
    sdk.enableHistoryV2();
    const after = sdk.captureChartCategoryStructure(target);
    assert.deepEqual(after.categories, [...c.categories, label]);
    assert.deepEqual(after.series, c.series);
    assert.equal((await editor.undo()).status, 'committed-with-snapshot');
    assert.deepEqual((await editor.save()).bytes, original);
    assert.equal((await editor.redo()).status, 'committed-with-snapshot');
    assert.deepEqual((await editor.save()).bytes, saved);
    const selected = await port.capture(target);
    const result = await port.apply(selected, {
      remove: { ordinal: 1, expectedLabel: selected.categories[1] },
    });
    assert.equal(result.status, 'committed-with-snapshot', result.error);
    sdk.open((await editor.save()).bytes);
    sdk.enableHistoryV2();
    assert.deepEqual(sdk.captureChartCategoryStructure(target).categories, [
      ...selected.categories.slice(0, 1),
      ...selected.categories.slice(2),
    ]);
  } finally {
    sdk.close();
    await editor.dispose();
  }
});
