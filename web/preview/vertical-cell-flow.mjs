import { layoutContent } from './layout.mjs';
import { verticalTextMeasure } from './drawing-vertical-text.mjs';
import { resolveTablePadding } from './table-source-insets.mjs';

/**
 * The text of a cell that runs down. It is laid out as horizontal text that is as wide as the cell
 * is high, and `turnVerticalCells` turns it once the cell has its place. Null leaves the cell to
 * the horizontal layout: with objects, or when the lines do not find room side by side.
 */
export function measureVerticalCellFlow(cell, paragraphs, { width, height, measure, maxRows }) {
  const direction = cell.sourceTextDirection;
  if (
    (direction !== 1 && direction !== 2) ||
    !(height > 0) ||
    paragraphs.some((row) => typeof row.text !== 'string' || row.text.includes('\ufffc'))
  )
    return null;
  const all = direction === 2;
  const flow = layoutContent(
    { paragraphs, limited: false },
    height,
    verticalTextMeasure(measure, all),
    maxRows,
    { documentBody: true, compactLines: true, includeTerminalAfter: false },
  );
  if (flow.limited || !(flow.height <= Math.min(width, height))) return null;
  const alignment = cell.sourceVerticalAlignment ?? 0;
  const turned = { all, shift: ((width - flow.height) * alignment) / 2 };
  return { ...flow, turned: true, rows: flow.rows.map((row) => ({ ...row, turnedCell: turned })) };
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
    row.vertical = row.turnedCell.all ? 'all' : 'upright';
    row.pageClip = { x: box.x, y: box.y, width: box.width, height: box.height };
  }
}
