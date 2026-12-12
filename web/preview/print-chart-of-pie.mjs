import { validChartOfPie } from './chart-of-pie-paint.mjs';
import { chartPreviewPrimitives } from './chart-preview-primitives.mjs';

const warnings = new Set([
  'PreviewAutoSplitLastTwo',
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
    settings.of_pie_type?.value !== 'bar' ||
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
    !geometry.membership.primary.some((point) => point.value > 0) ||
    !geometry.bars.some((bar) => bar.rectangle.height > 0)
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
