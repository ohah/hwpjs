import { rowsOfParagraph } from './paragraph-row-index.mjs';
import { rowSelectionRects } from './text-geometry.mjs';

/** The boxes of the text that a memo is about, from the first line to the last. */
export function memoTextRects(layout, group) {
  if (!group.text) return [];
  const { start, end } = group.text;
  const { section } = group;
  const rects = [];
  for (let paragraph = start.paragraph; paragraph <= end.paragraph; paragraph++)
    for (const row of rowsOfParagraph(layout.rows, section, paragraph)) {
      if (row.kind !== 'text' || !row.boundaries?.length) continue;
      // An object on its own line has a selection box but no text to highlight.
      if (row.text === '\ufffc') continue;
      const from = paragraph === start.paragraph ? start.unit : 0;
      const to = paragraph === end.paragraph ? end.unit : Infinity;
      const at = (unit) => ({ section, paragraph, unit });
      // A row of its own place needs no index.
      for (const rect of rowSelectionRects(row, 0, at(from), at(Math.min(to, row.endUnit))))
        if (rect.width > 0) rects.push(rect);
    }
  return rects;
}
