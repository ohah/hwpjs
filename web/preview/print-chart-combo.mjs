import { clipChartLineSegment } from './chart-line-clip.mjs';
import { chartPreviewPrimitives } from './chart-preview-primitives.mjs';

const warnings = new Set([
  'SourceStylesNotApplied',
  'PreviewStraightLines',
  'SourceMarkersNotApplied',
  'PreviewPlainChartTitle',
]);

// The preview can join and shorten rich text. For output, require one
// complete chart-title run and preserve all whitespace and literal escapes.
function matchesComboTitle(display, expected) {
  const rows = (display.rich_text ?? []).filter((row) => row.owner_role === 'chart_title');
  const title = expected.title;
  const painted = expected.warnings.includes('PreviewPlainChartTitle');
  if (!rows.length) return title == null && !painted;
  const [run] = rows;
  return (
    rows.length === 1 &&
    painted &&
    run.plain_text_complete === true &&
    Number.isSafeInteger(run.owner_node) &&
    run.owner_node >= 0 &&
    title?.owner_node === run.owner_node &&
    title.shortened === false &&
    title.lines.length === 1 &&
    title.lines[0] === run.text &&
    run.text.trim().length > 0 &&
    !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(run.text)
  );
}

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
    !matchesComboTitle(display, expected) ||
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
      line.marker?.symbol !== 'none' ||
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
