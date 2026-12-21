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
  const placement = cellPlacement(content, row, false, 2, grids);
  if (!placement || (placement.run ? !placement.run.units.has(owner) : row.equations.length !== 1))
    return null;
  return placement.reference;
}
