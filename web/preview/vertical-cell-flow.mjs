import { layoutContent } from './layout.mjs';
import { verticalTextMeasure } from './drawing-vertical-text.mjs';
import { resolveTablePadding } from './table-source-insets.mjs';

/** A cell grows by one letter at a time, and a very long text shows its beginning. */
const GROWTH = 200;

/**
 * The text of a cell that runs down. It is laid out as horizontal text that is as wide as the cell
 * is high, and `turnVerticalCells` turns it once the cell has its place. When its lines do not find
 * room side by side, the cell gets higher and the lines longer. Null leaves a cell with objects to
 * the horizontal layout.
 */
export function measureVerticalCellFlow(cell, paragraphs, { width, height, measure, maxRows }) {
  const direction = cell.sourceTextDirection;
  if (
    (direction !== 1 && direction !== 2) ||
    !(height > 0) ||
    paragraphs.some((row) => typeof row.text !== 'string' || row.text.includes('\ufffc'))
  )
    return null;
  const all = direction === 2,
    across = verticalTextMeasure(measure, all);
  const lay = (room) =>
    layoutContent({ paragraphs, limited: false }, room, across, maxRows, {
      documentBody: true,
      compactLines: true,
      includeTerminalAfter: false,
    });
  let room = height,
    flow = lay(room);
  for (let step = 0; step < GROWTH; step++) {
    // Lines that end with their paragraphs get no fewer in a higher cell.
    if (flow.limited || flow.height <= width || flow.rows.length <= paragraphs.length) break;
    room += Math.max(1, flow.rows[0].height);
    flow = lay(room);
  }
  if (flow.limited) return null;
  const alignment = cell.sourceVerticalAlignment ?? 0;
  const shift = (Math.max(0, width - flow.height) * alignment) / 2;
  // The lines take their places across the cell when they turn. Until then they stay within its height.
  const own = room > height ? room : Math.min(flow.height, height);
  const last = Math.max(0, ...flow.rows.map((row) => row.y));
  const free = Math.max(0, own - Math.max(0, ...flow.rows.map((row) => row.height)));
  const part = last > free ? free / last : 1;
  return {
    ...flow,
    height: own,
    turned: true,
    rows: flow.rows.map((row) => ({
      ...row,
      y: row.y * part,
      turnedCell: { all, shift, across: row.y * (1 - part) },
    })),
  };
}

/** Turns the text of vertical cells within their boxes, with the first line at the right. */
export function turnVerticalCells(layout, tables) {
  if (!layout.rows.some((row) => row.turnedCell)) return;
  const key = (item) =>
    `${item.section}:${item.tableNode}:${item.listNode}:${item.pageOrdinal}:${item.columnOrdinal}`;
  const boxes = new Map((layout.boxes ?? []).map((box) => [key(box), box]));
  const paddings = new Map();
  const insetsOf = ({ section, tableNode, listNode }) => {
    const id = `${section}:${tableNode}`;
    if (!paddings.has(id)) {
      const table = tables?.find((row) => row.section === section && row.tableNode === tableNode);
      paddings.set(id, table ? resolveTablePadding(table, 'source') : null);
    }
    return paddings.get(id)?.get(listNode);
  };
  for (const row of layout.rows) {
    const box = row.turnedCell && boxes.get(key(row)),
      insets = box && insetsOf(box);
    if (!insets) continue;
    const left = box.x + insets.left,
      top = box.y + insets.top,
      right = box.x + box.width - insets.right - row.turnedCell.shift;
    row.transform = [0, 1, -1, 0, top + right, top - left];
    // All lines of a cell share one transform, so that the caret can go from one to the next.
    row.y += row.turnedCell.across;
    row.turnedCell = { ...row.turnedCell, across: 0 };
    row.vertical = row.turnedCell.all ? 'all' : 'upright';
    row.pageClip = { x: box.x, y: box.y, width: box.width, height: box.height };
  }
}
