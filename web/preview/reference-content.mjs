import { displayBookmarks } from './bookmark-content.mjs';

/** Cross references by the places of the text on screen. The rows keep the order of the source. */
export function displayReferences(references, preview) {
  if (!preview) return references;
  const at = (key) =>
    displayBookmarks(
      references.map((row) => ({ ...row, unit: row[key] })),
      preview,
    );
  const ends = at('end');
  return at('start').map(({ unit, ...row }, index) => ({
    ...row,
    start: unit,
    end: ends[index].unit,
  }));
}

/** The same request with the places that the source has for those references. */
export function sourceFieldTexts(request, references, preview) {
  if (!request.fieldTexts) return request;
  const shown = displayReferences(references, preview);
  return {
    ...request,
    fieldTexts: request.fieldTexts.map((text) => {
      const index = shown.findIndex((row) =>
        ['section', 'paragraph', 'start', 'end'].every((key) => row[key] === text[key]),
      );
      if (index < 0) throw Error('StaleReferenceSources');
      const { start, end } = references[index];
      return { ...text, start, end };
    }),
  };
}
