import { structuralAnchorUnits } from './structural-anchor-units.mjs';

/**
 * Whether a paragraph shows nothing but its tables. HWP5 keeps the marks of a section and its
 * columns in the text, which HWPX leaves out, and they are nothing that shows.
 */
export function holdsOnlyTables(paragraph, count) {
  if (typeof paragraph?.text !== 'string' || !/^\ufffc+$/.test(paragraph.text)) return false;
  if (paragraph.text.length === count) return true;
  try {
    return paragraph.text.length - structuralAnchorUnits(paragraph).size === count;
  } catch {
    return false;
  }
}
