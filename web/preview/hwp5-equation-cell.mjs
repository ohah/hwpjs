import { hwp5SourceCell, insertionBox, pendingBox } from './hwp5-inline-cell-box.mjs';

export function hwp5EquationCellBox(content, target) {
  return content?.cellEquationInsertionAvailable === true
    ? insertionBox(content, target, content.mergedCellEquationInsertionAvailable === true)
    : null;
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
  return hwp5EquationCellReference(content, row, node, unit, flow) !== null;
}

export function hwp5EquationCellReference(content, row, node, unit, flow) {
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
    !Array.isArray(row.cellPrintEquations) ||
    !Array.isArray(row.equations) ||
    row.equations.length !== row.cellPrintEquations.length ||
    row.text?.[unit] !== '\ufffc'
  )
    return null;
  const index = row.equations.findIndex((eq) => eq.unit === unit && eq.node === node);
  const owner = row.cellPrintEquations[index];
  if (
    !owner ||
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
  return hwp5SourceCell(content, row) ? cell : null;
}
