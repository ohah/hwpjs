import { cellsInBand, sourceTableCellBand } from './source-table-cell-band.mjs';
import { rowHeights } from './source-table-cell-height.mjs';
import { withHwp5OpaqueTableGeometry } from './hwp5-table-geometry.mjs';
import { sourceTableCellInsetUnits } from './table-source-insets.mjs';

const invalid = 'InvalidSourceTableResize';
/** What one press of an arrow key adds: a millimeter. */
export const TABLE_RESIZE_STEP = 283;
/**
 * Which cells an arrow key with one of these changes. Control and Option work together on a Mac.
 * All rows share the lines of their columns, so Shift moves a line for the whole table too.
 */
export const tableResizeScope = (event) =>
  event.metaKey ? null : event.ctrlKey ? 'grid' : event.altKey || event.shiftKey ? 'fixed' : null;
/** A cell keeps room for a caret between its margins. */
const ROOM = 200;

/** The largest part of a change that every shrinking side allows. `sides` are [size, least, times]. */
function allowed(delta, sides) {
  let limit = Math.abs(delta);
  for (const [size, least, times] of sides)
    if (delta * times < 0)
      limit = Math.min(limit, Math.floor(Math.max(0, size - least) / Math.abs(times)));
  return Math.sign(delta) * limit;
}

function widths(table, slots, { left, right, delta, scope }) {
  const { rows, columns } = table;
  const source = withHwp5OpaqueTableGeometry(table);
  const times = new Map();
  if (scope === 'grid')
    for (let column = left; column < right; column++) {
      const band = { top: 0, bottom: rows, left: column, right: column + 1 };
      for (const cell of cellsInBand(slots, columns, band))
        times.set(cell, (times.get(cell) ?? 0) + 1);
    }
  else {
    // The side that the block shares with other cells. The last column takes from the one before it.
    const edge = right < columns ? right : left,
      grow = right < columns ? 1 : -1;
    if (!edge) return null;
    for (let row = 0; row < rows; row++) {
      const pair = [slots[row * columns + edge - 1], slots[row * columns + edge]];
      if (pair[0] === pair[1]) continue;
      times.set(pair[0], grow).set(pair[1], -grow);
    }
  }
  const sides = [...times].map(([cell, count]) => {
    const insets = sourceTableCellInsetUnits(source, cell);
    if (!insets || !(cell.width > 0) || !(cell.height >= 0)) throw Error(invalid);
    return [cell.width, insets[0] + insets[1] + ROOM, count];
  });
  const step = allowed(delta, sides);
  return {
    cells: [...times].map(([cell, count]) => ({ cell, width: cell.width + step * count })),
    grown: scope === 'grid' ? [step * (right - left), 0] : [0, 0],
    step,
  };
}

function heights(table, slots, { top, bottom, delta, scope, minimums }) {
  const { rows, columns } = table;
  const needed = new Map((minimums ?? []).map(({ listNode, height }) => [listNode, height]));
  const old = rowHeights(table, needed);
  const times = Array.from({ length: rows }, () => 0);
  if (scope === 'grid') times.fill(1, top, bottom);
  else {
    // A row has one height, so cells beside the block go along with it.
    const edge = bottom < rows ? bottom : top,
      grow = bottom < rows ? 1 : -1;
    if (!edge) return null;
    times[edge - 1] = grow;
    times[edge] = -grow;
  }
  const least = old.map((_, row) =>
    Math.max(
      ROOM,
      ...cellsInBand(slots, columns, { top: row, bottom: row + 1, left: 0, right: columns }).map(
        (cell) => (cell.rowSpan === 1 ? (needed.get(cell.listNode) ?? 0) : 0),
      ),
    ),
  );
  const step = allowed(
    delta,
    old.map((height, row) => [height, least[row], times[row]]),
  );
  const cells = [];
  for (const cell of table.cells) {
    let count = 0;
    for (let row = cell.row; row < cell.row + cell.rowSpan; row++) count += times[row];
    if (!count) continue;
    // Merged cells keep the height that they have beyond their rows.
    const from = cell.rowSpan === 1 ? old[cell.row] : cell.height;
    if (!(cell.width > 0) || !(from >= 0)) throw Error(invalid);
    cells.push({ cell, height: Math.max(0, from + step * count) });
  }
  return { cells, grown: [0, scope === 'grid' ? step * (bottom - top) : 0], step };
}

/**
 * New sizes for the cells of a block, or of the cells before a line that is dragged. `grid` changes
 * whole columns or rows and the table with them. `fixed` moves the line behind the block, and the
 * cells on its other side make room.
 * Cells stop at their margins and their content. Null when nothing can change.
 */
export function sourceTableResizePlan(table, request) {
  const slots = sourceTableCellBand(table, request, invalid);
  const { axis, delta, scope } = request;
  if (!Number.isSafeInteger(delta) || !['grid', 'fixed'].includes(scope)) throw Error(invalid);
  const plan = (axis === 'width' ? widths : heights)(table, slots, request);
  if (!plan?.step) return null;
  const cells = plan.cells
    .map(({ cell, width = cell.width, height = cell.height }) => ({
      cell,
      next: { section: table.section, listNode: cell.listNode, width, height },
    }))
    .filter(({ cell, next }) => cell.width !== next.width || cell.height !== next.height)
    .map(({ next }) => next);
  if (!cells.length) return null;
  const { geometry } = withHwp5OpaqueTableGeometry(table).sourceGeometry ?? {};
  const size = [geometry?.width, geometry?.height].map((value, index) => value + plan.grown[index]);
  const grows = plan.grown.some(Boolean) && size.every((value) => value > 0 && value < 0x7fffffff);
  return { cells, size: grows ? { width: size[0], height: size[1] } : null, delta: plan.step };
}

/** The edits of a plan, which one undo takes back. */
export const sourceTableResizeEdits = ({ section, tableNode }, { cells, size }) => [
  { action: 'cell-sizes', cells },
  ...(size ? [{ action: 'rewrite', change: 'table-size', section, node: tableNode, ...size }] : []),
];
