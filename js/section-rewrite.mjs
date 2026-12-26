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
  'picture-look',
  'shadow',
  'fix-size',
  'lock',
  'line-look',
  'fill',
  'flow',
  'stand',
  'margins',
]);
export const SECTION_REWRITE_VALUES = Object.freeze([
  'value',
  'members',
  'width',
  'height',
  'x',
  'y',
  'color',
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
 * `value`. A line has its width in `width` and its style in `value`, and a fill is 0 for none or 1
 * for one color. `flow` puts the text beside an object (0), above and below it (1), before it (2) or
 * behind it (3), and `stand` puts it into a line of the text. Margins are `x` and `y` for the left and
 * the right, `width` and `height` for the top and the bottom.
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
      ['width', 'height', 'color'].flatMap((key) =>
        p[key] === undefined ? [] : [[key, within(p[key], 0, 0x7fffffff)]],
      ),
    ),
    ...Object.fromEntries(
      ['x', 'y'].flatMap((key) =>
        p[key] === undefined ? [] : [[key, within(p[key], -0x80000000, 0x7fffffff)]],
      ),
    ),
    revision: node(p.historyRevision),
  };
}
