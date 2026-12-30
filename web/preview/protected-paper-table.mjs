import { statedHeight } from './stated-table-height.mjs';
import { hwpUnitPixels } from './hwp-units.mjs';
import { tableCellInsets } from './table-insets.mjs';
import { alignTableCellFlow } from './table-cell-vertical-alignment.mjs';

// Paper placement is a rendering rule. It must not enable the paragraph-only
// size protection property or make an editable HWP5 table read-only.
export function fixedPaperFrame(table) {
  const source = table.sourceGeometry;
  const raw = table.layoutSource;
  if (!raw) return source?.size_protected === true;
  const g = source?.geometry;
  return (
    raw.object_flags === 0x083a2000 &&
    raw.object_extra_bytes === 0 &&
    raw.table_record_node === table.tableNode &&
    source?.vertical_relative === 0 &&
    source.horizontal_relative === 0 &&
    source.text_wrap === 1 &&
    g?.treat_as_character === false &&
    raw.offset_x === g.horizontal_offset &&
    raw.offset_y === g.vertical_offset &&
    raw.height === g.height &&
    raw.width === g.width
  );
}

// 한컴은 용지에 고정한 크기 보호 표에서 넘치는 글도 줄을 만들고 셀 안만 그린다.
// 본문 흐름이나 편집 후 재배치에 쓰는 측정값은 그대로 두고 용지 투영용 사본만 만든다.
export function protectedPaperTable(table, initial, measured, flows, padding) {
  const source = table.sourceGeometry;
  if (
    !fixedPaperFrame(table) ||
    source.vertical_relative !== 0 ||
    source.horizontal_relative !== 0 ||
    source.geometry?.treat_as_character !== false ||
    source.geometry.height_relative !== 2 ||
    source.geometry.width_relative !== 4 ||
    source.text_wrap !== 1 ||
    !source.flow_with_text ||
    source.allow_overlap !== false ||
    !Array.isArray(source.in_margin) ||
    table.generated ||
    table.partial ||
    table.sourceCaption ||
    table.parentTableNode != null ||
    measured.height <= initial.height + 1e-8 ||
    initial.rows.some((height) => !(height > 0))
  )
    return null;
  const height = statedHeight(table);
  if (
    height == null ||
    Math.abs(height - initial.height) > 1e-8 ||
    Math.abs(hwpUnitPixels(source.geometry.width) - initial.width) > 1e-8
  )
    return null;

  const fixed = new Map();
  for (const [index, cell] of table.cells.entries()) {
    const flow = flows.get(cell.listNode);
    const box = initial.cells[index];
    const insets = tableCellInsets(padding, cell);
    if (
      !insets ||
      !(cell.height > 0) ||
      Math.abs(hwpUnitPixels(cell.height) - box.height) > 1e-8 ||
      box.height <= insets.top + insets.bottom ||
      flow.columns ||
      flow.turned ||
      flow.boxes?.length ||
      flow.pictures?.length ||
      flow.floatingTables ||
      flow.floatingDrawings?.length ||
      flow.cellPageBreaks?.length ||
      flow.rows.some((row) => row.pageClip || row.transform || row.inlineGroupPlacements)
    )
      return null;
    fixed.set(
      cell.listNode,
      alignTableCellFlow(flow, box.height, insets, cell.sourceVerticalAlignment ?? 0),
    );
  }
  return { grid: initial, flows: fixed };
}
