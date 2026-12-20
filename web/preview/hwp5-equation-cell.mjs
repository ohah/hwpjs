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
  if (typeof row.text !== 'string' || row.text.includes('\ufffc')) return null;
  if (
    target.owner !==
    `section:${section}:table:${row.tableCell?.tableNode}:list:${row.tableCell?.listNode}`
  )
    return null;
  return cellBox(content, row, true);
}

// Splitting a paragraph retains its original first member. Later members
// are generated until the writer materializes the complete LIST. Only a
// fresh caret may use those references. Existing objects need physical IDs.
function cellMembers(content, row, cell, inserting) {
  const address = row.tableCell;
  const indices = cell.paragraphs;
  if (!Array.isArray(indices) || !indices.length || !Number.isSafeInteger(indices[0])) return false;
  const belongs = (p) =>
    p.section === row.section &&
    (p.list_node === address.listNode ||
      (p.paragraph >= indices[0] && p.paragraph < indices[0] + indices.length));
  const members = content.paragraphs.filter(
    (p) =>
      p.section === row.section &&
      (p.tableCell?.listNode === address.listNode || p.paragraph === row.paragraph),
  );
  if (members.length !== indices.length || !members.includes(row)) return false;
  if (indices.length === 1)
    return (
      indices[0] === row.paragraph &&
      row.currentReference?.kind === 'original' &&
      (inserting || row.currentReference.id === String(address.listNode + 1))
    );
  if (!Array.isArray(content.currentParagraphFlows)) return false;
  const flows = new Map();
  for (const flow of content.currentParagraphFlows) {
    if (!belongs(flow)) continue;
    if (flow.list_node !== address.listNode) return false;
    if (flows.has(flow.paragraph)) return false;
    flows.set(flow.paragraph, flow);
  }
  if (flows.size !== indices.length) return false;
  const seen = new Set();
  let previousNode;
  const tail = members[1].currentReference?.kind;
  return members.every((member, i) => {
    const a = member.tableCell;
    const ref = member.currentReference;
    const flow = flows.get(member.paragraph);
    if (
      !a ||
      a.tableNode !== address.tableNode ||
      a.listNode !== address.listNode ||
      a.row !== cell.row ||
      a.column !== cell.column ||
      a.rowSpan !== 1 ||
      a.columnSpan !== 1 ||
      indices[i] !== member.paragraph ||
      member.paragraph !== indices[0] + i ||
      member.createdCell ||
      member.drawingText ||
      member.drawingCaption ||
      member.clipped ||
      member.tableCaption ||
      member.pageArea ||
      member.noteBody ||
      typeof member.text !== 'string' ||
      !ref ||
      ref.section !== row.section ||
      ref.kind !== (i === 0 ? 'original' : tail) ||
      ref.scope !== row.currentReference.scope ||
      ref.epoch !== row.currentReference.epoch ||
      flow?.host !== 'table_cell' ||
      flow.top_level !== false ||
      (member !== row && member.text.includes('\ufffc'))
    )
      return false;
    const key = ref.kind + ':' + ref.id;
    if (seen.has(key)) return false;
    seen.add(key);
    if (ref.kind === 'original') {
      const node = flow.source_node;
      if (!Number.isSafeInteger(node) || String(node) !== ref.id) return false;
      if (i === 0) {
        if (node !== address.listNode + 1) return false;
      } else {
        // The source profile excludes line caches. Ordinary members have
        // a header, text and runs. Empty members can omit the text record.
        const prior = members[i - 1];
        const span = node - previousNode;
        const expected = prior === row && !inserting ? 5 : 3;
        if (span !== expected && !(span === 2 && prior.text === '')) return false;
      }
      previousNode = node;
      return true;
    }
    return (
      inserting &&
      ref.kind === 'generated' &&
      flow.source_node === null &&
      typeof ref.id === 'string' &&
      /^[1-9][0-9]{0,9}$/.test(ref.id) &&
      Number(ref.id) <= 0xffffffff
    );
  });
}

function cellBox(content, row, inserting = false) {
  const { section } = row;
  const address = row.tableCell;
  if (
    !address ||
    row.createdCell ||
    row.drawingText ||
    row.drawingCaption ||
    row.currentReference?.section !== section ||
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
    !cellMembers(content, row, cell, inserting)
  )
    return null;
  const margins = sourceTableCellInsetUnits(table, cell);
  return availableBox(cell, margins);
}

// The freshly inserted table has no physical LIST yet. Resolve only the
// current logical cell. Native independently verifies the serialized table.
export function hwp5PendingEquationBox(content, caret) {
  const selector = caret?.selector;
  const point = selector?.created_cell;
  if (
    !point ||
    content?.format !== 'hwp5' ||
    content.createdCellEquationInsertionAvailable !== true ||
    content.cellEquationInsertionAvailable !== true ||
    !Array.isArray(content.createdTables)
  )
    return null;
  const tables = content.createdTables.filter((t) => t.section === selector.section);
  if (
    tables.length !== 1 ||
    tables[0].identity !== point.identity ||
    !Array.isArray(tables[0].cells)
  )
    return null;
  const cells = tables[0].cells.filter((c) => c.row === point.row && c.column === point.column);
  const cell = cells[0];
  if (
    cells.length !== 1 ||
    typeof cell.text !== 'string' ||
    cell.text !== caret.expected_text ||
    !Number.isSafeInteger(caret.unit) ||
    caret.unit < 0 ||
    caret.unit > cell.text.length
  )
    return null;
  return availableBox(cell, cell.createdCellInsets?.effective);
}

function availableBox(cell, margins) {
  if (
    !Number.isSafeInteger(cell.width) ||
    !Number.isSafeInteger(cell.height) ||
    !Array.isArray(margins) ||
    margins.length !== 4 ||
    !margins.every((v) => Number.isSafeInteger(v) && v >= 0)
  )
    return null;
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
  return cellBox(content, row) !== null;
}
