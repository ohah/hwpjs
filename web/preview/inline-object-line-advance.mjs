import { paragraphLineAdvance } from './paragraph-geometry.mjs';

// A line with an object is as high as the object, and the space below it is that of its text.
export function inlineObjectLineAdvance(
  shape,
  inkHeight,
  glyphHeight,
  minimum,
  { terminal = false } = {},
) {
  return terminal || shape?.blockEndnoteTable === true
    ? inkHeight
    : paragraphLineAdvance(shape, inkHeight, Math.max(inkHeight, minimum), {
        spacingBasisHeight: glyphHeight,
      });
}
