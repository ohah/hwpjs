import { paragraphSelectionOwner } from './paragraph-selection.mjs';

const OWNER =
  /^section:\d+:(?:(?:header|footer|footnote|endnote):\d+|drawing:\d+:text|(?:table|drawing):\d+:caption):list:\d+$/;

/** The text of a box, a header, a footer, a note or a caption. The body does not flow
 * around its objects, and a header shows them again on every page. */
export function standsApart(paragraph) {
  return OWNER.test(paragraphSelectionOwner(paragraph) ?? '');
}
