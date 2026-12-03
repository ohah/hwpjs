import { chartBarSpacing } from './chart-bar-spacing.mjs';
import { chartFamilyCellBudget } from './chart-family-geometry.mjs';
import { createChartValueScale } from './chart-value-scale.mjs';

const warnings = new Set([
  'SourceStylesNotApplied',
  'PreviewDefaultOverlap',
  'PreviewPlainChartTitle',
]);

export function supportedPrintHwpxClusteredColumn(primitives) {
  const { categories, bars, spacing, title } = primitives;
  if (
    primitives.direction !== 'col' ||
    primitives.grouping !== 'clustered' ||
    primitives.value_reversed !== false ||
    primitives.category_reversed !== false ||
    primitives.warnings?.some((warning) => !warnings.has(warning)) ||
    !primitives.warnings?.includes('PreviewPlainChartTitle') ||
    title?.shortened !== false ||
    !Number.isSafeInteger(title.owner_node) ||
    !Array.isArray(title.lines) ||
    title.lines.length !== 1 ||
    typeof title.lines[0] !== 'string' ||
    !title.lines[0].trim() ||
    !title.lines[0].isWellFormed() ||
    /[\r\n]/.test(title.lines[0]) ||
    [...title.lines[0]].length > 128 ||
    spacing?.gap_width_defaulted !== false ||
    spacing.overlap_defaulted !== true ||
    spacing.overlap !== 0 ||
    !Array.isArray(categories) ||
    !Array.isArray(bars) ||
    !bars.length ||
    bars.length > chartFamilyCellBudget ||
    bars.length !== categories.length
  )
    return false;
  const seriesNode = bars[0]?.series_node;
  const values = bars.map((bar) => bar?.value);
  const scale = createChartValueScale(values);
  const { band, inset, state } = chartBarSpacing(
    { gap_width: { value: spacing.gap_width } },
    1,
    categories.length,
    'clustered',
  );
  return (
    Number.isSafeInteger(seriesNode) &&
    state === 'ready' &&
    scale.state === 'ready' &&
    scale.minimum === 0 &&
    primitives.minimum === 0 &&
    scale.maximum === primitives.maximum &&
    values.some((value) => value > 0) &&
    bars.every((bar, i) => {
      const index = categories[i]?.index;
      const r = bar.rectangle;
      const height = scale.project(bar.value);
      return (
        bar.kind === 'bar' &&
        bar.series_node === seriesNode &&
        Number.isSafeInteger(index) &&
        (!i || categories[i - 1].index < index) &&
        bar.index === index &&
        Number.isFinite(bar.value) &&
        bar.value >= 0 &&
        bar.normalized_value === bar.value &&
        bar.start_value === 0 &&
        bar.end_value === bar.value &&
        r?.x === i / categories.length + inset &&
        r.y === 1 - height &&
        r.width === band &&
        r.height === height
      );
    })
  );
}
