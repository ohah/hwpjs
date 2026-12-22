import {
  hwpxCellPictureRun,
  pictureCellMembers,
  trailingCellPictures,
} from '../../js/picture-cell-members.mjs';
import { matchesSpanningPictureCell } from '../../js/spanning-picture-cell.mjs';
import { picturePaintPlan } from './picture-paint-plan.mjs';
import { samePictureExtent } from './print-resized-inline-picture.mjs';
import { hwpUnitPixels } from './hwp-units.mjs';
import { sourceTableCellInsets } from './table-source-insets.mjs';
import { inlineCellRowsOverlap, printBoundsContain } from './print-page-scene.mjs';

// Qualify the same direct source cell that accepts new HWPX pictures.
// Other structures retain their existing picture and table coverage checks.
export function hwpxInlineCellOwner(content, picture, hosts, runs = new Map()) {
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
  let group = runs.get(cell);
  if (!group) {
    const rows = pictureCellMembers(content, cell, host);
    if (!rows) throw Error(`PrintPicturePaintIncomplete:${section}:${picture.pictureNode}`);
    const multiple =
      rows.some((row) => row !== host && row.text.includes('\ufffc')) ||
      host.text?.indexOf('\ufffc') !== host.text?.lastIndexOf('\ufffc');
    if (
      multiple &&
      cell.sourceLineWrap === 1 &&
      (rows.length !== 1 || trailingCellPictures(host.text) < 0)
    )
      throw Error(`PrintPicturePaintIncomplete:${section}:${picture.pictureNode}`);
    const run = multiple ? hwpxCellPictureRun(content, host, rows) : null;
    if (
      multiple &&
      (!run || [...run.units.keys()].some((p) => picturePaintPlan(p).state !== 'plain'))
    )
      throw Error(`PrintPicturePaintIncomplete:${section}:${picture.pictureNode}`);
    group = { rows, run };
    runs.set(cell, group);
  }
  const { rows: cellMembers, run } = group;
  const insets = sourceTableCellInsets(table, cell);
  if (
    !cellMembers.includes(host) ||
    (run && !run.units.has(picture)) ||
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
    members.count !== 1 ||
    host.clipped ||
    host.text?.[anchorUnit] !== '\ufffc' ||
    picture.owner?.paragraph !== paragraph ||
    picture.owner?.anchorUnit !== anchorUnit ||
    picture.owner?.anchorNode !== picture.pictureNode
  ) {
    throw Error(`PrintPicturePaintIncomplete:${section}:${picture.pictureNode}`);
  }
  return { table, address, host, insets, members: cellMembers, run, inline: true };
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
    row.paragraph !== (owner.members?.[0].paragraph ?? paragraph) ||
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

// A wrapped or multi-paragraph cell must cover every unit of every source
// paragraph in order. The bitmap still has just one physical anchor.
function completeInlineRows(owner, picture, rows, sheet, row) {
  const members = owner.members ?? [owner.host];
  let i = 0;
  for (const member of members) {
    let unit = 0;
    do {
      const part = rows[i++];
      if (
        !part ||
        part.kind !== 'text' ||
        part.paragraph !== member.paragraph ||
        part.startUnit !== unit ||
        (member.text.length === 0 ? part.endUnit !== 0 : part.endUnit <= unit) ||
        part.endUnit > member.text.length ||
        part.text !== member.text.slice(unit, part.endUnit) ||
        part.pageOrdinal !== sheet.ordinal ||
        part.pageArea !== undefined ||
        part.transform !== undefined ||
        part.pageClip !== undefined
      )
        return false;
      if (
        part === row &&
        (member !== owner.host || picture.anchorUnit < unit || picture.anchorUnit >= part.endUnit)
      )
        return false;
      unit = part.endUnit;
    } while (unit < member.text.length);
  }
  return i === rows.length && rows.includes(row);
}

export function verifyInlineCellPicture(owner, picture, layout, sheet, row, rectangle, inkRows) {
  const placed = placedCellPicture(owner, picture, layout, sheet);
  if (!placed || !completeInlineRows(owner, picture, placed.rows, sheet, row)) return false;
  const { cell } = placed;
  const { left, right, top, bottom } = owner.insets;
  const { x, y, width, height } = rectangle;
  if (
    !samePictureExtent(width, hwpUnitPixels(picture.geometry.width)) ||
    !samePictureExtent(height, hwpUnitPixels(picture.geometry.height))
  )
    return false;
  if (
    !(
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
    const bounds = [x, y, x + width, y + height];
    const previous = inkRows.get(placed.rows[0]);
    // Share all exclusion rectangles across every line of this physical cell.
    // Floating and single-picture receipts cannot be extended by a second item.
    if (previous) {
      if (
        !owner.run?.units.has(picture) ||
        (previous.host !== owner.host && previous.run !== owner.run) ||
        previous.frame !== cell ||
        !previous.anchors ||
        previous.anchors.has(picture) ||
        previous.pictures.some(
          ([l, t, r, b]) =>
            x < r &&
            x + width > l &&
            inlineCellRowsOverlap(b, y) &&
            inlineCellRowsOverlap(y + height, t),
        ) ||
        placed.rows.some((part) => inkRows.get(part)?.pictures !== previous.pictures)
      )
        return false;
      previous.anchors.add(picture);
      previous.pictures.push(bounds);
      inkRows.get(row).markerUnits++;
    } else {
      if (placed.rows.some((part) => inkRows.has(part))) return false;
      const pictures = [bounds];
      const anchors = owner.run ? new Set([picture]) : null;
      for (const part of placed.rows) {
        inkRows.set(part, {
          key,
          frame: cell,
          host: owner.host,
          run: owner.run,
          anchors,
          pictures,
          markerUnits: Number(part === row),
        });
      }
    }
  }
  return true;
}
