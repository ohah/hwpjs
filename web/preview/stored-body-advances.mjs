import { hwp5LineSpacing } from './hwp5-line-spacing.mjs';
import { LINE_ASCENT } from './row-baseline.mjs';
import { hwpUnitPixels } from './hwp-units.mjs';
import { paragraphSpacing, lineRoom } from './paragraph-geometry.mjs';

// A HWP-to-HWPX conversion may repeat the style's percentage in every saved line.
// Such a line must neither replace current metrics nor invalidate unrelated paragraphs.
export function hasStoredAdvance(line, shape) {
  if (!line || shape?.spacingFormat !== 'hwpx') return false;
  const { kind, value } = paragraphSpacing(shape);
  return kind === 0 && hwp5LineSpacing(kind, value, line.height)?.extra !== line.spacing;
}

// A plain line can have an original advance different from that of its style.
// The body is measured first. If a line wraps or its owner/width no longer matches,
// keep the entire measured flow. Never reuse a saved page coordinate.
export function storedBodyAdvances(content, rows, flows, page) {
  if (
    content.format !== 'hwpx' ||
    content.limited ||
    content.window ||
    !flows.some((flow) => flow.stored_single_line) ||
    rows.length !== flows.length ||
    rows.length !== content.paragraphs.length
  )
    return rows;
  const result = [];
  let y = 0;
  for (const [i, row] of rows.entries()) {
    const paragraph = content.paragraphs[i];
    const flow = flows[i];
    const line = flow.stored_single_line;
    const spacing = paragraphSpacing(row.paragraphShape);
    if (
      flow.host !== 'body' ||
      !flow.top_level ||
      flow.section !== row.section ||
      flow.paragraph !== row.paragraph ||
      paragraph.section !== row.section ||
      paragraph.paragraph !== row.paragraph ||
      paragraph.clipped ||
      row.kind !== 'text' ||
      !row.lastLine ||
      row.startUnit !== 0 ||
      row.endUnit !== paragraph.text.length ||
      row.text !== paragraph.text ||
      !row.text.length ||
      /[\uFFFC\n\r\t]/u.test(row.text) ||
      row.numberPrefix ||
      row.textTop !== 0 ||
      row.paragraphShape?.spacingFormat !== 'hwpx' ||
      spacing.kind !== 0
    )
      return rows;
    if (
      line &&
      (![line.width, line.height, line.spacing].every(Number.isSafeInteger) ||
        (line.width !== Math.round(page.width * 75) &&
          line.width !== Math.round(lineRoom(page.width) * 75)) ||
        row.paragraphX !== 0 ||
        row.width !== page.width ||
        line.height < Math.round(row.textHeight * 75) ||
        line.spacing < 0)
    )
      return rows;
    if (!hasStoredAdvance(line, row.paragraphShape)) {
      result.push({ ...row, y });
      y += row.height;
      continue;
    }
    const height = hwpUnitPixels(line.height + line.spacing);
    if (height > page.height || height <= 0) return rows;
    // A taller stored line moves the glyphs down to its baseline without changing their size.
    const pageFitHeight = hwpUnitPixels(line.height);
    const textTop = Math.max(0, pageFitHeight - row.textHeight) * LINE_ASCENT;
    result.push({ ...row, y, height, textTop, pageFitHeight });
    y += height;
  }
  return result;
}
