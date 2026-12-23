import { CELL_BORDER_STYLES } from './cell-border-command.mjs';

// [bit of the edge, bit of the edge it faces]. An edge lies on one grid line, over a span.
const EDGES = [
  [1, 2, (cell) => ['v', cell.column, cell.row, cell.row + cell.rowSpan]],
  [2, 1, (cell) => ['v', cell.column + cell.columnSpan, cell.row, cell.row + cell.rowSpan]],
  [4, 8, (cell) => ['h', cell.row, cell.column, cell.column + cell.columnSpan]],
  [8, 4, (cell) => ['h', cell.row + cell.rowSpan, cell.column, cell.column + cell.columnSpan]],
];
const LINE = ['style', 'width', 'color'];
const NAMES = { 1: 'left', 2: 'right', 4: 'top', 8: 'bottom' };
const complete = (line) =>
  CELL_BORDER_STYLES.includes(line.style) &&
  Number.isInteger(line.width) &&
  Number.isInteger(line.color);

/**
 * Two cells that touch each hold the line between them, and Hangul writes both when one changes.
 * Returns the borders to add for the neighbors of the changed cells. An edge is added only when
 * the changed cells cover all of it, so a longer merged edge keeps its line.
 *
 * observe(listNode) gives { left, right, top, bottom } of a cell as { style, width, color }.
 * It is read when a patch leaves something out, so that the neighbor gets the resulting line.
 */
export function facingCellBorders(table, borders, observe) {
  // Cells that are apart from each other draw their own lines.
  if ((table.pagination?.cell_spacing ?? table.layoutSource?.cell_spacing ?? 0) !== 0) return [];
  const changed = new Map(borders.map((border) => [border.listNode, border]));
  const lines = new Map();
  for (const cell of table.cells) {
    const border = changed.get(cell.listNode);
    if (!border) continue;
    const { listNode, edges } = border;
    const patch = Object.fromEntries(
      LINE.filter((name) => name in border).map((name) => [name, border[name]]),
    );
    let observed;
    for (const [bit, facing, place] of EDGES) {
      if (!(edges & bit)) continue;
      const [axis, line, start, end] = place(cell);
      const key = `${facing}:${axis}:${line}`;
      let result = patch;
      if (!complete(patch)) {
        observed ??= observe(listNode) ?? {};
        const whole = { ...observed[NAMES[bit]], ...patch };
        // A line that is not there must not remove the one next to it.
        if (complete(whole) && (patch.style || whole.style !== 'NONE')) result = whole;
      }
      if (!lines.has(key)) lines.set(key, []);
      lines.get(key).push({ start, end, patch, result });
    }
  }
  const added = [];
  for (const cell of table.cells) {
    if (changed.has(cell.listNode) || cell.protected || cell.created) continue;
    for (const [bit, , place] of EDGES) {
      const [axis, line, start, end] = place(cell);
      const touching = (lines.get(`${bit}:${axis}:${line}`) ?? []).filter(
        (part) => part.start < end && part.end > start,
      );
      const covered = touching.reduce(
        (sum, part) => sum + Math.min(part.end, end) - Math.max(part.start, start),
        0,
      );
      if (covered !== end - start) continue;
      const [{ patch, result }] = touching;
      const same = touching.every((part) =>
        LINE.every((name) => part.result[name] === result[name]),
      );
      added.push({
        section: table.section,
        tableNode: table.tableNode,
        listNode: cell.listNode,
        edges: bit,
        ...(same ? result : patch),
      });
      break;
    }
  }
  return added;
}
