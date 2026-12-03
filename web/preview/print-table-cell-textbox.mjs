import { printBoundsContain } from './print-page-scene.mjs';

export function originalTableCellTextbox(content, row) {
  if (content.format !== 'hwpx' || content.tableBindingsErrors?.length) return null;
  const { section, hostParagraph, anchorUnit } = row;
  const hosts = content.paragraphs.filter(
    (p) => p.section === section && p.paragraph === hostParagraph,
  );
  const [host] = hosts;
  const address = host?.tableCell;
  if (
    hosts.length !== 1 ||
    host.clipped ||
    host.drawingCaption ||
    host.drawingText ||
    host.tableCaption ||
    host.text?.[anchorUnit] !== '\ufffc' ||
    !address ||
    address.rowSpan !== 1 ||
    address.columnSpan !== 1
  )
    return null;
  const tables = (content.tables ?? []).filter(
    (table) => table.section === section && table.tableNode === address.tableNode,
  );
  const [table] = tables;
  const cells = table?.cells?.filter(
    (cell) =>
      cell.listNode === address.listNode &&
      cell.row === address.row &&
      cell.column === address.column &&
      cell.rowSpan === address.rowSpan &&
      cell.columnSpan === address.columnSpan &&
      cell.paragraphs?.filter((paragraph) => paragraph === hostParagraph).length === 1,
  );
  if (tables.length !== 1 || cells?.length !== 1) return null;
  const roots = content.paragraphs.filter(
    (p) => p.section === section && p.paragraph === table.hostParagraph,
  );
  const [root] = roots;
  if (
    roots.length !== 1 ||
    root.clipped ||
    root.tableCell ||
    root.drawingText ||
    root.drawingCaption ||
    root.tableCaption ||
    root.text?.[table.anchorUnit] !== '\ufffc'
  )
    return null;
  return { address, table, cell: cells[0] };
}

export function printBodyTableCellTextboxOwner(content, row, flow) {
  if (
    flow?.host !== 'other' ||
    flow.top_level !== false ||
    flow.page_area != null ||
    row.source.caption != null ||
    row.source.flow?.text_wrap !== 3
  )
    return null;
  const owner = originalTableCellTextbox(content, row);
  if (!owner) return null;
  const rootFlows = content.paragraphFlows.filter(
    (candidate) =>
      candidate.section === row.section && candidate.paragraph === owner.table.hostParagraph,
  );
  const [rootFlow] = rootFlows;
  return rootFlows.length === 1 &&
    rootFlow.host === 'body' &&
    rootFlow.top_level === true &&
    rootFlow.page_area == null
    ? owner
    : null;
}

export function verifyPrintBodyTableCellTextbox(owner, placement, text, bounds, layout) {
  const { section, pageOrdinal } = placement;
  const { address, table } = owner;
  const boxes = (layout.boxes ?? []).filter(
    (box) =>
      box.section === section &&
      box.tableNode === address.tableNode &&
      box.listNode === address.listNode,
  );
  const [box] = boxes;
  const anchors = (layout.tableAnchors ?? []).filter(
    (anchor) => anchor.section === section && anchor.tableNode === address.tableNode,
  );
  const [anchor] = anchors;
  const hostRows = layout.rows.filter(
    (row) =>
      row.section === section &&
      row.pageOrdinal === pageOrdinal &&
      row.paragraph === placement.hostParagraph &&
      row.startUnit <= placement.anchorUnit &&
      placement.anchorUnit < row.endUnit,
  );
  const [host] = hostRows;
  return (
    boxes.length === 1 &&
    box.pageOrdinal === pageOrdinal &&
    box.pageArea === undefined &&
    !box.continuesBefore &&
    !box.continuesAfter &&
    box.transform === undefined &&
    box.pageClip === undefined &&
    anchors.length === 1 &&
    anchor.pageArea === undefined &&
    (anchor.pageOrdinal === undefined || anchor.pageOrdinal === pageOrdinal) &&
    anchor.hostParagraph === table.hostParagraph &&
    anchor.anchorUnit === table.anchorUnit &&
    hostRows.length === 1 &&
    host.kind === 'text' &&
    host.pageArea === undefined &&
    host.tableNode === address.tableNode &&
    host.listNode === address.listNode &&
    host.transform === undefined &&
    host.pageClip === undefined &&
    host.text[placement.anchorUnit - host.startUnit] === '\ufffc' &&
    placement.pageArea === undefined &&
    text.pageArea === undefined &&
    printBoundsContain(box, ...bounds)
  );
}
