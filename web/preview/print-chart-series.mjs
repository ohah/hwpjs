import { isChartValueZero } from './chart-series-data.mjs';
import { chartCartesianData } from './chart-cartesian-data.mjs';
import { chartSeriesInput } from './chart-plot-input.mjs';

// Source IDs survive deletion and need not be consecutive. The painter
// follows document order, which must agree with the explicit plot order.
export function orderedSeries(plot, settings) {
  if (plot.series_nodes.length === 1) return true;
  if (settings?.length !== plot.series_nodes.length) return false;
  const ids = new Set();
  for (const [ordinal, row] of settings.entries()) {
    const id = row.index?.value;
    if (
      !Number.isSafeInteger(id) ||
      id < 0 ||
      ids.has(id) ||
      row.plot_node !== plot.node ||
      row.series_node !== plot.series_nodes[ordinal] ||
      row.order?.value !== ordinal
    )
      return false;
    ids.add(id);
  }
  return true;
}

export function completeBarGrid(display, count, bars) {
  const [plot] = display.plots;
  if (bars.length !== plot.series_nodes.length * count) return false;
  if (bars.some((bar) => bar.value === 0 && !isChartValueZero(display, bar.ordinal))) return false;
  return completeSeriesGrid(
    display,
    plot.series_nodes.map((series_node, i) => ({
      series_node,
      points: bars.slice(i * count, (i + 1) * count),
    })),
  );
}

// A merged label or a generated zero must not stand in for a source cell.
// Compare point ordinals as well as indices, which repeat in every series.
export function completeSeriesGrid(display, rows) {
  const [plot] = display.plots;
  if (!rows?.length || !orderedSeries(plot, display.series_settings)) return false;
  const bar = plot.kind === 'barChart' || plot.kind === 'bar3DChart';
  const cartesian = plot.kind === 'areaChart' || bar;
  const data = cartesian
    ? chartCartesianData(display, plot.node)
    : chartSeriesInput(display, plot.node);
  if (data.state !== 'ready' || data.series.length !== rows.length) return false;
  if (cartesian) {
    const { categoryAxis, valueAxis } = data;
    if (
      (categoryAxis.cross_axis && categoryAxis.cross_axis.value !== valueAxis.id?.value) ||
      (valueAxis.cross_axis && valueAxis.cross_axis.value !== categoryAxis.id?.value)
    )
      return false;
  }
  const first = data.series[0].points;
  return data.series.every(({ node, points }, r) => {
    const row = rows[r];
    return (
      row.series_node === node &&
      points.length === first.length &&
      row.points.length === points.length &&
      points.every(({ index, value, category }, c) => {
        const point = row.points[c];
        return (
          (!bar || point.series_node === node) &&
          index === first[c].index &&
          category?.value === first[c].category?.value &&
          point.index === index &&
          value?.ordinal === point.ordinal &&
          display.bindings[point.ordinal]?.point === point.ordinal &&
          value?.number?.value === point.value
        );
      })
    );
  });
}
