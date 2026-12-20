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
  if (row.text.includes('\ufffc')) return null;
  if (
    target.owner !==
    `section:${section}:table:${row.tableCell?.tableNode}:list:${row.tableCell?.listNode}`
  )
    return null;
  return cellBox(content, row);
}

function cellBox(content, row) {
  const { section, paragraph } = row;
  const address = row.tableCell;
  if (
    !address ||
    row.createdCell ||
    row.drawingText ||
    row.drawingCaption ||
    row.currentReference?.kind !== 'original' ||
    row.currentReference.section !== section ||
    address.rowSpan !== 1 ||
    address.columnSpan !== 1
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

// Bind the display unit back to the original LIST via the independent
// physical equation site and the current paragraph flow.
export function hwp5CellEquationOwner(content, row, node, unit, flow = undefined) {
  const cell = row.tableCell;
  if (
    content?.format !== 'hwp5' ||
    content.limited ||
    content.window ||
    !cell ||
    !Array.isArray(content.tables) ||
    !Array.isArray(content.paragraphs) ||
    row.selectionOwner !== null ||
    row.clipped ||
    row.tableCaption ||
    row.noteBody ||
    row.pageArea ||
    row.inlinePrintEquationNodes?.includes(node) ||
    row.floatingEquationFrames?.some((frame) => frame.node === node) ||
    row.cellPrintEquations?.length !== 1 ||
    row.equations?.length !== 1 ||
    row.equations[0].unit !== unit ||
    row.equations[0].node !== node ||
    row.text?.[unit] !== '\ufffc'
  )
    return false;
  const owner = row.cellPrintEquations[0];
  if (
    !Number.isSafeInteger(owner.paragraphNode) ||
    owner.node !== node ||
    owner.unit !== unit ||
    owner.tableNode !== cell.tableNode ||
    owner.listNode !== cell.listNode ||
    row.currentReference?.id !== String(owner.paragraphNode)
  )
    return false;
  if (!flow) {
    const flows = content.currentParagraphFlows?.filter(
      (entry) => entry.section === row.section && entry.paragraph === row.paragraph,
    );
    if (flows?.length !== 1) return false;
    flow = flows[0];
  }
  if (
    flow.host !== 'table_cell' ||
    flow.top_level !== false ||
    flow.source_node !== owner.paragraphNode ||
    flow.list_node !== cell.listNode ||
    flow.section !== row.section ||
    flow.paragraph !== row.paragraph
  )
    return false;
  const members = content.paragraphs.filter(
    (p) =>
      p.section === row.section &&
      (p.paragraph === row.paragraph || p.tableCell?.listNode === cell.listNode),
  );
  if (members.length !== 1 || members[0] !== row) return false;
  return cellBox(content, row) !== null;
}
