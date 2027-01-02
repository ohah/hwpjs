import { planMeasuredCellCuts } from './table-measured-cell-cuts.mjs';
import { resolveTablePadding } from './table-source-insets.mjs';
import { tableCellInsets } from './table-insets.mjs';
import {
  tableCellFlowExtent,
  tableCellRowExtent,
  tableCellRowInk,
  isZeroAdvanceCellAnchor,
} from './table-cell-band.mjs';
import { seamEnd, splitRowMargins, tableCutSeams } from './table-cut-seams.mjs';
import { withMergedText, withoutMergedText } from './merged-cells-over-pages.mjs';
import { completesMergedRow, withoutRepeatedInsets, withRowsKept } from './rows-kept-on-page.mjs';
import { anchored, settleSplitRow } from './split-row-settlement.mjs';
import { settleNestedFloats } from './settled-nested-floats.mjs';
import { divideNestedTables } from './nested-table-division.mjs';
import { statedFirstPart } from './stated-table-height.mjs';
import { tableSourceCellMinimumHeight } from './table-source-cell-size.mjs';

const MAX_PUSHES = 400;
// Keeps a pushed line on the far side of the cut when the sums round differently.
const EPSILON = 1e-6;

function fixedMergedRows(table, measured, options) {
  return (
    measured.rowsApart &&
    table.pagination?.page_break === 'cell' &&
    table.pagination.no_adjust === true &&
    !options.pageCapacities &&
    !options.fragmentCapacity &&
    !table.cells.some((cell) => measured.flows.get(cell.listNode)?.cellPageBreaks?.length)
  );
}

/**
 * Cuts a table that ordinary cuts refuse. The lines of neighbouring cells rarely line up, so a
 * long row can lack any height at which no cell has a line. Each cell then moves its own next
 * line to the following page, and the row grows by what the longest cell needs. The changed
 * measurement comes back as `measured`; the caller projects that one.
 */
export function planPageableCellCuts(table, source, capacity, options = {}) {
  const padding = options.repeatedMargins && resolveTablePadding(table, options.padding),
    apart = padding && withoutMergedText(table, source);
  if (apart) {
    const plan = planKeptRows(table, apart, capacity, options, padding);
    const restore = (candidate, base) =>
      candidate.state === 'planned' &&
      withMergedText(
        table,
        source,
        { ...candidate, measured: candidate.measured ?? base },
        padding,
        options.origin.y,
      );
    let merged;
    if (plan.state === 'planned' && fixedMergedRows(table, apart, options)) {
      const adjusted = withoutRepeatedInsets(
        table,
        plan.measured ?? apart,
        plan,
        padding,
        options.origin.y,
      );
      if (adjusted)
        merged = restore(planKeptRows(table, adjusted, capacity, options, padding), adjusted);
    }
    merged ||= restore(plan, apart);
    if (merged) {
      const { measured, fragments } = merged,
        trimmed = trimSpaceAtCuts(table, measured, padding, options.origin.y, fragments);
      return { ...merged, measured: trimmed };
    }
    const split = splitLastMergedRow(table, source, capacity, options, padding, plan);
    if (split) return split;
  }
  return planKeptRows(table, source, capacity, options, padding);
}

// A fixed row boundary can leave too little room for the merged lines on both sides.
// Try the remaining space in the final row before carrying the whole group forward.
function splitLastMergedRow(table, source, capacity, options, padding, plan) {
  if (
    plan.state !== 'planned' ||
    plan.firstPageSkipped ||
    plan.fragments.length !== 2 ||
    table.pagination?.page_break !== 'cell' ||
    !table.pagination.no_adjust ||
    !table.cells.some((cell) => cell.rowSpan > 1 && cell.row + cell.rowSpan === table.rows)
  )
    return null;
  const seams = tableCutSeams(table, source, options.origin.y, padding, options.repeatedMargins),
    cut = seamEnd(seams, options.firstCapacity ?? capacity);
  if (
    cut <= Math.max(seams.edges.at(-2), plan.fragments[0].end) + EPSILON ||
    cut >= seams.edges.at(-1) - EPSILON
  )
    return null;
  const measured = settleSplitRow(table, source, padding, options.origin.y, cut, capacity);
  if (!measured) return null;
  const retry = planMeasuredCellCuts(table, measured, capacity, options);
  return retry.state === 'planned' &&
    !retry.firstPageSkipped &&
    retry.fragments.length === 2 &&
    Math.abs(retry.fragments[0].end - cut) < 1e-3
    ? { ...retry, measured }
    : null;
}

