import { tableCellInsets } from './table-insets.mjs';

/**
 * What a table leaves free where a page ends inside it. Hancom Office starts the rest of the table
 * below its outer margin again, and the rest of a row below the inner margin of its cells. Both are
 * kept at the end of the page before as well. The text behind 15 tables that go on tells the first
 * two, and 188 of 218 pages filled by one cell the other two.
 */
export function tableCutSeams(table, measured, originY, padding, outer) {
  const inner = Array.from({ length: table.rows }, () => ({ top: 0, bottom: 0 }));
  for (const cell of table.cells) {
    const insets = tableCellInsets(padding, cell);
    for (let row = cell.row; row < cell.row + cell.rowSpan; row++) {
      inner[row].top = Math.max(inner[row].top, insets.top);
      inner[row].bottom = Math.max(inner[row].bottom, insets.bottom);
    }
  }
  const edges = [Math.min(...measured.grid.cells.map((box) => box.y)) - originY];
  for (const height of measured.grid.rows) edges.push(edges.at(-1) + height);
  return { edges, inner, outer };
}

const NEAR = 1e-6;

/** Where the text ends of a part that ends at `end` with its margins: a row edge or a place in a row. */
export function seamInside(seams, end) {
  const edge = seams.edges.find((edge) => Math.abs(edge - end) < 1);
  if (edge !== undefined) return edge;
  const { row } = rowAt(seams, end);
  // The last line may end right there, and lengths of the file are rounded.
  return Math.max(seams.edges[row], end - seams.inner[row].bottom + 0.3);
}

/** The row that `y` lies in, and whether it lies between two rows. */
function rowAt({ edges }, y) {
  let low = 0,
    high = edges.length - 1;
  while (low < high) {
    const middle = (low + high + 1) >>> 1;
    if (edges[middle] <= y + NEAR) low = middle;
    else high = middle - 1;
  }
  return { row: Math.min(low, edges.length - 2), between: Math.abs(edges[low] - y) <= NEAR };
}

/** The room above the part of the table that begins at `start`. */
export function seamAbove(seams, start) {
  if (start <= 0) return { outer: 0, inner: 0 };
  const { row, between } = rowAt(seams, start);
  return { outer: seams.outer.top, inner: between ? 0 : seams.inner[row].top };
}

/** The inner room below a part that ends at `end`. */
export function seamBelow(seams, end) {
  const { row, between } = rowAt(seams, end);
  return between || end >= seams.edges.at(-1) ? 0 : seams.inner[row].bottom;
}

/**
 * A row that goes on stops a little above the end of the page: 101 units in 32 of 86 saved tables.
 * Of the others 13 use all of the page, as whole rows do here, and most end with their last line.
 */
const ROW_ROOM = 101 * (96 / 7200);
/**
 * A page that began inside the table keeps more. No line that stayed there has less than 371 left,
 * and six lines that went on would have had 349 or less.
 */
const NEXT_ROW_ROOM = 360 * (96 / 7200);

/** The last place above `limit` where the table may end on a page. */
export function seamEnd(seams, limit, start = 0) {
  const y = limit - seams.outer.bottom,
    room = start > 0 ? NEXT_ROW_ROOM : ROW_ROOM,
    { row } = rowAt(seams, y);
  return Math.max(Math.min(seams.edges[row], y), y - room - seams.inner[row].bottom);
}

/** A row of which not even a line would stay goes to the next page as a whole. */
export function wholeRowStart(seams, start, end) {
  const { row, between } = rowAt(seams, end),
    edge = seams.edges[row];
  if (end - edge > seams.inner[row].top + NEAR) return end;
  // Above the first row there is only the outer margin, which does not stay by itself.
  if (row === 0 && start <= edge + NEAR) return start;
  return between || edge <= start + NEAR ? end : edge;
}
