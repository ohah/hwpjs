import { cellsInBand, equalParts, sourceTableCellBand, sum } from './source-table-cell-band.mjs';

// A stored height is a minimum. A negative one in HWP5 sets none.
const storedHeight = (cell) => (cell.height > 0 && cell.height <= 0x7fffffff ? cell.height : 0);

/** Row heights from cells of one row. A row covered only by merged cells shares their rest. */
export function rowHeights(table, minimums) {
  const heights = Array.from({ length: table.rows }, () => null);
  const needed = (cell) => Math.max(storedHeight(cell), minimums.get(cell.listNode) ?? 0);
  const merged = [];
  for (const cell of table.cells)
    if (cell.rowSpan > 1) merged.push(cell);
    else heights[cell.row] = Math.max(heights[cell.row] ?? 0, needed(cell));
  if (merged.length > 1) merged.sort((a, b) => a.rowSpan - b.rowSpan);
  for (const cell of merged) {
    const open = [];
    let rest = needed(cell);
    for (let row = cell.row; row < cell.row + cell.rowSpan; row++) {
      if (heights[row] === null) open.push(row);
      else rest -= heights[row];
    }
    if (open.length)
      for (const [index, height] of equalParts(Math.max(rest, 0), open.length).entries())
        heights[open[index]] = height;
  }
  return heights.map((height) => height ?? 0);
}

/**
 * Give the selected rows one height. The rows keep their total height unless a
 * cell needs more for its content; then every row takes what that cell needs.
 * A row has one height, so cells beside the selection change with it.
 * `minimums` holds the content height of every cell in those rows.
 */
export function sourceTableCellHeightPlan(table, request) {
  const slots = sourceTableCellBand(table, request, 'InvalidSourceTableCellHeightRectangle');
  const { top, bottom } = request;
  if (bottom - top < 2) throw Error('InvalidSourceTableCellHeightRectangle');
  const cells = cellsInBand(slots, table.columns, { top, left: 0, bottom, right: table.columns });
  if (cells.some((cell) => !Number.isInteger(cell.height) || !Number.isInteger(cell.width)))
    throw Error('UnsupportedSourceTableCellHeightGeometry');
  const minimums = new Map();
  for (const minimum of Array.isArray(request.minimums) ? request.minimums : []) {
    if (
      !Number.isInteger(minimum?.height) ||
      minimum.height < 0 ||
      minimum.height > 0x7fffffff ||
      minimums.has(minimum.listNode)
    )
      throw Error('InvalidSourceTableCellHeightMinimums');
    minimums.set(minimum.listNode, minimum.height);
  }
  if (minimums.size !== cells.length || cells.some((cell) => !minimums.has(cell.listNode)))
    throw Error('InvalidSourceTableCellHeightMinimums');
  const old = rowHeights(table, minimums);
  const inside = (cell) => [Math.max(cell.row, top), Math.min(cell.row + cell.rowSpan, bottom)];
  const needed = Math.max(
    ...cells.map((cell) => {
      const [start, end] = inside(cell);
      const outside =
        sum(old.slice(cell.row, start)) + sum(old.slice(end, cell.row + cell.rowSpan));
      return Math.ceil((minimums.get(cell.listNode) - outside) / (end - start));
    }),
  );
  const total = sum(old.slice(top, bottom));
  const next = equalParts(Math.max(total, needed * (bottom - top)), bottom - top);
  const edits = [];
  for (const cell of cells) {
    const [start, end] = inside(cell);
    const rows = sum(next.slice(start - top, end - top));
    let height = rows;
    if (end - start !== cell.rowSpan) {
      if (storedHeight(cell) === 0) continue;
      height = Math.max(0, cell.height + rows - sum(old.slice(start, end)));
    }
    if (height > 0x7fffffff) throw Error('UnsupportedSourceTableCellHeightGeometry');
    if (cell.height !== height)
      edits.push({ section: table.section, listNode: cell.listNode, width: cell.width, height });
  }
  return edits;
}
