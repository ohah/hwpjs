import { cellBox, insertionBox, pendingBox } from './hwp5-inline-cell-box.mjs';

export function hwp5EquationCellBox(content, target) {
  return content?.cellEquationInsertionAvailable === true ? insertionBox(content, target) : null;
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
  return cellBox(content, row) !== null;
}
