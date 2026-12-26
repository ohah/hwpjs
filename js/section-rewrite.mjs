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
 */
export function checkedSectionRewrite(input) {
  const own = Object.keys(Object.getOwnPropertyDescriptors(input ?? {}));
  const p = inlineInsertRecord(input, [
    'section',
    'action',
    'node',
    'historyRevision',
    ...['value', 'members'].filter((key) => own.includes(key)),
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
    revision: node(p.historyRevision),
  };
}
