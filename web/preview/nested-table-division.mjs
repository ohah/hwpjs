import { nestedHeaderAtCut, splitBelowNestedHeader } from './nested-table-headers.mjs';
import { settleNestedFloats } from './settled-nested-floats.mjs';
import { resolveTablePadding } from './table-source-insets.mjs';
import { tableCellInsets } from './table-insets.mjs';
import { tableCellRowInk, isZeroAdvanceCellAnchor } from './table-cell-band.mjs';
import { tableSourceCellMinimumHeight } from './table-source-cell-size.mjs';
import { seamEnd, seamInside, tableCutSeams } from './table-cut-seams.mjs';
import { hwpUnitPixels } from './hwp-units.mjs';
import { pictureAnchorRow, pictureAnchorRows } from './picture-anchor-row-index.mjs';

const NEAR = 1e-6;
const inkOf = (item) => (item.kind ? tableCellRowInk(item) : item.height);
/** The last line may end right at the edge, and lengths of the file are rounded. */
const ROUNDED = 0.3;
const MAX_DIVISIONS = 200;

/** What a cell of the inner table may hold so that only its lines have to be told apart. */
const plain = (flow) =>
  flow &&
  !flow.columns &&
  [
    'flowPictures',
    'floatingTables',
    'floatingDrawings',
    'nestedPictures',
    'inlineCaptions',
    'carriedCaptions',
  ].every((key) => !flow[key]?.length);

/** A table that stands apart in a cell, pushes the text there and may be divided in its cells. */
const divisible = ({ table, measured }) =>
  table.pagination?.page_break === 'cell' &&
  [0, 1].includes(table.sourceGeometry?.text_wrap) &&
  measured?.state === 'measured' &&
  [...measured.flows.values()].every(plain);

/** Whether a cell holds a table that can go on over the pages, so that the cell can as well. */
export const holdsDivisibleTable = (flow) =>
  Boolean(flow?.dividedAt) ||
  flow?.floatingTables?.some(
    (entry) =>
      divisible(entry) &&
      (entry.table.rows > 1 ||
        [...entry.measured.flows.values()].some((inner) => inner.rows.length > 1)),
  ) === true;

/**
 * Divides one table that stands in a cell at `at`, which like everything here is measured from the
 * top of the text of that cell. The rest of the table begins on the next page with its own margins
 * again. Null when no line of it would stay on the page.
 */
