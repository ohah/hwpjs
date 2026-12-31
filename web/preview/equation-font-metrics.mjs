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

// Empty-version inline equations in the Viewer use narrower letters and
// include the operator's side bearings in its advance. Measured at 9 pt.
const oldUpper = [
  563, 497, 550, 577, 497, 497, 550, 577, 243, 243, 537, 483, 670, 590, 577, 483, 563, 537, 497,
  523, 577, 563, 750, 563, 563, 510,
];
const oldLower = [
  457, 470, 443, 470, 430, 283, 443, 510, 230, 230, 457, 217, 697, 497, 443, 457, 443, 377, 390,
  283, 497, 443, 577, 417, 430, 377,
];
const oldMarks = new Map([
  ['.', 250],
  ['+', 500],
  ['-', 500],
  ['=', 500],
  ['(', 300],
  [')', 300],
  ['/', 430],
  ['⋅', 760],
  ['․', 760],
  ['△', 760],
]);

function emptyVersionAdvance(request) {
  if (request.style.bold || !request.text) return null;
  let units = 0;
  for (const ch of request.text) {
    const code = ch.charCodeAt(0);
    const width =
      oldUpper[code - 65] ??
      oldLower[code - 97] ??
      (code >= 48 && code <= 57 ? 430 : oldMarks.get(ch));
    if (!width) return null;
    units += width;
  }
  return (units / 1000) * request.size;
}

// Only use this set as a whole. The normal pass has already checked the
// inputs and canvas metrics. Do not measure a shared plan a second time.
export function emptyVersionMeasurements(requests) {
  const values = [];
  for (const [request, item] of requests.entries()) {
    let width = emptyVersionAdvance(item);
    if (width === null) return null;
    const next = requests[request + 1];
    // A group starting another italic operand keeps a small separation,
    // as in ( M { C } ). A subscript inherits the gap of its base instead.
    if (
      next?.role === 'identifier' &&
      next.size === item.size &&
      next.source_start > item.source_end &&
      (item.text === '(' || item.role === 'identifier')
    )
      width += item.size * 0.16;
    const ascent = item.size * EQUATION_ASCENT;
    values.push({ request, box: { width, ascent, descent: item.size - ascent }, space: 0 });
  }
  return values;
}
