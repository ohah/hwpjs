import { paragraphSelectionOwner } from './paragraph-selection.mjs';

const OWNER = /^section:\d+:(?:(?:header|footer|footnote|endnote):\d+|drawing:\d+:text):list:\d+$/;

/** The text of a box, a header, a footer or a note. The body does not flow around
 * its objects, and a header shows them again on every page. */
export function standsApart(paragraph) {
  return OWNER.test(paragraphSelectionOwner(paragraph) ?? '');
}
