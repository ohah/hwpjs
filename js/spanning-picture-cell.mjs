import { pictureCellMembers } from './picture-cell-members.mjs';
import { tableCellRegion } from './table-cell-region.mjs';

// A merged address denotes the one physical cell that owns every covered
// slot. Never infer a target from a point somewhere inside its rectangle.
export function matchesSpanningPictureCell(content, host, operation) {
  if (
    (content?.format !== 'hwpx' && content?.format !== 'hwp5') ||
    !Array.isArray(content.tables) ||
    !host?.tableCell
  )
    return false;
  const { section, tableCell: address } = host;
  const { tableNode, listNode } = address;
  const tables = content.tables.filter((t) => t.section === section && t.tableNode === tableNode);
  if (tables.length !== 1 || tables[0].parentTableNode != null) return false;
  const [table] = tables;
  const { rows, columns } = table;
  if (
    !Number.isSafeInteger(rows) ||
    !Number.isSafeInteger(columns) ||
    rows < 1 ||
    columns < 1 ||
    rows * columns > 4096
  )
    return false;
  const region = tableCellRegion(table, { section, tableNode, listNode, mode: 'table' });
  if (region.state !== 'planned') return false;
  const { rowStart, rowEnd, columnStart, columnEnd } = region.bounds;
  if (rowStart !== 0 || columnStart !== 0 || rowEnd !== rows || columnEnd !== columns) return false;
  const cell = table.cells.find((c) => c.listNode === listNode);
  return (
    pictureCellMembers(content, cell, host, operation) != null &&
    (cell.rowSpan > 1 || cell.columnSpan > 1) &&
    cell.row === address.row &&
    cell.column === address.column &&
    cell.rowSpan === address.rowSpan &&
    cell.columnSpan === address.columnSpan
  );
}
