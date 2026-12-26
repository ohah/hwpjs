import { planMeasuredCellCuts } from './table-measured-cell-cuts.mjs';
import { resolveTablePadding } from './table-source-insets.mjs';
import { tableCellInsets } from './table-insets.mjs';
import { tableCellRowExtent, isZeroAdvanceCellAnchor } from './table-cell-band.mjs';
import { settleSplitRow } from './split-row-settlement.mjs';
import { settleNestedFloats } from './settled-nested-floats.mjs';

const MAX_PUSHES = 400;
// Keeps a pushed line on the far side of the cut when the sums round differently.
const EPSILON = 1e-6;

/**
 * Cuts a table that ordinary cuts refuse. The lines of neighbouring cells rarely line up, so a
 * long row can lack any height at which no cell has a line. Each cell then moves its own next
 * line to the following page, and the row grows by what the longest cell needs. The changed
 * measurement comes back as `measured`; the caller projects that one.
 */
export function planPageableCellCuts(table, measured, capacity, options = {}) {
  const plan = planUnsettledCellCuts(table, measured, capacity, options);
  return plan.state === 'planned' && options.repeatedMargins
    ? settleSplitRows(table, plan.measured ?? measured, plan, capacity, options)
    : plan;
}

function settleSplitRows(table, measured, plan, capacity, options) {
  const padding = resolveTablePadding(table, options.padding);
  if (!padding) return plan;
  const { top, bottom } = options.repeatedMargins;
  let current = measured,
    cuts = plan;
  for (let index = 0, count = 0; index < cuts.fragments.length - 1 && count < MAX_PUSHES;) {
    const { open } = cuts.fragments[index];
    const settled =
      open === undefined
        ? null
        : settleSplitRow(
            table,
            current,
            padding,
            options.origin.y,
            open,
            capacity,
            options.protectAtomicRows ? { atomic: capacity - top - bottom } : {},
          );
    if (!settled) {
      index++;
      continue;
    }
    count++;
    const next = planUnsettledCellCuts(table, settled, capacity, options);
    // The page before has to end where the lines were moved to.
    if (next.state !== 'planned' || Math.abs(next.fragments[index].end - open) > 1e-3) {
      index++;
      continue;
    }
    current = next.measured ?? settled;
    cuts = next;
  }
  return current === measured ? plan : { ...cuts, measured: current };
}

function planUnsettledCellCuts(table, measured, capacity, options) {
  const first = planMeasuredCellCuts(table, measured, capacity, options);
  const blocked = 'TableCellPageBreakIntersectsContent';
  if (!['TableCellLineTooTall', blocked].includes(first.error)) return first;
  const padding = resolveTablePadding(table, options.padding);
  if (!padding) return first;
  const settled = settleTallFloats(table, measured, padding, capacity, options);
  let current = settled ?? measured,
    cuts = settled ? planMeasuredCellCuts(table, current, capacity, options) : first;
  for (
    let count = 0;
    count < MAX_PUSHES && (cuts.stuckEnd !== undefined || cuts.error === blocked);
    count++
  ) {
    const pushed =
      cuts.error === blocked
        ? dropPageBreak(table, current, padding, options.origin.y, cuts.cellCut)
        : pushLinesPast(table, current, padding, options.origin.y, cuts.stuckEnd);
    if (!pushed) return first;
    current = pushed;
    cuts = planMeasuredCellCuts(table, current, capacity, options);
  }
  return cuts.state === 'planned' ? { ...cuts, measured: current } : first;
}

function settleTallFloats(table, measured, padding, capacity, { maxRows = 20000 }) {
  let flows = null;
  for (const [index, cell] of table.cells.entries()) {
    const flow = measured.flows.get(cell.listNode);
    if (!flow?.floatingTables?.some((entry) => entry.measured.grid.height > capacity)) continue;
    const settled = settleNestedFloats(table, cell, { boxes: [], ...flow }, { maxRows });
    const insets = tableCellInsets(padding, cell);
    if (
      !settled ||
      settled.height > measured.grid.cells[index].height - insets.top - insets.bottom + EPSILON
    )
      return null;
    flows ??= new Map(measured.flows);
    flows.set(cell.listNode, settled);
  }
  return flows && { ...measured, flows };
}

// A page cannot end where a neighbouring cell or a table inside this one has a line.
function dropPageBreak(table, measured, padding, originY, cut) {
  for (const [index, cell] of table.cells.entries()) {
    const flow = measured.flows.get(cell.listNode),
      top = measured.grid.cells[index].y - originY + tableCellInsets(padding, cell).top,
      kept = flow.cellPageBreaks?.filter((entry) => top + entry.y !== cut);
    if (kept && kept.length < flow.cellPageBreaks.length)
      return {
        ...measured,
        flows: new Map(measured.flows).set(cell.listNode, { ...flow, cellPageBreaks: kept }),
      };
  }
  return null;
}

function pushLinesPast(table, measured, padding, originY, cut) {
  const flows = new Map(measured.flows),
    growth = Array.from({ length: table.rows }, () => 0);
  let moved = false;
  for (const [index, cell] of table.cells.entries()) {
    const box = measured.grid.cells[index],
      flow = flows.get(cell.listNode),
      insets = tableCellInsets(padding, cell),
      top = box.y - originY + insets.top;
    if (top >= cut || top + flow.height <= cut) continue;
    const items = [...flow.rows, ...(flow.boxes ?? [])];
    let start = Infinity;
    // A line above the first crossing one can still reach below it, so look until none is left.
    for (let limit = cut; ; limit = top + start) {
      const crossing = items.reduce((least, item) => {
        const y = top + item.y,
          end = y + (item.kind ? tableCellRowExtent(item) : item.height);
        return y < limit && end > limit && !isZeroAdvanceCellAnchor(item)
          ? Math.min(least, item.y)
          : least;
      }, Infinity);
      if (crossing === Infinity) break;
      start = crossing;
    }
    if (start === Infinity) continue;
    if (start <= 0 && top <= 0) return null;
    if (
      flow.columns ||
      flow.cellPageBreaks?.length ||
      flow.floatingDrawings?.length ||
      flow.floatingTables?.length ||
      flow.flowPictures?.length ||
      flow.nestedPictures?.length ||
      flow.inlineCaptions?.length ||
      flow.carriedCaptions?.length
    )
      return null;
    const shift = cut - (top + start) + EPSILON,
      move = (item) => (item.y >= start ? { ...item, y: item.y + shift } : item),
      height = flow.height + shift;
    flows.set(cell.listNode, {
      ...flow,
      height,
      rows: flow.rows.map(move),
      ...(flow.boxes ? { boxes: flow.boxes.map(move) } : {}),
    });
    const last = cell.row + cell.rowSpan - 1;
    growth[last] = Math.max(growth[last], height + insets.top + insets.bottom - box.height);
    moved = true;
  }
  if (!moved) return null;
  const before = [0];
  for (const value of growth) before.push(before.at(-1) + value);
  return {
    ...measured,
    flows,
    grid: {
      ...measured.grid,
      height: measured.grid.height + before.at(-1),
      rows: measured.grid.rows.map((height, row) => height + growth[row]),
      cells: measured.grid.cells.map((box, index) => {
        const { row, rowSpan } = table.cells[index];
        return {
          ...box,
          y: box.y + before[row],
          height: box.height + before[row + rowSpan] - before[row],
        };
      }),
    },
  };
}
