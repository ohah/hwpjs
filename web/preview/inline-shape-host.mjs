/** A shape that the line of a text places, in the values of any kind of shape. */
export const standsInLine = (geometry) =>
  geometry?.treat_as_character === true || geometry?.treatAsCharacter === true;

/**
 * Whether a paragraph holds the mark of a shape at this place. In a cell, a box or a caption only
 * a line of the text gives the shape its place.
 */
export function holdsShape(paragraph, unit, inLine) {
  return (
    !!paragraph &&
    paragraph.clipped !== true &&
    paragraph.text?.[unit] === '\ufffc' &&
    (inLine || !(paragraph.tableCell || paragraph.drawingText || paragraph.drawingCaption))
  );
}
