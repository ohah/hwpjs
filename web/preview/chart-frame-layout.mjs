import { chartLabelWidth, shortChartLabel } from './chart-preview-legend-layout.mjs';

/** Distances around the parts of a chart in CSS pixels at the default sizes. */
const MARGIN = 12;
const LINE_HEIGHT = 1.365;
const TITLE_GAP = 10.8;
const KEY_WIDTH = 16.4;
const LEGEND_GAP = 8.7;
const LEGEND_LINE_HEIGHT = 1.44;
const LEGEND_FOOT = 5;
const LEGEND_SHARE = 0.4;
const LEGEND_ROWS = 64;
const WRAPPED_LINES = 3;

const refuse = (reason) => ({ state: 'unavailable', reason });

/** A line sample for a series drawn as a line, otherwise a filled square. */
function legendKeys(primitives) {
  const keys = new Map();
  for (const row of primitives.lines ?? [])
    keys.set(row.series_node, { stroke: row.stroke !== false, marker: row.marker });
  const { scatter } = primitives;
  for (const row of scatter?.rows ?? [])
    keys.set(row.series_node, {
      stroke: !['marker', 'none'].includes(scatter.style),
      marker: row.marker,
    });
  return keys;
}

function titleLayout(item, style, scale, measure, requireFit) {
  const { title } = item.primitives;
  if (
    !Array.isArray(title.lines) ||
    title.lines.length < 1 ||
    title.lines.length > 3 ||
    title.lines.some(
      (line) =>
        typeof line !== 'string' ||
        line.length > 258 ||
        !line.isWellFormed() ||
        /[\r\n]/.test(line) ||
        [...line].length > 129,
    )
  )
    return refuse('InvalidChartPreviewTitle');
  const maxWidth = item.width - 16;
  for (const line of title.lines) {
    const width = measure(line, style);
    if (!(width >= 0) || (requireFit && width > maxWidth))
      return refuse('ChartPreviewTextSpaceUnavailable');
  }
  const lineHeight = style.size * LINE_HEIGHT;
  return {
    state: 'ready',
    title: {
      ...title,
      x: item.width / 2,
      y: MARGIN * scale + lineHeight / 2,
      lineHeight,
      maxWidth,
      style,
    },
    bottom: MARGIN * scale + lineHeight * title.lines.length,
  };
}

function legendRows(rows, style, measure, limit) {
  const named = rows.filter((row) => row.text !== null);
  const shown = [];
  let shortened = 0;
  for (const row of named.slice(0, LEGEND_ROWS)) {
    const text = shortChartLabel(row.text);
    const width = chartLabelWidth(text, style, measure);
    if (!(width >= 0)) return null;
    if (text !== row.text) shortened++;
    shown.push({ ...row, text, width: Math.min(limit, width) });
  }
  return { named: named.length, shown, shortened };
}

/**
 * Places the title and the legend. area is the space they leave for the plot.
 * rows are the legend entries in source order.
 */
export function chartFrameLayout(item, look, scale, measure, rows, { requireTitleFit }) {
  const sized = (style) => ({ ...style, size: style.size * scale });
  const margin = MARGIN * scale;
  const area = {
    left: margin,
    top: margin,
    right: item.width - margin,
    bottom: item.height - margin,
  };
  let title = null;
  let titleBottom = 0;
  if (item.primitives.title != null) {
    const placed = titleLayout(item, sized(look.title), scale, measure, requireTitleFit);
    if (placed.state !== 'ready') return placed;
    ({ title, bottom: titleBottom } = placed);
    area.top = titleBottom + TITLE_GAP * scale;
  }
  const result = { state: 'ready', title, legend: [], area, omitted: 0, shortened: 0 };
  if (!look.legend || !rows.length) return result;

  const { side } = look.legend;
  const style = sized(look.legend.text);
  const keyWidth = KEY_WIDTH * scale;
  const beside = side !== 'b' && side !== 't';
  const entries = legendRows(
    rows,
    style,
    measure,
    Math.max(1, item.width * (beside ? LEGEND_SHARE : 1) - keyWidth - (beside ? 0 : 2 * margin)),
  );
  if (!entries) return refuse('ChartPreviewTextSpaceUnavailable');
  const keys = legendKeys(item.primitives);
  const pitch =
    style.size *
    (entries.shown.some((row) => keys.get(row.series_node)) ? LEGEND_LINE_HEIGHT : LINE_HEIGHT);
  const place = (row, x, y) => ({
    ...row,
    x,
    y,
    key: keys.get(row.series_node) ?? null,
    keyWidth,
    textX: x + keyWidth,
    maxWidth: row.width + 1,
    style,
  });
  let shown = entries.shown;
  if (beside) {
    const middle = side === 'tr' ? null : (titleBottom + item.height - LEGEND_FOOT * scale) / 2;
    const space = item.height - titleBottom - LEGEND_FOOT * scale;
    shown = shown.slice(0, Math.max(1, Math.floor(space / pitch)));
    if (look.legend.reversed) shown = shown.toReversed();
    const width = keyWidth + Math.max(0, ...shown.map((row) => row.width));
    const x = side === 'l' ? margin : item.width - margin - width;
    const first =
      middle === null ? area.top + pitch / 2 : middle - ((shown.length - 1) * pitch) / 2;
    result.legend = shown.map((row, i) => place(row, x, first + i * pitch));
    if (side === 'l') area.left = x + width + LEGEND_GAP * scale;
    else area.right = x - LEGEND_GAP * scale;
  } else {
    const available = item.width - 2 * margin;
    const gap = style.size;
    const lines = [[]];
    let used = 0;
    let count = 0;
    for (const row of shown) {
      const width = keyWidth + row.width;
      if (used > 0 && used + gap + width > available) {
        if (lines.length === WRAPPED_LINES) break;
        lines.push([]);
        used = 0;
      }
      used += (used > 0 ? gap : 0) + width;
      lines.at(-1).push(row);
      count++;
    }
    const height = lines.length * pitch;
    const top = side === 'b' ? item.height - margin - height : area.top;
    for (const [i, line] of lines.entries()) {
      const width = line.reduce((sum, row) => sum + keyWidth + row.width, gap * (line.length - 1));
      let x = (item.width - width) / 2;
      for (const row of line) {
        result.legend.push(place(row, x, top + (i + 0.5) * pitch));
        x += keyWidth + row.width + gap;
      }
    }
    if (side === 'b') area.bottom = top - LEGEND_GAP * scale;
    else area.top = top + height + LEGEND_GAP * scale;
    shown = shown.slice(0, count);
  }
  result.omitted = entries.named - shown.length;
  result.shortened = entries.shortened;
  return result;
}
