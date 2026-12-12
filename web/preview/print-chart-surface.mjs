import { chartPreviewPrimitives } from './chart-preview-primitives.mjs';
import { validChartFamily } from './chart-family-paint.mjs';

export const isSurfacePrintKind = (kind) => kind === 'surfaceChart' || kind === 'surface3DChart';

const warnings = new Set([
  'SourceStylesNotApplied',
  'PreviewFamilyGeometryApproximation',
  'PreviewSurfaceCellBands',
  'PreviewSurfaceContours',
  'PreviewSurfaceHolesOmitted',
  'PreviewSurfaceWireframeApproximation',
  'PreviewRightAngleShear',
  'PreviewNormalized3DDepth',
  'Preview3DSeriesPlanes',
  'SourceSurfaceAxesAndLabelsNotApplied',
]);

function hasArea({ points }) {
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    area += a.x * b.y - a.y * b.x;
  }
  return area !== 0;
}

function qualifiedSurface(display) {
  const plot = display?.plots?.length === 1 ? display.plots[0] : null;
  if (!isSurfacePrintKind(plot?.kind)) return null;
  const expected = chartPreviewPrimitives(display);
  const geometry = expected.family_geometry;
  if (
    expected.state !== 'ready' ||
    expected.warnings.some((warning) => !warnings.has(warning)) ||
    geometry?.kind !== plot.kind ||
    !validChartFamily(geometry)
  )
    return null;
  const hasInk = expected.wireframe
    ? geometry.strokes.some(({ points: [a, b] }) => a.x !== b.x || a.y !== b.y)
    : geometry.polygons.some(hasArea);
  return hasInk ? expected : null;
}

export function supportedPrintSurfaceResource(display) {
  return qualifiedSurface(display) !== null;
}

export function supportedPrintSurface(primitives, display) {
  const expected = qualifiedSurface(display);
  // Verify both the physical source samples and the resulting ordered paint geometry.
  return expected !== null && JSON.stringify(primitives) === JSON.stringify(expected);
}
