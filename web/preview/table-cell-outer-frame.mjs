import { sourceTableCellInsetUnits } from './table-source-insets.mjs';

// When the whole body is one column of automatically sized cells, the file
// can store only the padding as each row's height. The nested text reflows
// from the top of the body, including the last line's leading on each page.
export function bodyTableUsesWholeLines({ table, host, measured }) {
  const g = table.sourceGeometry;
  if (
    table.columns !== 1 ||
    table.rows < 2 ||
    table.rows !== table.cells.length ||
    table.pagination?.page_break !== 'cell' ||
    table.pagination.no_adjust !== false ||
    table.pagination.cell_spacing !== 0 ||
    table.sourceCaption ||
    g?.geometry?.treat_as_character !== false ||
    g.geometry.vertical_offset !== 0 ||
    g.text_wrap !== 1 ||
    g.vertical_relative !== 2 ||
    g.vertical_alignment !== 0 ||
    g.flow_with_text !== true ||
    g.allow_overlap !== false ||
    typeof host?.text !== 'string' ||
    !/^\ufffc+$/u.test(host.text)
  )
    return false;
  const last = table.cells.at(-1);
  if (!measured.flows.get(last.listNode)?.boxes?.length) return false;
  return table.cells.every((cell, index) => {
    if (cell.row !== index || cell.rowSpan !== 1 || cell.sourceMargin?.header !== false)
      return false;
    const inset = sourceTableCellInsetUnits(table, cell);
    return !!inset && cell.height > 0 && cell.height === inset[2] + inset[3];
  });
}

// Keep the source offset where the whole fragment still fits. A tight
// column can consume the outer margin, never part of a line or cell inset.
export function bodyTableTopOffset(row, top, below) {
  const column = row.referenceBoxes?.column;
  if (!top || !column) return 0;
  const room = column.y + column.height - (row.y + row.height + below);
  return Number.isFinite(room) ? Math.min(top, Math.max(0, room)) : 0;
}

// A transient reservation frame; original cell sizes, flows and row heights stay owned upstream.
export function frameMeasuredCellTable(measured, margins) {
  const fail = () => ({ state: 'unavailable', error: 'InvalidTableOuterInsets' });
  if (
    measured?.state !== 'measured' ||
    !Array.isArray(measured.grid?.cells) ||
    !Number.isFinite(measured.grid.height) ||
    measured.grid.height <= 0 ||
    ![margins?.top, margins?.bottom].every((v) => Number.isFinite(v) && v >= 0)
  )
    return fail();
  const height = measured.grid.height + margins.top + margins.bottom;
  if (
    !Number.isFinite(height) ||
    height <= 0 ||
    measured.grid.cells.some((cell) => !cell || !Number.isFinite(cell.y + margins.top))
  )
    return fail();
  if (margins.top === 0 && margins.bottom === 0) return { state: 'framed', measured };
  return {
    state: 'framed',
    frameInsets: { top: margins.top, bottom: margins.bottom },
    measured: {
      ...measured,
      grid: {
        ...measured.grid,
        height,
        cells: measured.grid.cells.map((cell) => ({ ...cell, y: cell.y + margins.top })),
      },
    },
  };
}
