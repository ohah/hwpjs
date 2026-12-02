import { parseChartDecimal } from './chart-create-decimal.mjs';
import { ownObjectGeometryRecord as record } from './object-geometry-edit.mjs';
import {
  checkedChartSeriesList as list,
  checkedChartSeriesText as text,
} from './hwpx-chart-series-structure.mjs';
import {
  checkedChartStructureLeaseKey,
  createHwpxChartStructuralEditApi,
} from './hwpx-chart-structural-edit-api.mjs';

const invalid = () => {
  throw Error('InvalidChartXYPointWire');
};
function uint(value) {
  if (!Number.isInteger(value) || value < 0 || value > 0xffffffff || Object.is(value, -0))
    invalid();
  return value;
}

export function checkedChartXYPointTarget(input) {
  const { section, wrapper, seriesIdx } = record(input, ['section', 'wrapper', 'seriesIdx']);
  return Object.freeze({
    section: uint(section),
    wrapper: uint(wrapper),
    seriesIdx: uint(seriesIdx),
  });
}

function number(value, nonnegative = false) {
  if (
    typeof value !== 'string' ||
    value.length > 128 ||
    !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/u.test(value) ||
    /\s/u.test(value) ||
    !Number.isFinite(Number(value)) ||
    (nonnegative && parseChartDecimal(value).negative)
  )
    invalid();
  return value;
}

function point(input, bubble) {
  const raw = record(input, bubble ? ['x', 'y', 'size'] : ['x', 'y']);
  return Object.freeze({
    x: number(raw.x),
    y: number(raw.y),
    ...(bubble && { size: number(raw.size, true) }),
  });
}

export function checkedChartXYPointCapture(input) {
  const { schemaVersion, leaseKey, plotKind, scatterStyle, series, points, canAdd, canRemove } =
    record(input, [
      'schemaVersion',
      'leaseKey',
      'plotKind',
      'scatterStyle',
      'series',
      'points',
      'canAdd',
      'canRemove',
    ]);
  const bubble = plotKind === 'bubbleChart';
  if (
    schemaVersion !== 1 ||
    (bubble
      ? scatterStyle !== null
      : plotKind !== 'scatterChart' ||
        !['none', 'marker', 'line', 'lineMarker', 'smooth', 'smoothMarker'].includes(
          scatterStyle,
        )) ||
    typeof canAdd !== 'boolean' ||
    typeof canRemove !== 'boolean'
  )
    invalid();
  const { idx, name } = record(series, ['idx', 'name']);
  const observed = list(points, 4096, (entry) => point(entry, bubble));
  if ((canRemove && observed.length < 2) || (canAdd && observed.length === 4096)) invalid();
  return Object.freeze({
    schemaVersion: 1,
    leaseKey: checkedChartStructureLeaseKey(leaseKey),
    plotKind,
    scatterStyle,
    series: Object.freeze({ idx: uint(idx), name: text(name) }),
    points: observed,
    canAdd,
    canRemove,
  });
}

export function checkedChartXYPointChange(input, capture) {
  const change = record(input, ['add', 'remove'], []);
  if (Object.keys(change).length !== 1) invalid();
  const bubble = capture.plotKind === 'bubbleChart';
  if (Object.hasOwn(change, 'add')) {
    if (!capture.canAdd) invalid();
    return Object.freeze({ add: point(change.add, bubble) });
  }
  const { ordinal, expected } = record(change.remove, ['ordinal', 'expected']);
  if (!capture.canRemove || uint(ordinal) >= capture.points.length) invalid();
  const previous = capture.points[ordinal];
  const wanted = point(expected, bubble);
  if (wanted.x !== previous.x || wanted.y !== previous.y || wanted.size !== previous.size)
    throw Error('StaleChartXYPoint');
  return Object.freeze({ remove: Object.freeze({ ordinal, expected: wanted }) });
}

export function createHwpxChartXYPointApi(options) {
  const api = createHwpxChartStructuralEditApi(options, {
    prefix: 'hwpx_edit_chart_xy_point_',
    feature: 'XYPoint',
    captureArity: 3,
    target(input) {
      const { section, wrapper, seriesIdx } = checkedChartXYPointTarget(input);
      return [section, wrapper, seriesIdx];
    },
    checkedCapture(input, address) {
      const capture = checkedChartXYPointCapture(input);
      if (capture.series.idx !== address[2]) invalid();
      return capture;
    },
    checkedChange: checkedChartXYPointChange,
    stale: 'StaleChartXYPointCapture',
  });
  return {
    chartXYPointVersion: api.version,
    captureChartXYPoint: api.capture,
    applyChartXYPoint: api.apply,
    releaseChartXYPoint: api.release,
  };
}
