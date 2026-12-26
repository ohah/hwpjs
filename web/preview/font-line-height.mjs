import { createCharacterFontSource } from './character-font-display.mjs';

/**
 * How high a font makes the line of a paragraph that asks for it, and where its letters stand, in
 * the size of the letters. 48 of 48 saved lines of Malgun Gothic are 1.331 high and stand 1.089
 * below the top. The fonts of Hancom Office's own are as high as their letters in all 4,670 lines.
 */
const known = new Map([
  ['맑은 고딕', { height: 1.331, ascent: 1.089 }],
  ['Malgun Gothic', { height: 1.331, ascent: 1.089 }],
]);

/** Null where the line is as high as its letters. */
export function createFontLineHeight(content) {
  const sourceAt = createCharacterFontSource(content);
  return (paragraph, unit, shapeId) => {
    if (paragraph?.paragraphShape?.fontLineHeight !== true) return null;
    const text = paragraph.text?.[unit] === undefined ? ' ' : paragraph.text;
    return known.get(sourceAt(shapeId, text, text === ' ' ? 0 : unit)?.name) ?? null;
  };
}
