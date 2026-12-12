import { chartPreviewPrimitives } from './chart-preview-primitives.mjs';
import { validChartPie3D } from './chart-pie-3d-paint.mjs';

const warnings = new Set([
  'PreviewPieFit',
  'SourceStylesNotApplied',
  'SourcePieDataLabelsNotApplied',
  'PreviewDefaultPieAngle',
  'PreviewDefaultPieExplosion',
  'PreviewPie3DEllipse',
  'PreviewPie3DThickness',
  'PreviewPie3DWallOrder',
]);

function qualifiedPie3D(display) {
  if (
    display?.plots?.length !== 1 ||
    display.plots[0]?.kind !== 'pie3DChart' ||
    display.view_3d?.depth_percent?.value !== 100
  )
    return null;
  const expected = chartPreviewPrimitives(display);
  const geometry = expected.pie_3d;
  if (
    expected.state !== 'ready' ||
    expected.warnings.some((warning) => !warnings.has(warning)) ||
    !validChartPie3D(geometry) ||
    geometry.pie.non_displayed_series_nodes?.length !== 0 ||
    geometry.pie.slices.at(-1).end_fraction !== 1 ||
    !geometry.pie.slices.every(
      (slice, index) =>
        slice.start_fraction === (geometry.pie.slices[index - 1]?.end_fraction ?? 0) &&
        slice.end_fraction > slice.start_fraction === slice.value > 0,
    )
  )
    return null;
  return expected;
}

export function supportedPrintPie3DResource(display) {
  return qualifiedPie3D(display) !== null;
}

export function supportedPrintPie3D(primitives, display) {
  const expected = qualifiedPie3D(display);
  // Rebuild the top slices and front wall intervals from the same settled source.
  return expected !== null && JSON.stringify(primitives) === JSON.stringify(expected);
}
