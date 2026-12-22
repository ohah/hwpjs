import { cellsInBand, equalParts, sourceTableCellBand, sum } from './source-table-cell-band.mjs';
import { withHwp5OpaqueTableGeometry } from './hwp5-table-geometry.mjs';
import { sourceTableCellInsets } from './table-source-insets.mjs';
import { hwpUnitPixels } from './hwp-units.mjs';

/**
 * Give the selected columns one width. Every row keeps the width it had in the
 * selection, so cells outside it do not move. HU remainders go left to right.
 */
export function sourceTableCellWidthPlan(table, request) {
  const slots = sourceTableCellBand(table, request, 'InvalidSourceTableCellWidthRectangle');
  const { top, left, bottom, right } = request;
  if (left + 1 >= right) throw Error('InvalidSourceTableCellWidthRectangle');
  const selected = cellsInBand(slots, table.columns, request);
  for (const cell of selected) {
    if (
      cell.row < top ||
      cell.column < left ||
      cell.row + cell.rowSpan > bottom ||
      cell.column + cell.columnSpan > right
    )
      throw Error('InvalidSourceTableCellWidthRectangle');
    if (!(cell.width > 0 && cell.width <= 0x7fffffff) || !(cell.height >= 0))
      throw Error('UnsupportedSourceTableCellWidthGeometry');
  }
  const extents = [];
  for (let row = top; row < bottom; row++)
    extents.push(
      sum(
        cellsInBand(slots, table.columns, { top: row, left, bottom: row + 1, right }).map(
          (cell) => cell.width,
        ),
      ),
    );
  const edges = new Map();
  for (const extent of extents)
    if (!edges.has(extent)) {
      const edge = [0];
      for (const width of equalParts(extent, right - left)) edge.push(edge.at(-1) + width);
      edges.set(extent, edge);
    }
  const source = withHwp5OpaqueTableGeometry(table);
  const edits = [];
  for (const cell of selected) {
    const rows = extents.slice(cell.row - top, cell.row - top + cell.rowSpan);
    // A cell over rows of different widths has no single place in them.
    if (rows.some((extent) => extent !== rows[0]))
      throw Error('NonRectangularSourceTableCellWidthGeometry');
    const edge = edges.get(rows[0]),
      start = cell.column - left;
    const width = edge[start + cell.columnSpan] - edge[start];
    const insets = sourceTableCellInsets(source, cell);
    if (!insets || hwpUnitPixels(width) <= insets.left + insets.right)
      throw Error('UnsupportedSourceTableCellWidthInsets');
    if (cell.width !== width)
      edits.push({ section: table.section, listNode: cell.listNode, width, height: cell.height });
  }
  return edits;
}
