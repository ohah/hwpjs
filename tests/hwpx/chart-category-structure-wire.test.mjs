import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkedChartCategoryCapture,
  checkedChartCategoryChange,
  createHwpxChartCategoryStructureApi,
} from '../../js/hwpx-chart-category-structure.mjs';

const observation = {
  schemaVersion: 1,
  leaseKey: '7',
  categories: ['같은 이름', '같은 이름'],
  series: [
    { idx: 7, name: 'bar' },
    { idx: 2, name: 'line' },
  ],
  canAdd: true,
  canRemove: true,
};
const add = {
  add: {
    label: '  새 범주  ',
    values: [
      { idx: 2, value: '1.50' },
      { idx: 7, value: '-0' },
    ],
  },
};

test('category wire requires each stable series idx once without imposing order', () => {
  const capture = checkedChartCategoryCapture(observation);
  assert.deepEqual(checkedChartCategoryChange(add, capture), add);
  assert.throws(
    () =>
      checkedChartCategoryChange(
        { add: { ...add.add, values: [{ idx: 2, value: '1' }] } },
        capture,
      ),
    /InvalidChartCategoryStructureWire/,
  );
  assert.throws(
    () =>
      checkedChartCategoryChange(
        { add: { ...add.add, values: [add.add.values[0], add.add.values[0]] } },
        capture,
      ),
    /InvalidChartCategoryStructureWire/,
  );
  assert.throws(
    () =>
      checkedChartCategoryCapture({
        ...observation,
        series: [observation.series[0], observation.series[0]],
      }),
    /InvalidChartCategoryStructureWire/,
  );
  assert.throws(
    () =>
      checkedChartCategoryChange({ remove: { ordinal: 1, expectedLabel: '다른 이름' } }, capture),
    /StaleChartCategoryLabel/,
  );
  const remove = { remove: { ordinal: 1, expectedLabel: '같은 이름' } };
  assert.deepEqual(checkedChartCategoryChange(remove, capture), remove);
  assert.throws(
    () => checkedChartCategoryChange(remove, { ...capture, canRemove: false }),
    /InvalidChartCategoryStructureWire/,
  );
});

test('optional category ABI rejects incomplete exports before any allocation', () => {
  const api = createHwpxChartCategoryStructureApi({
    wasm: { hwpx_edit_chart_category_structure_version: () => 1 },
    memory: {
      withBytes() {
        assert.fail('unexpected allocation');
      },
    },
    check() {},
  });
  assert.equal(api.chartCategoryStructureVersion(), 0);
  assert.throws(
    () => api.captureChartCategoryStructure({ section: 0, wrapper: 5 }),
    /ChartCategoryStructureUnavailable/,
  );
});

test('status 3 is uncertain and consumes the category lease before the ABI call', () => {
  const encoder = new TextEncoder();
  const output = encoder.encode(JSON.stringify(observation));
  const decoder = new TextDecoder();
  const buffers = [];
  let calls = 0;
  let frees = 0;
  const api = createHwpxChartCategoryStructureApi({
    wasm: {
      hwpx_edit_chart_category_structure_version: () => 1,
      hwpx_edit_chart_category_structure_capture(section, wrapper) {
        assert.deepEqual([section, wrapper], [0, 5]);
        return 1;
      },
      hwpx_edit_chart_category_structure_apply(key, keyLen, body, bodyLen) {
        calls++;
        assert.equal(decoder.decode(buffers[key]), '7');
        assert.equal(keyLen, 1);
        assert.equal(bodyLen, buffers[body].length);
        assert.deepEqual(JSON.parse(decoder.decode(buffers[body])), { schemaVersion: 1, ...add });
        return 3;
      },
      hwpx_edit_chart_category_structure_release(_ptr, _len) {
        return 1;
      },
      hwpx_edit_output_len: () => output.length,
      hwpx_edit_output_ptr: () => 0,
      hwpx_edit_output_free: () => frees++,
    },
    memory: {
      copy: () => output,
      error: () => Error('UncertainNativeCommit'),
      withBytes(bytes, apply) {
        return apply(buffers.push(bytes) - 1, bytes.length);
      },
    },
    check() {},
  });
  const capture = api.captureChartCategoryStructure({ section: 0, wrapper: 5 });
  assert.equal(frees, 1);
  assert.deepEqual(api.applyChartCategoryStructure(capture.leaseKey, add), {
    nativeCode: 3,
    application: 'unknown',
    changed: null,
    error: 'UncertainNativeCommit',
  });
  assert.throws(
    () => api.applyChartCategoryStructure(capture.leaseKey, add),
    /StaleChartSeriesCapture/,
  );
  assert.equal(calls, 1);
});
