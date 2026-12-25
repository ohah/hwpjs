import { retainedTextView, sourceDisplayPosition } from './text-offsets.mjs';

/** Stored units of HWP5 text turned into those of the shown paragraph, else its beginning. */
export function displayBookmarks(rows, preview) {
  const sections = new Map(preview.sections.map((section) => [section.index, section]));
  return rows.map((row) => {
    const paragraph = sections.get(row.section)?.paragraphs[row.paragraph];
    const view = paragraph && retainedTextView(paragraph);
    let unit = 0;
    try {
      if (view) unit = sourceDisplayPosition(row.unit, view.offsets, view.text.length);
    } catch {
      // The name is still worth showing.
    }
    return { ...row, unit };
  });
}
