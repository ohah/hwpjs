import { tableCellInsets } from './table-insets.mjs';
import { tableCellRowInk, isZeroAdvanceCellAnchor } from './table-cell-band.mjs';
import { anchored } from './split-row-settlement.mjs';

const EPSILON = 1e-6;

/**
 * A page may end between any two rows, also inside a cell that is merged over them. The text of such
 * a cell then goes on from the top of the cell and takes no part in choosing the place. Of 88 saved
 * tables that go on over pages 66 end where this rule says, and 13 of 16 with such cells in one file.
 *
 * The table without the text of its merged cells, or null when it has none that can flow.
 */
export function withoutMergedText(table, measured) {
  let flows = null;
  for (const { rowSpan, listNode } of table.cells) {
    if (rowSpan === 1) continue;
    const flow = measured.flows.get(listNode);
    if (flow.boxes?.length || anchored(flow)) return null;
    (flows ??= new Map(measured.flows)).set(listNode, { ...flow, rows: [], height: 0 });
  }
  return flows && { ...measured, flows, rowsApart: true };
}

/** The lines of a cell from its top on, each on the first page that has room for it. */
function flowed(flow, from, bottom, insets, cuts, edges) {
  const lines = flow.rows.filter((row) => !isZeroAdvanceCellAnchor(row)),
    first = lines.length ? lines.reduce((y, row) => Math.min(y, row.y), Infinity) : 0;
  let shift = -first,
    height = 0;
  const rows = [];
  for (const row of flow.rows) {
    const ink = isZeroAdvanceCellAnchor(row) ? 0 : tableCellRowInk(row),
      y = from + row.y + shift,
      // A cut inside a row already reserves "below" outside its text area.
      // Only the remaining cell padding must fit above the cut.
      end = cuts.find(
        ({ end, below = 0 }) =>
          y < end - EPSILON &&
          (y + ink > end + EPSILON || y + ink + insets.bottom > end + below + 0.3),
      )?.end;
    // The rest of a row begins below the margin inside its cells, a whole row brings its own.
    if (end !== undefined && ink > 0)
      shift += end - y + ((edges.some((e) => Math.abs(e - end) < 0.01) && insets.top) || EPSILON);
    rows.push({ ...row, y: row.y + shift });
    height = Math.max(height, row.y + shift + ink);
  }
  return from + height + insets.bottom <= bottom + 1e-9 ? { ...flow, rows, height } : null;
}

/** The plan with the text of the merged cells again. Null when a cell has no room for its lines. */
export function withMergedText(table, source, plan, padding, originY) {
  const measured = plan.measured,
    flows = new Map(measured.flows),
    cuts = plan.fragments.slice(0, -1),
    edges = [measured.grid.cells.reduce((y, box) => Math.min(y, box.y), Infinity) - originY];
  for (const height of measured.grid.rows) edges.push(edges.at(-1) + height);
  // A fixed row may finish above the available bottom of the page.
  // The unused space can cover padding, never ink or an in-row cut.
  if (
    table.pagination?.page_break === 'cell' &&
    table.pagination.no_adjust &&
    !plan.pageOffsets &&
    !plan.mandatoryCuts
  ) {
    for (const [index, cut] of cuts.entries()) {
      if (cut.limit > cut.end && edges.some((y) => Math.abs(y - cut.end) < EPSILON))
        cuts[index] = { ...cut, below: Math.max(cut.below ?? 0, cut.limit - cut.end) };
    }
  }
  for (const [index, cell] of table.cells.entries()) {
    if (cell.rowSpan === 1) continue;
    const flow = source.flows.get(cell.listNode),
      box = measured.grid.cells[index],
      insets = tableCellInsets(padding, cell),
      top = box.y - originY,
      bottom = top + box.height,
      inside = cuts.filter(({ end }) => top < end - EPSILON && end < bottom - EPSILON);
    if (!inside.length && Math.abs(box.height - source.grid.cells[index].height) < 0.01) {
      flows.set(cell.listNode, flow);
      continue;
    }
    const next = flow.rows.length
      ? flowed(flow, top + insets.top, bottom, insets, inside, edges)
      : flow;
    if (!next) return null;
    const alignment = flow.turned ? 0 : (cell.sourceVerticalAlignment ?? 0);
    flows.set(
      cell.listNode,
      alignment && next.rows.length ? { ...next, fragmentVerticalAlignment: alignment } : next,
    );
  }
  const { rowsApart: _, ...rest } = measured;
  return { ...plan, measured: { ...rest, flows } };
}
