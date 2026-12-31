/** Script classification and bounded paragraph-local neutral inheritance. */
// Most letters are syllables, digits or Latin letters. They need no look at their script.
const plainLanguage = (character) => {
  const code = character.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) return 0;
  return (code >= 0x61 && code <= 0x7a) ||
    (code >= 0x30 && code <= 0x39) ||
    (code >= 0x41 && code <= 0x5a)
    ? 1
    : null;
};
export function displayFontLanguage(character) {
  const plain = plainLanguage(character);
  if (plain !== null) return plain;
  if (/\p{Script=Hangul}/u.test(character)) return 0;
  if (/\p{Script=Latin}/u.test(character) || /^[0-9]$/u.test(character)) return 1;
  if (/\p{Script=Han}/u.test(character)) return 2;
  if (/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(character)) return 3;
  if (/\p{Symbol}/u.test(character)) return 5;
  return 4;
}

const neutral = (character) => {
  if (plainLanguage(character) !== null) return false;
  const code = character.codePointAt(0);
  return (
    code === 0xfffc ||
    /\p{Mark}/u.test(character) ||
    code <= 0x20 ||
    (code >= 0x21 && code <= 0x2f) ||
    (code >= 0x3a && code <= 0x40) ||
    (code >= 0x5b && code <= 0x60) ||
    (code >= 0x7b && code <= 0x7f) ||
    (code >= 0xa0 && code <= 0xbf)
  );
};

export function createFontLanguageResolver() {
  let previousText,
    initial = 0,
    current = 0,
    next = 0,
    start = -1;
  return (text, unit) => {
    if (typeof text !== 'string' || !Number.isInteger(unit) || unit < 0 || unit >= text.length)
      return null;
    // The control itself uses the symbol slot, but it contributes no
    // language to adjacent punctuation (e.g. section and column controls).
    if (text[unit] === '\ufffc') return 5;
    if (text !== previousText) {
      previousText = text;
      initial = null;
      for (const character of text)
        if (!neutral(character)) {
          initial = displayFontLanguage(character);
          break;
        }
      // Marks without any letter, such as a line of full stops, take the font of the Latin letters.
      initial ??= /[!-~]/.test(text) ? 1 : 0;
      next = 0;
      start = -1;
      current = initial;
    }
    if (unit < start) {
      next = 0;
      start = -1;
      current = initial;
    }
    // Keep one paragraph cursor, not an array or every historical draft.
    while (next <= unit) {
      const character = String.fromCodePoint(text.codePointAt(next));
      if (!neutral(character)) current = displayFontLanguage(character);
      start = next;
      next += character.length;
    }
    return current;
  };
}
