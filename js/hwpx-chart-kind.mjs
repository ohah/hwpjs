import { ownObjectGeometryRecord as record } from './object-geometry-edit.mjs';
import { checkedChartSeriesStructureTarget } from './hwpx-chart-series-structure.mjs';
import {
  checkedChartStructureLeaseKey,
  createHwpxChartStructuralEditApi,
} from './hwpx-chart-structural-edit-api.mjs';

function checkedKind(value) {
  if (value !== 'lineChart' && value !== 'areaChart') throw Error('InvalidChartKindWire');
  return value;
}
export function checkedChartKindCapture(input) {
  const { schemaVersion, leaseKey, kind, grouping } = record(input, [
    'schemaVersion',
    'leaseKey',
    'kind',
    'grouping',
  ]);
  if (schemaVersion !== 1 || !['standard', 'stacked', 'percentStacked'].includes(grouping))
    throw Error('InvalidChartKindWire');
  return Object.freeze({
    schemaVersion,
    leaseKey: checkedChartStructureLeaseKey(leaseKey),
    kind: checkedKind(kind),
    grouping,
  });
}

export function checkedChartKindChange(input, capture) {
  const { expected, value } = record(input, ['expected', 'value']);
  if (checkedKind(expected) !== capture.kind) throw Error('ChartKindExpectedMismatch');
  return Object.freeze({ expected, value: checkedKind(value) });
}

export function createHwpxChartKindApi(options) {
  const api = createHwpxChartStructuralEditApi(options, {
    prefix: 'hwpx_edit_chart_kind_',
    feature: 'Kind',
    captureArity: 2,
    target(input) {
      const { section, wrapper } = checkedChartSeriesStructureTarget(input);
      return [section, wrapper];
    },
    checkedCapture: checkedChartKindCapture,
    checkedChange: checkedChartKindChange,
    stale: 'StaleChartKindCapture',
    supportsNoop: true,
  });
  return {
    chartKindVersion: api.version,
    captureChartKind: api.capture,
    applyChartKind: api.apply,
    releaseChartKind: api.release,
  };
}
