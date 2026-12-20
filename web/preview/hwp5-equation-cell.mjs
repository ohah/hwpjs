import { sourceTableCellInsetUnits } from './table-source-insets.mjs';

// Only the existing cell under the current display caret. Native rechecks
// physical LIST membership, the source text and the frame on every insertion.
export function hwp5EquationCellBox(content, target) {
  if (
    content?.format !== 'hwp5' ||
    content.cellEquationInsertionAvailable !== true ||
    target?.format !== 'hwp5' ||
    !Array.isArray(content.tables) ||
    !Array.isArray(content.paragraphs)
  )
    return null;
  const { section, paragraph } = target;
  const rows = content.paragraphs.filter((r) => r.section === section && r.paragraph === paragraph);
  if (rows.length !== 1) return null;
  const [row] = rows;
  const address = row.tableCell;
  if (
    !address ||
    row.createdCell ||
    row.drawingText ||
    row.drawingCaption ||
    row.currentReference?.kind !== 'original' ||
    row.currentReference.section !== section ||
    row.text.includes('\ufffc') ||
    address.rowSpan !== 1 ||
    address.columnSpan !== 1 ||
    target.owner !== `section:${section}:table:${address.tableNode}:list:${address.listNode}`
  )
    return null;
  const tables = content.tables.filter(
    (t) => t.section === section && t.tableNode === address.tableNode,
  );
  if (tables.length !== 1) return null;
  const [table] = tables;
  if (
    table.partial !== false ||
    table.parentTableNode !== null ||
    table.sourceGeometry?.locked !== false ||
    table.sourceGeometry.size_protected !== false ||
    table.sourceGeometry.has_caption !== false ||
    table.layoutSource?.object_flags !== 0x6a2211 ||
    table.layoutSource.table_flags !== 1 ||
    !Array.isArray(table.cells)
  )
    return null;
  const cells = table.cells.filter((c) => c.listNode === address.listNode);
  if (cells.length !== 1) return null;
  const [cell] = cells;
  if (
    cell.row !== address.row ||
    cell.column !== address.column ||
    cell.rowSpan !== 1 ||
    cell.columnSpan !== 1 ||
    cell.layoutSource?.protected !== false ||
    cell.sourceTextDirection !== 0 ||
    cell.paragraphs?.length !== 1 ||
    cell.paragraphs[0] !== paragraph ||
    !Number.isSafeInteger(cell.width) ||
    !Number.isSafeInteger(cell.height)
  )
    return null;
  const margins = sourceTableCellInsetUnits(table, cell);
  if (!margins) return null;
  const [left, right, top, bottom] = margins;
  const width = cell.width - left - right;
  const height = cell.height - top - bottom;
  return width > 0 && height > 0 ? { width, height } : null;
}
