import { ownObjectGeometryRecord as record } from './object-geometry-edit.mjs';
import { checkedChartSeriesStructureTarget } from './hwpx-chart-series-structure.mjs';
import {
  checkedChartStructureLeaseKey,
  createHwpxChartStructuralEditApi,
} from './hwpx-chart-structural-edit-api.mjs';

function checkedKind(value) {
  if (value !== 'line3DChart' && value !== 'area3DChart') throw Error('InvalidChartKind3DWire');
  return value;
}
export function checkedChartKind3DCapture(input) {
  const { schemaVersion, leaseKey, kind, grouping } = record(input, [
    'schemaVersion',
    'leaseKey',
    'kind',
    'grouping',
  ]);
  if (schemaVersion !== 1 || !['standard', 'stacked', 'percentStacked'].includes(grouping))
    throw Error('InvalidChartKind3DWire');
  return Object.freeze({
    schemaVersion,
    leaseKey: checkedChartStructureLeaseKey(leaseKey),
    kind: checkedKind(kind),
    grouping,
  });
}

export function checkedChartKind3DChange(input, capture) {
  const { expected, value } = record(input, ['expected', 'value']);
  if (checkedKind(expected) !== capture.kind) throw Error('ChartKind3DExpectedMismatch');
  return Object.freeze({ expected, value: checkedKind(value) });
}

export function createHwpxChartKind3DApi(options) {
  const api = createHwpxChartStructuralEditApi(options, {
    prefix: 'hwpx_edit_chart_kind_3d_',
    feature: 'Kind3D',
    captureArity: 2,
    target(input) {
      const { section, wrapper } = checkedChartSeriesStructureTarget(input);
      return [section, wrapper];
    },
    checkedCapture: checkedChartKind3DCapture,
    checkedChange: checkedChartKind3DChange,
    stale: 'StaleChartKind3DCapture',
    supportsNoop: true,
  });
  return {
    chartKind3DVersion: api.version,
    captureChartKind3D: api.capture,
    applyChartKind3D: api.apply,
    releaseChartKind3D: api.release,
  };
}
