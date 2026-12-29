import { sourceTableCellInsetUnits } from './table-source-insets.mjs';

/** The width that the cell of an equation leaves for its text, in HWPUNIT. Null outside a table. */
export function equationRoom(content, section, node) {
  const row = content?.paragraphs?.find(
    (item) =>
      item.section === section && item.equations?.some((equation) => equation.node === node),
  );
  const table =
    row?.tableCell &&
    content.tables?.find(
      (item) => item.section === section && item.tableNode === row.tableCell.tableNode,
    );
  const cell = table?.cells.find((item) => item.listNode === row.tableCell.listNode);
  if (!cell) return null;
  const margins =
    typeof cell.sourceMargin?.has_margin === 'boolean'
      ? sourceTableCellInsetUnits(table, cell)
      : (cell.sourceMargin?.margin ?? [0, 0]);
  if (!margins) return null;
  const [left, right] = margins;
  const room = cell.width - left - right;
  return Number.isSafeInteger(room) && room > 0 ? room : null;
}

/** The box that an equation takes where the line has no more than `room`. */
export const equationBoxWithin = (box, room) =>
  box && room !== null && box.width > room ? { ...box, width: room } : box;
