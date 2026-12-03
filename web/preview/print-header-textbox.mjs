import { createPageAreaDeclarationSelection } from './page-area-declaration-selection.mjs';
import { partitionPageAreaOwnership } from './page-area-ownership.mjs';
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
    (candidate) => candidate.section === section && candidate.paragraph === table.hostParagraph,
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
    header.host !== 'header' ||
    !header.page_area ||
    headerParagraphs.length !== 1 ||
    headerParagraphs[0].clipped ||
    headerParagraphs[0].text?.[table.anchorUnit] !== '\ufffc' ||
    declarations.length !== 1
  )
    return null;
  const partition = partitionPageAreaOwnership(content);
  if (partition.state !== 'partitioned') return null;
  const group = partition.areas.find(
    (item) =>
      item.section === section &&
      item.host === 'header' &&
      item.area.owner_node === header.page_area.owner_node &&
      item.area.list_node === header.page_area.list_node,
  );
  if (!group?.tables.includes(table) || !group.drawings.includes(row)) return null;
  return {
    address,
    declaration: declarations[0],
    group,
    groups: partition.areas,
    declarations: content.pageAreaDeclarations,
  };
}

const declarationFields = [
  'section',
  'sourceElement',
  'sourceControl',
  'paragraph',
  'unit',
  'affinity',
];

/** Physical ordinals of the active header; null denotes an unverified selection. */
export function printHeaderTextboxPages(owner, layout) {
  const declarations = layout?.pageAreaDeclarationPages;
  if (
    layout?.pageAreaSelectionPolicy !== 'rhwp-declaration-start' ||
    !Array.isArray(layout.pages) ||
    !Array.isArray(owner?.declarations) ||
    !Array.isArray(declarations) ||
    declarations.length !== owner.declarations.length ||
    !owner.groups?.includes(owner.group) ||
    owner.group.section !== owner.declaration.section ||
    owner.group.area.owner_node !== owner.declaration.sourceElement ||
    !owner.declarations.includes(owner.declaration)
  )
    return null;
  const pages = new Map();
  for (const page of layout.pages) {
    if (!page || pages.has(page.ordinal)) return null;
    pages.set(page.ordinal, page);
  }
  // The binder preserves source order, which also breaks same-page declaration ties.
  for (const [index, declaration] of declarations.entries()) {
    const source = owner.declarations[index];
    if (
      !declaration ||
      !source ||
      pages.get(declaration.pageOrdinal)?.section !== declaration.section ||
      !declarationFields.every((key) => declaration[key] === source[key])
    )
      return null;
  }
  const selection = createPageAreaDeclarationSelection(owner.groups, {
    state: 'bound',
    declarations,
  });
  if (selection.state !== 'prepared') return null;
  const ordinals = [];
  for (const page of layout.pages) {
    const selected = selection.select(page);
    if (selected.state !== 'selected') return null;
    if (selected.areas.includes(owner.group)) ordinals.push(page.ordinal);
  }
  return ordinals;
}

export function verifyPrintHeaderTextbox(
  owner,
  placement,
  row,
  bounds,
  layout,
  selectedPages = printHeaderTextboxPages(owner, layout),
) {
  const { section, pageOrdinal } = placement;
  const { address, declaration } = owner;
  if (
    !selectedPages?.includes(pageOrdinal) ||
    section !== declaration.section ||
    placement.pageArea !== 'header' ||
    row.pageArea !== 'header'
  )
    return false;
  const sheet = layout.pages.find(
    (page) => page.section === section && page.ordinal === pageOrdinal,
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
    !!sheet &&
    cells.length === 1 &&
    cell.transform === undefined &&
    cell.pageClip === undefined &&
    printBoundsContain(cell, ...bounds) &&
    printBoundsContain(sheet.header, ...bounds)
  );
}
