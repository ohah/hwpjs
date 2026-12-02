import {
  checkedChartSeriesList as list,
  checkedChartSeriesText as text,
} from './hwpx-chart-series-structure.mjs';
import { parseChartDecimal } from './chart-create-decimal.mjs';
import {
  HWP5_CHART_LITERAL_BUBBLE_PROFILE,
  hwp5ChartLiteralScatterStyle,
  isHwp5CoordinateLiteralProfile,
} from './hwp5-chart-literal-profiles.mjs';
import { ownObjectGeometryRecord as record } from './object-geometry-edit.mjs';
import { createHwp5ChartStructureApi } from './hwp5-chart-structure-api.mjs';
import { renderHwp5ChartPointStructurePreview } from '../web/preview/hwp5-chart-create-preview.mjs';

const captureFields = ['profile', 'series'];
const invalid = () => {
  throw Error('InvalidHwp5ChartPointWire');
};

function uint(value) {
  if (!Number.isInteger(value) || value < 0 || value > 0xffffffff || Object.is(value, -0))
    invalid();
  return value;
}

function coordinate(value, nonnegative = false) {
  const parsed = parseChartDecimal(value);
  if ((nonnegative && parsed.negative) || !Number.isFinite(Number(value))) invalid();
  return value;
}

function point(input, bubble) {
  const raw = record(input, bubble ? ['x', 'y', 'size'] : ['x', 'y']);
  return Object.freeze({
    x: coordinate(raw.x),
    y: coordinate(raw.y),
    ...(bubble && { size: coordinate(raw.size, true) }),
  });
}

export function checkedHwp5ChartPointCapture(input) {
  const { profile, series } = record(input, captureFields);
  if (typeof profile !== 'string' || !isHwp5CoordinateLiteralProfile(profile)) invalid();
  const bubble = profile === HWP5_CHART_LITERAL_BUBBLE_PROFILE;
  const stride = bubble ? 3 : 2;
  const style = hwp5ChartLiteralScatterStyle(profile);
  const minimum = style === 'line' || style === 'smooth' ? 2 : 1;
  const seen = new Set();
  let used = 0;
  const rows = list(series, 64, (entry) => {
    const { seriesNode, name, points, minPoints, maxPoints } = record(entry, [
      'seriesNode',
      'name',
      'points',
      'minPoints',
      'maxPoints',
    ]);
    if (seen.has(uint(seriesNode))) invalid();
    seen.add(seriesNode);
    const checked = list(points, 4096, (value) => point(value, bubble));
    if (
      minPoints !== minimum ||
      checked.length < minimum ||
      uint(maxPoints) < checked.length ||
      maxPoints > 4096
    )
      invalid();
    used += checked.length * stride;
    return Object.freeze({ seriesNode, name: text(name), points: checked, minPoints, maxPoints });
  });
  if (
    used > 16384 ||
    rows.some(({ points, maxPoints }) => used + (maxPoints - points.length) * stride > 16384)
  )
    invalid();
  return Object.freeze({ profile, series: rows });
}

export function checkedHwp5ChartPointChange(input, capture) {
  const { kind } = record(
    input,
    ['kind', 'seriesNode', 'point', 'pointIndex', 'expected'],
    ['kind'],
  );
  const bubble = capture.profile === HWP5_CHART_LITERAL_BUBBLE_PROFILE;
  if (kind === 'append_point') {
    const raw = record(input, ['kind', 'seriesNode', 'point']);
    const node = uint(raw.seriesNode);
    const row = capture.series.find(({ seriesNode }) => seriesNode === node);
    if (!row || row.points.length >= row.maxPoints) invalid();
    return Object.freeze({ kind, seriesNode: row.seriesNode, point: point(raw.point, bubble) });
  }
  if (kind !== 'remove_point') invalid();
  const { seriesNode, pointIndex, expected } = record(input, [
    'kind',
    'seriesNode',
    'pointIndex',
    'expected',
  ]);
  const node = uint(seriesNode);
  const row = capture.series.find((entry) => entry.seriesNode === node);
  const witnessed = row?.points[uint(pointIndex)];
  const lexical = point(expected, bubble);
  if (
    !row ||
    row.points.length <= row.minPoints ||
    !witnessed ||
    witnessed.x !== lexical.x ||
    witnessed.y !== lexical.y ||
    witnessed.size !== lexical.size
  )
    invalid();
  return Object.freeze({ kind, seriesNode, pointIndex, expected: lexical });
}

export function createHwp5ChartPointStructureApi(options) {
  const api = createHwp5ChartStructureApi({
    ...options,
    kind: 'point',
    captureFields,
    validateCapture: checkedHwp5ChartPointCapture,
    validateChange: checkedHwp5ChartPointChange,
    render: renderHwp5ChartPointStructurePreview,
  });
  return {
    hwp5ChartPointStructureVersion: api.version,
    captureHwp5ChartPoints: api.capture,
    isHwp5ChartPointsCurrent: api.current,
    editHwp5ChartPoints: api.edit,
    releaseHwp5ChartPoints: api.release,
  };
}
