import { measureNestedTable } from './nested-table-measurement.mjs';
import { sourceTableCellBand, cellsInBand } from './source-table-cell-band.mjs';
import { sourceTableCellHeightPlan } from './source-table-cell-height.mjs';
import { withHwp5OpaqueTableGeometry } from './hwp5-table-geometry.mjs';
import { sourceTableCellInsets } from './table-source-insets.mjs';

/** Content heights in HU, from the padding, text and objects the page layout measures. */
export function measureSourceTableCellHeights(content, table, rectangle, measure) {
  const source = withHwp5OpaqueTableGeometry(table);
  const neutral = {
    ...source,
    cells: table.cells.map((cell) => ({ ...cell, height: 0, sourceVerticalAlignment: 0 })),
  };
  const measured = measureNestedTable(
    { ...content, tables: content.tables.map((value) => (value === table ? neutral : value)) },
    neutral,
    measure,
    // A table wider than its cell still has a height.
    { overflow: 'visible' },
  );
  if (measured.state !== 'measured') throw Error(measured.error);
  const slots = sourceTableCellBand(table, rectangle, 'InvalidSourceTableCellHeightRectangle');
  const minimums = cellsInBand(slots, table.columns, {
    top: rectangle.top,
    left: 0,
    bottom: rectangle.bottom,
    right: table.columns,
  }).map((cell) => {
    const { top, bottom } = sourceTableCellInsets(source, cell) ?? {};
    const height = measured.flows.get(cell.listNode)?.height + top + bottom;
    if (!(height >= 0 && height < Infinity)) throw Error('SourceTableCellHeightLayoutUnavailable');
    return { listNode: cell.listNode, height: Math.ceil(height * 75 - 1e-7) };
  });
  sourceTableCellHeightPlan(table, { ...rectangle, minimums });
  return minimums;
}
