import test from 'node:test';
import assert from 'node:assert/strict';
import {
  chartCreateWireData,
  checkedChartCreateOptions,
  checkedChartCreateRequest,
  createHwpxInlineObjectInsertApi,
} from '../../js/hwpx-inline-object-insert.mjs';
import { requireChartCreateProfile } from '../../web/preview/chart-create-capability.mjs';

const size = { width: 21600, height: 14400 };
const target = { section: 0, paragraph: 1, unit: 0, expected_text: '' };
const request = (right) => ({
  size,
  target,
  data: {
    categories: ['A', 'B'],
    combo: right ? { secondary_axis: { minimum: '0', maximum: '10' } } : {},
    series: [
      { name: 'Counts', family: 'column', value_axis: 'primary', values: ['-1', '9'] },
      {
        name: 'Trend',
        family: 'line',
        value_axis: right ? 'secondary' : 'primary',
        values: ['0', '10'],
      },
    ],
  },
});
for (const right of [false, true])
  test(`exact combo wire and numeric Core projection (right=${right})`, () => {
    const wire = request(right);
    const options = checkedChartCreateOptions({
      ...size,
      combo: right ? { secondary_axis: { minimum: 0, maximum: 10 } } : {},
      categories: wire.data.categories,
      series: wire.data.series.map((row) => ({ ...row, values: row.values.map(Number) })),
    });
    assert.deepEqual(chartCreateWireData(options), wire.data);
    assert.deepEqual(checkedChartCreateRequest(wire), wire);
  });
test('combo validation rejects missing roles, interleaving, conflicting chart and invalid bounds', () => {
  for (const mutate of [
    (r) => delete r.data.series[0].family,
    (r) => r.data.series.reverse(),
    (r) => (r.data.series[1].value_axis = 'primary'),
    (r) => (r.data.series[0].value_axis = 'secondary'),
    (r) => (r.data.combo = null),
    (r) => (r.data.combo.secondary_axis.maximum = 10),
    (r) => (r.data.combo.secondary_axis.maximum = '0'),
    (r) => (r.data.series[1].values[1] = '10.00000000000000001'),
    (r) => (r.chart = { kind: 'lineChart', grouping: 'standard' }),
  ]) {
    const value = request(true);
    mutate(value);
    assert.throws(() => checkedChartCreateRequest(value));
  }
});
test('SDK requires exact combo capability before allocating; legacy profiling is independent', () => {
  const calls = [];
  const wasm = {
    hwpx_edit_create_chart: (bytes) => {
      calls.push(JSON.parse(new TextDecoder().decode(bytes)));
      return 1;
    },
    hwpx_edit_chart_create_profile_version: () => 1,
  };
  const api = createHwpxInlineObjectInsertApi({
    wasm,
    check() {},
    memory: { withBytes: (bytes, send) => send(bytes, bytes.length) },
  });
  for (const version of [
    undefined,
    () => 2,
    () => '1',
    () => {
      throw Error('trap');
    },
  ]) {
    wasm.hwpx_edit_chart_create_combo_version = version;
    assert.equal(api.chartCreateProfileVersion(), 1);
    assert.equal(api.chartCreateComboVersion(), 0);
    assert.throws(() => api.createChart(request(true)), /ChartCreateComboUnavailable/);
    assert.deepEqual(calls, []);
  }
  wasm.hwpx_edit_chart_create_combo_version = () => 1;
  assert.equal(api.chartCreateComboVersion(), 1);
  assert.equal(api.createChart(request(true)).application, 'applied');
  assert.deepEqual(calls, [request(true)]);
});
test('reader runtime requires an admitted, healthy HWPX history before combo', () => {
  const editor = {
    supportsChartCreationAbi: () => true,
    chartCreateProfileVersion: () => 1,
    chartCreateComboVersion: () => 1,
  };
  const v2 = { protocolVersion: 2 };
  assert.doesNotThrow(() =>
    requireChartCreateProfile(editor, request(true), 'hwpx', true, v2, false),
  );
  for (const [format, enabled, stats, poisoned] of [
    ['hwp5', true, v2, false],
    ['hwpx', false, v2, false],
    ['hwpx', true, { protocolVersion: 1 }, false],
    ['hwpx', true, { ...v2, poisoned: true }, false],
    ['hwpx', true, v2, true],
  ]) {
    assert.throws(
      () => requireChartCreateProfile(editor, request(true), format, enabled, stats, poisoned),
      /ChartCreateComboUnavailable/,
    );
  }
});
