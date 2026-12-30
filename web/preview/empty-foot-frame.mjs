import { heldPageTable } from './held-page-table.mjs';
import { tableBorderPaintIndex, tableBorderPlanForBox } from './table-border-plan.mjs';

// 같은 쪽 아래에 겹치는 표 중 한 셀짜리 빈 틀은 본문을 밀지 않는다.
// 그림, 테두리, 채우기, 캡션 또는 글자가 있는 틀은 기존 공간을 유지한다.
function fixedFoot(entry) {
  const { table } = entry;
  const source = table.sourceGeometry;
  return (
    table.parentTableNode == null &&
    !table.partial &&
    !table.sourceCaption &&
    table.pagination?.page_break === 'none' &&
    entry.splitMode === 'whole' &&
    heldPageTable(table) &&
    source.geometry.width_relative === 4 &&
    source.geometry.height_relative === 2 &&
    source.geometry.width > 0 &&
    source.horizontal_relative === 2 &&
    source.horizontal_alignment === 1 &&
    source.geometry.vertical_offset === 0 &&
    source.out_margin?.length === 4 &&
    source.out_margin?.every((v) => v === 0)
  );
}

function sameFoot(a, b) {
  return (
    a.horizontal_relative === b.horizontal_relative &&
    a.horizontal_alignment === b.horizontal_alignment &&
    a.geometry.horizontal_offset === b.geometry.horizontal_offset &&
    a.geometry.width === b.geometry.width &&
    a.geometry.height > 0 &&
    b.geometry.height > a.geometry.height
  );
}

export function markEmptyFootFrames(entries, content) {
  const binary = content.format === 'hwp5';
  if (
    binary
      ? !content.hwp5BorderFillSources?.length
      : content.format !== 'hwpx' || !content.tableBorderSources?.length
  )
    return;
  let after, paints, paragraphs, zones, breaks;
  // 표 위치를 한 번씩만 비교하고 같은 구역의 강제 쪽 나눔을 넘지 않는다.
  for (let i = entries.length - 1; i >= 0; i--) {
    const entry = entries[i];
    if (!fixedFoot(entry)) {
      if (!entry.inline) after = undefined;
      continue;
    }
    const next = after;
    after = entry;
    const { table, host } = entry;
    if (
      !next ||
      next.table.section !== table.section ||
      next.table.hostParagraph === table.hostParagraph ||
      !sameFoot(table.sourceGeometry, next.table.sourceGeometry) ||
      table.cells.length !== 1 ||
      table.rows !== 1 ||
      table.columns !== 1 ||
      typeof host?.text !== 'string' ||
      host.text.length < 2 ||
      host.text[table.anchorUnit] !== '\ufffc'
    )
      continue;
    const cell = table.cells[0];
    if (cell.paragraphs?.length !== 1) continue;
    paragraphs ??= new Map(content.paragraphs.map((p) => [p.section + ':' + p.paragraph, p]));
    const p = paragraphs.get(table.section + ':' + cell.paragraphs[0]);
    if (
      p?.text !== '' ||
      p.fieldLabels?.some((range) => range.start !== 0 || range.end !== 0) ||
      p.automaticNumbers?.length ||
      p.automaticNumberPrefixes?.length ||
      p.manualFormulaResults?.length ||
      p.equations?.length ||
      p.dutmal?.length
    )
      continue;
    if (binary) {
      if (table.layoutSource?.zone_count !== 0 || table.layoutSource?.zones?.length !== 0) continue;
    } else {
      zones ??= new Set(
        content.tableBorderSources.flatMap((report) =>
          (report.zones ?? []).map((zone) => report.section + ':' + zone.table_node),
        ),
      );
      if (zones.has(table.section + ':' + table.tableNode)) continue;
    }
    if (!breaks) {
      breaks = new Map();
      let group = 0;
      for (const flow of content.paragraphFlows ?? []) {
        if (flow.page_break || flow.column_break) group++;
        breaks.set(flow.section + ':' + flow.paragraph, group);
      }
    }
    const group = breaks.get(table.section + ':' + table.hostParagraph);
    if (group === undefined || breaks.get(table.section + ':' + next.table.hostParagraph) !== group)
      continue;
    paints ??= tableBorderPaintIndex(content);
    const paint = tableBorderPlanForBox(paints, {
      section: table.section,
      tableNode: table.tableNode,
      listNode: cell.listNode,
    });
    if (paint.state === 'none' && !paint.diagonals?.length && !paint.fill)
      entry.emptyFootFrame = true;
  }
}
