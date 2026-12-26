import { pageVisibleRectangle } from './page-visible-rectangle.mjs';
import { rowLocalPoint } from './row-geometry.mjs';

/**
 * The line between cells under a point: the right side of a column or the lower side of a row. The
 * line of the innermost table wins. A side that a page cuts off is no line.
 */
export function tableBorderAt(layout, tables, x, y, tolerance) {
  let found = null;
  for (const box of layout?.boxes ?? []) {
    if (box.createdCell || !Number.isInteger(box.tableNode) || !Number.isInteger(box.listNode))
      continue;
    const visible = box.pageClip ? pageVisibleRectangle(box, box.pageClip).rectangle : box;
    const local = visible && rowLocalPoint(box, x, y);
    // A turned page has no level lines to drag.
    if (!local || local[0] !== x || local[1] !== y) continue;
    const right = visible.x + visible.width,
      bottom = visible.y + visible.height;
    const across = Math.abs(x - right),
      down = Math.abs(y - bottom);
    const inside = (value, from, length) =>
      value >= from - tolerance && value <= from + length + tolerance;
    const axis =
      across <= tolerance && inside(y, visible.y, visible.height)
        ? 'width'
        : down <= tolerance &&
            inside(x, visible.x, visible.width) &&
            Math.abs(bottom - box.y - box.height) < 1
          ? 'height'
          : null;
    if (!axis) continue;
    const away = axis === 'width' ? across : down,
      area = box.width * box.height;
    if (found && (found.away < away - 0.5 || (found.away < away + 0.5 && found.area <= area)))
      continue;
    found = { axis, box, visible, away, area };
  }
  if (!found) return null;
  const { axis, box, visible } = found;
  const table = tables?.find(
    (item) => item.section === box.section && item.tableNode === box.tableNode,
  );
  const cell = table?.cells.find((item) => item.listNode === box.listNode);
  if (!cell || table.partial || table.createdTable) return null;
  return {
    axis,
    table,
    cell,
    box: visible,
    position: axis === 'width' ? visible.x + visible.width : visible.y + visible.height,
  };
}

/** How far a line of the table goes on the page of a cell. */
export function tableBorderExtent(layout, { axis, table, box }) {
  let from = Infinity,
    to = -Infinity;
  for (const item of layout?.boxes ?? []) {
    if (item.createdCell || item.section !== table.section || item.tableNode !== table.tableNode)
      continue;
    const visible = item.pageClip ? pageVisibleRectangle(item, item.pageClip).rectangle : item;
    if (!visible || (box.page !== undefined && item.page !== box.page)) continue;
    from = Math.min(from, axis === 'width' ? visible.y : visible.x);
    to = Math.max(to, axis === 'width' ? visible.y + visible.height : visible.x + visible.width);
  }
  return { from, to };
}

/** What a drag of a line asks for. The last column and the rows change the size of the table. */
export function tableBorderRequest({ axis, table, cell }, delta, grid = false) {
  const right = cell.column + cell.columnSpan,
    bottom = cell.row + cell.rowSpan;
  const wide = axis === 'width';
  return {
    section: table.section,
    tableNode: table.tableNode,
    expectedRows: table.rows,
    expectedColumns: table.columns,
    top: wide ? cell.row : bottom - 1,
    bottom,
    left: wide ? right - 1 : 0,
    right: wide ? right : table.columns,
    axis,
    delta,
    scope: !wide || grid || right === table.columns ? 'grid' : 'fixed',
  };
}
