import { chartCurvePaths, validChartCurvePaths } from './chart-curve-paths.mjs';
import { validChartMarker } from './chart-marker-policy.mjs';
import { createChartValueScale } from './chart-value-scale.mjs';

const paths = new Set(['line', 'lineMarker', 'smooth', 'smoothMarker']);
const styles = new Set(['none', 'marker', ...paths]);
const warnings = new Set([
  'SourceStylesNotApplied',
  'PreviewDefaultMarkerSize',
  'PreviewUniformCatmullRom',
  'PreviewClampedCurveEndpoints',
]);

export function supportedPrintScatterResource(display) {
  const style = display.plot_settings?.[0]?.scatter_style?.value;
  return (
    styles.has(style) &&
    (!paths.has(style) ||
      (Array.isArray(display.series_settings) &&
        display.series_settings.length > 0 &&
        display.series_settings.every((row) => row && row.stroke?.no_fill_node == null))) &&
    display.axes?.length === 2 &&
    ['b', 'l'].every((position) =>
      display.axes.some(
        (axis) =>
          axis.kind === 'valAx' &&
          axis.position?.value === position &&
          axis.scaling?.orientation?.value === 'minMax' &&
          axis.scaling.minimum === null &&
          axis.scaling.maximum === null &&
          axis.scaling.log_base === null,
      ),
    )
  );
}

function sameTicks(actual, scale) {
  const expected = scale.ticks();
  return (
    Array.isArray(actual) &&
    expected?.length === actual.length &&
    expected.every(
      (tick, index) =>
        actual[index]?.value === tick.value && actual[index]?.fraction === tick.fraction,
    )
  );
}

function sameCurves(row) {
  if (!validChartCurvePaths(row.curves)) return false;
  const expected = chartCurvePaths(row.points);
  return (
    expected.state === 'ready' &&
    expected.paths.length === row.curves.length &&
    expected.paths.every(
      (path, i) =>
        path.length === row.curves[i].length &&
        path.every((segment, j) => {
          const actual = row.curves[i][j];
          return (
            actual.from_position === segment.from_position &&
            actual.to_position === segment.to_position &&
            ['start', 'control1', 'control2', 'end'].every(
              (key) => actual[key].x === segment[key].x && actual[key].y === segment[key].y,
            )
          );
        }),
    )
  );
}

export function supportedPrintScatter(primitives) {
  const { style, rows, missing_pairs } = primitives.scatter;
  const smooth = style === 'smooth' || style === 'smoothMarker';
  const connected = paths.has(style);
  const markers = style === 'marker' || style === 'lineMarker' || style === 'smoothMarker';
  if (
    !styles.has(style) ||
    missing_pairs !== 0 ||
    primitives.direction !== 'col' ||
    primitives.grouping !== 'standard' ||
    primitives.blank_policy !== 'gap' ||
    primitives.axes_hidden?.category !== false ||
    primitives.axes_hidden?.value !== false ||
    primitives.categories?.length !== 0 ||
    primitives.warnings?.some((warning) => !warnings.has(warning)) ||
    !Array.isArray(rows) ||
    !rows.length ||
    primitives.legend?.length !== rows.length
  )
    return false;
  const xValues = [],
    yValues = [],
    series = new Set(),
    ordinals = new Set();
  for (const [i, row] of rows.entries()) {
    if (
      !Number.isSafeInteger(row?.series_node) ||
      series.has(row.series_node) ||
      primitives.legend[i]?.series_node !== row.series_node ||
      !Array.isArray(row.points) ||
      row.points.length < (connected ? 2 : 1) ||
      row.smooth !== smooth ||
      !validChartMarker(row.marker) ||
      row.marker.symbol !== (markers ? 'circle' : 'none') ||
      row.marker.radius !== (markers ? 3 : 0) ||
      row.marker.source_size !== false ||
      row.marker.automatic !== false
    )
      return false;
    series.add(row.series_node);
    let spansDistance = false;
    for (const [index, point] of row.points.entries()) {
      if (
        !point ||
        point.index !== index ||
        point.break_before !== (index === 0) ||
        ![point.x_value, point.y_value].every(Number.isFinite) ||
        point.x_ordinal === point.y_ordinal ||
        ![point.x_ordinal, point.y_ordinal].every(
          (ordinal) => Number.isSafeInteger(ordinal) && ordinal >= 0 && !ordinals.has(ordinal),
        )
      )
        return false;
      if (point.x !== row.points[0].x || point.y !== row.points[0].y) spansDistance = true;
      ordinals.add(point.x_ordinal);
      ordinals.add(point.y_ordinal);
      xValues.push(point.x_value);
      yValues.push(point.y_value);
    }
    // A line-only series of coincident points would leave the plot empty.
    if (connected && !markers && !spansDistance) return false;
  }
  const x = createChartValueScale(xValues),
    y = createChartValueScale(yValues);
  return (
    x.state === 'ready' &&
    y.state === 'ready' &&
    y.minimum === primitives.minimum &&
    y.maximum === primitives.maximum &&
    sameTicks(primitives.category_ticks, x) &&
    sameTicks(primitives.value_ticks, y) &&
    rows.every(
      (row) =>
        (smooth ? sameCurves(row) : row.curves === null) &&
        row.points.every(
          (point) =>
            point.x === x.project(point.x_value) && point.y === 1 - y.project(point.y_value),
        ),
    )
  );
}
