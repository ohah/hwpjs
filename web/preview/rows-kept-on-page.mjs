import { tableCellInsets } from './table-insets.mjs';
import { tableSourceCellMinimumHeight } from './table-source-cell-size.mjs';
import { tableCellRowInk, isZeroAdvanceCellAnchor } from './table-cell-band.mjs';

const EPSILON = 1e-6;

/** The highest last line of the cells that end with this row, and the room that their text needs. */
function rowNeeds(table, measured, padding, row) {
  let needed = 0,
    line = 0;
  for (const cell of table.cells) {
    if (cell.row > row || cell.row + cell.rowSpan <= row) continue;
    if (cell.rowSpan !== 1) {
      // The text of a cell that goes on into other rows does not tell where this one may end.
      if (measured.rowsApart) continue;
      return null;
    }
    const flow = measured.flows.get(cell.listNode),
      insets = tableCellInsets(padding, cell),
      rows = flow.rows.filter((item) => !isZeroAdvanceCellAnchor(item));
    if (flow.boxes?.length || flow.floatingTables?.length || flow.flowPictures?.length) return null;
    if (flow.floatingDrawings?.length || flow.cellPageBreaks?.length || flow.columns) return null;
    const first = Math.min(...rows.map((item) => item.y)),
      last = rows.reduce((max, item) => Math.max(max, item.y + tableCellRowInk(item)), 0),
      margins = insets.top + insets.bottom;
    if (!rows.length) continue;
    needed = Math.max(needed, last - first + margins);
    line = Math.max(line, tableCellRowInk(rows.at(-1)) + margins);
  }
  return line > 0 ? { needed, line } : null;
}

/** The table with `row` lower by `less`. Text in the middle or at the foot of its cells moves along. */
function lowered(table, measured, row, less) {
  const flows = new Map(measured.flows);
  for (const [index, cell] of table.cells.entries()) {
    if (cell.row !== row || cell.rowSpan !== 1) continue;
    const flow = flows.get(cell.listNode),
      above = Math.min(...flow.rows.map((item) => item.y)),
      last = flow.rows.reduce((max, item) => Math.max(max, item.y + tableCellRowInk(item)), 0),
      free = measured.grid.cells[index].height - (last - above);
    if (!(above > 0) || !(free > 0)) continue;
    // In the middle half of what is taken away was above the text, at the foot all of it.
    const shift = Math.min(above, less * Math.min(1, Math.round((2 * above) / free) / 2));
    if (shift > 0)
      flows.set(cell.listNode, {
        ...flow,
        rows: flow.rows.map((item) => ({ ...item, y: item.y - shift })),
      });
  }
  return {
    ...measured,
    flows,
    grid: {
      ...measured.grid,
      height: measured.grid.height - less,
      rows: measured.grid.rows.map((height, index) => (index === row ? height - less : height)),
      cells: measured.grid.cells.map((box, index) => {
        const cell = table.cells[index];
        if (cell.row > row) return { ...box, y: box.y - less };
        return cell.row + cell.rowSpan > row ? { ...box, height: box.height - less } : box;
      }),
    },
  };
}

// A stored first part can stop at the edge just before a merged label ends.
// Only replace that boundary when the ordinary cut holds the entire group.
export function completesMergedRow(table, measured, part, available) {
  if (available <= part) return false;
  let start = 0;
  for (const [row, height] of measured.grid.rows.entries()) {
    if (Math.abs(start - part) < 1 && Math.abs(start + height - available) < EPSILON) {
      let ends = false;
      for (const cell of table.cells) {
        if (cell.row > row || cell.rowSpan === 1) continue;
        const last = cell.row + cell.rowSpan - 1;
        if (last > row) return false;
        if (last === row) ends = true;
      }
      return ends;
    }
    start += height;
  }
  return false;
}

// The last row takes the residual height of a merged cell. At a page
// boundary between rows, both pieces already contribute their own insets.
// Keep the minimum of every other cell and recheck the text after reflow.
export function withoutRepeatedInsets(table, measured, plan, padding, originY) {
  if (plan.fragments.length < 2) return null;
  const { grid } = measured;
  const edges = [Math.min(...grid.cells.map((box) => box.y)) - originY];
  for (const height of grid.rows) edges.push(edges.at(-1) + height);
  const breaks = [0];
  let cut = 0;
  for (let row = 1; row < grid.rows.length; row++) {
    while (plan.fragments[cut]?.end < edges[row] - EPSILON) cut++;
    const between = Math.abs(plan.fragments[cut]?.end - edges[row]) < EPSILON;
    breaks.push(breaks[row - 1] + Number(between));
  }
  const minima = Array(table.rows).fill(0);
  const candidates = new Set();
  const spans = Array(table.rows).fill(0);
  for (const cell of table.cells) {
    const last = cell.row + cell.rowSpan - 1;
    spans[cell.row]++;
    spans[last]--;
    const count = breaks[last] - breaks[cell.row];
    const size = cell.height > 0 ? tableSourceCellMinimumHeight(table, cell) : 0;
    if (count && Math.abs(size - (edges[last + 1] - edges[cell.row])) < EPSILON)
      candidates.add(last);
    const { top, bottom } = tableCellInsets(padding, cell);
    minima[last] = Math.max(
      minima[last],
      size - (edges[last] - edges[cell.row]) - count * (top + bottom),
    );
  }
  let continuing = 0;
  for (let row = 0; row < table.rows; row++) {
    continuing += spans[row];
    if (continuing || !candidates.has(row) || minima[row] >= grid.rows[row] - EPSILON) continue;
    const needs = rowNeeds(table, measured, padding, row);
    if (!needs) continue;
    const less = grid.rows[row] - Math.max(minima[row], needs.needed);
    if (less > EPSILON) return lowered(table, measured, row, less);
  }
  return null;
}

/**
 * A row whose text ends on a page stays there when the page ends a little before the row does. What
 * is left of it holds no line, so the next page begins with the next row. The rest of a higher row
 * goes on. Eight saved tables drop up to 1,259 units, and two go on with 3,289 and more.
 *
 * Null when no page of `plan` ends that way. `plan.fragments` tell with `limit` how far a part of a
 * row may reach.
 */
export function withRowsKept(table, source, plan, padding, originY) {
  if (plan.state !== 'planned' || !padding) return null;
  const { grid } = plan.measured ?? source,
    edges = [Math.min(...grid.cells.map((box) => box.y)) - originY];
  for (const height of grid.rows) edges.push(edges.at(-1) + height);
  for (const { start, end, limit } of plan.fragments) {
    if (limit === undefined || end >= edges.at(-1) - EPSILON) continue;
    const row = edges.findLastIndex((edge) => edge <= limit + EPSILON);
    if (row < 0 || row >= grid.rows.length || edges[row] < start - EPSILON) continue;
    const less = edges[row + 1] - limit;
    if (Math.abs(grid.rows[row] - source.grid.rows[row]) > EPSILON) continue;
    const needs = less > EPSILON && rowNeeds(table, source, padding, row);
    if (needs && needs.needed <= limit - edges[row] + 0.3 && less < needs.line)
      return lowered(table, source, row, less);
  }
  return null;
}
