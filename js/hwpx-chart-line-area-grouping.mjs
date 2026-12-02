import { ownObjectGeometryRecord as record } from './object-geometry-edit.mjs';
import { checkedChartSeriesStructureTarget } from './hwpx-chart-series-structure.mjs';
import {
  checkedChartStructureLeaseKey,
  createHwpxChartStructuralEditApi,
} from './hwpx-chart-structural-edit-api.mjs';

export function checkedChartLineAreaGroupingCapture(input) {
  const { schemaVersion, leaseKey, plotKind, grouping } = record(input, [
    'schemaVersion',
    'leaseKey',
    'plotKind',
    'grouping',
  ]);
  if (
    schemaVersion !== 1 ||
    !['lineChart', 'areaChart', 'line3DChart', 'area3DChart'].includes(plotKind)
  )
    throw Error('InvalidChartLineAreaGroupingWire');
  return Object.freeze({
    schemaVersion,
    leaseKey: checkedChartStructureLeaseKey(leaseKey),
    plotKind,
    grouping: checkedGrouping(grouping),
  });
}

function checkedGrouping(value) {
  if (value !== 'standard' && value !== 'stacked' && value !== 'percentStacked')
    throw Error('InvalidChartLineAreaGroupingWire');
  return value;
}

export function checkedChartLineAreaGroupingChange(input, capture) {
  const { expected, value } = record(input, ['expected', 'value']);
  if (checkedGrouping(expected) !== capture.grouping)
    throw Error('ChartLineAreaGroupingExpectedMismatch');
  return Object.freeze({ expected, value: checkedGrouping(value) });
}

export function createHwpxChartLineAreaGroupingApi(options) {
  const api = createHwpxChartStructuralEditApi(options, {
    prefix: 'hwpx_edit_chart_line_area_grouping_',
    feature: 'LineAreaGrouping',
    captureArity: 2,
    target(input) {
      const { section, wrapper } = checkedChartSeriesStructureTarget(input);
      return [section, wrapper];
    },
    checkedCapture: checkedChartLineAreaGroupingCapture,
    checkedChange: checkedChartLineAreaGroupingChange,
    stale: 'StaleChartLineAreaGroupingCapture',
    supportsNoop: true,
  });
  return {
    chartLineAreaGroupingVersion: api.version,
    captureChartLineAreaGrouping: api.capture,
    applyChartLineAreaGrouping: api.apply,
    releaseChartLineAreaGrouping: api.release,
  };
}
