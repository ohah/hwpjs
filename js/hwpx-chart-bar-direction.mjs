import { ownObjectGeometryRecord as record } from './object-geometry-edit.mjs';
import { checkedChartSeriesStructureTarget } from './hwpx-chart-series-structure.mjs';
import {
  checkedChartStructureLeaseKey,
  createHwpxChartStructuralEditApi,
} from './hwpx-chart-structural-edit-api.mjs';

function checkedDirection(value) {
  if (value !== 'col' && value !== 'bar') throw Error('InvalidChartBarDirectionWire');
  return value;
}
export function checkedChartBarDirectionCapture(input) {
  const { schemaVersion, leaseKey, direction, grouping, plotKind } = record(input, [
    'schemaVersion',
    'leaseKey',
    'direction',
    'plotKind',
    'grouping',
  ]);
  if (
    (schemaVersion !== 1 && schemaVersion !== 2) ||
    (!(schemaVersion === 2 && grouping === 'standard') &&
      !['clustered', 'stacked', 'percentStacked'].includes(grouping)) ||
    (plotKind !== 'barChart' && plotKind !== 'bar3DChart')
  )
    throw Error('InvalidChartBarDirectionWire');
  return Object.freeze({
    schemaVersion,
    leaseKey: checkedChartStructureLeaseKey(leaseKey),
    direction: checkedDirection(direction),
    plotKind,
    grouping,
  });
}

export function checkedChartBarDirectionChange(input, capture) {
  const { expected, value } = record(input, ['expected', 'value']);
  if (checkedDirection(expected) !== capture.direction)
    throw Error('ChartBarDirectionExpectedMismatch');
  return Object.freeze({ expected, value: checkedDirection(value) });
}

export function createHwpxChartBarDirectionApi(options) {
  const api = createHwpxChartStructuralEditApi(options, {
    prefix: 'hwpx_edit_chart_bar_direction_',
    feature: 'BarDirection',
    captureArity: 2,
    optionalCaptureV2: true,
    target(input) {
      const { section, wrapper } = checkedChartSeriesStructureTarget(input);
      return [section, wrapper];
    },
    checkedCapture: checkedChartBarDirectionCapture,
    checkedChange: checkedChartBarDirectionChange,
    stale: 'StaleChartBarDirectionCapture',
    supportsNoop: true,
  });
  return {
    chartBarDirectionVersion: api.version,
    captureChartBarDirection: api.capture,
    applyChartBarDirection: api.apply,
    releaseChartBarDirection: api.release,
  };
}
