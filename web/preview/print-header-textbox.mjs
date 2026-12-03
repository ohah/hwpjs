import { printBoundsContain } from './print-page-scene.mjs';

export function printHeaderTextboxOwner(content, row, flow) {
  if (
    content.format !== 'hwpx' ||
    flow?.host !== 'header' ||
    flow.top_level !== false ||
    flow.page_area != null ||
    row.source.caption != null ||
    row.source.flow?.text_wrap !== 3 ||
    content.pageAreaDeclarationErrors?.length ||
    content.tableBindingsErrors?.length
  )
    return null;
  const { section, hostParagraph, anchorUnit } = row;
  const hosts = content.paragraphs.filter(
    (p) => p.section === section && p.paragraph === hostParagraph,
  );
  const host = hosts[0];
  const address = host?.tableCell;
  if (
    hosts.length !== 1 ||
    host.clipped ||
    host.drawingCaption ||
    host.drawingText ||
    host.text?.[anchorUnit] !== '\ufffc' ||
    !address ||
    address.rowSpan !== 1 ||
    address.columnSpan !== 1
  )
    return null;
  const tables = (content.tables ?? []).filter(
    (table) => table.section === section && table.tableNode === address.tableNode,
  );
  const table = tables[0];
  const cells = table?.cells?.filter(
    (cell) =>
      cell.listNode === address.listNode &&
      cell.row === address.row &&
      cell.column === address.column &&
      cell.paragraphs?.length === 1 &&
      cell.paragraphs[0] === hostParagraph,
  );
  if (tables.length !== 1 || cells?.length !== 1) return null;
  const headerFlows = content.paragraphFlows.filter(
    (candidate) =>
      candidate.section === section && candidate.host === 'header' && candidate.page_area,
  );
  const header = headerFlows[0];
  const headerParagraphs = content.paragraphs.filter(
    (p) => p.section === section && p.paragraph === table.hostParagraph,
  );
  const declarations = (content.pageAreaDeclarations ?? []).filter(
    (item) => item.section === section && item.sourceElement === header?.page_area?.owner_node,
  );
  if (
    headerFlows.length !== 1 ||
    header.paragraph !== table.hostParagraph ||
    headerParagraphs.length !== 1 ||
    headerParagraphs[0].text?.[table.anchorUnit] !== '\ufffc' ||
    declarations.length !== 1
  )
    return null;
  return { address, declaration: declarations[0] };
}

export function verifyPrintHeaderTextbox(owner, placement, row, bounds, layout) {
  const { section, pageOrdinal } = placement;
  const { address, declaration } = owner;
  const sheets = layout?.pages?.filter((page) => page.section === section);
  if (
    layout?.pageAreaSelectionPolicy !== 'rhwp-declaration-start' ||
    sheets?.length !== 1 ||
    sheets[0].ordinal !== pageOrdinal ||
    sheets[0].hideFirstHeader ||
    placement.pageArea !== 'header' ||
    row.pageArea !== 'header'
  )
    return false;
  const declarations = (layout.pageAreaDeclarationPages ?? []).filter(
    (item) =>
      item.section === section &&
      item.sourceElement === declaration.sourceElement &&
      item.sourceControl === declaration.sourceControl &&
      item.paragraph === declaration.paragraph &&
      item.unit === declaration.unit &&
      item.pageOrdinal === pageOrdinal,
  );
  const cells = (layout.boxes ?? []).filter(
    (box) =>
      box.section === section &&
      box.pageOrdinal === pageOrdinal &&
      box.pageArea === 'header' &&
      box.tableNode === address.tableNode &&
      box.listNode === address.listNode,
  );
  const [cell] = cells;
  return (
    declarations.length === 1 &&
    cells.length === 1 &&
    cell.transform === undefined &&
    cell.pageClip === undefined &&
    printBoundsContain(cell, ...bounds) &&
    printBoundsContain(sheets[0].header, ...bounds)
  );
}
