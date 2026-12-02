import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkedHwp5ChartSeriesChange,
  checkedHwp5ChartSeriesDiscovery,
} from '../../js/hwp5-chart-series-wire.mjs';

const row = (seriesNode, index, canRemove) => ({
  seriesNode,
  index,
  order: index,
  name: '계열 ' + index,
  canRemove,
});
const discovery = () => ({
  schemaVersion: 1,
  categories: ['하나', '둘'],
  plots: [
    { plotNode: 2, kind: 'barChart', canAdd: true, series: [row(3, 0, true), row(4, 1, true)] },
    { plotNode: 6, kind: 'lineChart', canAdd: true, series: [row(7, 2, false)] },
  ],
});

test('HWP5 combination offers retain exact physical addresses and copy all fields', () => {
  const input = discovery();
  const result = checkedHwp5ChartSeriesDiscovery(input);
  assert.deepEqual(result, input);
  assert(Object.isFrozen(result.plots[0].series[0]));
  input.plots[0].series[0].seriesNode = 99;
  assert.equal(result.plots[0].series[0].seriesNode, 3);
});

test('HWP5 combination offers reject ambiguous, reordered and last-series addresses', () => {
  const mutations = [
    (item) => (item.plots[1].series[0].seriesNode = 3),
    (item) => (item.plots[0].series[1].order = 4),
    (item) => (item.plots[1].series[0].canRemove = true),
    (item) => item.plots.reverse(),
  ];
  for (const mutate of mutations) {
    const input = discovery();
    mutate(input);
    assert.throws(() => checkedHwp5ChartSeriesDiscovery(input), /InvalidHwp5ChartSeriesWire/u);
  }
});

test('HWP5 append preserves decimal strings and removal requires all physical fields', () => {
  const append = { kind: 'append', name: '막대😀', values: ['-7.25', '1.50'] };
  assert.deepEqual(checkedHwp5ChartSeriesChange(append), append);
  const remove = { kind: 'remove', seriesNode: 3, index: 0, order: 0 };
  assert.deepEqual(checkedHwp5ChartSeriesChange(remove), remove);
  assert.throws(() => checkedHwp5ChartSeriesChange({ ...append, values: [1, '2'] }));
  assert.throws(() => checkedHwp5ChartSeriesChange({ ...remove, seriesNode: -0 }));
  assert.throws(() => checkedHwp5ChartSeriesChange({ ...remove, values: ['1'] }));
});
