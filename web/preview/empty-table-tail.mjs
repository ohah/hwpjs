import { tableBorderPaintIndex, tableBorderPlanForBox } from './table-border-plan.mjs';
import { sourceTableCellInsets } from './table-source-insets.mjs';
import { alignTableCellFlow } from './table-cell-vertical-alignment.mjs';
import { hwpUnitPixels } from './hwp-units.mjs';

// An inline cover table can extend below the paper solely because its last cell
// reserves an empty signature area. Keep the caret and all visible rows on paper.
// Only the projected grid is shortened. The editable cell keeps its full size.
export function fitEmptyTableTail(content, table, measured, available) {
  const { grid, flows } = measured;
  if (
    !['hwpx', 'hwp5'].includes(content.format) ||
    content.limited ||
    content.window ||
    !(available > 0 && grid.height > available) ||
    table.hostParagraph !== 0 ||
    table.parentTableNode !== null ||
    table.sourceCaption ||
    table.rows < 2 ||
    table.columns !== 1 ||
    table.pagination?.page_break !== 'cell' ||
    table.pagination.cell_spacing !== 0 ||
    table.sourceGeometry?.geometry?.treat_as_character !== true ||
    table.cells.length !== table.rows ||
    grid.rows.length !== table.rows ||
    measured.mandatoryCuts?.length
  )
    return measured;
  const cell = table.cells.at(-1),
    box = grid.cells.at(-1);
  const last = grid.rows.at(-1),
    height = last - (grid.height - available);
  if (
    !box ||
    box.listNode !== cell.listNode ||
    cell.row !== table.rows - 1 ||
    cell.column !== 0 ||
    cell.columnSpan !== 1 ||
    cell.rowSpan !== 1 ||
    cell.paragraphs.length !== 1 ||
    cell.sourceTextDirection !== 0 ||
    cell.sourceMargin?.header ||
    !(height > 0) ||
    Math.abs(last - hwpUnitPixels(cell.height)) > 1e-6 ||
    Math.abs(last - box.height) > 1e-6
  )
    return measured;
  const flow = flows.get(cell.listNode),
    row = flow?.rows?.[0];
  if (
    !row ||
    flow.rows.length !== 1 ||
    row.kind !== 'text' ||
    row.text !== '' ||
    row.paragraph !== cell.paragraphs[0] ||
    row.section !== table.section ||
    flow.limited ||
    flow.turned ||
    flow.floatingDrawings?.length ||
    flow.cellPageBreaks?.length ||
    flow.columns ||
    row.transform ||
    row.pageClip ||
    flow.boxes?.length ||
    flow.flowPictures?.length ||
    flow.floatingTables?.length ||
    row.numberPrefix ||
    row.inlineGroupPlacements ||
    Math.abs(flow.height - row.y - row.height) > 1e-6
  )
    return measured;
  const paragraph = content.paragraphs.find(
    (p) => p.section === row.section && p.paragraph === row.paragraph,
  );
  if (
    paragraph?.text !== '' ||
    paragraph.clipped ||
    paragraph.automaticNumbers?.length ||
    paragraph.automaticNumberPrefixes?.length ||
    paragraph.manualFormulaResults?.length ||
    paragraph.equations?.length ||
    paragraph.dutmal?.length ||
    paragraph.fieldLabels?.some((field) => field.start !== 0 || field.end !== 0)
  )
    return measured;
  const insets = sourceTableCellInsets(table, cell);
  if (!insets || !(row.height > 0 && row.height + insets.top + insets.bottom <= height))
    return measured;
  if (content.format === 'hwp5') {
    const source = table.layoutSource;
    if (
      !Array.isArray(content.hwp5BorderFillSources) ||
      content.hwp5BorderFillSourceError ||
      source?.table_record_node !== table.tableNode ||
      source.table_extra_bytes !== 0 ||
      source.zone_count !== 0 ||
      source.zones?.length ||
      cell.layoutSource?.header !== false ||
      cell.layoutSource.protected !== false
    )
      return measured;
  } else if (
    !content.tableBorderSources?.length ||
    content.tableBorderSources.some(
      (report) =>
        report.section === table.section &&
        report.zones?.some((z) => z.table_node === table.tableNode),
    )
  )
    return measured;
  const paint = tableBorderPlanForBox(tableBorderPaintIndex(content), {
    section: table.section,
    tableNode: table.tableNode,
    listNode: cell.listNode,
  });
  if (paint.state !== 'none' || paint.fill || paint.diagonals?.length || paint.diagonalDiagnostic)
    return measured;
  const aligned = alignTableCellFlow(
    { ...flow, rows: [{ ...row, y: 0 }], height: row.height },
    height,
    insets,
    cell.sourceVerticalAlignment,
  );
  const rows = grid.rows.slice(),
    cells = grid.cells.slice();
  rows[rows.length - 1] = height;
  cells[cells.length - 1] = { ...box, height };
  return {
    ...measured,
    flows: new Map(flows).set(cell.listNode, aligned),
    grid: { ...grid, height: available, rows, cells },
  };
}
