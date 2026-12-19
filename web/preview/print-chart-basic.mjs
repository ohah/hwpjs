import { supportedPrintHwpxClusteredColumn } from './print-chart-clustered-column.mjs';
import { chartFamilyCellBudget } from './chart-family-geometry.mjs';
import { chartCartesianData } from './chart-cartesian-data.mjs';
import { supportedPrintBars } from './print-chart-bars.mjs';
import { validChartPie } from './chart-pie-paint.mjs';
import { chartPreviewPrimitives } from './chart-preview-primitives.mjs';
import { matchesPrintChartTitle } from './print-chart-title.mjs';

const piePrintWarnings = new Set([
  'PreviewPieFit',
  'SourceStylesNotApplied',
  'SourcePieDataLabelsNotApplied',
  'PreviewDefaultPieExplosion',
]);

// Rebuild from the settled resource. A layer alone cannot establish the
// title owner, omitted series, numeric values or the category grid.
export function supportedPrintBasicChart(primitives, display, isHwp5) {
  if (display?.plots?.length !== 1) return false;
  const [plot] = display.plots;
  if (!['pieChart', 'barChart', 'lineChart'].includes(plot?.kind)) return false;
  if (!display.print_title_source || !orderedSeries(plot, display.series_settings)) return false;
  const expected = chartPreviewPrimitives(display);
  if (
    expected.state !== 'ready' ||
    expected.empty_circular ||
    display.print_title_source.owner_node !== (expected.title?.owner_node ?? null) ||
    !matchesPrintChartTitle(display, expected) ||
    JSON.stringify(primitives) !== JSON.stringify(expected)
  )
    return false;

  // At this point the title is absent or one complete source run. Its
  // measured width is checked separately by chartPreviewTextLayout.
  const warnings = expected.warnings.filter((w) => w !== 'PreviewPlainChartTitle');
  const { pie } = expected;
  if (pie) {
    return (
      validChartPie(pie) &&
      pie.non_displayed_series_nodes?.length === 0 &&
      pie.explosion === 0 &&
      !warnings?.some((warning) => !piePrintWarnings.has(warning)) &&
      pie.slices.at(-1).end_fraction === 1 &&
      pie.slices.every(
        (slice, index) =>
          slice.explosion === 0 &&
          Number.isFinite(slice.value) &&
          slice.value >= 0 &&
          slice.start_fraction === (pie.slices[index - 1]?.end_fraction ?? 0) &&
          slice.end_fraction > slice.start_fraction === slice.value > 0,
      )
    );
  }
  if (expected.axes_hidden?.category !== false || expected.axes_hidden?.value !== false)
    return false;
  const geometry = { ...expected, warnings };
  if (plot.kind === 'lineChart') return supportedPrintLine(geometry, display, isHwp5);
  if (!isHwp5 && expected.grouping === 'clustered' && expected.spacing?.overlap_defaulted)
    return supportedPrintHwpxClusteredColumn(expected);
  return supportedPrintBars(geometry);
}

// Source IDs survive deletion and need not be consecutive. The painter
// follows document order, which must agree with the explicit plot order.
function orderedSeries(plot, settings) {
  if (plot.series_nodes.length === 1) return true;
  if (settings.length !== plot.series_nodes.length) return false;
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

const linePrintWarnings = new Set([
  'PreviewStraightLines',
  'SourceMarkersNotApplied',
  'SourceStylesNotApplied',
]);

// The layer was reconstructed above from the current source, including
// algebraic stacks and absolute-total percentages. Demand a complete set
// of authored points for each stroke, with no blank-derived replacements.
function supportedPrintLine(primitives, display, isHwp5) {
  const { lines, categories, legend, grouping, warnings } = primitives;
  const [plot] = display.plots;
  const stacked = grouping === 'stacked' || grouping === 'percentStacked';
  if (
    primitives.direction !== 'col' ||
    (grouping !== 'standard' && (isHwp5 || !stacked)) ||
    primitives.blank_policy !== 'gap' ||
    primitives.value_reversed !== false ||
    primitives.category_reversed !== false ||
    !lines?.length ||
    lines.length !== plot.series_nodes.length ||
    new Set(plot.series_nodes).size !== lines.length ||
    legend.length !== lines.length ||
    categories.length < 2 ||
    lines.length * categories.length > chartFamilyCellBudget ||
    categories.some((category) => category.ambiguous) ||
    warnings.some(
      (warning) =>
        !linePrintWarnings.has(warning) &&
        !(stacked && warning === 'PreviewAlgebraicStacks') &&
        !(grouping === 'percentStacked' && warning === 'PreviewAbsolutePercentTotal'),
    )
  )
    return false;
  // Preview merges category labels across series. A label on a peer must
  // not hide a missing source category or a line explicitly set to noFill.
  const data = chartCartesianData(display, plot.node);
  if (data.state !== 'ready') return false;
  const { categoryAxis, valueAxis } = data;
  if (
    (categoryAxis.cross_axis && categoryAxis.cross_axis.value !== valueAxis.id?.value) ||
    (valueAxis.cross_axis && valueAxis.cross_axis.value !== categoryAxis.id?.value) ||
    display.series_settings.some((row) => row.stroke?.no_fill_node != null)
  )
    return false;
  const labeled = categories.some((row) => row.text !== null);
  return lines.every((line, ordinal) => {
    const node = plot.series_nodes[ordinal];
    const [path] = line.paths;
    const row = data.series[ordinal];
    return (
      Number.isSafeInteger(node) &&
      node === row.node &&
      row.points.length === categories.length &&
      node === line.series_node &&
      node === legend[ordinal].series_node &&
      line.marker?.symbol === 'none' &&
      line.paths.length === 1 &&
      path.length === categories.length &&
      path.every((point, index) => {
        const binding = display.bindings[point.ordinal];
        const previous = lines[ordinal - 1]?.paths[0][index];
        return (
          !point.generated &&
          row.points[index].value?.ordinal === point.ordinal &&
          (!labeled || row.points[index].category?.value === categories[index].text) &&
          binding?.role === 'value' &&
          binding.point === point.ordinal &&
          binding.series_node === node &&
          binding.plot_node === plot.node &&
          point.index === categories[index].index &&
          Number.isFinite(point.value) &&
          point.start_value === (stacked && previous ? previous.end_value : 0) &&
          (stacked || point.end_value === point.value) &&
          point.y >= 0 &&
          point.y <= 1 &&
          point.x === (index + 0.5) / categories.length
        );
      })
    );
  });
}
