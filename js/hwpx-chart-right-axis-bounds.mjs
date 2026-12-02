import { checkedHwp5RightValueAxisBounds } from './hwp5-chart-right-value-axis.mjs';
import { ownObjectGeometryRecord as record } from './object-geometry-edit.mjs';
import { checkedChartSeriesStructureTarget } from './hwpx-chart-series-structure.mjs';
import {
  checkedChartStructureLeaseKey,
  createHwpxChartStructuralEditApi,
} from './hwpx-chart-structural-edit-api.mjs';

export function checkedHwpxChartRightAxisBounds(input) {
  const { minimum, maximum } = record(input, ['minimum', 'maximum']);
  checkedHwp5RightValueAxisBounds({ min: minimum, max: maximum });
  return Object.freeze({ minimum, maximum });
}

export function checkedChartRightAxisBoundsCapture(input) {
  const { schemaVersion, leaseKey, minimum, maximum } = record(input, [
    'schemaVersion',
    'leaseKey',
    'minimum',
    'maximum',
  ]);
  if (schemaVersion !== 1) throw Error('InvalidChartRightAxisBoundsWire');
  return Object.freeze({
    schemaVersion,
    leaseKey: checkedChartStructureLeaseKey(leaseKey),
    ...checkedHwpxChartRightAxisBounds({ minimum, maximum }),
  });
}

export function checkedChartRightAxisBoundsChange(input, capture) {
  const raw = record(input, ['expected', 'value']);
  const expected = checkedHwpxChartRightAxisBounds(raw.expected);
  const value = checkedHwpxChartRightAxisBounds(raw.value);
  if (expected.minimum !== capture.minimum || expected.maximum !== capture.maximum)
    throw Error('ChartRightValueAxisBoundsExpectedMismatch');
  return Object.freeze({ expected, value });
}

export function createHwpxChartRightAxisBoundsApi(options) {
  const api = createHwpxChartStructuralEditApi(options, {
    prefix: 'hwpx_edit_chart_right_axis_bounds_',
    feature: 'RightAxisBounds',
    captureArity: 2,
    target(input) {
      const { section, wrapper } = checkedChartSeriesStructureTarget(input);
      return [section, wrapper];
    },
    checkedCapture: checkedChartRightAxisBoundsCapture,
    checkedChange: checkedChartRightAxisBoundsChange,
    stale: 'StaleChartRightAxisBoundsCapture',
    supportsNoop: true,
  });
  return {
    chartRightAxisBoundsVersion: api.version,
    captureChartRightAxisBounds: api.capture,
    applyChartRightAxisBounds: api.apply,
    releaseChartRightAxisBounds: api.release,
  };
}
