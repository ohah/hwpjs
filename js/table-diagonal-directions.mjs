// The lines across a cell, in the order of the engine. A bent diagonal goes level in the middle of
// the cell, and a centre line divides the cell into equal halves.
export const TABLE_DIAGONAL_DIRECTIONS = Object.freeze([
  'none',
  'rising',
  'falling',
  'cross',
  'rising_bent',
  'falling_bent',
  'cross_bent',
  'center_horizontal',
  'center_vertical',
  'center_cross',
]);

// One pair of bits tells which diagonal bends, but a bend belongs to the only one there is.
function drawn(rising, falling, risingBends, fallingBends) {
  if (rising && falling) return risingBends || fallingBends ? 'cross_bent' : 'cross';
  if (rising) return risingBends ? 'rising_bent' : 'rising';
  if (falling) return fallingBends ? 'falling_bent' : 'falling';
  return 'none';
}
const centerLine = (bends, back) =>
  bends && !back ? 'center_horizontal' : !bends && back ? 'center_vertical' : 'center_cross';

export function hwp5DiagonalDirections(attributes) {
  if (!Number.isInteger(attributes) || attributes < 0 || attributes > 0x3fff) return null;
  const bends = (attributes & 0x0300) !== 0,
    back = (attributes & 0x0400) !== 0;
  if (attributes & 0x2000) return centerLine(bends, back);
  // Hancom Office draws a diagonal whenever the middle one of its three bits is set.
  return drawn((attributes & 0x08) !== 0, (attributes & 0x40) !== 0, bends, bends || back);
}

const SHAPES = new Set(['CENTER', 'CENTER_BELOW', 'CENTER_ABOVE', 'ALL']);
const LINES = {
  VERTICAL: 'center_horizontal',
  HORIZONTAL: 'center_vertical',
  CROSS: 'center_cross',
};
const BENDS = new Map([
  ['0', false],
  ['false', false],
  ['1', true],
  ['2', true],
  ['3', true],
  ['true', true],
]);
// The schema makes both elements and their attributes optional (null here): without one there is no
// line in that direction. An engine that does not tell (undefined) leaves the shape unknown.
const known = (value, absent) => (value === null ? absent : value);
function hwpxDirection(style, key) {
  if (style[`${key}_node`] === null) return { line: false, bends: false };
  const type = known(style[key], 'NONE'),
    bends = BENDS.get(known(style[`${key}_crooked`], '0'));
  if (type === undefined || bends === undefined || (type !== 'NONE' && !SHAPES.has(type)))
    return null;
  return { line: type !== 'NONE', bends };
}
export function hwpxDiagonalDirections(style) {
  if (!style) return null;
  const center = known(style.center_line, 'NONE');
  const rising = hwpxDirection(style, 'slash'),
    falling = hwpxDirection(style, 'back_slash');
  if (!rising || !falling) return null;
  if (center !== 'NONE') return LINES[center] ?? null;
  return drawn(rising.line, falling.line, rising.bends, rising.bends || falling.bends);
}
