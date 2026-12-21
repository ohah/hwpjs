import { inlineCellReference, mergedCellInterior } from './merged-inline-cell.mjs';
import { hwp5CellEquationOwner } from './hwp5-equation-cell.mjs';

// Match a direct cell paragraph to its one physical list before using the
// measured cell rectangle for any inline object.
export function inlineCellOwner(content, host, flow, { verifyParagraphs } = {}) {
  const ref = host.tableCell;
  if (
    !ref ||
    content.format !== 'hwpx' ||
    content.limited ||
    flow.host !== 'other' ||
    flow.top_level !== false ||
    !Array.isArray(content.tables) ||
    ![ref.tableNode, ref.listNode, ref.row, ref.column].every(
      (n) => Number.isSafeInteger(n) && n >= 0,
    )
  )
    return null;
  const tables = content.tables.filter(
    (t) => t.section === host.section && t.tableNode === ref.tableNode,
  );
  const [table] = tables;
  if (
    tables.length !== 1 ||
    table.partial !== false ||
    table.parentTableNode !== null ||
    table.parentListNode !== null ||
    table.sourceGeometry?.geometry?.treat_as_character !== true ||
    !Array.isArray(table.cells)
  )
    return null;
  const cells = table.cells.filter(
    (c) => c.listNode === ref.listNode || c.paragraphs?.includes(host.paragraph),
  );
  const [cell] = cells;
  return cells.length === 1 &&
    cell.listNode === ref.listNode &&
    cell.row === ref.row &&
    cell.column === ref.column &&
    cell.rowSpan === ref.rowSpan &&
    cell.columnSpan === ref.columnSpan &&
    cell.sourceTextDirection === 0 &&
    cell.sourceLineWrap === 0 &&
    Array.isArray(cell.paragraphs) &&
    (!verifyParagraphs || verifyParagraphs(cell.paragraphs)) &&
    cell.paragraphs.filter((p) => p === host.paragraph).length === 1
    ? { table, cell }
    : null;
}

// Page and column bounds alone cannot prove an object stays inside its cell.
// Reject repeated or fragmented boxes until their clipping policy is known.
export function inlineCellBox(ref, row, boxes) {
  if (
    row.tableNode !== ref.tableNode ||
    row.listNode !== ref.listNode ||
    row.pageClip !== undefined ||
    row.transform !== undefined ||
    !Array.isArray(boxes)
  )
    return null;
  const cells = boxes.filter(
    (b) =>
      b.section === row.section && b.tableNode === ref.tableNode && b.listNode === ref.listNode,
  );
  const [box] = cells;
  const valid =
    cells.length === 1 &&
    row.pageOrdinal === box.pageOrdinal &&
    row.columnOrdinal === box.columnOrdinal &&
    box.pageClip === undefined &&
    box.transform === undefined &&
    [box.x, box.y, box.width, box.height].every(Number.isFinite) &&
    box.width > 0 &&
    box.height > 0;
  if (!valid) return null;
  return ref.mergedGrid ? mergedCellInterior(ref, box, boxes) : box;
}

export function fitsInlineCell(box, rect) {
  const tolerance = 1e-7;
  return (
    !!box &&
    rect.x >= box.x - tolerance &&
    rect.y >= box.y - tolerance &&
    rect.x + rect.width <= box.x + box.width + tolerance &&
    rect.y + rect.height <= box.y + box.height + tolerance
  );
}

// The display proof ties the atom to one current grid location. Native
// capture independently checks the underlying editable owner and locks.
export function supportedCellEquation(content, paragraph, flow, node, unit, options) {
  return equationCellReference(content, paragraph, flow, node, unit, options) !== null;
}

export function equationCellReference(content, paragraph, flow, node, unit, options) {
  const ref = paragraph.tableCell;
  if (content.format === 'hwp5') {
    return hwp5CellEquationOwner(content, paragraph, node, unit, flow) ? ref : null;
  }
  if (paragraph.inlinePrintEquationNodes?.includes(node)) return null;
  const cell = inlineCellOwner(content, paragraph, flow, options);
  if (!cell) return null;
  const owners = paragraph.cellPrintEquations?.filter(
    (entry) => entry.node === node || entry.unit === unit,
  );
  if (owners?.length !== 1) return null;
  const [owner] = owners;
  if (
    owner.node !== node ||
    owner.unit !== unit ||
    owner.tableNode !== ref.tableNode ||
    owner.listNode !== ref.listNode
  )
    return null;
  return inlineCellReference(ref, cell, options?.grids);
}
