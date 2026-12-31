import { tableCellInsets } from './table-insets.mjs';

/** The margins inside each row where a page ends in it: those of the cell with the most text. */
export function splitRowMargins(table, measured, padding) {
  const inner = Array.from({ length: table.rows }, () => ({ top: 0, bottom: 0 })),
    most = Array.from({ length: table.rows }, () => -1);
  for (const cell of table.cells) {
    const { top, bottom } = tableCellInsets(padding, cell),
      height = measured.flows.get(cell.listNode)?.height ?? 0;
    for (let row = cell.row; row < cell.row + cell.rowSpan; row++) {
      if (height < most[row]) continue;
      const same = height === most[row];
      inner[row] = same
        ? { top: Math.max(inner[row].top, top), bottom: Math.max(inner[row].bottom, bottom) }
        : { top, bottom };
      most[row] = height;
    }
  }
  return inner;
}

/**
 * What a table leaves free where a page ends inside it. Hancom Office starts the rest of the table
 * below its outer margin again, and the rest of a row below the inner margin of its cells. Both are
 * kept at the end of the page before as well. The text behind 15 tables that go on tells the first
 * two, and 188 of 218 pages filled by one cell the other two.
 */
export function tableCutSeams(table, measured, originY, padding, outer) {
  const inner = splitRowMargins(table, measured, padding);
  const edges = [Math.min(...measured.grid.cells.map((box) => box.y)) - originY];
  for (const height of measured.grid.rows) edges.push(edges.at(-1) + height);
  const fixed = table.pagination?.no_adjust === true;
  // An independently entered first paragraph can stay above the cut.
  // A soft wrap of the same paragraph is not such a boundary.
  const paragraphEdges = new Set();
  if (fixed && measured.rowsApart === true) {
    for (const cell of table.cells) {
      if (cell.rowSpan !== 1) continue;
      const [first, second] = measured.flows.get(cell.listNode)?.rows ?? [];
      if (
        first?.kind === 'text' &&
        second?.kind === 'text' &&
        Number.isInteger(first.paragraph) &&
        Number.isInteger(second.paragraph) &&
        first.paragraph !== second.paragraph
      )
        paragraphEdges.add(edges[cell.row]);
    }
  }
  return {
    edges,
    inner,
    outer,
    room: fixed ? FIXED_ROOM : ROW_ROOM,
    // The merged text will be placed and checked again against these cuts.
    ...(fixed && measured.rowsApart === true && { fixedRowsApart: true, paragraphEdges }),
  };
}

const NEAR = 1e-6;
/**
 * A row that goes on stops a little above the end of the page: 101 units in all 55 saved tables that
 * tell it, and 2 units in all 14 whose cells keep their size ("no adjust").
 */
const ROW_ROOM = 101 * (96 / 7200),
  FIXED_ROOM = 2 * (96 / 7200);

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

/** How far a row that goes on may reach on a page that ends at `limit`. */
export const seamLimit = (seams, limit) => limit - seams.outer.bottom - seams.room;

/** The last place above `limit` where the table may end on a page. */
export function seamEnd(seams, limit) {
  const y = seamLimit(seams, limit),
    { row } = rowAt(seams, y);
  return Math.max(Math.min(seams.edges[row], y), y - seams.inner[row].bottom);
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
