import { wholeParagraph } from './paragraph-slice.mjs';

/**
 * The mark that ends a paragraph has a size of its own, even after the last character. It counts for
 * the last line: in all 148 saved paragraphs whose mark is larger than their text the line is as
 * high as the mark, and in 98 of 99 lines with an object the space below follows it too. Zero for a
 * character that is not the last, and for a mark that is not told apart from the text.
 */
export function endMarkHeight(fontHeight, paragraph, end) {
  const range = paragraph?.characterRanges?.at?.(-1);
  if (
    !(end > 0) ||
    range?.start !== end ||
    range.end !== end ||
    !Number.isInteger(range.charShapeId)
  )
    return 0;
  const whole = wholeParagraph(paragraph);
  return end === whole.text?.length ? fontHeight(whole, end) : 0;
}
