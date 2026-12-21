import { hwpUnitPixels } from './hwp-units.mjs';
import { sourceTableCellInsets } from './table-source-insets.mjs';
import { sourceTableRowHorizontals } from './source-table-row-horizontals.mjs';

// Only layout and output callers supply a per-pass grid cache. A validated
// merged frame never confers permission to mutate the cell or its objects.
export function inlineCellReference(ref, owner, grids) {
  if (ref.rowSpan === 1 && ref.columnSpan === 1) return ref;
  if (!grids) return null;
  if (!grids.has(owner.table)) grids.set(owner.table, mergedGrid(owner.table));
  const grid = grids.get(owner.table);
  const insets = sourceTableCellInsets(owner.table, owner.cell);
  return grid && insets ? { ...ref, mergedGrid: grid, insets } : null;
}

// Use the same coverage check down columns as across rows. A wide or tall
// object may occupy the merged area only if every physical cell accounts for
// its entire span and each strip agrees with the declared table extent.
function gridAxis(table, extent) {
  const strips = sourceTableRowHorizontals(table);
  if (strips.state !== 'resolved' || strips.rowWidths.some((w) => w !== extent)) return null;
  // A shared logical boundary must have the same position in every strip.
  const edges = new Map();
  for (const [i, { x, width }] of strips.cells.entries()) {
    const { column, columnSpan } = table.cells[i];
    for (const [index, offset] of [
      [column, x],
      [column + columnSpan, x + width],
    ]) {
      if (edges.has(index) && edges.get(index) !== offset) return null;
      edges.set(index, offset);
    }
  }
  return strips.cells;
}

function mergedGrid(table) {
  const geometry = table.sourceGeometry.geometry;
  if (
    geometry.width_relative !== 4 ||
    geometry.height_relative !== 2 ||
    table.pagination?.cell_spacing !== 0 ||
    table.rows * table.columns > 4096
  )
    return null;
  const across = gridAxis(table, geometry.width);
  if (!across) return null;
  const down = gridAxis(
    {
      rows: table.columns,
      columns: table.rows,
      cells: table.cells.map((c) => ({
        listNode: c.listNode,
        row: c.column,
        column: c.row,
        rowSpan: c.columnSpan,
        columnSpan: c.rowSpan,
        width: c.height,
      })),
    },
    geometry.height,
  );
  if (!down) return null;
  return new Map(
    across.map(({ listNode, x, width }, i) => [
      listNode,
      {
        x: hwpUnitPixels(x),
        y: hwpUnitPixels(down[i].x),
        width: hwpUnitPixels(width),
        height: hwpUnitPixels(down[i].width),
      },
    ]),
  );
}

export function mergedCellInterior(ref, box, boxes) {
  const anchor = ref.mergedGrid.get(ref.listNode);
  const dx = box.x - anchor.x,
    dy = box.y - anchor.y;
  const seen = new Set();
  const same = (a, b) => Number.isFinite(a) && Math.abs(a - b) <= 1e-7;
  for (const peer of boxes) {
    if (peer.section !== box.section || peer.tableNode !== ref.tableNode) continue;
    const source = ref.mergedGrid.get(peer.listNode);
    if (
      !source ||
      seen.has(peer.listNode) ||
      peer.pageOrdinal !== box.pageOrdinal ||
      peer.columnOrdinal !== box.columnOrdinal ||
      peer.pageClip !== undefined ||
      peer.transform !== undefined ||
      !same(peer.x, dx + source.x) ||
      !same(peer.y, dy + source.y) ||
      !same(peer.width, source.width) ||
      !same(peer.height, source.height)
    )
      return null;
    seen.add(peer.listNode);
  }
  const { left, right, top, bottom } = ref.insets;
  if (seen.size !== ref.mergedGrid.size) return null;
  return {
    x: box.x + left,
    y: box.y + top,
    width: box.width - left - right,
    height: box.height - top - bottom,
  };
}