function divideAt(flow, { table, measured }, at, repeat) {
  const padding = resolveTablePadding(table, 'source'),
    margins = table.sourceGeometry?.out_margin?.map(hwpUnitPixels);
  if (!padding || margins?.length !== 4) return null;
  const [, , above, below] = margins,
    boxes = new Map(
      flow.boxes
        .filter((box) => box.tableNode === table.tableNode)
        .map((box) => [box.listNode, box]),
    );
  if (table.cells.some((cell) => !boxes.has(cell.listNode))) return null;
  let edges = flow.nestedEdges?.get(table.tableNode);
  if (!edges) {
    edges = [Math.min(...[...boxes.values()].map((box) => box.y))];
    for (const height of measured.grid.rows) edges.push(edges.at(-1) + height);
  }
  const limit = at - below,
    row = edges.findIndex((edge, index) => index > 0 && edge > limit + NEAR) - 1;
  if (row < 0 || edges[0] >= limit) return null;
  const lines = new Map(table.cells.map((cell) => [cell.listNode, []])),
    owners = new Map();
  // What stands in a cell besides its own lines are the lines and the cells of tables inside it.
  const own = (item) => {
    if (item.tableNode === table.tableNode && !item.kind) return;
    const owner = lines.has(item.listNode)
      ? item.listNode
      : [...boxes.values()].find(
          (box) =>
            box.y <= item.y + NEAR &&
            item.y < box.y + box.height &&
            box.x <= item.x + NEAR &&
            item.x < box.x + box.width,
        )?.listNode;
    if (owner === undefined) return;
    owners.set(item, owner);
    lines.get(owner).push(item);
  };
  flow.rows.forEach(own);
  flow.boxes.forEach(own);
  const cells = table.cells.map((cell) => ({
    cell,
    insets: tableCellInsets(padding, cell),
    box: boxes.get(cell.listNode),
    lines: lines.get(cell.listNode).filter((line) => !line.kind || !isZeroAdvanceCellAnchor(line)),
  }));
  const here = cells.filter(({ cell }) => cell.row <= row && row < cell.row + cell.rowSpan);
  let kept = false,
    several = false;
  for (const item of here) {
    const end = limit - item.insets.bottom + ROUNDED;
    item.start = item.lines.reduce(
      (least, line) => (line.y + inkOf(line) > end ? Math.min(least, line.y) : least),
      Infinity,
    );
    kept ||= item.lines.some((line) => line.y < item.start);
    several ||= new Set(item.lines.map((line) => line.y)).size > 1;
  }
  const whole = !kept || !several;
  const header =
    repeat &&
    !whole &&
    table.cells.length === 1 &&
    here.length === 1 &&
    nestedHeaderAtCut(here[0], measured);
  const continuation = header ? splitBelowNestedHeader(here[0], header, limit) : null;
  if (continuation) here[0].start = continuation.start;
  const next = at + above + (header?.height ?? 0);
  if (whole && row === 0) return null;
  const shifts = new Map(),
    resize = new Map();
  let bottom = whole ? edges[row + 1] + next - edges[row] : next + NEAR;
  for (const { cell, insets, lines: own, start } of here) {
    if (whole && cell.row === row) continue;
    const shift = start === Infinity ? 0 : next + insets.top - start;
    shifts.set(cell.listNode, { start, shift });
    if (start !== Infinity)
      bottom = Math.max(
        bottom,
        Math.max(...own.map((line) => line.y + line.height)) + shift + insets.bottom,
      );
  }
  if (!whole) {
    const stated = Math.max(
      0,
      ...here
        .filter(({ cell }) => cell.rowSpan === 1 && cell.height > 0)
        .map(({ cell }) => tableSourceCellMinimumHeight(table, cell)),
    );
    bottom = Math.max(bottom, next + stated - (limit - edges[row]));
  }
  const growth = bottom - edges[row + 1],
    end = edges.at(-1);
  for (const { cell, box } of cells) {
    if (cell.row > row || (whole && cell.row === row))
      resize.set(cell.listNode, { ...box, y: box.y + growth, divides: true });
    else if (cell.row + cell.rowSpan > row)
      resize.set(cell.listNode, { ...box, height: box.height + growth, divides: true });
    else resize.set(cell.listNode, { ...box, divides: true });
  }
  const moved = new Set(
    cells
      .filter(({ cell }) => cell.row > row || (whole && cell.row === row))
      .map(({ cell }) => cell.listNode),
  );
  const place = (item) => {
    const owner = owners.get(item);
    if (owner === undefined) return item.y >= end - NEAR ? { ...item, y: item.y + growth } : item;
    if (moved.has(owner)) return { ...item, y: item.y + growth };
    const behind = shifts.get(owner);
    if (continuation?.cells.has(item))
      return {
        ...item,
        divides: true,
        height: item.height + behind.shift,
        afterHeader: continuation.start + behind.shift - item.y,
      };
    return behind && item.y >= behind.start ? { ...item, y: item.y + behind.shift } : item;
  };
  return {
    ...flow,
    height: flow.height + growth,
    rows: flow.rows.map(place),
    boxes: flow.boxes.map((box) =>
      box.tableNode === table.tableNode ? resize.get(box.listNode) : place(box),
    ),
    nestedEdges: new Map(flow.nestedEdges).set(
      table.tableNode,
      edges.map((edge, index) => (index > row || (whole && index === row) ? edge + growth : edge)),
    ),
    ...(header && {
      nestedHeaderGaps: [
        ...(flow.nestedHeaderGaps ?? []),
        continuation ? { ...header, first: continuation.first, fromSplit: true } : header,
      ],
    }),
    dividedAt: [...(flow.dividedAt ?? []), at],
  };
}

/** Whether a page ends in this flow at a place where a table inside it was divided for that. */
export const dividesAt = (flow, at) =>
  flow.dividedAt?.some((place) => Math.abs(place - at) < 1e-3) === true;

