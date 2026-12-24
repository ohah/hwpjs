import { isCircularChart } from './chart-look.mjs';
import { shortChartLabel } from './chart-preview-legend-layout.mjs';
import { projectChartSeries } from './chart-series-data.mjs';

const UNNAMED = '차트 제목';

/** A title without text shows the name of the only series, or of the one series
 * that a pie shows. Other charts get the same words that Hangul uses. */
function automaticTitle(display) {
  const node = display.appearance?.auto_title;
  if (!Number.isInteger(node)) return null;
  const count = display.plots.reduce((sum, plot) => sum + plot.series_nodes.length, 0);
  const named = count === 1 || (count > 1 && isCircularChart(display.plots[0].kind));
  const name = named ? projectChartSeries(display).plots[0]?.series[0]?.name?.text : undefined;
  const text = shortChartLabel(name?.trim() ? name.replace(/[\r\n]+/g, ' ') : UNNAMED);
  return { owner_node: node, lines: [text], shortened: false, automatic: true };
}

/** Bounded plain-title projection. Never infer ownership from run order. */
export function chartPreviewTitle(display) {
  const rich = display.rich_text ?? [];
  const absent = (code) => ({ title: null, warnings: code ? [code] : [] });
  const automatic = automaticTitle(display);
  if (automatic) return { title: automatic, warnings: [] };
  if (!rich.length) return absent();
  if (rich.some((row) => row.owner_role === undefined))
    return absent('SourceChartTitleMetadataUnavailable');
  const rows = rich.filter((row) => row.owner_role === 'chart_title');
  if (!rows.length) return absent();
  const first = rows[0];
  if (
    rows.some(
      (row) =>
        row.owner_node !== first.owner_node ||
        row.text_node !== first.text_node ||
        row.rich_node !== first.rich_node,
    )
  )
    return absent('SourceChartTitleAmbiguous');
  if (rows.some((row) => row.plain_text_complete !== true))
    return absent('SourceChartTitleTextIncomplete');
  const seen = new Set(),
    lines = [''];
  let paragraph,
    characters = 0,
    shortened = false,
    exhausted = false,
    previousCR = false;
  const newline = () => {
    if (lines.length === 3) {
      shortened = exhausted = true;
      return;
    }
    lines.push('');
    characters = 0;
  };
  for (const row of rows) {
    if (typeof row.text !== 'string' || !row.text.isWellFormed())
      return absent('SourceChartTitleTextIncomplete');
    if (paragraph !== row.paragraph_node) {
      if (seen.has(row.paragraph_node)) return absent('SourceChartTitleAmbiguous');
      if (paragraph !== undefined && !exhausted) newline();
      paragraph = row.paragraph_node;
      seen.add(paragraph);
      previousCR = false;
    }
    if (exhausted) continue;
    for (const character of row.text) {
      if (character === '\n' && previousCR) {
        previousCR = false;
        continue;
      }
      previousCR = character === '\r';
      if (character === '\r' || character === '\n') newline();
      else if (characters === 128) shortened = exhausted = true;
      else {
        lines[lines.length - 1] += character;
        characters++;
      }
      if (exhausted) break;
    }
  }
  if (shortened) lines[lines.length - 1] += '…';
  return {
    title: { owner_node: first.owner_node, lines, shortened },
    warnings: ['PreviewPlainChartTitle', ...(shortened ? ['PreviewChartTitleShortened'] : [])],
  };
}
