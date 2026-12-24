import { hwpUnitPixels as px } from './hwp-units.mjs';
import { matchesGrid } from './hwp5-output-grid-tracks.mjs';

const near = (a, b) => Math.abs(a - b) < 1e-8;
function completeRow(row, paragraph, page, box) {
  return (
    row?.kind === 'text' &&
    row.section === page.section &&
    row.pageOrdinal === page.ordinal &&
    row.columnOrdinal === 0 &&
    !row.transform &&
    !row.pageClip &&
    row.paragraph === paragraph.paragraph &&
    row.text === paragraph.text &&
    row.startUnit === 0 &&
    row.endUnit === paragraph.text.length &&
    row.x >= box.x - 1e-8 &&
    row.y >= box.y - 1e-8 &&
    row.height > 0 &&
    row.x + row.width <= box.x + box.width + 1e-8 &&
    row.y + row.height <= box.y + box.height + 1e-8 &&
    row.paragraphX >= 0 &&
    row.paragraphX + row.boundaries.at(-1).x <= row.width + 1e-8
  );
}

function matchesTable(table, paragraphs, pages, { anchors, captions, rows, boxes }, bodyBottom) {
  const { section, tableNode, layoutSource: s, sourceCaption: cap, anchorSource: anchor } = table;
  const host = paragraphs.get(table.hostParagraph);
  if (
    !s ||
    s.table_flags !== 0x02000006 ||
    s.object_flags !== 0x282a2311 ||
    s.table_record_node !== tableNode ||
    s.object_extra_bytes !== 0 ||
    s.table_extra_bytes !== 0 ||
    s.zone_count !== 0 ||
    s.cell_spacing !== 0 ||
    s.offset_x !== 0 ||
    s.offset_y !== 0 ||
    s.rows !== table.rows ||
    s.columns !== table.columns ||
    table.partial !== false ||
    table.parentTableNode != null ||
    table.sourceGeometry?.geometry?.treat_as_character !== true ||
    anchor?.table_record_node !== tableNode ||
    anchor.control_node !== s.table_node ||
    anchor.paragraph !== table.hostParagraph ||
    anchor.current_unit !== 0 ||
    table.anchorUnit !== 0 ||
    host?.text !== '\ufffc' ||
    host.tableCell ||
    host.tableCaption ||
    host.sourceOffsets?.length !== 2 ||
    host.sourceOffsets[0].at !== 0 ||
    host.sourceOffsets[0].source !== 0 ||
    host.sourceOffsets[1].at !== 1 ||
    host.sourceOffsets[1].source !== 8 ||
    anchors?.length !== 1 ||
    anchors[0].hostParagraph !== table.hostParagraph ||
    anchors[0].anchorUnit !== 0 ||
    table.captionParagraphs?.length !== 1 ||
    cap?.side !== 2 ||
    cap.full_size !== false ||
    cap.gap < 0 ||
    cap.text_direction !== 0 ||
    cap.line_wrap !== 0 ||
    cap.vertical_alignment !== 0 ||
    captions?.length !== 1
  )
    return false;
  const [caption] = captions;
  const { rectangle: r, bounds } = caption;
  const page = pages[caption.pageOrdinal];
  if (!page || !r || !bounds || page.ordinal !== caption.pageOrdinal) return false;
  const prior = bodyBottom.get(table.hostParagraph - 1);
  const expectedTop = prior?.pageOrdinal === page.ordinal ? prior.y + prior.height : page.page.y;
  const title = paragraphs.get(table.captionParagraphs[0]);
  const [left, right, top] = s.outer_margins;
  const width = px(s.width);
  const x = page.page.x + px(left);
  const y = r.y + r.height + px(cap.gap);
  const byList = new Map(rows.map((row) => [row.listNode, row]));
  const titleRow = byList.get(cap.list_node);
  if (
    page.section !== section ||
    page.columns.length !== 1 ||
    caption.columnOrdinal !== 0 ||
    caption.captionNode !== cap.caption_node ||
    caption.listNode !== cap.list_node ||
    title?.tableCaption?.tableNode !== tableNode ||
    title.tableCaption.captionNode !== cap.caption_node ||
    title.tableCaption.listNode !== cap.list_node ||
    !title.text.trim() ||
    title.text.includes('\ufffc') ||
    titleRow?.captionNode !== cap.caption_node ||
    !completeRow(titleRow, title, page, r) ||
    rows.length !== table.cells.length + 1 ||
    byList.size !== rows.length ||
    !near(r.y, expectedTop + px(top)) ||
    !near(r.x, x) ||
    !near(r.width, width) ||
    !near(r.height, titleRow.height) ||
    !near(bounds.x, x) ||
    !near(bounds.y, r.y) ||
    !near(bounds.width, width) ||
    !near(bounds.height, r.height + px(cap.gap + s.height)) ||
    x + width + px(right) > page.page.x + page.page.width + 1e-8 ||
    r.y < page.page.y - 1e-8 ||
    y + px(s.height) > page.page.y + page.page.height + 1e-8
  )
    return false;
  if (!matchesGrid(table, boxes, x, y, page.ordinal)) return false;
  const placed = new Map(boxes.map((b) => [b.listNode, b]));
  for (const cell of table.cells) {
    if (cell.paragraphs.length !== 1) return false;
    const p = paragraphs.get(cell.paragraphs[0]);
    const owner = p?.tableCell;
    const row = byList.get(cell.listNode);
    if (
      owner?.tableNode !== tableNode ||
      owner.listNode !== cell.listNode ||
      owner.row !== cell.row ||
      owner.column !== cell.column ||
      (p.sourceOffsets &&
        (p.printFormulaResult === undefined ||
          p.text !== '«' + p.printFormulaResult + '»' ||
          row?.boundaries?.[1]?.x !== 0 ||
          row.boundaries.at(-1).x !== row.boundaries.at(-2).x)) ||
      row?.captionNode != null ||
      !completeRow(row, p, page, placed.get(cell.listNode))
    )
      return false;
  }
  return true;
}

