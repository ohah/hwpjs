import { hwpUnitPixels } from './hwp-units.mjs';

const near = (a, b) => Math.abs(a - b) < 1e-8;

export function matchesGrid(
  { rows, columns, cells, tableNode, layoutSource },
  boxes,
  x,
  y,
  captionPage,
) {
  if (rows < 1 || columns < 1 || rows * columns > 100000 || cells.length !== boxes.length)
    return false;
  const slots = new Uint8Array(rows * columns);
  const widths = Array(columns).fill(0),
    heights = Array(rows).fill(0);
  const placed = new Map(boxes.map((box) => [box.listNode, box]));
  for (const cell of cells) {
    const { column, row, columnSpan, rowSpan, width, height, layoutSource: s } = cell;
    if (
      s?.table_record_node !== tableNode ||
      s.list_node !== cell.listNode ||
      s.header !== false ||
      (captionPage === undefined
        ? s.attributes !== 32
        : ![32, 0x01000020, 0x04000020, 0x05000020].includes(s.attributes) ||
          rowSpan !== 1 ||
          columnSpan !== 1 ||
          s.has_margin !== false ||
          s.text_direction !== 0 ||
          s.line_wrap !== 0 ||
          s.vertical_alignment !== 1 ||
          s.protected !== false) ||
      s.unknown !== 0 ||
      s.extra_bytes !== 13 ||
      ![row, column, rowSpan, columnSpan, width, height].every(Number.isSafeInteger) ||
      row < 0 ||
      column < 0 ||
      rowSpan < 1 ||
      columnSpan < 1 ||
      row + rowSpan > rows ||
      column + columnSpan > columns ||
      width <= 0 ||
      height <= 0
    )
      return false;
    if (columnSpan === 1) widths[column] = width;
    if (rowSpan === 1) heights[row] = Math.max(heights[row], height);
    for (let i = row; i < row + rowSpan; i++)
      for (let j = column; j < column + columnSpan; j++) {
        if (slots[i * columns + j]) return false;
        slots[i * columns + j] = 1;
      }
  }
  if (slots.includes(0) || heights.includes(0) || widths.includes(0)) return false;
  const offsets = (tracks) =>
    tracks.reduce(
      (out, size) => {
        out.push(out.at(-1) + size);
        return out;
      },
      [0],
    );
  const xs = offsets(widths),
    ys = offsets(heights);
  if (xs.at(-1) !== layoutSource.width || ys.at(-1) !== layoutSource.height) return false;
  for (const cell of cells) {
    const { listNode, column, row, columnSpan, rowSpan } = cell;
    const box = placed.get(listNode);
    const height = ys[row + rowSpan] - ys[row];
    if (
      !box ||
      box.pageOrdinal !== (captionPage ?? 0) ||
      box.columnOrdinal !== 0 ||
      box.pageClip ||
      box.transform ||
      cell.width !== xs[column + columnSpan] - xs[column] ||
      cell.height > height ||
      ((rowSpan > 1 || captionPage !== undefined) && height !== cell.height) ||
      !near(box.x, x + hwpUnitPixels(xs[column])) ||
      !near(box.y, y + hwpUnitPixels(ys[row])) ||
      !near(box.width, hwpUnitPixels(cell.width)) ||
      !near(box.height, hwpUnitPixels(height))
    )
      return false;
    placed.delete(listNode);
  }
  return placed.size === 0;
}
