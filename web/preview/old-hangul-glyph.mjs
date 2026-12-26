/**
 * Syllables of old Hangul. They are written with the letters that join (U+1100 and on), or in old
 * documents with a character of the private area. Few fonts can join them, and in the others the
 * letters stand apart. Such a syllable is put together here in the room of one letter.
 */
const range = (first, last) =>
  Array.from({ length: last - first + 1 }, (_, index) => String.fromCodePoint(first + index));
// Every font of Hangul has the letters that stand alone. Unicode ties each to one that joins.
const alone = new Map(range(0x3131, 0x318e).map((letter) => [letter.normalize('NFKD'), letter]));
const TAILS = [...'ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ'].map((letter, index) => [
  String.fromCodePoint(0x11a8 + index),
  letter,
]);
const tails = new Map([
  ...TAILS,
  ['\u11e2', 'ㅱ'],
  ['\u11e6', 'ㅸ'],
  ['\u11eb', 'ㅿ'],
  ['\u11f0', 'ㆁ'],
  ['\u11f1', 'ㆂ'],
  ['\u11f2', 'ㆃ'],
  ['\u11f4', 'ㆄ'],
  ['\u11f9', 'ㆆ'],
]);
// The name of Hangul itself in the private area that its first versions used.
const PRIVATE = new Map([
  ['\uf537', '\u1112\u119e'],
  ['\uf53a', '\u1112\u119e\u11ab'],
]);
const SYLLABLE =
  /^([\u1100-\u115e\ua960-\ua97c])([\u1161-\u11a7\ud7b0-\ud7c6])([\u11a8-\u11ff\ud7cb-\ud7fb]?)$/u;
const BELOW = new Set('ㅗㅛㅜㅠㅡㆍ');
const BESIDE = new Set('ㅏㅐㅑㅒㅓㅔㅕㅖㅣ');

/** The letters of a syllable that one character of today cannot write, or null. */
export function oldHangulSyllable(text) {
  const joined = PRIVATE.get(text) ?? text;
  const match = joined.length > 1 && joined.length < 4 ? SYLLABLE.exec(joined) : null;
  if (!match || joined.normalize('NFC').length === 1) return null;
  const lead = alone.get(match[1]),
    vowel = alone.get(match[2]),
    tail = match[3] ? tails.get(match[3]) : null;
  return lead && vowel && tail !== undefined ? { joined, lead, vowel, tail } : null;
}

/** Where the letters stand in a square of one: left, top, right and bottom. */
function places({ vowel, tail }) {
  const foot = tail ? 0.52 : 0.88;
  const under = [0.15, 0.62, 0.89, 0.9];
  if (vowel === 'ㆍ')
    return tail
      ? { lead: [0.1, 0.05, 0.9, 0.4], vowel: [0.44, 0.44, 0.56, 0.55], tail: under }
      : { lead: [0.1, 0.08, 0.9, 0.56], vowel: [0.42, 0.68, 0.58, 0.82] };
  if (BELOW.has(vowel))
    return {
      lead: [0.2, 0.06, 0.8, tail ? 0.3 : 0.46],
      vowel: [0.06, tail ? 0.34 : 0.52, 0.94, foot],
      tail: under,
    };
  if (BESIDE.has(vowel))
    return {
      lead: [0.08, 0.12, 0.54, foot - 0.06],
      vowel: [0.62, 0.05, 0.92, foot],
      tail: under,
    };
  return {
    lead: [0.12, 0.06, 0.56, tail ? 0.26 : 0.42],
    vowel: [0.08, 0.05, 0.92, foot],
    tail: under,
  };
}

/** Draws the syllable with its top left corner at x and y. */
export function paintOldHangul(ctx, x, y, syllable, em) {
  ctx.save();
  try {
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    const whole = ctx.measureText(syllable.joined).width;
    // The font joins the letters itself.
    if (whole > 0 && whole <= 1.2 * em) {
      ctx.fillText(syllable.joined, x + (em - whole) / 2, y + 0.85 * em);
      return true;
    }
    const place = places(syllable);
    for (const part of ['lead', 'vowel', 'tail']) {
      const letter = syllable[part];
      if (!letter) continue;
      const [left, top, right, bottom] = place[part];
      const ink = ctx.measureText(letter);
      const width = ink.actualBoundingBoxLeft + ink.actualBoundingBoxRight,
        height = ink.actualBoundingBoxAscent + ink.actualBoundingBoxDescent;
      if (!(width > 0) || !(height > 0)) continue;
      ctx.save();
      ctx.translate(x + left * em, y + top * em);
      ctx.scale(((right - left) * em) / width, ((bottom - top) * em) / height);
      ctx.fillText(letter, ink.actualBoundingBoxLeft, ink.actualBoundingBoxAscent);
      ctx.restore();
    }
    return true;
  } finally {
    ctx.restore();
  }
}
