import { placeFloatingPicture } from './picture-placement.mjs';
import { printBoundsContain } from './print-page-scene.mjs';

export function hwp5PrintCellPictureOwner(content, picture, flow) {
  if (flow?.host !== 'table_cell' || flow.top_level !== false || picture.anchorUnit !== 0)
    return null;
  const { section, paragraph } = picture;
  const hosts = content.paragraphs.filter(
    (p) => p.section === section && p.paragraph === paragraph,
  );
  const [host] = hosts;
  const address = host?.tableCell;
  if (
    hosts.length !== 1 ||
    host.clipped ||
    host.text !== '\ufffc' ||
    !address ||
    address.listNode !== flow.list_node ||
    address.rowSpan !== 1 ||
    address.columnSpan !== 1
  )
    return null;
  const tables = (content.tables ?? []).filter(
    (table) => table.section === section && table.tableNode === address.tableNode,
  );
  const [table] = tables;
  if (tables.length !== 1 || table.partial || table.parentTableNode != null) return null;
  const cells = table.cells.filter(
    (cell) =>
      cell.listNode === address.listNode &&
      cell.row === address.row &&
      cell.column === address.column &&
      cell.rowSpan === 1 &&
      cell.columnSpan === 1 &&
      cell.paragraphs?.length === 1 &&
      cell.paragraphs[0] === paragraph,
  );
  const roots = content.currentParagraphFlows.filter(
    (source) => source.section === section && source.paragraph === table.hostParagraph,
  );
  const body = content.paragraphs.filter(
    (p) => p.section === section && p.paragraph === table.hostParagraph,
  );
  if (
    cells.length !== 1 ||
    roots.length !== 1 ||
    roots[0].top_level !== true ||
    roots[0].host !== 'body' ||
    body.length !== 1 ||
    body[0].clipped ||
    body[0].tableCell ||
    body[0].text?.[table.anchorUnit] !== '\ufffc'
  )
    return null;
  return { table, address };
}

export function verifyHwp5PrintCellPicture(owner, item, placement, layout, sheet, bounds) {
  const { picture, visualBounds } = item;
  const { section, paragraph } = picture;
  const { table, address } = owner;
  const { ordinal } = sheet;
  const matchesCell = (candidate) =>
    candidate.section === section &&
    candidate.tableNode === address.tableNode &&
    candidate.listNode === address.listNode;
  const cells = (layout.boxes ?? []).filter(matchesCell);
  const [cell] = cells;
  const rows = layout.rows.filter((row) => matchesCell(row) && row.paragraph === paragraph);
  const [row] = rows;
  const anchors = (layout.tableAnchors ?? []).filter(
    (anchor) => anchor.section === section && anchor.tableNode === address.tableNode,
  );
  const [anchor] = anchors;
  if (
    cells.length !== 1 ||
    cell.pageOrdinal !== ordinal ||
    cell.pageArea !== undefined ||
    cell.transform !== undefined ||
    cell.pageClip !== undefined ||
    cell.continuesBefore ||
    cell.continuesAfter ||
    rows.length !== 1 ||
    row.kind !== 'text' ||
    row.text !== '\ufffc' ||
    row.startUnit !== 0 ||
    row.endUnit !== 1 ||
    row.pageOrdinal !== ordinal ||
    row.pageArea !== undefined ||
    row.transform !== undefined ||
    row.pageClip !== undefined ||
    anchors.length !== 1 ||
    anchor.hostParagraph !== table.hostParagraph ||
    anchor.anchorUnit !== table.anchorUnit ||
    anchor.pageArea !== undefined ||
    (anchor.pageOrdinal !== undefined && anchor.pageOrdinal !== ordinal) ||
    placement.cell?.tableNode !== cell.tableNode ||
    placement.cell?.listNode !== cell.listNode
  )
    return false;
  const frame = { x: row.x, y: row.y, width: row.width, height: row.height };
  const projected = placeFloatingPicture(picture, { paragraph: frame, column: frame });
  const { x, y, width, height } = visualBounds;
  return (
    printBoundsContain(cell, x, y, x + width, y + height) &&
    printBoundsContain(cell, ...bounds) &&
    printBoundsContain(sheet, ...bounds) &&
    projected.state === 'placed' &&
    ['x', 'y', 'width', 'height'].every((key) => projected.rectangle[key] === item[key])
  );
}
