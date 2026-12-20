// An OLE alternative in a cell is owned by the cell paragraph. The table's
// body anchor is a separate object and must never become the chart anchor.
export function supportedChartHost(content, host, flow, ole) {
  const ref = host.tableCell;
  if (!ref) return flow.host === 'body' && flow.top_level === true;
  if (
    content.format !== 'hwpx' ||
    content.limited ||
    flow.host !== 'other' ||
    flow.top_level !== false ||
    !Array.isArray(content.tables) ||
    ![ref.tableNode, ref.listNode, ref.row, ref.column].every(
      (n) => Number.isSafeInteger(n) && n >= 0,
    ) ||
    ole?.source?.transform_identity !== true ||
    ole.source.geometry?.treat_as_character !== true ||
    ole.source.geometry.horizontal_offset !== 0 ||
    ole.source.geometry.vertical_offset !== 0
  )
    return false;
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
    return false;
  const cells = table.cells.filter(
    (c) => c.listNode === ref.listNode || c.paragraphs?.includes(host.paragraph),
  );
  const [cell] = cells;
  return (
    cells.length === 1 &&
    cell.listNode === ref.listNode &&
    cell.row === ref.row &&
    cell.column === ref.column &&
    cell.rowSpan === 1 &&
    cell.columnSpan === 1 &&
    ref.rowSpan === 1 &&
    ref.columnSpan === 1 &&
    cell.sourceTextDirection === 0 &&
    cell.sourceLineWrap === 0 &&
    Array.isArray(cell.paragraphs) &&
    cell.paragraphs.filter((p) => p === host.paragraph).length === 1
  );
}

// Page and column bounds alone cannot prove a chart stays inside its cell.
// Reject repeated or fragmented boxes until their clipping policy is known.
export function fitsChartCell(ref, row, boxes, rect) {
  if (
    row.tableNode !== ref.tableNode ||
    row.listNode !== ref.listNode ||
    row.pageClip !== undefined ||
    row.transform !== undefined ||
    !Array.isArray(boxes)
  )
    return false;
  const cells = boxes.filter(
    (b) =>
      b.section === row.section && b.tableNode === ref.tableNode && b.listNode === ref.listNode,
  );
  const [box] = cells;
  const tolerance = 1e-7;
  return (
    cells.length === 1 &&
    row.pageOrdinal === box.pageOrdinal &&
    row.columnOrdinal === box.columnOrdinal &&
    box.pageClip === undefined &&
    box.transform === undefined &&
    [box.x, box.y, box.width, box.height].every(Number.isFinite) &&
    box.width > 0 &&
    box.height > 0 &&
    rect.x >= box.x - tolerance &&
    rect.y >= box.y - tolerance &&
    rect.x + rect.width <= box.x + box.width + tolerance &&
    rect.y + rect.height <= box.y + box.height + tolerance
  );
}
