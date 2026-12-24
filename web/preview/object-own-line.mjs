/**
 * An object that keeps text above and below it leaves the empty line of its own paragraph where it
 * is, under the object: of 172 such paragraphs saved by Hancom Office 167 do so. A line that shows
 * something, even a space, goes below the object.
 */
export const sharesOwnLine = (row, reservation) =>
  reservation.flow?.textWrap === 1 &&
  reservation.section === row.section &&
  (reservation.paragraph ?? reservation.hostParagraph) === row.paragraph &&
  row.kind === 'text' &&
  !row.numberPrefix &&
  row.inlineTables === undefined &&
  row.inlineObjectInkHeight === undefined &&
  row.spacingBasisHeight === undefined &&
  /^\ufffc*$/.test(row.paragraphSource?.text ?? row.text);
