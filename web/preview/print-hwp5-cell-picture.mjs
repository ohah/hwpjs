import { sourceTableCellInsets } from './table-source-insets.mjs';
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
  const wrapped = picture.flow?.textWrap === 0;
  const address = host?.tableCell;
  if (
    hosts.length !== 1 ||
    host.clipped ||
    (wrapped ? !host.text?.startsWith('\ufffc') : host.text !== '\ufffc') ||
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
      (wrapped || cell.paragraphs?.length === 1) &&
      cell.paragraphs?.[0] === paragraph,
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
  if (!wrapped) return { table, address, cell: cells[0], body: body[0], root: roots[0] };
  const source = cells[0];
  const insets = sourceTableCellInsets(table, source);
  const members = content.paragraphs.filter(
    (p) =>
      p.section === section &&
      p.tableCell?.tableNode === address.tableNode &&
      p.tableCell.listNode === address.listNode,
  );
  if (
    !insets ||
    new Set(source.paragraphs).size !== source.paragraphs.length ||
    members.length !== source.paragraphs.length ||
    members.some(
      (p, i) =>
        p.paragraph !== source.paragraphs[i] ||
        p.clipped ||
        typeof p.text !== 'string' ||
        /[\t\ufffc]/u.test(p.text.slice(i === 0 ? 1 : 0)),
    )
  )
    return null;
  return { table, address, wrapped, insets, members };
}

function indexWrappedRows(owner, rows, ordinal, cell, bounds, inkRows) {
  if (!inkRows) return false;
  let index = 0;
  // Bind the complete UTF-16 intervals, including empty paragraphs and soft wraps.
  for (const p of owner.members) {
    let unit = 0;
    do {
      const row = rows[index++];
      if (
        !row ||
        row.numberPrefix ||
        row.memoPane ||
        !Number.isSafeInteger(row.endUnit) ||
        (p.text.length > 0 && row.endUnit === unit) ||
        row.kind !== 'text' ||
        row.pageOrdinal !== ordinal ||
        row.pageClip !== undefined ||
        row.transform !== undefined ||
        row.pageArea !== undefined ||
        row.paragraph !== p.paragraph ||
        row.startUnit !== unit ||
        row.endUnit < unit ||
        row.endUnit > p.text.length ||
        row.text !== p.text.slice(unit, row.endUnit) ||
        inkRows.has(row)
      )
        return false;
      unit = row.endUnit;
      inkRows.set(row, { key: cell.section + ':' + cell.listNode, frame: cell, excluded: bounds });
    } while (unit < p.text.length);
  }
  return index === rows.length;
}

export function placedHwp5CellPicture(owner, picture, layout, sheet) {
  const { section, paragraph } = picture;
  const { table, address } = owner;
  const { ordinal } = sheet;
  const matchesCell = (candidate) =>
    candidate.section === section &&
    candidate.tableNode === address.tableNode &&
    candidate.listNode === address.listNode;
  const cells = (layout.boxes ?? []).filter(matchesCell);
  const [cell] = cells;
  const rows = layout.rows.filter(matchesCell);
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
    !row ||
    (!owner.wrapped && (rows.length !== 1 || row.endUnit !== 1 || row.text !== '\ufffc')) ||
    row.kind !== 'text' ||
    row.paragraph !== paragraph ||
    row.startUnit !== 0 ||
    row.pageOrdinal !== ordinal ||
    row.pageArea !== undefined ||
    row.transform !== undefined ||
    row.pageClip !== undefined ||
    anchors.length !== 1 ||
    anchor.hostParagraph !== table.hostParagraph ||
    anchor.anchorUnit !== table.anchorUnit ||
    anchor.pageArea !== undefined ||
    (anchor.pageOrdinal !== undefined && anchor.pageOrdinal !== ordinal)
  )
    return null;
  return { cell, rows, row, anchor };
}

export function verifyHwp5PrintCellPicture(owner, item, placement, layout, sheet, bounds, inkRows) {
  const { picture, visualBounds } = item;
  const placed = placedHwp5CellPicture(owner, picture, layout, sheet);
  if (
    !placed ||
    placement.cell?.tableNode !== placed.cell.tableNode ||
    placement.cell?.listNode !== placed.cell.listNode
  )
    return false;
  const { cell, rows, row } = placed;
  const { ordinal } = sheet;
  // Text wrapping and alignment can move the marker row. The source
  // padding identifies the unshifted cell-local column in these cases.
  const frame = {
    x: owner.insets ? cell.x + owner.insets.left : row.x,
    y: row.y,
    width: row.width,
    height: row.height,
  };
  const projected = placeFloatingPicture(picture, { paragraph: frame, column: frame });
  // A centered floating marker has no visible glyphs. Still require its
  // single physical row to be visited in the same pass as the bitmap.
  if (!owner.wrapped && owner.insets && inkRows) {
    if (inkRows.has(row)) return false;
    inkRows.set(row, { key: cell.section + ':' + cell.listNode, frame: cell, excluded: bounds });
  }
  const { x, y, width, height } = visualBounds;
  return (
    printBoundsContain(cell, x, y, x + width, y + height) &&
    printBoundsContain(cell, ...bounds) &&
    printBoundsContain(sheet, ...bounds) &&
    projected.state === 'placed' &&
    ['x', 'y', 'width', 'height'].every((key) => projected.rectangle[key] === item[key]) &&
    (!owner.wrapped || indexWrappedRows(owner, rows, ordinal, cell, bounds, inkRows))
  );
}
