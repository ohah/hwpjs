import { MINIMUM_LINE_ROOM } from './paragraph-geometry.mjs';

/** Whether an object that has text at its sides is so wide that no line has room there. */
export const fillsColumn = (textWrap, footprint, column) =>
  textWrap === 0 &&
  Boolean(footprint && column) &&
  footprint.x - column.x < MINIMUM_LINE_ROOM &&
  column.x + column.width - footprint.x - footprint.width < MINIMUM_LINE_ROOM;

/**
 * An object that keeps text above and below it leaves the empty line of its own paragraph where it
 * is, under the object: of 172 such paragraphs saved by Hancom Office 167 do so. A line that shows
 * something, even a space, goes below the object, and so does the line of a picture that keeps to the
 * body and may overlap others. The reservation of such a picture does not name its paragraph.
 * An object with text at its sides does the same where no line has room there: 11 of 11.
 */
export const sharesOwnLine = (row, reservation) =>
  (reservation.flow?.textWrap === 1 || reservation.fillsColumn === true) &&
  reservation.section === row.section &&
  (reservation.paragraph ?? reservation.hostParagraph) === row.paragraph &&
  row.kind === 'text' &&
  !row.numberPrefix &&
  row.inlineTables === undefined &&
  row.inlineObjectInkHeight === undefined &&
  row.spacingBasisHeight === undefined &&
  /^\ufffc*$/.test(row.paragraphSource?.text ?? row.text);