function planKeptRows(table, source, capacity, options, padding) {
  let plan = planCellCuts(table, source, capacity, options);
  if (!padding) return plan;
  for (let count = 0; count < MAX_PUSHES; count++) {
    const kept = withRowsKept(table, source, plan, padding, options.origin.y);
    const next = kept && planCellCuts(table, kept, capacity, options);
    if (next?.state !== 'planned') break;
    source = kept;
    plan = next.measured ? next : { ...next, measured: kept };
  }
  return plan;
}

function planCellCuts(table, source, capacity, options) {
  let measured = source,
    ruled = planUnsettledCellCuts(table, measured, capacity, options);
  if (ruled.state !== 'planned' || !options.repeatedMargins) return ruled;
  const firstEnd = options.wholeLines
      ? null
      : toldFirstEnd(table, measured, capacity, options, ruled),
    divided =
      (firstEnd !== null &&
        withDividedTables(table, measured, capacity, { ...options, firstEnd })) ||
      withDividedTables(table, measured, capacity, options);
  if (divided) {
    const cuts = planUnsettledCellCuts(table, divided, capacity, options);
    if (cuts.state === 'planned') {
      measured = divided;
      ruled = cuts;
    }
  }
  let raised = measured;
  const told =
    firstEnd === null
      ? null
      : planUnsettledCellCuts(
          table,
          (raised = raiseText(table, measured, firstEnd, options)),
          capacity,
          { ...options, firstEnd },
        );
  const plan = told?.state === 'planned' && !told.firstPageSkipped ? told : ruled;
  if (plan === told) {
    options = { ...options, firstEnd };
    measured = raised;
  }
  const settled = settleSplitRows(table, plan.measured ?? measured, plan, capacity, {
      ...options,
      heights: statedRowHeights(table),
    }),
    padding = resolveTablePadding(table, options.padding),
    current = settled.measured ?? measured,
    trimmed = padding
      ? trimSpaceAtCuts(table, current, padding, options.origin.y, settled.fragments)
      : current;
  if (trimmed !== current) return { ...settled, measured: trimmed };
  return measured !== source && !settled.measured ? { ...settled, measured } : settled;
}

/** The same table with the tables in its cells divided where the pages end. */
const withDividedTables = (table, measured, capacity, options) =>
  divideNestedTables(
    table,
    measured,
    capacity,
    options,
    (next) => planUnsettledCellCuts(table, next, capacity, options),
    (current, cell, flow) => {
      const { top, bottom } = tableCellInsets(resolveTablePadding(table, options.padding), cell),
        box = current.grid.cells[table.cells.indexOf(cell)],
        growth = Array.from({ length: table.rows }, () => 0);
      growth[cell.row + cell.rowSpan - 1] = Math.max(0, flow.height + top + bottom - box.height);
      return grown(table, current, new Map(current.flows).set(cell.listNode, flow), growth);
    },
  );

/**
 * Text in the middle or at the foot of a cell that the first page ends in begins at the top of the
 * cell, as text that goes on over pages does. The part on the page is aligned again when it is placed.
 */
function raiseText(table, measured, end, options, rowStart) {
  const padding = resolveTablePadding(table, options.padding);
  if (!padding) return measured;
  let flows = null;
  for (const [index, cell] of table.cells.entries()) {
    const box = measured.grid.cells[index],
      flow = measured.flows.get(cell.listNode),
      insets = tableCellInsets(padding, cell),
      top = box.y - options.origin.y;
    if (
      rowStart !== undefined &&
      (Math.abs(top - rowStart) > EPSILON ||
        cell.rowSpan !== 1 ||
        cell.sourceVerticalAlignment !== 1 ||
        flow.rows.length !== 1 ||
        flow.rows[0].kind !== 'text')
    )
      continue;
    // A stated row boundary and the sum of the measured rows can differ by one ULP.
    if (
      !(top + EPSILON < end && end + EPSILON < top + box.height) ||
      flow.boxes?.length ||
      anchored(flow)
    )
      continue;
    const first = Math.min(...flow.rows.map((row) => row.y)),
      last = Math.max(...flow.rows.map((row) => row.y + tableCellRowInk(row))),
      over = top + insets.top + last - (end - insets.bottom);
    if (!(over > 0 && first > 0)) continue;
    (flows ??= new Map(measured.flows)).set(cell.listNode, {
      ...flow,
      rows: flow.rows.map((row) => ({ ...row, y: row.y - first })),
    });
  }
  return flows ? { ...measured, flows } : measured;
}

// The first page of a table can end this much above where the rules would end it.
const NEARBY = 60;

