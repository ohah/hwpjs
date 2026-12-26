import {
  rowAtPoint,
  rowLocalPoint,
  rowLeft,
  rowTop,
  rowHeight,
  rowItemBox,
  rowItemsBox,
} from './row-geometry.mjs';
import { rowPageClipContains } from './row-page-clip.mjs';
import { rowsOfParagraph } from './paragraph-row-index.mjs';
import { affinePoint, affineBox, inverseAffine } from './affine-point-geometry.mjs';
import { tableBoundaryCaret } from './table-boundary-geometry.mjs';
import { sameCreatedCell } from './created-cell-address.mjs';
export { TEXT_TOP } from './row-geometry.mjs';
export { TEXT_LEFT } from './row-geometry.mjs';
export const sameParagraph = (a, b) =>
  a?.createdCell || b?.createdCell
    ? sameCreatedCell(a, b)
    : a && b && a.section === b.section && a.paragraph === b.paragraph;
export const selectableText = (row) => Boolean(row?.editable || row?.selectable);
export const paragraphTarget = (point) => ({
  section: point.section,
  ...(point.createdCell
    ? { createdCell: { ...point.createdCell } }
    : { paragraph: point.paragraph }),
  ...(point.pageArea ? { pageArea: point.pageArea, pageOrdinal: point.pageOrdinal } : {}),
});
const sameInstance = (row, point) =>
  !point?.pageArea || (row.pageArea === point.pageArea && row.pageOrdinal === point.pageOrdinal);

/**
 * A header or footer stands on many pages. A place in it that names no page belongs to the one
 * nearest to `y`, so that a command never moves the view to another page.
 */
export function pageAreaPoint(layout, point, y) {
  if (!point || point.pageArea || point.createdCell || !Number.isFinite(y)) return point;
  let best = null;
  for (const row of rowsOfParagraph(layout.rows, point.section, point.paragraph)) {
    if (!row.pageArea || !Number.isSafeInteger(row.pageOrdinal)) continue;
    const page = layout.pages?.[row.pageOrdinal]?.paper;
    if (!page) continue;
    const distance = Math.max(page.y - y, y - page.y - page.height, 0);
    if (!best || distance < best.distance) best = { distance, row };
  }
  return best
    ? { ...point, pageArea: best.row.pageArea, pageOrdinal: best.row.pageOrdinal }
    : point;
}

/** Shared selection/instance policy for glyph backgrounds. */
export function selectionIntersectsText(row, start, end, anchor, focus, ranges = null) {
  if (
    !selectableText(row) ||
    !sameInstance(row, anchor) ||
    (row.transform !== undefined && !inverseAffine(row.transform))
  )
    return false;
  if (ranges)
    return ranges.some(
      (range) => sameParagraph(row, range) && range.startUnit < end && range.endUnit > start,
    );
  return Boolean(
    sameParagraph(row, anchor) &&
    sameParagraph(anchor, focus) &&
    Math.min(anchor.unit, focus.unit) < end &&
    Math.max(anchor.unit, focus.unit) > start,
  );
}

/** Coordinates are CSS pixels in the scroll document, not device pixels. */
export function hitText(layout, x, y, target = null) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  let index = rowAtPoint(layout, x, y),
    row = layout.rows[index];
  if (target) {
    const candidates = layout.rows.flatMap((r, i) =>
      selectableText(r) &&
      sameParagraph(r, target) &&
      sameInstance(r, target) &&
      rowPageClipContains(r, x, y) &&
      rowLocalPoint(r, x, y)
        ? [i]
        : [],
    );
    if (!candidates.length) return null;
    const distance = (i) => {
      const localY = rowLocalPoint(layout.rows[i], x, y)[1];
      return Math.max(
        rowTop(layout.rows[i], i) - localY,
        localY - (rowTop(layout.rows[i], i) + rowHeight(layout.rows[i])),
        0,
      );
    };
    const horizontalDistance = (i) => {
      const localX = rowLocalPoint(layout.rows[i], x, y)[0];
      return Math.max(
        rowLeft(layout.rows[i]) - localX,
        localX - (rowLeft(layout.rows[i]) + layout.rows[i].width),
        0,
      );
    };
    index = candidates.reduce(
      (a, b) =>
        distance(b) < distance(a) ||
        (distance(b) === distance(a) && horizontalDistance(b) < horizontalDistance(a))
          ? b
          : a,
      candidates[0],
    );
    row = layout.rows[index];
  }
  if (!selectableText(row) || (!target && !layout.spatialRows && x < rowLeft(row))) return null;
  const local = rowLocalPoint(row, x, y);
  return local && rowPoint(row, local);
}

/** The page sheet under a point; a flat layout has none. */
export const pageAtPoint = (layout, x, y) =>
  layout.pages?.findIndex(
    ({ paper }) =>
      x >= paper.x && x < paper.x + paper.width && y >= paper.y && y < paper.y + paper.height,
  ) ?? -1;

/** The page sheet under a point, or beside it on the desk around the sheets. */
export function nearestPage(layout, x, y) {
  const page = pageAtPoint(layout, x, y);
  if (page >= 0 || !layout.pages?.length) return page;
  const away = (value, start, length) => Math.max(start - value, value - start - length, 0);
  const distance = ({ paper }) =>
    Math.hypot(away(x, paper.x, paper.width), away(y, paper.y, paper.height));
  return layout.pages.reduce(
    (best, sheet, index, all) => (distance(sheet) < distance(all[best]) ? index : best),
    0,
  );
}

