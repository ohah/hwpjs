import { createdCellGrid } from './created-cell-grid.mjs';
import { createdCellCharacterRanges } from '../../js/created-cell-character-runs.mjs';
import { layoutContent } from './layout.mjs';
import { tableGrid, hwpUnitsToPixels } from './table-grid.mjs';
import { tableInsets } from './table-insets.mjs';
import { alignTableCellFlow } from './table-cell-vertical-alignment.mjs';

// Local display flow; identity addresses never become source node indices.
export function layoutCreatedTable(
  table,
  measure,
  { x = 20, y = 0, maxRows = 20000, compactLines, minimumRowHeight } = {},
) {
  if (typeof table?.identity !== 'string' || !Number.isInteger(table.section) || table.section < 0)
    throw new Error('InvalidCreatedTableLayout');
  if (!Number.isInteger(maxRows) || maxRows < 1) throw new Error('InvalidCreatedTableLayout');
  const native = ['hwp5', 'hwpx'].includes(table.displayFormat),
    tablePadding = tableInsets(native ? table.displayInsets : 6),
    minimumRow = minimumRowHeight ?? (native ? 0 : 1),
    compact = compactLines ?? true;
  if (
    !tablePadding ||
    typeof compact !== 'boolean' ||
    !Number.isFinite(minimumRow) ||
    minimumRow < 0
  )
    throw new Error('InvalidCreatedTableLayout');
  const cells = table.cells.map((cell) => ({ ...cell, rowSpan: 1, columnSpan: 1 }));
  const cellPadding = cells.map((cell) =>
    table.displayFormat === 'hwpx' && cell.displayInsets !== undefined
      ? tableInsets(cell.displayInsets)
      : tablePadding,
  );
  if (cellPadding.some((padding) => !padding)) throw new Error('InvalidCreatedTableLayout');
  const columnWidths = cells.slice(0, table.columns).map((cell) => hwpUnitsToPixels(cell.width));
  const individual = table.createdCellPropertiesVersion === 1;
  if (!individual) tableGrid({ ...table, cells }, { x, y, columnWidths, minColumn: 1, minRow: 1 });
  const paragraphs = cells.map((cell) => ({
    section: table.section,
    createdCell: { identity: table.identity, row: cell.row, column: cell.column },
    ...(native
      ? { paraShapeId: table.resources.paragraph, paragraphShape: table.displayParagraphShape }
      : {}),
    ...(cell.currentReference ? { currentReference: cell.currentReference } : {}),
    ...(cell.softLineBreakAvailable === true ? { softLineBreakAvailable: true } : {}),
    text: cell.text,
    hasCanonicalCharacterRuns: Object.hasOwn(cell, 'character_runs'),
    editable: true,
    selectable: true,
    label: '',
    characterRanges:
      cell.draftCharacterRanges ?? createdCellCharacterRanges(cell, table.resources.character),
  }));
  const flows = [];
  let count = 0;
  for (const [index, paragraph] of paragraphs.entries()) {
    const insets = cellPadding[index];
    if (count === maxRows) throw new Error('CreatedTableLayoutRowBudgetExceeded');
    const flow = layoutContent(
      { paragraphs: [paragraph], limited: false },
      Math.max(
        1,
        (individual ? hwpUnitsToPixels(cells[index].width) : columnWidths[cells[index].column]) -
          insets.left -
          insets.right,
      ),
      (text, _p, unit, kind) => measure(text, paragraph, unit, kind),
      maxRows - count,
      { compactLines: compact, documentBody: true, includeTerminalAfter: false },
    );
    const textRows = native ? flow.rows : flow.rows.filter((row) => row.kind === 'text');
    if (flow.limited || count + textRows.length > maxRows)
      throw new Error('CreatedTableLayoutRowBudgetExceeded');
    count += textRows.length;
    flows.push({ ...flow, rows: textRows });
  }
  const heightWithPadding = (cell) => {
    const index = cell.row * table.columns + cell.column;
    const insets = cellPadding[index];
    return flows[index].height + insets.top + insets.bottom;
  };
  const grid = individual
    ? createdCellGrid(table, {
        x,
        y,
        minRow: minimumRow,
        contentSize: (cell) => ({ height: heightWithPadding(cell) }),
      })
    : tableGrid(
        { ...table, cells },
        {
          x,
          y,
          columnWidths,
          minColumn: 1,
          minRow: minimumRow,
          contentSize: (cell) => ({
            width: 0,
            height: heightWithPadding(cell),
          }),
        },
      );
  const boxes = grid.cells.map(({ listNode: _unused, ...box }, index) => ({
    ...box,
    section: table.section,
    createdCell: paragraphs[index].createdCell,
  }));
  const rows = flows.flatMap((flow, index) => {
    const box = boxes[index];
    const insets = cellPadding[index];
    const alignment = cells[index].verticalAlignment;
    const aligned =
      alignment == null ? flow : alignTableCellFlow(flow, box.height, insets, alignment);
    return aligned.rows.map((row) => ({
      ...row,
      section: table.section,
      createdCell: paragraphs[index].createdCell,
      x: box.x + insets.left,
      y: box.y + insets.top + row.y,
      width: native ? row.width : Math.max(1, box.width - insets.left - insets.right),
      pageClip: { x: box.x, y: box.y, width: box.width, height: box.height },
    }));
  });
  return {
    rows,
    boxes,
    paragraphs,
    width: grid.width,
    height: grid.height,
    limited: false,
    spatialRows: true,
    mode: 'created-table-local-flow',
  };
}
