import { lineStrokeParts } from './line-strokes.mjs';

const mm = (value) => (value * 96) / 25.4;

/** One border of a cell; `edge` is left, right, top, bottom, or absent for a diagonal. */
export function tableBorderStroke({ edge, line, widthMm, color }) {
  const width = mm(widthMm);
  if (typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color) || !lineStrokeParts(line, width))
    return null;
  return {
    ...(edge === undefined ? {} : { edge }),
    width,
    color,
    ...(line === 'SOLID' ? {} : { line }),
  };
}
export const tableBorderStrokeParts = (stroke) =>
  lineStrokeParts(stroke.line ?? 'SOLID', stroke.width);

const reach = (parts) => Math.max(...parts.map((part) => Math.abs(part.offset) + part.width / 2));

/**
 * How far each stroke of `edge` goes beyond the corner, as Hancom draws it: a line runs to
 * the far side of the border it meets, and the strokes of two double lines meet in pairs.
 */
export function cornerReach(edge, part, parts, meeting) {
  const compound = parts.length > 1;
  const met = meeting && meeting.length > 1 ? meeting : null;
  if (compound && met) {
    const outside = Math.sign(part.offset) * (edge === 0 || edge === 2 ? -1 : 1);
    const outer = Math.max(...met.map(({ offset }) => Math.abs(offset)));
    return outside * outer + part.width / 2;
  }
  if (edge < 2) return compound ? part.width / 2 : 0;
  if (meeting) return reach(meeting);
  return compound ? part.width / 2 : 0;
}

/** The corner of each table on a page. Dashes start there, so shared edges stay in step. */
export function tableLineOrigins(boxes) {
  const tables = new Map();
  const origins = new Map();
  for (const box of boxes) {
    const key = `${box.section}:${box.tableNode ?? box.createdCell?.identity}:${box.pageOrdinal}`;
    const origin = tables.get(key) ?? { x: Infinity, y: Infinity };
    origin.x = Math.min(origin.x, box.x);
    origin.y = Math.min(origin.y, box.y);
    tables.set(key, origin);
    origins.set(box, origin);
  }
  return origins;
}