/**
 * Where the first part of an unedited table ends in the file. It counts only where the page still
 * has room for that part and not for much more, so that the table begins where it did.
 */
function toldFirstEnd(table, measured, capacity, options, ruled) {
  const { repeatedMargins, firstCapacity = capacity, headerHeight = 0 } = options,
    part = statedFirstPart(table, measured, headerHeight);
  if (part === null) return null;
  const top = Math.min(...measured.grid.cells.map((box) => box.y)) - options.origin.y,
    end = top + part,
    first = ruled.firstPageSkipped || ruled.pageOffsets?.[0] > 0 ? 0 : ruled.fragments[0].end;
  if (end + repeatedMargins.bottom > firstCapacity + 1 || first - end > NEARBY) return null;
  if (
    headerHeight > 0 &&
    table.pagination?.page_break === 'cell' &&
    table.pagination.no_adjust === false &&
    first > end &&
    cutsLastWrap(table, measured, options, end, first)
  )
    return null;
  if (
    fixedMergedRows(table, measured, options) &&
    completesMergedRow(table, measured, part, first - top)
  )
    return null;
  return end;
}

// After the repeated header is reserved, a saved first height can land in
// the ink of a wrapped line. Keep a complete row only when the ordinary
// cut already fits it. A break in the space between lines remains valid.
function cutsLastWrap(table, measured, options, end, first) {
  const padding = resolveTablePadding(table, options.padding);
  if (padding == null) return false;
  return table.cells.some((cell, index) => {
    if (cell.rowSpan !== 1) return false;
    const box = measured.grid.cells[index],
      top = box.y - options.origin.y;
    if (top >= end || top + box.height > first + EPSILON || top + box.height <= end) return false;
    const flow = measured.flows.get(cell.listNode);
    if (!flow || flow.boxes?.length || anchored(flow)) return false;
    const last = flow.rows.at(-1),
      previous = flow.rows.at(-2);
    if (
      last?.kind !== 'text' ||
      previous?.kind !== 'text' ||
      !Number.isInteger(last.paragraph) ||
      last.paragraph !== previous.paragraph ||
      !last.text ||
      last.inlineTables?.length
    )
      return false;
    // A cell cut through its contents is aligned to the top by raiseText.
    const insets = tableCellInsets(padding, cell),
      start = top + insets.top + last.y - flow.rows[0].y,
      limit = end - insets.bottom;
    return start + EPSILON < limit && limit < start + tableCellRowInk(last) - EPSILON;
  });
}

/** The space below the last line of a page stays behind with that page, as far as there is room. */
function trimSpaceAtCuts(table, measured, padding, originY, fragments) {
  const ends = fragments.slice(0, -1).map((fragment) => fragment.end);
  if (!ends.length) return measured;
  let flows = null;
  for (const [index, cell] of table.cells.entries()) {
    const flow = measured.flows.get(cell.listNode),
      box = measured.grid.cells[index],
      top = box.y - originY + tableCellInsets(padding, cell).top;
    if (!ends.some((end) => box.y - originY < end && end < box.y - originY + box.height)) continue;
    let changed = false;
    const rows = flow.rows.map((row) => {
      if (row.kind !== 'text' || isZeroAdvanceCellAnchor(row)) return row;
      const start = top + row.y,
        end = ends.find((end) => start < end && end < start + tableCellRowExtent(row));
      if (end === undefined || start + tableCellRowInk(row) > end) return row;
      changed = true;
      return { ...row, height: Math.max(0, end - start - EPSILON) };
    });
    if (changed) (flows ??= new Map(measured.flows)).set(cell.listNode, { ...flow, rows });
  }
  return flows ? { ...measured, flows } : measured;
}

/** The height that the file gives to each row, as far as a cell of that row alone tells it. */
function statedRowHeights(table) {
  const heights = Array.from({ length: table.rows }, () => 0);
  for (const cell of table.cells)
    if (cell.rowSpan === 1 && cell.height > 0)
      heights[cell.row] = Math.max(heights[cell.row], tableSourceCellMinimumHeight(table, cell));
  return heights;
}

