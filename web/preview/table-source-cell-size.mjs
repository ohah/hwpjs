import { hwpUnitPixels } from './hwp-units.mjs';

// Signed cell heights also survive conversion to HWPX as unsigned values. Negative heights do not impose a positive track minimum. Keep
// the unsigned wire value on the cell; content and sibling cells still size it.
export function tableSourceCellMinimumHeight(table, cell) {
  if (cell.height === null) return 0;
  const identified =
    Number.isSafeInteger(table.tableNode) &&
    table.tableNode >= 0 &&
    Number.isSafeInteger(cell.listNode) &&
    cell.listNode >= 0;
  const hwp5 =
    table.layoutSource?.table_record_node === table.tableNode &&
    cell.layoutSource?.table_record_node === table.tableNode &&
    cell.layoutSource?.list_node === cell.listNode;
  const hwpx = table.layoutSource === undefined && cell.layoutSource === undefined;
  return identified && (hwp5 || hwpx) && cell.height >= 0x80000000 && cell.height <= 0xffffffff
    ? 0
    : hwpUnitPixels(cell.height);
}
