import { chartBarSegments } from './chart-bar-segments.mjs';
import { chartBarSpacing, defaultBarOverlap } from './chart-bar-spacing.mjs';
import { createChartValueScale } from './chart-value-scale.mjs';
import { chartFamilyCellBudget } from './chart-family-geometry.mjs';

// For a single series both the series ordinal and (series count - 1)
// are zero. Overlap cannot change its position or width. Gap still can.
export function supportedPrintBars(primitives) {
  const { bars, categories, spacing } = primitives;
  return (
    !primitives.warnings?.some(
      (warning) => warning !== 'SourceStylesNotApplied' && warning !== 'PreviewDefaultOverlap',
    ) &&
    (!spacing?.overlap_defaulted || bars?.length === categories?.length) &&
    verifiedBarGeometry(primitives, bars)
  );
}

// Both flat and projected bars use the same signed stacks and category slots.
// Which overlap defaults are printable is a separate policy for each family.
export function verifiedBarGeometry(primitives, bars, kind = 'barChart') {
  const { direction, grouping, categories, spacing } = primitives;
  if (
    !['col', 'bar'].includes(direction) ||
    !['standard', 'clustered', 'stacked', 'percentStacked'].includes(grouping) ||
    primitives.value_reversed !== false ||
    primitives.category_reversed !== false ||
    spacing?.gap_width_defaulted !== false ||
    spacing.overlap_defaulted !== primitives.warnings?.includes('PreviewDefaultOverlap') ||
    spacing.overlap !== defaultBarOverlap(grouping, kind) ||
    !Array.isArray(categories) ||
    !categories.length ||
    categories.some((category) => category?.ambiguous) ||
    !Array.isArray(bars) ||
    !bars.length ||
    bars.length > chartFamilyCellBudget ||
    bars.length % categories.length !== 0
  )
    return false;

  const count = categories.length;
  const series = [];
  const seen = new Set();
  for (let first = 0; first < bars.length; first += count) {
    const node = bars[first]?.series_node;
    if (!Number.isSafeInteger(node) || seen.has(node)) return false;
    seen.add(node);
    const points = [];
    for (let i = 0; i < count; i++) {
      const bar = bars[first + i];
      const index = categories[i]?.index;
      if (
        bar?.kind !== 'bar' ||
        bar.series_node !== node ||
        !Number.isSafeInteger(index) ||
        (i > 0 && categories[i - 1].index >= index) ||
        bar.index !== index ||
        !Number.isFinite(bar.value)
      )
        return false;
      points.push({
        index,
        value: { ordinal: bar.ordinal, number: { kind: 'finite', value: bar.value } },
      });
    }
    series.push({ node, points });
  }
  const segments = chartBarSegments(series, grouping);
  if (segments.state !== 'ready') return false;
  const scale = createChartValueScale(segments.domain);
  const { band, inset, advance, state } = chartBarSpacing(
    { gap_width: { value: spacing.gap_width }, overlap: { value: spacing.overlap } },
    series.length,
    count,
    grouping,
    kind,
  );
  return (
    state === 'ready' &&
    scale.state === 'ready' &&
    scale.minimum === primitives.minimum &&
    scale.maximum === primitives.maximum &&
    // completeBarGrid verifies the raw zero and its binding. A zero plot
    // must still paint the source axes with the ordinary scale ticks.
    (segments.segments.some(({ start, end }) => start !== end) ||
      (bars.every((bar) => bar.value === 0) &&
        primitives.axes_hidden?.value === false &&
        primitives.axes_hidden?.category === false &&
        JSON.stringify(primitives.value_ticks) === JSON.stringify(scale.ticks()))) &&
    segments.segments.every((segment, i) => {
      const { normalized_value, start, end } = segment;
      const bar = bars[i];
      const r = bar.rectangle;
      const from = scale.project(start);
      const to = scale.project(end);
      const low = Math.min(from, to);
      const extent = Math.abs(to - from);
      const slot = (i % count) / count + inset + segment.seriesOrdinal * advance;
      return (
        bar.normalized_value === normalized_value &&
        bar.start_value === start &&
        bar.end_value === end &&
        (direction === 'col'
          ? r?.x === slot && r.y === 1 - low - extent && r.width === band && r.height === extent
          : r?.x === low && r.y === 1 - slot - band && r.width === extent && r.height === band)
      );
    })
  );
}
