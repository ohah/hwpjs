import { isChartValueZero } from './chart-series-data.mjs';
import { validChartOfPie } from './chart-of-pie-paint.mjs';
import { chartPreviewPrimitives } from './chart-preview-primitives.mjs';

const warnings = new Set([
  'PreviewAutoSplitLastTwo',
  'PreviewEmptyOfPieSecondary',
  'PreviewDefaultSecondPieSize',
  'PreviewOfPieFit',
  'PreviewCombinedCategory',
  'SourceStylesNotApplied',
  'SourcePieDataLabelsNotApplied',
  'SourceChartConnectorsNotApplied',
  'SourceChartGapNotApplied',
]);

function qualifiedOfPie(display) {
  const settings = display?.plot_settings?.[0];
  if (
    display?.plots?.length !== 1 ||
    display.plots[0].kind !== 'ofPieChart' ||
    settings?.family_unparsed_children !== false ||
    !['bar', 'pie'].includes(settings.of_pie_type?.value) ||
    settings.split_type?.value !== 'auto' ||
    settings.gap_width !== null
  )
    return null;

  const expected = chartPreviewPrimitives(display);
  const geometry = expected.of_pie;
  if (
    expected.state !== 'ready' ||
    expected.warnings.some((warning) => !warnings.has(warning)) ||
    !validChartOfPie(geometry) ||
    geometry.plot_type !== settings.of_pie_type.value
  )
    return null;

  const { primary, secondary, combined } = geometry.membership;
  const validValue = (point) => point.value > 0 || isChartValueZero(display, point.value_ordinal);
  if (!primary.every(validValue) || !secondary.every(validValue)) return null;

  // An empty secondary panel is meaningful only when all of its source
  // points are zeros and the primary chart still has a visible sector.
  const empty = secondary.length > 0 && secondary.every((point) => point.value === 0);
  const visible = (slice) => slice.end_angle > slice.start_angle;
  const secondaryVisible =
    geometry.plot_type === 'pie'
      ? geometry.groups[1].slices.some(visible)
      : geometry.bars.some((bar) => bar.rectangle.height > 0);
  if (
    !geometry.groups[0].slices.some(visible) ||
    expected.warnings.includes('PreviewEmptyOfPieSecondary') !== empty ||
    (combined.global_fraction === 0) !== empty ||
    secondaryVisible === empty
  )
    return null;
  return expected;
}

export function supportedPrintOfPieResource(display) {
  return qualifiedOfPie(display) !== null;
}

export function supportedPrintOfPie(primitives, display) {
  const expected = qualifiedOfPie(display);
  return expected !== null && JSON.stringify(primitives) === JSON.stringify(expected);
}