// HWP5 5.1.0.1, top caption with its own one-unit host. The TABLE extension
// remains opaque to the reader. Require complete independent track geometry.
export function matchesCaptionedGrids(content, layout, evidence) {
  const { tables } = content;
  if (
    !evidence.length ||
    evidence.length !== tables.length ||
    layout.tableCaptionBounds?.length !== tables.length ||
    layout.tableAnchors?.length !== tables.length ||
    content.formulaErrors?.length
  )
    return false;
  const pending = new Set(tables.map((t) => t.tableNode));
  const section = tables[0].section;
  for (const e of evidence) {
    if (
      e.section !== section ||
      e.rawTableFlags !== 0x02000006 ||
      e.unknownTableFlags !== 0x02000000 ||
      !pending.delete(e.tableNode)
    )
      return false;
  }
  const paragraphs = new Map(content.paragraphs.map((p) => [p.paragraph, p]));
  if (
    paragraphs.size !== content.paragraphs.length ||
    content.paragraphs.some((p) => p.section !== section)
  )
    return false;
  // Index once by physical owner. The last line of the preceding body
  // paragraph fixes the caption top, unless the table starts a new page.
  const groups = new Map(
    tables.map((t) => [t.tableNode, { rows: [], boxes: [], anchors: [], captions: [] }]),
  );
  const bodyBottom = new Map();
  for (const [key, items] of [
    ['rows', layout.rows],
    ['boxes', layout.boxes],
    ['anchors', layout.tableAnchors],
    ['captions', layout.tableCaptionBounds],
  ]) {
    for (const item of items) {
      if (item.section !== section) return false;
      if (key === 'rows' && item.tableNode == null) {
        if (item.kind === 'text') bodyBottom.set(item.paragraph, item);
        continue;
      }
      const group = groups.get(item.tableNode);
      if (!group) return false;
      group[key].push(item);
    }
  }
  const hosts = new Set(tables.map((t) => t.hostParagraph));
  return (
    hosts.size === tables.length &&
    tables.every(
      (t) =>
        t.section === section &&
        matchesTable(t, paragraphs, layout.pages, groups.get(t.tableNode), bodyBottom),
    )
  );
}
