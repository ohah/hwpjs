import { inlineCellOwner, fitsInlineCell, inlineCellBox } from './inline-cell-placement.mjs';
import { hwpUnitPixels } from './hwp-units.mjs';
import { sourceTableCellInsets } from './table-source-insets.mjs';
import { sourceTableRowHorizontals } from './source-table-row-horizontals.mjs';

// An OLE alternative in a cell belongs to the cell paragraph. The table's
// body anchor is a separate object and must never become the chart anchor.
export function chartPageHost(content, host, flow, ole, grids) {
  const ref = host.tableCell;
  if (!ref) return flow.host === 'body' && flow.top_level === true ? {} : null;
  const owner = inlineCellOwner(content, host, flow);
  if (
    !owner ||
    ole?.source?.transform_identity !== true ||
    ole.source.geometry?.treat_as_character !== true ||
    ole.source.geometry.horizontal_offset !== 0 ||
    ole.source.geometry.vertical_offset !== 0
  )
    return null;
  if (ref.rowSpan === 1 && ref.columnSpan === 1) return { cell: ref };
  if (!grids.has(owner.table)) grids.set(owner.table, mergedGrid(owner.table));
  const grid = grids.get(owner.table);
  const insets = sourceTableCellInsets(owner.table, owner.cell);
  return grid && insets ? { cell: { ...ref, mergedGrid: grid, insets } } : null;
}

// Use the same coverage check down columns as across rows. A wide or tall
// chart may occupy the merged area only if every physical cell accounts for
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

export function fitsChartCell(ref, row, boxes, rect) {
  const box = inlineCellBox(ref, row, boxes);
  if (!box) return false;
  if (!ref.mergedGrid) return fitsInlineCell(box, rect);
  const anchor = ref.mergedGrid.get(ref.listNode);
  const dx = box.x - anchor.x,
    dy = box.y - anchor.y;
  const seen = new Set();
  const same = (a, b) => Number.isFinite(a) && Math.abs(a - b) <= 1e-7;
  for (const peer of boxes) {
    if (peer.section !== row.section || peer.tableNode !== ref.tableNode) continue;
    const source = ref.mergedGrid.get(peer.listNode);
    if (
      !source ||
      seen.has(peer.listNode) ||
      peer.pageOrdinal !== row.pageOrdinal ||
      peer.columnOrdinal !== row.columnOrdinal ||
      peer.pageClip !== undefined ||
      peer.transform !== undefined ||
      !same(peer.x, dx + source.x) ||
      !same(peer.y, dy + source.y) ||
      !same(peer.width, source.width) ||
      !same(peer.height, source.height)
    )
      return false;
    seen.add(peer.listNode);
  }
  const { left, right, top, bottom } = ref.insets;
  return (
    seen.size === ref.mergedGrid.size &&
    fitsInlineCell(
      {
        x: box.x + left,
        y: box.y + top,
        width: box.width - left - right,
        height: box.height - top - bottom,
      },
      rect,
    )
  );
}
