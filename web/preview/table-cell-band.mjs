import { rowItemsBox, rowVisualHeight } from './row-geometry.mjs';

// Translate both endpoints from the same local coordinate system. Adding a
// height after translation can overlap an adjacent row by one floating ULP.
export function tableCellBand(offset, row, extent = tableCellRowExtent) {
  return { start: offset + row.y, end: offset + (row.y + extent(row)) };
}

// Advance can be zero or smaller than ink. Legacy metric-only rows keep their extent.
export function tableCellRowExtent(row) {
  if (!row || !Number.isFinite(row.height) || row.height < 0) return NaN;
  if (row.kind !== 'text' || row.textHeight === undefined) return row.height;
  if (
    !Number.isFinite(row.textHeight) ||
    row.textHeight < 0 ||
    (row.textTop !== undefined && (!Number.isFinite(row.textTop) || row.textTop < 0))
  )
    return NaN;
  if (row.text === '' && !row.numberPrefix) return row.height;
  return rowVisualHeight(row);
}

// Room that a line keeps free below itself where a page ends inside a table.
const CLEARANCE = 160 * (96 / 7200);

/**
 * What of a line has to stay on its page: the letters and a hair of room, not all the space below
 * them. 11 of 31 saved tables end their page with a line whose space no longer fits, the closest
 * with 176 units left below it. Eight lines that would have left 156 or less went to the next page.
 */
export function tableCellRowInk(row) {
  const extent = tableCellRowExtent(row);
  if (row?.kind !== 'text' || !(row.textHeight > 0)) return extent;
  const { top, height } = rowItemsBox(row);
  return Math.min(extent, Math.max(top + height, row.inlineObjectInkHeight ?? 0) + CLEARANCE);
}

export { isZeroAdvanceTextAnchor as isZeroAdvanceCellAnchor } from './row-geometry.mjs';

export function tableCellFlowExtent(flow) {
  if (!Array.isArray(flow?.rows) || !Number.isFinite(flow.height) || flow.height < 0) return NaN;
  let end = flow.height;
  for (const row of flow.rows) {
    if (!row || !Number.isFinite(row.y) || row.y < 0) return NaN;
    end = Math.max(end, row.y + tableCellRowExtent(row));
  }
  return end;
}
