import { ownObjectGeometryRecord as record } from './object-geometry-edit.mjs';
import { checkedChartSeriesStructureTarget } from './hwpx-chart-series-structure.mjs';
import { createHwpxChartStructuralEditApi } from './hwpx-chart-structural-edit-api.mjs';

import { checkedChartBarDirectionCapture } from './hwpx-chart-bar-direction.mjs';

export const checkedChartBarGroupingCapture = checkedChartBarDirectionCapture;

function checkedGrouping(value, capture) {
  if (value === 'standard' && capture.schemaVersion === 2) return value;
  if (value !== 'clustered' && value !== 'stacked' && value !== 'percentStacked')
    throw Error('InvalidChartBarGroupingWire');
  return value;
}

export function checkedChartBarGroupingChange(input, capture) {
  const { expected, value } = record(input, ['expected', 'value']);
  if (checkedGrouping(expected, capture) !== capture.grouping)
    throw Error('ChartBarGroupingExpectedMismatch');
  return Object.freeze({ expected, value: checkedGrouping(value, capture) });
}

export function createHwpxChartBarGroupingApi(options) {
  const api = createHwpxChartStructuralEditApi(options, {
    prefix: 'hwpx_edit_chart_bar_grouping_',
    feature: 'BarGrouping',
    captureArity: 2,
    optionalCaptureV2: true,
    target(input) {
      const { section, wrapper } = checkedChartSeriesStructureTarget(input);
      return [section, wrapper];
    },
    checkedCapture: checkedChartBarGroupingCapture,
    checkedChange: checkedChartBarGroupingChange,
    stale: 'StaleChartBarGroupingCapture',
    supportsNoop: true,
  });
  return {
    chartBarGroupingVersion: api.version,
    captureChartBarGrouping: api.capture,
    applyChartBarGrouping: api.apply,
    releaseChartBarGrouping: api.release,
  };
}
