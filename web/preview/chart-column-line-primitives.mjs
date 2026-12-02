import { chartBarLayout } from './chart-bar-layout.mjs';
import { chartCartesianData } from './chart-cartesian-data.mjs';
import { chartLinePrimitives } from './chart-line-primitives.mjs';
import { createChartValueScale } from './chart-value-scale.mjs';

const unavailable = (reason = 'UnsupportedComboChartPaint') => ({ state: 'unavailable', reason });

/** Shared normalized plot for an explicitly observed between-category column/line pair. */
export function chartColumnLinePrimitives(display) {
  if (display.combo_between_category_axes !== true || display.plots.length !== 2)
    return unavailable();
  const [bar, line] = display.plots;
  const [barSettings, lineSettings] = display.plot_settings;
  if (
    bar.kind !== 'barChart' ||
    line.kind !== 'lineChart' ||
    bar.area_node !== line.area_node ||
    barSettings.direction?.value !== 'col' ||
    barSettings.grouping?.value !== 'clustered' ||
    lineSettings.grouping?.value !== 'standard'
  )
    return unavailable();

  const columns = chartCartesianData(display, bar.node);
  if (columns.state !== 'ready') return columns;
  const trend = chartCartesianData(display, line.node);
  if (trend.state !== 'ready') return trend;
  const { categoryAxis, valueAxis } = columns;
  if (
    categoryAxis.node !== trend.categoryAxis.node ||
    valueAxis.node !== trend.valueAxis.node ||
    categoryAxis.area_node !== bar.area_node ||
    valueAxis.area_node !== bar.area_node ||
    categoryAxis.cross_axis?.value !== valueAxis.id?.value ||
    valueAxis.cross_axis?.value !== categoryAxis.id?.value ||
    categoryAxis.position?.value !== 'b' ||
    valueAxis.position?.value !== 'l' ||
    columns.axesHidden.category ||
    columns.axesHidden.value ||
    valueAxis.scaling?.log_base != null ||
    valueAxis.scaling?.orientation?.value === 'maxMin'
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

  const domain = [];
  for (const series of [...columns.series, ...trend.series]) {
    if (series.points.length !== columns.indices.length)
      return unavailable('UnsupportedComboChartValues');
    for (const { value } of series.points) {
      if (value?.number?.kind !== 'finite' || !Number.isFinite(value.number.value))
        return unavailable('UnsupportedComboChartValues');
      domain.push(value.number.value);
    }
  }
  const scale = createChartValueScale(domain, valueAxis.scaling);
  if (scale.state !== 'ready') return scale;
  if (
    scale.minimum > 0 ||
    scale.maximum < 0 ||
    domain.some((value) => value < scale.minimum || value > scale.maximum)
  )
    return unavailable('UnsupportedComboChartRange');

  const categoryCenters = new Map(
    columns.indices.map((index, slot) => {
      const center = (slot + 0.5) / columns.indices.length;
      return [index, columns.categoryReversed ? 1 - center : center];
    }),
  );
  const bars = chartBarLayout(display, bar.node, { data: columns, scale, categoryCenters });
  if (bars.state !== 'ready') return bars;
  const lines = chartLinePrimitives(display, line.node, { data: trend, scale, categoryCenters });
  if (lines.state !== 'ready') return lines;
  return {
    ...bars,
    ...(scale.minimum < 0 ? { category_axis_fraction: scale.project(0) } : {}),
    lines: lines.lines,
    legend: [...bars.legend, ...lines.legend],
    warnings: [...new Set([...bars.warnings, ...lines.warnings])],
  };
}
