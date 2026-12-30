import { canTrimAfterPictures } from './cell-picture-text-tail.mjs';
import { tableCellInsets } from './table-insets.mjs';
import { tableCellRowInk, isZeroAdvanceCellAnchor } from './table-cell-band.mjs';
import { cellRowSplitPolicy } from './cell-row-split-policy.mjs';
import { dividesAt } from './nested-table-division.mjs';

// Keeps a moved line on the far side of the cut when the sums round differently.
const EPSILON = 1e-6;

export const anchored = (flow) =>
  flow.columns ||
  [
    'cellPageBreaks',
    'floatingDrawings',
    'floatingTables',
    'flowPictures',
    'nestedPictures',
    'inlineCaptions',
    'carriedCaptions',
  ].some((key) => flow[key]?.length);

/** The first line of a cell that does not end before `limit`. Infinity when all of them do. */
function firstBehind(items, limit) {
  let start = Infinity;
  // A line above the first crossing one can still reach below it, so look until none is left.
  for (let edge = limit; ; edge = start) {
    const next = items.reduce((least, item) => {
      if (isZeroAdvanceCellAnchor(item)) return least;
      const end = item.y + (item.kind ? tableCellRowInk(item) : item.height);
      return end > edge + EPSILON && item.y < least ? item.y : least;
    }, start);
    if (next === start) return start;
    start = next;
  }
}

/**
 * Lets every cell of a row that `cut` divides go on at the top of the next page, as Hancom Office
 * does. The row then ends below the longest text that is left, but keeps what `least` says of the
 * height it had. Null when the row already stands so, or when it does not divide.
 */
export function settleSplitRow(
  table,
  measured,
  padding,
  originY,
  cut,
  page,
  { atomic, least } = {},
) {
  const { rows, cells: boxes } = measured.grid;
  let top = Math.min(...boxes.map((box) => box.y)) - originY,
    row = 0;
  while (row < rows.length && top + rows[row] <= cut + EPSILON) top += rows[row++];
  if (row >= rows.length || cut <= top + EPSILON) return null;
  if (atomic !== undefined) {
    const policy = cellRowSplitPolicy(table, measured);
    const band = policy.bands?.find((band) => band.startRow <= row && row < band.endRow);
    if (!band || (!band.splittable && band.end - band.start <= atomic)) return null;
  }
  const flows = new Map(measured.flows),
    needed = [];
  let kept = false,
    behind = false,
    moved = false;
  for (const [index, cell] of table.cells.entries()) {
    if (cell.row > row || cell.row + cell.rowSpan <= row) continue;
    const insets = tableCellInsets(padding, cell),
      flow = flows.get(cell.listNode),
      offset = boxes[index].y - originY + insets.top,
      // A table in the cell that was divided for this page has its lines in place already.
      divided = dividesAt(flow, cut - offset),
      items = [...flow.rows, ...(flow.boxes ?? []).filter((box) => !box.divides)],
      start = divided ? Infinity : firstBehind(items, cut - offset);
    if (divided) behind = true;
    if (items.some((item) => item.y < start && !isZeroAdvanceCellAnchor(item))) kept = true;
    let height = flow.height;
    if (start !== Infinity) {
      // A table in the cell that no page can hold is cut between its own lines.
      if (
        (anchored(flow) &&
          !(
            table.columns === 1 &&
            row === rows.length - 1 &&
            canTrimAfterPictures(
              {
                ...boxes[index],
                section: table.section,
                tableNode: table.tableNode,
                listNode: cell.listNode,
              },
              flow,
              insets,
              cut - offset,
              start,
            )
          )) ||
        flow.boxes?.some((box) => box.height > page)
      )
        return null;
      behind = true;
      const shift = cut - (offset + start) + EPSILON;
      if (Math.abs(shift) > 2 * EPSILON) {
        const move = (item) => (item.y >= start ? { ...item, y: item.y + shift } : item);
        height += shift;
        flows.set(cell.listNode, {
          ...flow,
          height,
          rows: flow.rows.map(move),
          ...(flow.boxes ? { boxes: flow.boxes.map(move) } : {}),
        });
        moved = true;
      }
    }
    const others = rows
      .slice(cell.row, cell.row + cell.rowSpan)
      .reduce((sum, value) => sum + value, -rows[row]);
    needed.push(height + insets.top + insets.bottom - others);
  }
  if (!behind || !kept) return null;
  const growth =
    Math.max(cut - top + 2 * EPSILON, least?.(row, top, top + rows[row]) ?? 0, ...needed) -
    rows[row];
  if (!moved && Math.abs(growth) <= 4 * EPSILON) return null;
  return {
    ...measured,
    flows,
    grid: {
      ...measured.grid,
      height: measured.grid.height + growth,
      rows: rows.map((height, index) => (index === row ? height + growth : height)),
      cells: boxes.map((box, index) => {
        const cell = table.cells[index];
        if (cell.row > row) return { ...box, y: box.y + growth };
        return cell.row + cell.rowSpan > row ? { ...box, height: box.height + growth } : box;
      }),
    },
  };
}
