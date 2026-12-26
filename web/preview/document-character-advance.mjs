/**
 * How far apart Hancom Office sets the letters of its documents, in em. A saved line says where it
 * starts and how wide it may be, so the lines of many documents leave only these values. Without the
 * font, a browser sets another one whose letters are narrower, and too much fits on a line.
 */
const SQUARE = 1;
const fonts = new Map([
  ...[
    '한양신명조',
    '한양중고딕',
    '휴먼명조',
    '휴먼고딕',
    '바탕',
    'Batang',
    '바탕체',
    'BatangChe',
    '궁서',
    'Gungsuh',
    '궁서체',
    'GungsuhChe',
    '돋움',
    'Dotum',
    '돋움체',
    'DotumChe',
    '굴림',
    'Gulim',
    '굴림체',
    'GulimChe',
    '맑은 고딕',
    'Malgun Gothic',
    '한컴바탕',
  ].map((name) => [name, SQUARE]),
  ['함초롬바탕', 0.97],
  ['HCR Batang', 0.97],
  ['함초롬돋움', 0.93],
  ['HCR Dotum', 0.93],
  ['나눔고딕', 0.89],
  ['NanumGothic', 0.89],
  ['한컴 고딕', 0.84],
  ['한컴 윤고딕 230', 0.86],
]);
const families = [
  [/^HY/, SQUARE],
  [/^KoPub(World)?바탕체/, 0.93],
  [/^KoPub(World)?돋움체/, 0.87],
];
// Their Latin letters, digits and marks all take half a square.
const typewriter = new Set([
  '명조',
  '고딕',
  '굴림체',
  'GulimChe',
  '돋움체',
  'DotumChe',
  '바탕체',
  'BatangChe',
  '궁서체',
  'GungsuhChe',
]);
// What the lines leave for one font: `0` stands for the digits, `(` for both round brackets, `.` for
// the comma and full stop, and the marks in pairs for each other.
const malgun = {
  0: 0.54,
  '(': 0.26,
  '.': 0.18,
  '-': 0.35,
  ':': 0.16,
  '/': 0.37,
  '*': 0.39,
  '%': 0.76,
  '·': 0.21,
  '‧': 0.26,
  '“': 0.33,
  '※': 0.87,
  '•': 0.52,
  '’': 0.2,
  '」': 0.58,
  '[': 0.41,
  a: 0.59,
  A: 0.6,
  I: 0.27,
  L: 0.35,
};
const batang = {
  0: 0.595,
  '(': 0.377,
  '<': 0.665,
  '.': 0.2939,
  '․': 0.15,
  '“': 0.55,
  '-': 0.634,
  '/': 0.43,
  ':': 0.3,
  '%': 0.824,
  '°': 0.45,
  '’': 0.27,
  '·': 0.34,
  '□': 0.86,
  I: 0.25,
  a: 0.536,
  b: 0.59,
  c: 0.526,
  d: 0.513,
  e: 0.599,
  g: 0.507,
  h: 0.65,
  i: 0.346,
  k: 0.598,
  l: 0.278,
  m: 0.851,
  n: 0.591,
  o: 0.595,
  p: 0.526,
  r: 0.435,
  s: 0.506,
  S: 0.6,
  t: 0.345,
  u: 0.629,
  v: 0.521,
  x: 0.602,
  y: 0.605,
};
const hamchorom = {
  0: 0.56,
  '(': 0.29,
  '.': 0.28,
  '-': 0.49,
  '·': 0.35,
  '’': 0.35,
  '“': 0.5,
  '」': 0.63,
  A: 0.72,
};
const dotum = { 0: 0.6, '(': 0.38, '.': 0.35 };
const nanum = { 0: 0.53 };
const known = new Map([
  ['휴먼명조', { 0: 0.52, '(': 0.31, '.': 0.23, '-': 0.33, ㅇ: 0.93, A: 0.52, I: 0.23 }],
  ['HCI Poppy', { 0: 0.497, '(': 0.34, '.': 0.28, '-': 0.35 }],
  ['바탕', batang],
  ['Batang', batang],
  ['맑은 고딕', malgun],
  ['Malgun Gothic', malgun],
  ['한컴바탕', { 0: 0.56, '(': 0.49, '.': 0.22 }],
  ['함초롬바탕', hamchorom],
  ['HCR Batang', hamchorom],
  ['HYSinMyeongJo-Medium', { 0: 0.65, '(': 0.5, '.': 0.29, '-': 1 }],
  ['HY신명조', { 0: 0.62, '(': 0.51, '.': 0.29 }],
  ['HY헤드라인M', { 0: 0.4, '(': 0.38 }],
  ['궁서', { '.': 0.22 }],
  ['Gungsuh', { '.': 0.22 }],
  ['바탕체', { '.': 0.48 }],
  ['BatangChe', { '.': 0.48 }],
  ['나눔고딕', nanum],
  ['NanumGothic', nanum],
  ['굴림', dotum],
  ['Gulim', dotum],
  ['돋움', dotum],
  ['Dotum', dotum],
]);
// Every font of the kind that only Hancom Office draws fills its square.
const ownFont = ({ metadata }) =>
  metadata?.format === 'hwpx' ? metadata.font?.type === 'HFT' : (metadata?.attributes & 3) === 2;

