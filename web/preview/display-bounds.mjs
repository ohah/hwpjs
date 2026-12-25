/**
 * How much of a document the screen reads and lays out. The largest documents at hand have 53,448
 * paragraphs, 1.1 million letters and 31,000 lines. What goes beyond is cut, and a cut document is
 * shown without pages.
 */
export const DISPLAY_BOUNDS = Object.freeze({
  maxUnits: 2000000,
  maxParagraphs: 100000,
  maxRows: 200000,
});
