import { chartPreviewPrimitives } from './chart-preview-primitives.mjs';
import { validChartFamily } from './chart-family-paint.mjs';

export const isLinear3DPrintKind = (kind) => kind === 'area3DChart' || kind === 'line3DChart';

const warnings = new Set([
  'SourceStylesNotApplied',
  'PreviewFamilyGeometryApproximation',
  'PreviewAreaLinearBands',
  'PreviewStraightLines',
  'SourceMarkersNotApplied',
  'PreviewRightAngleShear',
  'PreviewNormalized3DDepth',
  'Preview3DAxesOmitted',
  'Preview3DSeriesPlanes',
  'PreviewAlgebraicStacks',
  'PreviewAbsolutePercentTotal',
  'PreviewDefaultBlankPolicy',
  'PreviewGapBlanks',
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

function qualifiedLinear3D(display) {
  const plot = display?.plots?.length === 1 ? display.plots[0] : null;
  if (
    !isLinear3DPrintKind(plot?.kind) ||
    display.view_3d?.right_angle_axes?.value !== true ||
    display.plot_settings?.[0]?.spatial?.shape !== null ||
    display.series_settings?.some(({ marker }) => marker && marker.symbol?.value !== 'none')
  )
    return null;
  const expected = chartPreviewPrimitives(display);
  const g = expected.family_geometry;
  if (
    expected.state !== 'ready' ||
    expected.warnings.some((warning) => !warnings.has(warning)) ||
    g?.kind !== plot.kind ||
    !validChartFamily(g)
  )
    return null;
  const hasInk =
    plot.kind === 'line3DChart'
      ? g.strokes.some(({ points: [a, b] }) => a.x !== b.x || a.y !== b.y)
      : g.polygons.some(hasArea);
  return hasInk ? expected : null;
}

export function supportedPrintLinear3DResource(display) {
  return qualifiedLinear3D(display) !== null;
}

export function supportedPrintLinear3D(primitives, display) {
  const expected = qualifiedLinear3D(display);
  // Reproject the settled source's camera, ordered series planes and data.
  return expected !== null && JSON.stringify(primitives) === JSON.stringify(expected);
}
