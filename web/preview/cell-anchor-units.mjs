import { isStructuralAnchor } from './structural-anchor-units.mjs';

/**
 * The places in a paragraph of a cell that belong to none of its objects: the marks of settings
 * such as columns take no room, and any other is a letter of its line, like the number of a note.
 */
export function cellAnchorUnits(paragraph, owned) {
  const start = paragraph.textStartUnit ?? 0,
    marks = [],
    letters = [];
  for (let index = 0; index < paragraph.text.length; index++) {
    const unit = start + index;
    if (paragraph.text[index] !== '\ufffc' || owned.has(unit)) continue;
    const setting =
      isStructuralAnchor(paragraph, unit) ||
      paragraph.pageControls?.some((control) => control.unit === unit);
    (setting ? marks : letters).push(unit);
  }
  return { marks, letters };
}
