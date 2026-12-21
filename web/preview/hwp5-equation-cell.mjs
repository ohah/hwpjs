import { cellPlacement, insertionBox, pendingBox } from './hwp5-inline-cell-box.mjs';

export function hwp5EquationCellBox(content, target) {
  if (content?.cellEquationInsertionAvailable !== true) return null;
  const grids = content.mergedCellEquationInsertionAvailable === true ? new Map() : undefined;
  return insertionBox(content, target, grids);
}

export function hwp5PendingEquationBox(content, caret) {
  return content?.cellEquationInsertionAvailable === true &&
    content.createdCellEquationInsertionAvailable === true
    ? pendingBox(content, caret)
    : null;
}

// Bind the display unit back to the original LIST via the independent
// physical equation site and the current paragraph flow.
export function hwp5CellEquationOwner(content, row, node, unit, flow = undefined) {
  return hwp5EquationCellReference(content, row, node, unit, flow, new Map()) !== null;
}

export function hwp5EquationCellReference(content, row, node, unit, flow, grids) {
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
    return null;
  const owner = row.cellPrintEquations[0];
  if (
    !Number.isSafeInteger(owner.paragraphNode) ||
    owner.node !== node ||
    owner.unit !== unit ||
    owner.tableNode !== cell.tableNode ||
    owner.listNode !== cell.listNode ||
    row.currentReference?.id !== String(owner.paragraphNode)
  )
    return null;
  if (!flow) {
    const flows = content.currentParagraphFlows?.filter(
      (entry) => entry.section === row.section && entry.paragraph === row.paragraph,
    );
    if (flows?.length !== 1) return null;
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
    return null;
  return cellPlacement(content, row, false, 2, grids)?.reference ?? null;
}
