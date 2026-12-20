// Every participating row must belong to the same original physical list.
// Do not infer a target from a text match or from the rendered rectangle.
export function pictureCellMembers(content, cell, host) {
  const ids = cell?.paragraphs;
  const address = host?.tableCell;
  if (!address || !Array.isArray(ids) || !ids.length || cell.listNode !== address.listNode)
    return null;
  if (ids.length === 1) return ids[0] === host.paragraph ? [host] : null;
  if (
    (content.format !== 'hwpx' && content.format !== 'hwp5') ||
    !Array.isArray(content.paragraphs)
  )
    return null;
  const rows = content.paragraphs.filter(
    (p) =>
      p.section === host.section &&
      p.tableCell?.tableNode === address.tableNode &&
      p.tableCell.listNode === address.listNode,
  );
  if (rows.length !== ids.length || !rows.includes(host)) return null;
  for (const [i, row] of rows.entries()) {
    if (
      row.paragraph !== ids[i] ||
      (i > 0 && ids[i] !== ids[i - 1] + 1) ||
      row.createdCell ||
      row.clipped ||
      typeof row.text !== 'string' ||
      ['row', 'column', 'rowSpan', 'columnSpan'].some((key) => row.tableCell[key] !== cell[key])
    )
      return null;
  }
  if (
    rows.some((row) => row !== host && row.text.includes('\ufffc')) &&
    (content.format !== 'hwpx' ||
      cell.sourceLineWrap !== 0 ||
      !hwpxCellPictureRun(content, host, rows))
  )
    return null;
  if (content.format === 'hwp5' && !originalList(content, cell, host, rows)) return null;
  return rows;
}

// A projected paragraph number can change after materialization. Resolve the
// ordered original PARA_HEADERs from this table control and LIST_HEADER.
function originalList(content, cell, host, rows) {
  const {
    section,
    tableCell: { tableNode, listNode },
  } = host;
  const tables = content.tables?.filter((t) => t.section === section && t.tableNode === tableNode);
  if (tables?.length !== 1 || !Array.isArray(content.currentParagraphFlows)) return false;
  const [table] = tables;
  const source = table.anchorSource;
  if (
    table.partial ||
    table.parentTableNode != null ||
    source?.table_record_node !== tableNode ||
    source.paragraph !== table.hostParagraph ||
    !Number.isSafeInteger(source.control_node) ||
    cell.layoutSource?.table_record_node !== tableNode ||
    cell.layoutSource.list_node !== listNode
  )
    return false;
  const ids = new Set(cell.paragraphs);
  const flows = content.currentParagraphFlows.filter(
    (f) => f.section === section && (f.list_node === listNode || ids.has(f.paragraph)),
  );
  if (flows.length !== rows.length) return false;
  let previous = listNode;
  for (const [i, row] of rows.entries()) {
    const f = flows[i];
    const ref = row.currentReference;
    if (
      f.paragraph !== row.paragraph ||
      f.host !== 'table_cell' ||
      f.list_node !== listNode ||
      f.parent_node !== source.control_node ||
      f.generated !== false ||
      f.top_level !== false ||
      !Number.isSafeInteger(f.source_node) ||
      f.source_node <= previous ||
      f.source_node !== f.template_node ||
      ref?.kind !== 'original' ||
      ref.section !== section ||
      ref.id !== String(f.source_node) ||
      ref.epoch !== host.currentReference?.epoch ||
      ref.scope !== host.currentReference?.scope
    )
      return false;
    previous = f.source_node;
  }
  return true;
}

// An inline HWP5 picture occupies one display unit and eight source units.
// Treat every marker as accounted for only after joining all physical sites.
export function hwp5CellPictureRun(content, host) {
  if (
    content?.format !== 'hwp5' ||
    typeof host?.text !== 'string' ||
    !Array.isArray(content.pictures)
  )
    return null;
  const offsets = host.sourceOffsets;
  if (!Array.isArray(offsets) || offsets[0]?.at !== 0 || offsets[0]?.source !== 0) return null;
  const pending = new Map();
  let width = 0;
  for (const p of content.pictures) {
    if (p.section !== host.section || p.paragraph !== host.paragraph) continue;
    const u = p.anchorUnit;
    if (
      !Number.isSafeInteger(u) ||
      pending.has(u) ||
      p.state !== 'located' ||
      p.geometry?.treatAsCharacter !== true ||
      p.flow?.textWrap !== 0 ||
      !Number.isSafeInteger(p.geometry.width) ||
      p.geometry.width < 1 ||
      !Number.isSafeInteger(width + p.geometry.width)
    )
      return null;
    pending.set(u, p);
    width += p.geometry.width;
  }
  const units = new Map();
  for (let at = host.text.indexOf('\ufffc'); at !== -1; at = host.text.indexOf('\ufffc', at + 1)) {
    const source = at + 7 * units.size;
    const next = offsets[units.size + 1];
    if (next?.at !== at + 1 || next.source !== source + 8 || !pending.has(at)) return null;
    units.set(pending.get(at), source);
  }
  if (!units.size || units.size !== pending.size || offsets.length !== units.size + 1) return null;
  return { units, width };
}

// A position is unique within its paragraph. Physical nodes must be distinct
// across the whole cell, even when two paragraphs use the same UTF-16 offset.
export function hwpxCellPictureRun(content, host, members = [host]) {
  if (content?.format !== 'hwpx' || !members.includes(host) || !Array.isArray(content.pictures))
    return null;
  const rows = new Map();
  for (const row of members) {
    if (row.section !== host.section || typeof row.text !== 'string' || rows.has(row.paragraph))
      return null;
    rows.set(row.paragraph, { row, width: 0, height: 0, anchors: new Set() });
  }
  const nodes = new Set();
  const units = new Map();
  for (const p of content.pictures) {
    if (p.section !== host.section) continue;
    const line = rows.get(p.paragraph);
    if (!line) continue;
    const { pictureNode, anchorUnit } = p;
    if (
      !Number.isSafeInteger(pictureNode) ||
      nodes.has(pictureNode) ||
      !Number.isSafeInteger(anchorUnit) ||
      line.anchors.has(anchorUnit) ||
      line.row.text[anchorUnit] !== '\ufffc' ||
      p.owner?.anchorNode !== pictureNode ||
      p.owner?.paragraph !== p.paragraph ||
      p.owner?.anchorUnit !== anchorUnit ||
      p.state !== 'located' ||
      p.geometry?.treatAsCharacter !== true ||
      p.flow?.textWrap !== 0 ||
      !Number.isSafeInteger(p.geometry.width) ||
      p.geometry.width < 1 ||
      !Number.isSafeInteger(p.geometry.height) ||
      p.geometry.height < 1 ||
      !Number.isSafeInteger(line.width + p.geometry.width)
    )
      return null;
    line.width += p.geometry.width;
    line.height = Math.max(line.height, p.geometry.height);
    nodes.add(pictureNode);
    line.anchors.add(anchorUnit);
    units.set(p, anchorUnit);
  }
  if (!units.size) return null;
  let siblingHeight = 0;
  for (const { row, anchors, height } of rows.values()) {
    for (let at = row.text.indexOf('\ufffc'); at !== -1; at = row.text.indexOf('\ufffc', at + 1))
      if (!anchors.has(at)) return null;
    if (row !== host) siblingHeight += height;
  }
  if (!Number.isSafeInteger(siblingHeight)) return null;
  return { units, width: rows.get(host.paragraph).width, siblingHeight };
}
