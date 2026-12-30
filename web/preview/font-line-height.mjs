import { createCharacterFontSource, externalHftDotum } from './character-font-display.mjs';

/**
 * How high a font makes the line of a paragraph that asks for it, and where its letters stand, in
 * the size of the letters. 48 of 48 saved lines of Malgun Gothic are 1.331 high and stand 1.089
 * below the top. A saved HFT line can be taller at print time if a Latin face is substituted.
 */
const known = new Map([
  ['맑은 고딕', { height: 1.331, ascent: 1.089 }],
  ['Malgun Gothic', { height: 1.331, ascent: 1.089 }],
]);
// Mac Viewer prints Latin letters and digits in HCRDotum (ascent 1070, descent 230).
// Hangul in the same HFT run retains its own 1 em line.
const dotumLatin = { height: 1.3, ascent: 1.07 };

/** Null where the line is as high as its letters. */
export function createFontLineHeight(content, sourceAt = createCharacterFontSource(content)) {
  return (paragraph, unit, shapeId) => {
    if (paragraph?.paragraphShape?.fontLineHeight !== true) return null;
    const text = paragraph.text?.[unit] === undefined ? ' ' : paragraph.text;
    const source = sourceAt(shapeId, text, text === ' ' ? 0 : unit);
    // Ordinary spaces and punctuation lift a Hangul line too. Fixed and
    // nonbreaking spaces are controls and do not select the Latin face.
    const ch = paragraph.text?.[unit];
    if (ch && /[ -~·]/u.test(ch) && externalHftDotum(content.format, source)) return dotumLatin;
    return known.get(source?.name) ?? null;
  };
}
