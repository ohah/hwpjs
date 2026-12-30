import { hwpUnitPixels } from './hwp-units.mjs';

// A line in the foreground of a cell is attached to its paragraph, not to
// the body paragraph holding the table. The table provides the reference box.
export function cellOverlayPosition(source) {
  return foregroundCellPosition(source) && source.position.flags[2] === true;
}

function foregroundCellPosition(source) {
  const position = source?.position;
  return (
    source?.geometry?.treat_as_character === false &&
    source.flow?.text_wrap === 3 &&
    !source.has_caption &&
    !source.affect_line_spacing &&
    position?.flags?.[0] === false &&
    position.flags[1] === true &&
    typeof position.flags[2] === 'boolean' &&
    position.relations?.length === 4 &&
    [2, 3, 0, 0].every((v, i) => position.relations[i] === v)
  );
}

export function cellGroupOwner(content, drawing, placement) {
  if (content.format !== 'hwp5' || !foregroundCellPosition(placement)) return null;
  const group = drawing.source.group_context;
  if (group?.depth !== 1 || group.root_anchor !== group.parent_container) return null;
  const root = content.hwp5Drawings?.filter(
    (r) => r.section === drawing.section && r.componentNode === group.root_anchor,
  );
  if (
    root?.length !== 1 ||
    root[0].source.kind_id !== 0x24636f6e ||
    root[0].source.flags !== (placement.position.flags[2] ? 0x046a6310 : 0x046a2310) ||
    root[0].hostParagraph !== drawing.hostParagraph ||
    root[0].anchorUnit !== drawing.anchorUnit
  )
    return null;
  const hosts = content.paragraphs.filter(
    (p) => p.section === drawing.section && p.paragraph === drawing.hostParagraph,
  );
  const host = hosts[0];
  if (
    hosts.length !== 1 ||
    !host.tableCell ||
    host.clipped ||
    host.text?.[drawing.anchorUnit] !== '\ufffc'
  )
    return null;
  return host;
}

// No translation to the body boundary is needed only when the entire
// paragraph-relative container is already inside that page's body.
export function cellGroupWithinPage(host, placement, rows) {
  const lines = rows.filter(
    (r) => r.kind === 'text' && r.section === host.section && r.paragraph === host.paragraph,
  );
  const row = lines[0],
    box = row?.referenceBoxes?.page;
  if (lines.length !== 1 || !box || row.tableNode !== host.tableCell.tableNode) return false;
  const g = placement.geometry;
  if (
    ![g.horizontal_offset, g.vertical_offset, g.width, g.height].every(Number.isSafeInteger) ||
    g.width <= 0 ||
    g.height <= 0 ||
    ![box.x, box.y, box.width, box.height, row.x, row.y].every(Number.isFinite)
  )
    return false;
  const x = row.x + hwpUnitPixels(g.horizontal_offset),
    y = row.y + hwpUnitPixels(g.vertical_offset);
  return (
    x >= box.x &&
    y >= box.y &&
    x + hwpUnitPixels(g.width) <= box.x + box.width &&
    y + hwpUnitPixels(g.height) <= box.y + box.height
  );
}
