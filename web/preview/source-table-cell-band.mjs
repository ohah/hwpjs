import { withHwp5OpaqueTableGeometry } from './hwp5-table-geometry.mjs';

const uint = (value) =>
  Number.isInteger(value) && value >= 0 && value <= 0xffffffff && !Object.is(value, -0);

/**
 * The cells of a selected rectangle in slot order. A merged cell belongs to the
 * rectangle only as a whole.
 */
export function sourceTableCellBand(table, request, invalid) {
  const { rows, columns, cells } = table ?? {};
  if (
    !request ||
    ![
      request.section,
      request.tableNode,
      request.expectedRows,
      request.expectedColumns,
      request.top,
      request.left,
      request.bottom,
      request.right,
    ].every(uint) ||
    request.top >= request.bottom ||
    request.left >= request.right ||
    request.bottom > request.expectedRows ||
    request.right > request.expectedColumns ||
    table?.section !== request.section ||
    table.tableNode !== request.tableNode ||
    rows !== request.expectedRows ||
    columns !== request.expectedColumns ||
    table.partial ||
    table.createdTable ||
    rows * columns > 4096 ||
    !Array.isArray(cells)
  )
    throw Error(invalid);
  const { sourceGeometry } = withHwp5OpaqueTableGeometry(table);
  if (sourceGeometry?.locked || sourceGeometry?.size_protected)
    throw Error('ProtectedSourceTableSize');
  const slots = Array.from({ length: rows * columns });
  for (const cell of cells) {
    const { row, column, rowSpan, columnSpan } = cell ?? {};
    if (
      ![row, column, rowSpan, columnSpan].every(uint) ||
      !rowSpan ||
      !columnSpan ||
      rowSpan > rows - row ||
      columnSpan > columns - column
    )
      throw Error(invalid);
    for (let r = row; r < row + rowSpan; r++)
      for (let c = column; c < column + columnSpan; c++) {
        if (slots[r * columns + c]) throw Error(invalid);
        slots[r * columns + c] = cell;
      }
  }
  if (slots.includes(undefined)) throw Error(invalid);
  return slots;
}

/** The rectangle request for a selection of whole cells. */
export function sourceTableBlockRectangle(table, witness) {
  const selected = new Set(witness.cells.map((cell) => cell.listNode));
  const cells = table.cells.filter((cell) => selected.has(cell.listNode));
  return {
    section: witness.section,
    tableNode: witness.tableNode,
    expectedRows: witness.rows,
    expectedColumns: witness.columns,
    top: Math.min(...cells.map((cell) => cell.row)),
    left: Math.min(...cells.map((cell) => cell.column)),
    bottom: Math.max(...cells.map((cell) => cell.row + cell.rowSpan)),
    right: Math.max(...cells.map((cell) => cell.column + cell.columnSpan)),
  };
}

/** Cells whose slots lie in the rectangle, each once, in slot order. */
export function cellsInBand(slots, columns, { top, left, bottom, right }) {
  const found = new Set();
  for (let row = top; row < bottom; row++)
    for (let column = left; column < right; column++) found.add(slots[row * columns + column]);
  return [...found];
}

/** Whole units with a remainder of one for the first parts. */
export function equalParts(total, count) {
  const base = Math.floor(total / count),
    remainder = total % count;
  return Array.from({ length: count }, (_, index) => base + Number(index < remainder));
}

export const sum = (values) => values.reduce((total, value) => total + value, 0);