// The version of this font that only Hancom Office draws has wider marks.
const own = new Map([['휴먼명조', { '(': 0.4, '.': 0.28, '·': 0.58 }]]);
// Hancom Office has fonts of its own by these names too, whose letters `HFT_ASCII_METRICS` knows.
const installed = new Map([
  ['한양신명조', { 0: 0.65, '(': 0.5, '.': 0.37 }],
  ['한양중고딕', { 0: 0.55, '(': 0.41, '.': 0.41, '-': 0.65, '·': 0.9 }],
]);
const pairs = { ')': '(', ',': '.', '‘': '’', '「': '」', '>': '<', '”': '“', ']': '[' };
// The marks of this font are as wide in either of its versions.
const marks = new Map([['한양신명조', { '“': 0.45, '’': 0.235, '․': 1, '‧': 0.5, '·': 0.395 }]]);
const knownAdvance = (character, source) => {
  const key = /[0-9]/.test(character) ? 0 : (pairs[character] ?? character);
  const hancom = ownFont(source);
  return (
    (hancom ? own.get(source.name)?.[key] : undefined) ??
    (known.get(source.name) ?? (hancom ? undefined : installed.get(source.name)))?.[key] ??
    marks.get(source.name)?.[key]
  );
};
// The fonts of one width draw these two as wide as a syllable.
const wideMarks = /[·‘’]/;
const symbols = new Map([
  ...[...'·․‘’'].map((character) => [character, 0.35]),
  ['‧', 0.2],
  ...[...'“”'].map((character) => [character, 0.45]),
]);

const between = (code, ranges) => ranges.some(([first, last]) => first <= code && code <= last);
const syllables = [[0xac00, 0xd7a3]];
// Arrows, numbers in circles, shapes, and the marks, letters and units of East Asia.
const squareSymbols = [
  [0x203b, 0x203b],
  [0x2103, 0x2103],
  [0x2190, 0x21ff],
  [0x2460, 0x24ff],
  [0x25a0, 0x26ff],
  [0x3000, 0x30ff],
  [0x3130, 0x318f],
  [0x3200, 0x33ff],
  [0x4e00, 0x9fff],
  [0xff01, 0xff60],
];
const halfForms = [[0xff61, 0xffdc]];

const squareOf = (source) =>
  fonts.get(source.name) ??
  (ownFont(source) ? SQUARE : families.find(([name]) => name.test(source.name))?.[1]);

/**
 * Null for a letter or a font of which nothing is known. `source` names the font of the letter. A
 * space is half a square in every font, the one that keeps words together too. The one of a fixed
 * width is a quarter: side by side in the title of a saved first page, two of them are as wide as a
 * space.
 */
export function documentCharacterAdvance(character, source) {
  if (character === ' ' || character === '\u00a0') return 0.5;
  if (character === '\u2007') return 0.25;
  if (!source) return null;
  const code = character.charCodeAt(0),
    solved = knownAdvance(character, source);
  if (solved !== undefined) return solved;
  if (code < 0x7f) return code > 0x20 && typewriter.has(source.name) ? 0.5 : null;
  if (wideMarks.test(character) && typewriter.has(source.name) && !ownFont(source)) return SQUARE;
  const square = squareOf(source);
  if (square === undefined) return null;
  if (between(code, syllables)) return square;
  // The marks of the other fonts are not known.
  if (square !== SQUARE) return null;
  if (between(code, squareSymbols)) return SQUARE;
  return between(code, halfForms) ? 0.5 : (symbols.get(character) ?? null);
}
