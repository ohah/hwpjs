import { matchesUnsplitInlinePair } from './hwp5-unsplit-grid-output.mjs';
import { matchesMixedInlineGrids } from './hwp5-mixed-grid-output.mjs';
import { matchesGrid } from './hwp5-output-grid-tracks.mjs';
import { matchesCaptionedGrids } from './hwp5-captioned-grid-output.mjs';
import { hwpUnitPixels } from './hwp-units.mjs';

// The meaning of TABLE bit 25 is still unknown. For the observed inline
// profile, independently reconstruct the complete unsplit grid from LIST
// extents. No missing track can be inferred from measured text or spare space.
export function matchesHwp5InlineGridOutput(content, layout, evidence) {
  if (content.format === 'hwp5' && content.sectionSources?.[0]?.fileVersion === 0x05000300)
    return matchesUnsplitInlinePair(content, layout, evidence);
  if (
    content.format === 'hwp5' &&
    content.sectionSources?.length === 1 &&
    content.sectionSources[0].fileVersion === 0x05010001
  )
    return (
      matchesCaptionedGrids(content, layout, evidence) ||
      matchesMixedInlineGrids(content, layout, evidence)
    );
  if (
    content.format !== 'hwp5' ||
    evidence.length !== 1 ||
    evidence[0].rawTableFlags !== 0x06000006 ||
    evidence[0].unknownTableFlags !== 0x02000000 ||
    content.sectionSources?.length !== 1 ||
    content.sectionSources[0].fileVersion !== 0x05010100
  )
    return false;
  const { section, tableNode } = evidence[0];
  const owns = (item) => item.section === section && item.tableNode === tableNode;
  const tables = content.tables.filter(owns);
  const table = tables[0];
  const s = table?.layoutSource;
  if (
    tables.length !== 1 ||
    !s ||
    s.table_record_node !== tableNode ||
    s.table_flags !== evidence[0].rawTableFlags ||
    s.object_flags !== 0x182a2311 ||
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
    table.captionParagraphs?.length ||
    table.sourceGeometry?.geometry?.treat_as_character !== true ||
    table.anchorSource?.control_node !== s.table_node ||
    table.anchorSource?.table_record_node !== tableNode ||
    table.anchorSource.paragraph !== table.hostParagraph
  )
    return false;
  const anchors = layout.tableAnchors?.filter(owns);
  const rows = layout.rows.filter(
    (r) => r.section === section && r.inlineTableAnchor?.tableNode === tableNode,
  );
  const row = rows[0],
    a = row?.inlineTableAnchor;
  const first = layout.pages[0];
  if (
    anchors?.length !== 1 ||
    anchors[0].hostParagraph !== table.hostParagraph ||
    anchors[0].anchorUnit !== table.anchorUnit ||
    rows.length !== 1 ||
    row.paragraph !== table.hostParagraph ||
    a.unit !== table.anchorUnit ||
    row.text?.[a.unit - row.startUnit] !== '\ufffc' ||
    row.pageOrdinal !== 0 ||
    first?.section !== section ||
    first.ordinal !== 0 ||
    row.pageClip ||
    row.transform ||
    row.pageArea ||
    !first.paper
  )
    return false;
  const [left, right, top, bottom] = s.outer_margins;
  const x = row.x + a.x + hwpUnitPixels(left),
    y = row.y + a.y + hwpUnitPixels(top);
  const paper = first.paper;
  if (
    !near(a.width, hwpUnitPixels(left + s.width + right)) ||
    !near(a.height, hwpUnitPixels(top + s.height + bottom)) ||
    x < paper.x ||
    y < paper.y ||
    x + hwpUnitPixels(s.width) > paper.x + paper.width ||
    y + hwpUnitPixels(s.height) > paper.y + paper.height
  )
    return false;
  return matchesGrid(table, layout.boxes.filter(owns), x, y);
}

const near = (a, b) => Math.abs(a - b) < 1e-8;