/** The text position nearest to a point that no line holds: a margin, the space below the
 * text, or a drag that left it. Lines on the page under the point come before closer ones. */
export function nearestText(layout, x, y, accept = () => true) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const page = pageAtPoint(layout, x, y);
  let best = null,
    score = null;
  for (const [index, row] of layout.rows.entries()) {
    if (!selectableText(row) || row.sourceObjectAnchor === true || !accept(row)) continue;
    const local = rowLocalPoint(row, x, y);
    if (!local) continue;
    const top = rowTop(row, index),
      left = rowLeft(row);
    const next = [
      page >= 0 && row.pageOrdinal !== page ? 1 : 0,
      Math.max(top - local[1], local[1] - top - rowHeight(row), 0),
      Math.max(left - local[0], local[0] - left - row.width, 0),
    ];
    const at = score === null ? 0 : next.findIndex((value, i) => value !== score[i]);
    if (score !== null && (at < 0 || next[at] > score[at])) continue;
    best = rowPoint(row, local);
    score = next;
  }
  return best;
}

function rowPoint(row, local) {
  const boundary = row.boundaries.reduce((a, b) =>
    Math.abs(b.x - (local[0] - rowLeft(row))) < Math.abs(a.x - (local[0] - rowLeft(row))) ? b : a,
  );
  return {
    ...paragraphTarget(row),
    unit: boundary.unit,
    affinity:
      row.startUnit !== row.endUnit && boundary.unit === row.endUnit ? 'backward' : 'forward',
  };
}

export function caretGeometry(layout, point) {
  if (!point) return null;
  if (point.tableNode !== undefined) return tableBoundaryCaret(layout, point);
  // A document has tens of thousands of lines, and most of them differ in the first comparison.
  const { rows } = layout,
    { paragraph, createdCell } = point;
  let item = null;
  for (let index = 0; index < rows.length; index++) {
    const row = rows[index];
    if (
      (!createdCell && row.paragraph !== paragraph) ||
      !selectableText(row) ||
      !sameParagraph(row, point) ||
      !sameInstance(row, point) ||
      row.startUnit > point.unit ||
      point.unit > row.endUnit
    )
      continue;
    item = { row, index };
    if (point.affinity === 'backward') break;
  }
  if (!item) return tableBoundaryCaret(layout, point);
  const boundary = item.row.boundaries.find((b) => b.unit === point.unit);
  if (!boundary) return null;
  const box = caretItemBox(item.row, point.unit);
  const local = {
    x: rowLeft(item.row) + boundary.x,
    y: rowTop(item.row, item.index) + box.top,
    row: item.index,
    height: box.height,
    ...(item.row.pageClip === undefined ? {} : { pageClip: item.row.pageClip }),
  };
  if (item.row.transform === undefined) return local;
  if (!inverseAffine(item.row.transform)) return null;
  const screen = affinePoint(item.row.transform, [local.x, local.y]);
  const screenBounds = affineBox(item.row.transform, { ...local, width: 2 });
  if (!screen || !screenBounds) return null;
  return {
    ...local,
    x: screen[0],
    y: screen[1],
    screenBounds,
    paintGeometry: { ...local, transform: item.row.transform },
  };
}

// In a mixed line the caret takes the size of the text it touches, the text
// before it first. Between two objects it keeps the height of the line.
function caretItemBox(row, unit) {
  const at = row.boundaries.findIndex((b) => b.unit === unit);
  const text = [row.boundaries[at - 1]?.unit, unit].find(
    (u) => row.lineItems?.[u] && row.text[u - row.startUnit] !== '\ufffc',
  );
  return rowItemBox(row, text);
}

export function selectionRects(layout, anchor, focus, ranges = null) {
  if (ranges)
    return ranges.flatMap((range) =>
      selectionRects(
        layout,
        { ...anchor, section: range.section, paragraph: range.paragraph, unit: range.startUnit },
        { ...focus, section: range.section, paragraph: range.paragraph, unit: range.endUnit },
      ),
    );
  return layout.rows.flatMap((row, index) => rowSelectionRects(row, index, anchor, focus, ranges));
}

/** Row-local selection shares the text scene's layer and paint transform. */
export function rowSelectionRects(row, index, anchor, focus, ranges = null) {
  if (ranges)
    return ranges.flatMap((range) =>
      rowSelectionRects(
        row,
        index,
        { ...anchor, section: range.section, paragraph: range.paragraph, unit: range.startUnit },
        { ...focus, section: range.section, paragraph: range.paragraph, unit: range.endUnit },
      ),
    );
  if (!sameParagraph(anchor, focus)) return [];
  const start = Math.min(anchor.unit, focus.unit),
    end = Math.max(anchor.unit, focus.unit);
  if (!selectionIntersectsText(row, row.startUnit, row.endUnit, anchor, focus)) return [];
  const left = row.boundaries.find((b) => b.unit >= Math.max(start, row.startUnit));
  const right = row.boundaries.find((b) => b.unit >= Math.min(end, row.endUnit));
  const items = rowItemsBox(row, left?.unit, right?.unit);
  return left && right
    ? [
        {
          x: rowLeft(row) + left.x,
          y: rowTop(row, index) + items.top,
          width: right.x - left.x,
          height: items.height,
          ...(row.pageClip === undefined ? {} : { pageClip: row.pageClip }),
          ...(row.transform === undefined ? {} : { transform: row.transform }),
        },
      ]
    : [];
}
