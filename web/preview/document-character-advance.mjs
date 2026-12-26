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
  ['함초롬돋움', 0.97],
  ['HCR Dotum', 0.97],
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
// Digits, round brackets, and the comma and full stop.
const latin = new Map([
  ['휴먼명조', [0.5, 0.33, 0.3]],
  ['HCI Poppy', [0.49, 0.39, 0.26]],
  ['바탕', [0.6, 0.37, 0.3]],
  ['Batang', [0.6, 0.37, 0.3]],
]);
const symbols = new Map([
  ...[...'·․‧‘’'].map((character) => [character, 0.35]),
  ...[...'“”'].map((character) => [character, 0.45]),
]);

// Every font of the kind that only Hancom Office draws fills its square.
const ownFont = ({ metadata }) =>
  metadata?.format === 'hwpx' ? metadata.font?.type === 'HFT' : (metadata?.attributes & 3) === 2;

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

function latinAdvance(character, name) {
  if (typewriter.has(name)) return 0.5;
  const [digit, bracket, stop] = latin.get(name) ?? [];
  if (/[0-9]/.test(character)) return digit ?? null;
  if (/[()]/.test(character)) return bracket ?? null;
  return /[.,]/.test(character) ? (stop ?? null) : null;
}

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
  const code = character.charCodeAt(0);
  if (code < 0x7f) return code > 0x20 ? latinAdvance(character, source.name) : null;
  const square = squareOf(source);
  if (square === undefined) return null;
  if (between(code, syllables)) return square;
  // The marks of the other fonts are not known.
  if (square !== SQUARE) return null;
  if (between(code, squareSymbols)) return SQUARE;
  return between(code, halfForms) ? 0.5 : (symbols.get(character) ?? null);
}
