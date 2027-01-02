import { hcrDotumWidth } from './hft-cell-spacing.mjs';

/** Keep a whole number or a numbered name wide enough for tabular digits.
 * A proportional fallback can make "10" or "계열 1" narrower than its peers.
 * Never squeeze wider ink to the tabular advance. */
export function chartLabelWidth(text, style, measure) {
  const width = measure(text, style);
  if (style.font !== '함초롬돋움' || !(width > 0)) return width;
  const digits = /(?:^|\s)(\d+)$/.exec(text)?.[1];
  if (!digits) return width;
  const prefix = digits === text ? 0 : measure(text.slice(0, -digits.length), style);
  return Math.max(width, prefix + digits.length * style.size * hcrDotumWidth('0'));
}

export function shortChartLabel(value) {
  let result = '',
    length = 0;
  for (const character of value) {
    if (length++ === 128) return result + '…';
    result += character;
  }
  return result;
}
