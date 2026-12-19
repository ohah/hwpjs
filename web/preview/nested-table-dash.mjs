import { hwpUnitPixels as px } from './hwp-units.mjs';

// A one-cell inline child has four exterior edges. It has no adjoining
// cell with which to share dash phase or coalesce an opposing stroke.
export function nestedDashOwners(content) {
  const owners = new Map();
  const candidates = (content.tables ?? []).filter(
    (t) =>
      t.partial === false &&
      t.rows === 1 &&
      t.columns === 1 &&
      t.cells?.length === 1 &&
      Number.isSafeInteger(t.parentTableNode) &&
      Number.isSafeInteger(t.parentListNode) &&
      t.anchorUnit === 0 &&
      !t.sourceCaption &&
      !t.captionParagraphs?.length &&
      t.pagination?.cell_spacing === 0,
  );
  if (!candidates.length) return owners;
  const parents = new Map();
  for (const table of content.tables) {
    if (table.parentTableNode !== null || table.partial !== false) continue;
    for (const cell of table.cells ?? []) {
      const key = table.section + ':' + table.tableNode + ':' + cell.listNode;
      parents.set(key, parents.has(key) ? null : cell.paragraphs);
    }
  }
  const hosts = new Map();
  for (const p of content.paragraphs ?? []) {
    const key = p.section + ':' + p.paragraph;
    hosts.set(key, hosts.has(key) ? null : p);
  }
  for (const t of candidates) {
    const c = t.cells[0],
      g = t.sourceGeometry?.geometry,
      host = hosts.get(t.section + ':' + t.hostParagraph);
    if (
      !host ||
      !host.tableCell ||
      !parents
        .get(t.section + ':' + t.parentTableNode + ':' + t.parentListNode)
        ?.includes(t.hostParagraph) ||
      host.clipped ||
      host.text !== '\ufffc' ||
      host.tableCell.tableNode !== t.parentTableNode ||
      host.tableCell.listNode !== t.parentListNode ||
      c.row !== 0 ||
      c.column !== 0 ||
      c.rowSpan !== 1 ||
      c.columnSpan !== 1 ||
      !Number.isSafeInteger(c.width) ||
      !Number.isSafeInteger(c.height) ||
      c.width <= 0 ||
      c.height <= 0 ||
      g?.treat_as_character !== true ||
      g.width_relative !== 4 ||
      g.height_relative !== 2 ||
      g.width !== c.width ||
      g.height !== c.height ||
      g.horizontal_offset !== 0 ||
      g.vertical_offset !== 0 ||
      (content.format === 'hwp5' && t.layoutSource?.zone_count !== 0)
    )
      continue;
    const key = t.section + ':' + t.tableNode + ':' + c.listNode;
    owners.set(
      key,
      owners.has(key)
        ? null
        : {
            parent: t.parentTableNode,
            width: px(c.width),
            height: px(c.height),
          },
    );
  }
  return owners;
}

export function boundedDashPerimeter(box, owner, sheet) {
  const half = (0.1 * 96) / 25.4 / 2;
  return (
    box.depth === 1 &&
    box.positionOwnerTableNode === owner.parent &&
    !box.createdCell &&
    !box.pageClip &&
    !box.transform &&
    !box.continuesBefore &&
    !box.continuesAfter &&
    Number.isFinite(box.x) &&
    Number.isFinite(box.y) &&
    Math.abs(box.width - owner.width) < 1e-8 &&
    Math.abs(box.height - owner.height) < 1e-8 &&
    (!sheet ||
      (box.section === sheet.section &&
        box.pageOrdinal === sheet.ordinal &&
        box.x - half >= sheet.x &&
        box.y - half >= sheet.y &&
        box.x + box.width + half <= sheet.x + sheet.width &&
        box.y + box.height + half <= sheet.y + sheet.height))
  );
}
