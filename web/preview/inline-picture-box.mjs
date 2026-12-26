import { outsideMarginPixels } from './picture-placement.mjs';

/** The outer margins of an inline picture as `outside`, or nothing where it has none. */
export function inlinePictureMargins(picture) {
  const values = outsideMarginPixels(picture.flow?.outsideMargins);
  if (!values?.some((value) => value !== 0)) return {};
  const [left, right, top, bottom] = values;
  return { outside: { left, right, top, bottom } };
}

/**
 * The room a picture takes in its line. It counts the outer margins: so do 14 of 14 saved lines with
 * such pictures. The size of a chart or a form counts them already, and has no `outside`.
 */
export function inlinePictureBox({ width, height, outside }) {
  return outside
    ? {
        width: width + outside.left + outside.right,
        height: height + outside.top + outside.bottom,
      }
    : { width, height };
}
