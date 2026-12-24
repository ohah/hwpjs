import { chartBarLayout } from './chart-bar-layout.mjs';
import { chartBarSegments } from './chart-bar-segments.mjs';
import { chartCartesianData } from './chart-cartesian-data.mjs';
import { chartLinePrimitives } from './chart-line-primitives.mjs';
import { createChartValueScale } from './chart-value-scale.mjs';

const unavailable = (reason = 'UnsupportedComboChartPaint') => ({ state: 'unavailable', reason });

/** Every value that is there is a finite number. A blank leaves a gap. */
function comboDomain(data) {
  const domain = [];
  for (const { value } of data.series.flatMap((series) => series.points)) {
    if (!value) continue;
    if (value.number?.kind !== 'finite' || !Number.isFinite(value.number.value)) return null;
    domain.push(value.number.value);
  }
  return domain.length ? domain : null;
}

/** Shared normalized plot for an explicitly observed between-category column/line pair. */
export function chartColumnLinePrimitives(display) {
  const distinct = display.combo_distinct_value_axes === true;
  if ((!distinct && display.combo_between_category_axes !== true) || display.plots.length !== 2)
    return unavailable();
  const [bar, line] = display.plots;
  const [barSettings, lineSettings] = display.plot_settings;
  if (
    bar.kind !== 'barChart' ||
    line.kind !== 'lineChart' ||
    bar.area_node !== line.area_node ||
    barSettings.direction?.value !== 'col' ||
    // Shares of a whole and plain values have no axis in common.
    !['clustered', 'stacked', ...(distinct ? ['percentStacked'] : [])].includes(
      barSettings.grouping?.value,
    ) ||
    lineSettings.grouping?.value !== 'standard'
  )
    return unavailable();

  const columns = chartCartesianData(display, bar.node);
  if (columns.state !== 'ready') return columns;
  const trend = chartCartesianData(display, line.node);
  if (trend.state !== 'ready') return trend;
  const { categoryAxis, valueAxis } = columns;
  const rightAxis = trend.valueAxis;
  // A second value axis can bring a category axis of its own, which is hidden.
  const ownCategory = trend.categoryAxis;
  const sameCategories =
    categoryAxis.node === ownCategory.node ||
    (distinct &&
      ownCategory.deleted?.value === true &&
      ownCategory.scaling?.orientation?.value === categoryAxis.scaling?.orientation?.value);
  if (
    !sameCategories ||
    (distinct ? valueAxis.node === rightAxis.node : valueAxis.node !== rightAxis.node) ||
    categoryAxis.area_node !== bar.area_node ||
    valueAxis.area_node !== bar.area_node ||
    categoryAxis.cross_axis?.value !== valueAxis.id?.value ||
    valueAxis.cross_axis?.value !== categoryAxis.id?.value ||
    categoryAxis.position?.value !== 'b' ||
    valueAxis.position?.value !== 'l' ||
    columns.axesHidden.category ||
    columns.axesHidden.value ||
    valueAxis.scaling?.log_base != null ||
    valueAxis.scaling?.orientation?.value === 'maxMin' ||
    (distinct &&
      (rightAxis.area_node !== bar.area_node ||
        rightAxis.cross_axis?.value !== ownCategory.id?.value ||
        rightAxis.position?.value !== 'r' ||
        trend.axesHidden.value ||
        rightAxis.scaling?.log_base != null ||
        rightAxis.scaling?.orientation?.value === 'maxMin'))
  )
    return unavailable('UnsupportedComboChartAxes');

  if (
    columns.indices.length < 2 ||
    columns.indices.length !== trend.indices.length ||
    columns.categories.some(
      ({ index, text }, i) =>
        text === null || index !== trend.categories[i].index || text !== trend.categories[i].text,
    )
  )
    return unavailable('UnsupportedComboChartCategories');

  const barDomain = comboDomain(columns);
  const lineDomain = comboDomain(trend);
  if (!barDomain || !lineDomain) return unavailable('UnsupportedComboChartValues');
  const segments = chartBarSegments(columns.series, barSettings.grouping.value);
  if (segments.state !== 'ready') return segments;
  const leftDomain = distinct ? segments.domain : [...segments.domain, ...lineDomain];
  const scale = createChartValueScale(leftDomain, valueAxis.scaling);
  if (scale.state !== 'ready') return scale;

  const lineScale = distinct ? createChartValueScale(lineDomain, rightAxis.scaling) : scale;
  if (lineScale.state !== 'ready') return lineScale;

  const categoryCenters = new Map(
    columns.indices.map((index, slot) => {
      const center = (slot + 0.5) / columns.indices.length;
      return [index, columns.categoryReversed ? 1 - center : center];
    }),
  );
  // Bar layout intersects the zero-to-value rectangle with the explicit value range.
  const bars = chartBarLayout(display, bar.node, { data: columns, scale, categoryCenters });
  if (bars.state !== 'ready') return bars;
  // Keep the actual line projections so the painter intersects each segment at the plot edge.
  const lines = chartLinePrimitives(display, line.node, {
    data: trend,
    scale: lineScale,
    categoryCenters,
  });
  if (lines.state !== 'ready') return lines;
  return {
    ...bars,
    ...(scale.minimum < 0
      ? { category_axis_fraction: scale.maximum <= 0 ? 1 : scale.project(0) }
      : {}),
    ...(distinct
      ? {
          right_value_axis: {
            ticks: lines.value_ticks,
            major_tick_mark: rightAxis.major_tick_mark,
          },
        }
      : {}),
    lines: lines.lines,
    legend: [...bars.legend, ...lines.legend],
    warnings: [...new Set([...bars.warnings, ...lines.warnings])],
  };
}
