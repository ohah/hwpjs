import { matchesSpanningPictureCell } from '../../js/hwpx-spanning-picture-cell.mjs';
import { hwpUnitPixels } from './hwp-units.mjs';
import { sourceTableCellInsets } from './table-source-insets.mjs';
import { printBoundsContain } from './print-page-scene.mjs';

// Qualify the same direct one-paragraph cell that accepts new HWPX pictures.
// Other structures retain their existing picture and table coverage checks.
export function hwpxInlineCellOwner(content, picture, hosts) {
  const { section, paragraph, anchorUnit } = picture;
  const members = hosts.find(section, paragraph);
  const host = members.first;
  const address = host?.tableCell;
  if (!address) return null;
  const tables = (content.tables ?? []).filter(
    (t) => t.section === section && t.tableNode === address.tableNode,
  );
  const table = tables[0];
  if (!table) throw Error(`PrintPicturePaintIncomplete:${section}:${picture.pictureNode}`);
  if (table.parentTableNode != null) return null;
  const cells = table.cells.filter((c) => c.listNode === address.listNode);
  const cell = cells[0];
  if (!cell) throw Error(`PrintPicturePaintIncomplete:${section}:${picture.pictureNode}`);
  if (
    cell.paragraphs?.length !== 1 ||
    host.text?.indexOf('\ufffc') !== host.text?.lastIndexOf('\ufffc')
  )
    return null;
  const insets = sourceTableCellInsets(table, cell);
  if (
    tables.length !== 1 ||
    table.partial ||
    cells.length !== 1 ||
    !insets ||
    cell.row !== address.row ||
    cell.column !== address.column ||
    cell.rowSpan !== address.rowSpan ||
    cell.columnSpan !== address.columnSpan ||
    ((address.rowSpan !== 1 || address.columnSpan !== 1) &&
      !matchesSpanningPictureCell(content, host)) ||
    cell.paragraphs[0] !== paragraph ||
    members.count !== 1 ||
    host.clipped ||
    host.text?.[anchorUnit] !== '\ufffc' ||
    picture.owner?.paragraph !== paragraph ||
    picture.owner?.anchorUnit !== anchorUnit ||
    picture.owner?.anchorNode !== picture.pictureNode
  ) {
    throw Error(`PrintPicturePaintIncomplete:${section}:${picture.pictureNode}`);
  }
  return { table, address, host, insets, inline: true };
}

export function placedCellPicture(owner, picture, layout, sheet) {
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
    (!owner.wrapped &&
      !owner.inline &&
      (rows.length !== 1 || row.endUnit !== 1 || row.text !== '\ufffc')) ||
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

// A cell paragraph may wrap before the picture. Match every fragment to its
// physical list and the exact row which owns the one displayed marker.
export function verifyInlineCellPicture(owner, picture, layout, sheet, row, rectangle, inkRows) {
  const placed = placedCellPicture(owner, picture, layout, sheet);
  if (!placed || !placed.rows.includes(row)) return false;
  let unit = 0;
  for (const part of placed.rows) {
    if (
      part.kind !== 'text' ||
      part.paragraph !== picture.paragraph ||
      part.startUnit !== unit ||
      part.endUnit <= unit ||
      part.text !== owner.host.text.slice(unit, part.endUnit) ||
      part.pageOrdinal !== sheet.ordinal ||
      part.pageArea !== undefined ||
      part.transform !== undefined ||
      part.pageClip !== undefined
    )
      return false;
    unit = part.endUnit;
  }
  const { cell } = placed;
  const { left, right, top, bottom } = owner.insets;
  const { x, y, width, height } = rectangle;
  if (
    width !== hwpUnitPixels(picture.geometry.width) ||
    height !== hwpUnitPixels(picture.geometry.height)
  )
    return false;
  if (
    !(
      unit === owner.host.text.length &&
      width > 0 &&
      height > 0 &&
      printBoundsContain(
        {
          x: cell.x + left,
          y: cell.y + top,
          width: cell.width - left - right,
          height: cell.height - top - bottom,
        },
        x,
        y,
        x + width,
        y + height,
      )
    )
  )
    return false;
  if (inkRows) {
    const key = cell.section + ':' + cell.listNode;
    const excluded = [x, y, x + width, y + height];
    for (const part of placed.rows) {
      if (inkRows.has(part)) return false;
      inkRows.set(part, { key, frame: cell, excluded, markerUnits: Number(part === row) });
    }
  }
  return true;
}
