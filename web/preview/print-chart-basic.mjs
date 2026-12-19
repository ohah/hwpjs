import { supportedPrintHwpxClusteredColumn } from './print-chart-clustered-column.mjs';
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
  if (!display.print_title_source) return false;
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
  if (plot.kind === 'lineChart') return supportedPrintLine(geometry, isHwp5);
  if (!isHwp5 && expected.grouping === 'clustered' && expected.spacing?.overlap_defaulted)
    return supportedPrintHwpxClusteredColumn(expected);
  return supportedPrintBars(geometry);
}

const linePrintWarnings = new Set([
  'PreviewStraightLines',
  'SourceMarkersNotApplied',
  'SourceStylesNotApplied',
]);

function supportedPrintLine(primitives, isHwp5) {
  if (
    primitives.direction !== 'col' ||
    (primitives.grouping !== 'standard' && (isHwp5 || primitives.grouping !== 'stacked')) ||
    primitives.blank_policy !== 'gap' ||
    primitives.value_reversed !== false ||
    primitives.category_reversed !== false ||
    !Array.isArray(primitives.lines) ||
    primitives.lines.length !== 1 ||
    primitives.warnings?.some(
      (warning) =>
        !linePrintWarnings.has(warning) && (isHwp5 || warning !== 'PreviewAlgebraicStacks'),
    )
  )
    return false;
  const [line] = primitives.lines;
  const path = line.paths?.[0];
  return (
    line.marker?.symbol === 'none' &&
    line.paths?.length === 1 &&
    Array.isArray(path) &&
    path.length >= 2 &&
    Array.isArray(primitives.categories) &&
    path.length === primitives.categories.length &&
    path.every(
      (point, index) =>
        point.index === primitives.categories[index]?.index &&
        Number.isFinite(point.value) &&
        point.start_value === 0 &&
        point.end_value === point.value &&
        point.y >= 0 &&
        point.y <= 1 &&
        point.x > (path[index - 1]?.x ?? 0) &&
        point.x < 1,
    )
  );
}
