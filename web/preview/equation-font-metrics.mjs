/**
 * How wide Hancom Office sets the letters of its equation fonts, in em. An equation keeps the size of
 * its box, and the 105 boxes of the current equation version in the sample documents leave these
 * values: 79 of 93 widths come out within 5%. No browser has the fonts, and the one that stands in for
 * them sets signs without space and everything narrower.
 */
const FAMILIES = new Set(['HYhwpEQ', 'HancomEQN']);
const DIGIT = 0.477;
// A sign of two operands has space on both sides. One that belongs to a number has none.
const SIGN = 0.683;
const SPACE = 0.15;
const RELATIONS = new Set('=<>≤≥≒≠→←∈≡×÷•∙');
const SIGNED = new Set('+-−±');
const OPENING = new Set('(,[{');
const letters = new Map([
  ...[...'ijltr'].map((letter) => [letter, 0.3]),
  ...[...'mw'].map((letter) => [letter, 0.8]),
  ['f', 0.58],
]);
const roman = new Map([['A', 0.75], ['D', 0.68], ...[...'BCEP'].map((letter) => [letter, 0.613])]);
const marks = new Map([
  ...[...'()[]{}'].map((mark) => [mark, 0.44]),
  [',', 0.42],
  ['.', 0.28],
  ['·', 0.28],
  // These signs occupy only part of an em. Giving a prime the full
  // width can make a derivative miss its stored frame, even in a cell.
  ['′', 0.2],
  ['!', 0.27],
  ['△', 0.6],
  ['|', 0.3],
  [':', 0.652],
]);

export const hasEquationMetrics = (family) => FAMILIES.has(family);

const isSign = (character) => RELATIONS.has(character) || SIGNED.has(character);

function characterWidth(character, italic) {
  if (/[0-9]/.test(character)) return DIGIT;
  if (/[㉠-㉭]/.test(character)) return 0.5;
  if (isSign(character)) return SIGN;
  if (/[A-Z]/.test(character)) return italic ? 0.75 : (roman.get(character) ?? 0.63);
  if (/[a-z]/.test(character)) return italic ? (letters.get(character) ?? DIGIT) : 0.45;
  if (/[\u0370-\u03ff]/.test(character)) return 0.71;
  if (character === '∑' || character === '∏') return 1.2;
  return marks.get(character) ?? 1;
}

/**
 * The advance of one request and the space it includes on each side. `previous` is the request before
 * it in the source.
 */
export function equationAdvance(request, previous) {
  const characters = [...request.text];
  const width = characters.reduce(
    (sum, character) => sum + characterWidth(character, request.style.italic),
    0,
  );
  const last = previous?.size === request.size ? previous.text.at(-1) : undefined;
  const unary = last === undefined || isSign(last) || OPENING.has(last);
  const spaced =
    characters.length === 1 &&
    (RELATIONS.has(request.text) || (SIGNED.has(request.text) && !unary));
  const space = spaced ? SPACE : 0;
  return { width: (width + 2 * space) * request.size, space: space * request.size };
}

// The line of an equation is one em high, whatever its letters show.
export const EQUATION_ASCENT = 0.86;
