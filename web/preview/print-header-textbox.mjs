import { createPageAreaDeclarationSelection } from './page-area-declaration-selection.mjs';
import { partitionPageAreaOwnership } from './page-area-ownership.mjs';
import { printBoundsContain } from './print-page-scene.mjs';
import { originalTableCellTextbox } from './print-table-cell-textbox.mjs';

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
  const owner = originalTableCellTextbox(content, row);
  if (!owner || owner.cell.paragraphs.length !== 1) return null;
  const { section } = row;
  const { address, table } = owner;
  const headerFlows = content.paragraphFlows.filter(
    (candidate) => candidate.section === section && candidate.paragraph === table.hostParagraph,
  );
  const header = headerFlows[0];
  const declarations = (content.pageAreaDeclarations ?? []).filter(
    (item) => item.section === section && item.sourceElement === header?.page_area?.owner_node,
  );
  if (
    headerFlows.length !== 1 ||
    header.host !== 'header' ||
    !header.page_area ||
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
  const inherited = new Map();
  for (const item of layout.inheritedHeaderPages ?? []) {
    if (!item || inherited.has(item.pageOrdinal) || !pages.has(item.pageOrdinal)) return null;
    inherited.set(item.pageOrdinal, item);
  }
  const headerSections = new Set(
    owner.groups.filter((group) => group.host === 'header').map((group) => group.section),
  );
  const ordinals = [];
  let previousSource;
  for (const page of layout.pages) {
    if (headerSections.has(page.section)) previousSource = page.section;
    const instance = inherited.get(page.ordinal);
    if (
      instance &&
      (instance.sourceSection !== previousSource ||
        instance.sheetSection !== page.section ||
        headerSections.has(page.section) ||
        !page.header)
    )
      return null;
    const selected = selection.select(
      instance ? { ...page, section: instance.sourceSection } : page,
    );
    if (selected.state !== 'selected') return null;
    const header = selected.areas.find((area) => area.host === 'header');
    if (
      instance &&
      (!header ||
        header.area.owner_node !== instance.ownerNode ||
        header.area.list_node !== instance.listNode)
    )
      return null;
    if (header === owner.group) ordinals.push(page.ordinal);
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
  headerTableOverhangs,
) {
  const { section, pageOrdinal, sheetSection } = placement;
  const { address, declaration } = owner;
  if (
    !selectedPages?.includes(pageOrdinal) ||
    section !== declaration.section ||
    row.sheetSection !== sheetSection ||
    placement.pageArea !== 'header' ||
    row.pageArea !== 'header'
  )
    return false;
  const sheet = layout.pages.find(
    (page) => page.section === (sheetSection ?? section) && page.ordinal === pageOrdinal,
  );
  const cells = (layout.boxes ?? []).filter(
    (box) =>
      box.section === section &&
      box.pageOrdinal === pageOrdinal &&
      box.sheetSection === sheetSection &&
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
    (headerTableOverhangs?.has(cell)
      ? printBoundsContain(sheet.paper, ...bounds) &&
        bounds[1] >= sheet.header.y &&
        bounds[3] <= sheet.header.y + sheet.header.height
      : printBoundsContain(sheet.header, ...bounds))
  );
}