// Dividing an inner table shifts later text, but never translates pictures.
// Keep both the complete picture frame and its owning line before the cut.
function pictureEnd(table, cell, flow) {
  if (!flow.flowPictures?.length) return 0;
  const anchors = pictureAnchorRows(flow.rows, {
    tableNode: table.tableNode,
    listNode: cell.listNode,
  });
  if (!anchors) return Infinity;
  let end = 0;
  for (const picture of flow.flowPictures) {
    if (
      ![0, 1].includes(picture?.flow?.textWrap) ||
      !Number.isSafeInteger(picture.anchorUnit) ||
      !picture.rectangle ||
      (picture.captionRows !== undefined && !Array.isArray(picture.captionRows))
    )
      return Infinity;
    const row = pictureAnchorRow(anchors, picture);
    if (!row) return Infinity;
    end = Math.max(end, row.y + row.height);
    for (const rect of [picture.rectangle, picture.flowRectangle, picture.captionRectangle]) {
      if (rect) end = Math.max(end, rect.y + rect.height);
    }
    for (const caption of picture.captionRows ?? []) {
      if (!(caption?.height > 0)) return Infinity;
      end = Math.max(end, caption.y + caption.height);
    }
  }
  return Number.isFinite(end) ? end : Infinity;
}

/**
 * Lets the tables that stand apart in the cells of a table go on over the pages as Hancom Office
 * does: a page that ends in one divides it, and does not send it to the next page as a whole. All 11
 * saved ones are divided so. Null when there is nothing to divide.
 */
export function divideNestedTables(table, measured, capacity, options, plan, grow) {
  const { origin, repeatedMargins, firstCapacity = capacity, firstEnd } = options;
  if (options.pageCapacities !== undefined || options.fragmentCapacity !== undefined) return null;
  const hosts = table.cells.filter((cell) => {
    const flow = measured.flows.get(cell.listNode);
    return (
      flow?.floatingTables?.some((entry) => divisible(entry)) && !flow.floatingDrawings?.length
    );
  });
  const padding = hosts.length ? resolveTablePadding(table, options.padding) : null;
  if (!padding) return null;
  let current = measured,
    cuts = plan(current),
    divided = false;
  const pictures = new Map(
    hosts.map((cell) => [
      cell.listNode,
      pictureEnd(table, cell, measured.flows.get(cell.listNode)),
    ]),
  );
  const entries = new Map(
    hosts.map((cell) => [
      cell.listNode,
      measured.flows.get(cell.listNode).floatingTables.filter((entry) => divisible(entry)),
    ]),
  );
  const inside = (cell) => {
    const box = current.grid.cells[table.cells.indexOf(cell)];
    return box.y - origin.y + tableCellInsets(padding, cell).top;
  };
  /** The flow of a host whose inner table `limit` divides. */
  const divide = (limit) => {
    for (const cell of hosts) {
      const at = limit - inside(cell),
        flow = current.flows.get(cell.listNode);
      if (at <= pictures.get(cell.listNode) || at >= flow.height || dividesAt(flow, at)) continue;
      const settled = flow.floatingTables
        ? settleNestedFloats(
            table,
            cell,
            { boxes: [], ...flow },
            { maxRows: options.maxRows ?? 20000 },
          )
        : flow;
      if (!settled || settled.nestedPictures?.length || settled.carriedCaptions?.length) continue;
      for (const entry of entries.get(cell.listNode)) {
        const next = divideAt(settled, entry, at, options.repeatNestedHeaders);
        if (next) return { cell, flow: next };
      }
    }
    return null;
  };
  for (let index = 0, count = 0; cuts.state === 'planned' && count < MAX_DIVISIONS; count++) {
    // Where the first page would have held nothing, it is asked for as well.
    const skipped = index === 0 && cuts.firstPageSkipped === true,
      fragment = cuts.fragments[index];
    if (!skipped && index >= cuts.fragments.length - 1) break;
    const seams = tableCutSeams(table, current, origin.y, padding, repeatedMargins),
      start = skipped ? 0 : fragment.start,
      room = skipped || (index === 0 && !cuts.firstPageSkipped) ? firstCapacity : capacity,
      above = skipped ? null : fragment.above,
      limit =
        start === 0 && firstEnd !== undefined
          ? seamInside(seams, firstEnd)
          : seamEnd(seams, start + room - (above?.outer ?? 0) - (above?.inner ?? 0));
    const found = limit > start ? divide(limit) : null;
    if (found) {
      const next = grow(current, found.cell, found.flow),
        again = plan(next);
      if (
        again.state === 'planned' &&
        again.fragments.some((part) => Math.abs(part.end - limit) < 1e-3)
      ) {
        current = again.measured ?? next;
        cuts = again;
        divided = true;
      } else if (skipped) break;
    } else if (skipped) break;
    index = skipped && !found ? index : index + 1;
  }
  return divided ? current : null;
}
