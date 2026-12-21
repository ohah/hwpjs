import { addHwpxInlinePeers } from './hwpx-cell-inline-peers.mjs';
import { hwp5InlineCellRun } from './hwp5-inline-cell-run.mjs';

// The single-line policy compresses text spacing only. Each trailing
// picture keeps its own measured width in source order.
export function trailingCellPictures(text) {
  return typeof text === 'string' && /^[^\t\r\n\ufffc]*\ufffc+$/u.test(text)
    ? text.indexOf('\ufffc')
    : -1;
}

// Every participating row must belong to the same original physical list.
// Do not infer a target from a text match or from the rendered rectangle.
export function pictureCellMembers(content, cell, host, operation) {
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
    ((content.format === 'hwpx' && cell.sourceLineWrap !== 0) ||
      !cellPictureRun(content, host, rows))
  )
    return null;
  if (content.format === 'hwp5' && !sourceList(content, cell, host, rows, operation === 'insert'))
    return null;
  return rows;
}

// A projected paragraph number can change after materialization. Resolve the
// ordered original PARA_HEADERs from this table control and LIST_HEADER.
function sourceList(content, cell, host, rows, inserting) {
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
  // Repeated splits can create IDs out of numerical order. The physical
  // list determines membership and order. Only Native can publish them.
  const split = inserting && flows[1]?.generated === true;
  if (
    split &&
    (flows.some((f) => f.break_flags !== 0) || rows.some((p) => p.text.includes('\ufffc')))
  )
    return false;
  const generated = new Set();
  let previous = listNode;
  for (const [i, row] of rows.entries()) {
    const f = flows[i];
    const ref = row.currentReference;
    if (
      f.paragraph !== row.paragraph ||
      f.host !== 'table_cell' ||
      f.list_node !== listNode ||
      f.parent_node !== source.control_node ||
      f.top_level !== false ||
      !ref ||
      ref.section !== section ||
      ref.epoch !== host.currentReference?.epoch ||
      ref.scope !== host.currentReference?.scope
    )
      return false;
    if (split && i > 0) {
      if (
        f.generated !== true ||
        f.source_node !== null ||
        f.template_node !== previous ||
        previous !== listNode + 1 ||
        ref.kind !== 'generated' ||
        typeof ref.id !== 'string' ||
        !/^[1-9][0-9]{0,9}$/.test(ref.id) ||
        Number(ref.id) > 0xffffffff ||
        generated.has(ref.id) ||
        typeof ref.scope !== 'string' ||
        !ref.scope.length ||
        typeof ref.epoch !== 'string' ||
        !ref.epoch.length
      )
        return false;
      generated.add(ref.id);
      continue;
    }
    if (
      f.generated !== false ||
      !Number.isSafeInteger(f.source_node) ||
      f.source_node <= previous ||
      f.source_node !== f.template_node ||
      ref.kind !== 'original' ||
      ref.id !== String(f.source_node)
    )
      return false;
    previous = f.source_node;
  }
  return true;
}

export function isSplitPictureContinuation(content, host) {
  if (content?.format !== 'hwp5' || host?.currentReference?.kind !== 'generated' || !host.tableCell)
    return false;
  const { tableNode, listNode } = host.tableCell;
  const tables = content.tables?.filter(
    (t) => t.section === host.section && t.tableNode === tableNode,
  );
  if (tables?.length !== 1) return false;
  const cells = tables[0].cells?.filter((cell) => cell.listNode === listNode);
  if (cells?.length !== 1) return false;
  const members = pictureCellMembers(content, cells[0], host, 'insert');
  return !!members && members.length > 1 && members[0] !== host;
}

export function hwp5CellPictureRun(content, host, members = [host], unit) {
  return content?.format === 'hwp5' ? cellPictureRun(content, host, members, unit) : null;
}

export function hwpxCellPictureRun(content, host, members = [host], unit) {
  return content?.format === 'hwpx' ? cellPictureRun(content, host, members, unit) : null;
}

