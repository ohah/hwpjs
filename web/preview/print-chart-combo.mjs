import { matchesPrintChartTitle } from './print-chart-title.mjs';
import { clipChartLineSegment } from './chart-line-clip.mjs';
import { validChartMarker } from './chart-marker-policy.mjs';
import { chartPreviewPrimitives } from './chart-preview-primitives.mjs';

const warnings = new Set([
  'SourceStylesNotApplied',
  'PreviewStraightLines',
  'SourceMarkersNotApplied',
  'PreviewAutoMarkerSymbol',
  'PreviewMarkerGeometry',
  'PreviewPlainChartTitle',
]);

function qualifiedCombo(display) {
  if (
    display?.plots?.length !== 2 ||
    display.plots[0]?.kind !== 'barChart' ||
    display.plots[1]?.kind !== 'lineChart'
  )
    return null;
  const expected = chartPreviewPrimitives(display);
  if (
    expected.state !== 'ready' ||
    !matchesPrintChartTitle(display, expected) ||
    expected.warnings?.some((warning) => !warnings.has(warning)) ||
    expected.spacing?.gap_width_defaulted !== false ||
    expected.spacing?.overlap_defaulted !== false ||
    expected.axes_hidden?.category !== false ||
    expected.axes_hidden?.value !== false ||
    (expected.right_value_axis !== undefined) !== (display.combo_distinct_value_axes === true) ||
    expected.categories?.length < 2 ||
    !expected.bars?.length ||
    !expected.lines?.length
  )
    return null;
  let hasInk = expected.bars.some(({ rectangle }) => rectangle.width > 0 && rectangle.height > 0);
  for (const line of expected.lines) {
    const path = line.paths?.[0];
    if (
      !validChartMarker(line.marker) ||
      line.paths?.length !== 1 ||
      path?.length !== expected.categories.length ||
      !path.every(
        (point, index) =>
          point.index === expected.categories[index].index &&
          Number.isFinite(point.value) &&
          point.x > 0 &&
          point.x < 1 &&
          Number.isFinite(point.y),
      )
    )
      return null;
    for (let i = 1; !hasInk && i < path.length; i++) {
      const visible = clipChartLineSegment(path[i - 1], path[i]);
      if (visible) {
        const [start, end] = visible;
        hasInk = start.x !== end.x || start.y !== end.y;
      }
    }
  }
  return hasInk ? expected : null;
}

export function supportedPrintComboResource(display) {
  return qualifiedCombo(display) !== null;
}

export function supportedPrintCombo(primitives, display) {
  const expected = qualifiedCombo(display);
  // Use the settled source to bind both series to their category grid and
  // to the same value range or explicitly distinct left and right ranges.
  return expected !== null && JSON.stringify(primitives) === JSON.stringify(expected);
}
