import { inlineInsertRecord } from './hwpx-inline-object-record.mjs';

// Transport validation only. Native owns the objects and what an edit does to them.
export const SECTION_REWRITES = Object.freeze([
  'table-divide',
  'table-join',
  'turn-by',
  'turn-to',
  'flip-horizontal',
  'flip-vertical',
  'group',
  'ungroup',
  'place',
  'resize',
  'table-flip-rows',
  'table-flip-columns',
  'table-transpose',
  'table-size',
  'table-line',
  'picture-look',
  'shadow',
  'fix-size',
  'lock',
  'line-look',
  'fill',
  'flow',
  'stand',
  'margins',
  'caption',
  'number-kind',
  'drop-cap',
  'points',
  'shift',
  'part-remove',
]);
export const SECTION_REWRITE_VALUES = Object.freeze([
  'value',
  'members',
  'width',
  'height',
  'x',
  'y',
  'color',
  'inside',
  'points',
  'second',
]);
const within = (value, min, max) => {
  if (!Number.isSafeInteger(value) || value < min || value > max || Object.is(value, -0))
    throw Error('InvalidSectionRewrite');
  return value;
};
const node = (value) => within(value, 0, 0xffffffff);

/**
 * `value` is the first row of the second table, or degrees clockwise. `members` are the objects of a
 * new group with their places in it, in HWPUNIT. The group stands where the first one stood.
 * `width` and `height` are the size of an object before it turns, or that of a table, whose cells keep
 * theirs. `x` and `y` are the new distances of
 * a floating object, the side that a new size leaves alone (0 is the start, 1 the middle, 2 the
 * end), the brightness and the contrast of a picture, or the distances of a shadow, whose kind is
 * `value`. A line has its width in `width` and its style in `value`. A fill is 0 for none, 1 for one
 * color, 2 to 7 for a pattern with lines of the color `second`, or 8 to 11 for a gradient to that
 * color at an angle of `width` around `x` and `y` in hundredths. `flow` puts the text beside an object (0), above and below it (1), before it (2) or
 * behind it (3), and `stand` puts it into a line of the text. Margins are `x` and `y` for the left and
 * the right, `width` and `height` for the top and the bottom. A caption is on the left (0), on the
 * right (1), above (2) or below (3), with its gap in `x`. `number-kind` counts an object with nothing
 * (0), the pictures (1), the tables (2) or the formulas (3), and `drop-cap` names a box that holds the
 * first letter of a paragraph, two lines high (1), three (2) or in the margin (3). `points` are those
 * of a polygon or a curve in their new box of `width` and `height`, which goes `x` and `y` away from
 * the old one; a third number of 1 lets a curve go on to the next point. `inside` names an object of
 * the group `node`: `shift` moves it by `x` and `y` and gives its upright box the sides `width` and
 * `height` that are not 0, and `part-remove` takes it out of the document. The line of a table that
 * stands before the column `width` moves by `value` in the rows from `x` up to `y`.
 */
export function checkedSectionRewrite(input) {
  const own = Object.keys(Object.getOwnPropertyDescriptors(input ?? {}));
  const p = inlineInsertRecord(input, [
    'section',
    'action',
    'node',
    'historyRevision',
    ...SECTION_REWRITE_VALUES.filter((key) => own.includes(key)),
  ]);
  if (!SECTION_REWRITES.includes(p.action)) throw Error('InvalidSectionRewrite');
  if (p.members !== undefined && (!Array.isArray(p.members) || p.members.length > 256))
    throw Error('InvalidSectionRewrite');
  if (
    p.points !== undefined &&
    (!Array.isArray(p.points) ||
      p.points.length > 1024 ||
      !p.points.every(
        (point) => Array.isArray(point) && (point.length === 2 || point.length === 3),
      ))
  )
    throw Error('InvalidSectionRewrite');
  return {
    section: node(p.section),
    action: p.action.replaceAll('-', '_'),
    node: node(p.node),
    value: within(p.value ?? 0, -0x7fffffff, 0x7fffffff),
    members: (p.members ?? []).map((member) => ({
      node: node(member.node),
      x: within(member.x, 0, 0x7fffffff),
      y: within(member.y, 0, 0x7fffffff),
    })),
    ...Object.fromEntries(
      ['width', 'height', 'color', 'second'].flatMap((key) =>
        p[key] === undefined ? [] : [[key, within(p[key], 0, 0x7fffffff)]],
      ),
    ),
    ...Object.fromEntries(
      ['x', 'y'].flatMap((key) =>
        p[key] === undefined ? [] : [[key, within(p[key], -0x80000000, 0x7fffffff)]],
      ),
    ),
    ...(p.inside !== undefined && { inside: node(p.inside) }),
    ...(p.points !== undefined && {
      points: p.points.map(([x, y, curve = 0]) => [
        within(x, 0, 0x7fffffff),
        within(y, 0, 0x7fffffff),
        within(curve, 0, 1),
      ]),
    }),
    revision: node(p.historyRevision),
  };
}