// A position is unique within its paragraph. Physical nodes must be distinct
// across the whole cell, even when two paragraphs use the same UTF-16 offset.
function cellPictureRun(content, host, members, unit = 0) {
  const hx = content.format === 'hwpx';
  if (
    !hx &&
    host &&
    members.some(
      (row) =>
        row.equations?.length ||
        content.hwp5ChartTargets?.some(
          (t) => t.section === row.section && t.paragraph === row.paragraph,
        ),
    )
  )
    return hwp5InlineCellRun(content, host, members, unit);
  if (!host || !members.includes(host) || !Array.isArray(content.pictures)) return null;
  if (!Number.isSafeInteger(unit) || unit < 0 || unit > host.text?.length) return null;
  const rows = new Map();
  for (const row of members) {
    if (row.section !== host.section || typeof row.text !== 'string' || rows.has(row.paragraph))
      return null;
    rows.set(row.paragraph, { row, anchors: new Map() });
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
      (hx &&
        (p.owner?.anchorNode !== pictureNode ||
          p.owner?.paragraph !== p.paragraph ||
          p.owner?.anchorUnit !== anchorUnit)) ||
      p.state !== 'located' ||
      p.geometry?.treatAsCharacter !== true ||
      p.flow?.textWrap !== 0 ||
      !Number.isSafeInteger(p.geometry.width) ||
      p.geometry.width < 1 ||
      !Number.isSafeInteger(p.geometry.height) ||
      p.geometry.height < 1
    )
      return null;
    nodes.add(pictureNode);
    line.anchors.set(anchorUnit, p);
  }
  // Only pictures have bitmap receipts. Other inline objects reserve space
  // here, but keep their own independent source and print checks.
  const pictureCount = nodes.size;
  if (hx && !addHwpxInlinePeers(content, host, rows, nodes)) return null;
  let siblingHeight = 0;
  let width = 0;
  const mixed = nodes.size !== pictureCount;
  let previousNode = -1;
  for (const { row, anchors, peers } of rows.values()) {
    let count = 0;
    const offsets = row.sourceOffsets;
    // A caret immediately before LF belongs to the preceding line.
    // HWP5 control offsets, unlike picture dimensions, span the whole paragraph.
    let start = 0;
    let lineWidth = 0;
    let lineHeight = 0;
    for (let at = 0; at <= row.text.length; at++) {
      if (at === row.text.length || row.text[at] === '\n') {
        if (row === host && start <= unit && unit <= at) width = lineWidth;
        else siblingHeight += lineHeight;
        start = at + 1;
        lineWidth = 0;
        lineHeight = 0;
        continue;
      }
      if (row.text[at] !== '\ufffc') continue;
      const picture = anchors.get(at);
      const peer = peers?.get(at);
      const box = picture?.geometry ?? peer?.geometry;
      if (!box) return null;
      if (mixed) {
        const node = picture?.pictureNode ?? peer.node;
        if (node <= previousNode) return null;
        previousNode = peer?.last ?? node;
      }
      lineWidth += box.width;
      if (!Number.isSafeInteger(lineWidth)) return null;
      lineHeight = Math.max(lineHeight, box.height);
      // A HWP5 GSO spans eight raw UTF-16 units. Its offset is local to
      // this PARA_TEXT, even after adding pictures to preceding paragraphs.
      const source = hx ? at : at + 7 * count;
      if (!hx) {
        const next = offsets?.[count + 1];
        if (next?.at !== at + 1 || next.source !== source + 8) return null;
      }
      if (picture) units.set(picture, source);
      count++;
    }
    if (
      !hx &&
      count &&
      (!Array.isArray(offsets) ||
        offsets.length !== count + 1 ||
        offsets[0]?.at !== 0 ||
        offsets[0]?.source !== 0)
    )
      return null;
  }
  if ((!units.size && !mixed) || !Number.isSafeInteger(siblingHeight)) return null;
  return { units, width, siblingHeight };
}