// A continued CELL table can reach the bottom rule with all its text
// above it. Do not carry a line to another page for empty row height.
function fitLastRow(table, measured, padding, origin, fragment, bottom) {
  const { grid, flows } = measured;
  const last = table.rows - 1;
  const limit = fragment.limit;
  const excess = grid.height - bottom - limit;
  if (
    table.pagination?.page_break !== 'cell' ||
    table.pagination.no_adjust !== false ||
    table.sourceCaption ||
    last < 1 ||
    !Number.isFinite(excess) ||
    excess <= EPSILON ||
    excess >= grid.rows[last] ||
    fragment.open === undefined ||
    !Number.isFinite(fragment.limit) ||
    !(fragment.end > fragment.start)
  )
    return null;
  let multiline = false;
  for (const [index, cell] of table.cells.entries()) {
    if (cell.row + cell.rowSpan <= last) continue;
    // withMergedText checks and reinstates the deferred lines after planning.
    const box = grid.cells[index],
      flow = flows.get(cell.listNode);
    if (
      (cell.rowSpan > 1 && (!measured.rowsApart || flow?.rows?.length !== 0)) ||
      box.y - origin < fragment.start ||
      Math.abs(box.y - origin + box.height - (grid.height - bottom)) > EPSILON ||
      !flow ||
      anchored(flow) ||
      flow.boxes?.length ||
      (cell.rowSpan === 1 && !flow.rows?.length) ||
      flow.rows.some((row) => row.kind !== 'text')
    )
      return null;
    const { top, bottom: inset } = tableCellInsets(padding, cell);
    if (!(tableCellFlowExtent(flow) + top + inset <= box.height - excess)) return null;
    // Larger empty stretches can be intentional. Only absorb less than a final line.
    multiline ||= flow.rows.length > 1 && excess < tableCellRowInk(flow.rows.at(-1));
  }
  if (!multiline) return null;
  return {
    ...measured,
    grid: {
      ...grid,
      height: grid.height - excess,
      rows: grid.rows.map((height, i) => (i === last ? height - excess : height)),
      cells: grid.cells.map((box, index) =>
        table.cells[index].row + table.cells[index].rowSpan === table.rows
          ? { ...box, height: box.height - excess }
          : box,
      ),
    },
  };
}

function settleSplitRows(table, measured, plan, capacity, options) {
  const padding = resolveTablePadding(table, options.padding);
  if (!padding) return plan;
  const { top, bottom } = options.repeatedMargins,
    insets = splitRowMargins(table, measured, padding).map(({ top, bottom }) => top + bottom);
  let current = measured,
    cuts = plan;
  /**
   * What is left of a divided row is no lower than the height of its cells less the parts on the
   * pages before. The margins inside the cells come again on every page and are a part of it.
   */
  const least = (row, from, to) => {
    const within = cuts.fragments.filter(({ open }) => from < open && open < to).length;
    return options.heights[row] - within * insets[row];
  };
  for (let index = 0, count = 0; index < cuts.fragments.length - 1 && count < MAX_PUSHES;) {
    if (index > 0 && index === cuts.fragments.length - 2 && !options.fragmentCapacity) {
      const fit = fitLastRow(
        table,
        current,
        padding,
        options.origin.y,
        cuts.fragments[index],
        bottom,
      );
      if (fit) {
        const next = planMeasuredCellCuts(table, fit, capacity, options);
        if (
          next.state === 'planned' &&
          next.fragments.length === index + 1 &&
          next.firstPageSkipped === cuts.firstPageSkipped &&
          next.fragments.every(
            (part, j) => Math.abs(part.start - cuts.fragments[j].start) < EPSILON,
          )
        )
          return { ...next, measured: fit };
      }
    }
    const { open, end } = cuts.fragments[index];
    // A centred label shares the first piece with the first line of the
    // taller cell. Keep its old position if the row cannot be split.
    const trial =
      open > end && fixedMergedRows(table, current, options)
        ? raiseText(table, current, open, options, end)
        : current;
    const settled =
      open === undefined
        ? null
        : settleSplitRow(table, trial, padding, options.origin.y, open, capacity, {
            least,
            ...(options.protectAtomicRows &&
              !(index === 0 && options.firstEnd !== undefined) && {
                atomic: capacity - top - bottom,
              }),
          });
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
    const pushAt = (cut) =>
      pushLinesPast(
        table,
        current,
        padding,
        options.origin.y,
        cut,
        options.repeatedMargins ? tableCellRowInk : tableCellRowExtent,
      );
    const pushed =
      cuts.error === blocked
        ? dropPageBreak(table, current, padding, options.origin.y, cuts.cellCut)
        : (cuts.overlapCut !== undefined && pushAt(cuts.overlapCut)) || pushAt(cuts.stuckEnd);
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

function pushLinesPast(table, measured, padding, originY, cut, extent) {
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
          end = y + (item.kind ? extent(item) : item.height);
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
  return moved ? grown(table, measured, flows, growth) : null;
}

/** The table with other text in its cells, and with its rows higher by `growth`. */
function grown(table, measured, flows, growth) {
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
