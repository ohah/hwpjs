// Basic geometry proven by paired official exports and the unobscured cell body.
export const TABLE_DIAGONAL_DIRECTIONS = Object.freeze(['none', 'rising', 'falling', 'cross']);
export function hwp5DiagonalDirections(attributes) {
  if (!Number.isInteger(attributes) || attributes < 0 || attributes > 0xffff) return null;
  const slash = (attributes >>> 2) & 7,
    back = (attributes >>> 5) & 7;
  if ((attributes & 0xff00) !== 0 || ![0, 2].includes(slash) || ![0, 2].includes(back)) return null;
  return slash === 2 ? (back === 2 ? 'cross' : 'rising') : back === 2 ? 'falling' : 'none';
}
// The schema makes both elements optional: without one there is no line in that direction.
function hwpxDirection(style, key) {
  if (style[`${key}_node`] === null) return false;
  if (style[`${key}_crooked`] !== '0' || style[`${key}_is_counter`] !== '0') return null;
  return style[key] === 'CENTER' ? true : style[key] === 'NONE' ? false : null;
}
export function hwpxDiagonalDirections(style) {
  if (style?.center_line !== 'NONE') return null;
  const rising = hwpxDirection(style, 'slash'),
    falling = hwpxDirection(style, 'back_slash');
  if (rising === null || falling === null) return null;
  return rising ? (falling ? 'cross' : 'rising') : falling ? 'falling' : 'none';
}
