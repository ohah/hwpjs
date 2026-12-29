import { DISPLAY_BOUNDS } from './display-bounds.mjs';
import { composePageAreaBody } from './page-area-body-composition.mjs';
import { layoutHwp5ControlledPages } from './hwp5-controlled-page-layout.mjs';
import { layoutNotesApart } from './notes-apart-layout.mjs';
import { layoutAroundObjects } from './object-reservations.mjs';
import { layoutPageContent } from './page-content-layout.mjs';
import { drawingHasOwnWrap } from './drawing-own-wrap.mjs';

const bodyParagraphs = (content) =>
  new Set(content.paragraphFlows.filter((flow) => flow.top_level).map((flow) => flow.paragraph));

function hasColumnFootnotes(content) {
  return (
    content.pageSettings?.length === 1 &&
    content.paragraphFlows?.some((flow) => flow.host === 'footnote') &&
    content.paragraphFlows.some((flow) => flow.top_level && flow.column_declaration?.count > 1)
  );
}

// A second wrap inside the first cannot see the lines that the first moved.
// Include the remaining floating text boxes in the same pass, keeping their text.
export function columnWrapSelection(content, objects, selected) {
  if (!selected.size || !hasColumnFootnotes(content)) return null;
  const hosts = bodyParagraphs(content);
  const together = new Set(selected);
  for (const object of objects) {
    if (
      object.kind === 'drawings' &&
      object.texts &&
      !object.inCell &&
      !object.inShape &&
      hosts.has(object.paragraph) &&
      drawingHasOwnWrap(object)
    )
      together.add(object.id);
  }
  return together.size > selected.size ? together : null;
}

// Reserve the foot of the column before measuring the lines around its objects.
// Headers and page numbers belong to the resulting pages, not to an intermediate pass.
export function layoutColumnNoteObjects(
  content,
  objects,
  measure,
  maxRows = DISPLAY_BOUNDS.maxRows,
  options = {},
) {
  if (
    !hasColumnFootnotes(content) ||
    content.drawings?.some(drawingHasOwnWrap) ||
    options.columnBottom ||
    options.paginateRows ||
    options.minimumRowPage ||
    options.rowY
  )
    return null;
  const hosts = bodyParagraphs(content);
  if (!objects.every((o) => hosts.has(o.paragraph))) return null;
  const withNotes = (body, bodyMeasure, budget) =>
    layoutNotesApart(body, bodyMeasure, budget, (plain, m, limit, noteOptions) =>
      layoutAroundObjects(plain, objects, m, (wrap) =>
        layoutPageContent(plain, m, limit, { ...options, ...noteOptions, ...wrap }),
      ),
    );
  const numbers = content.hwp5PageNumberSource;
  if (numbers?.page_controls?.length || numbers?.section_starts?.length)
    return options.pageNumbers === undefined
      ? layoutHwp5ControlledPages(content, measure, maxRows, withNotes)
      : null;
  if (content.paragraphFlows.some((flow) => ['header', 'footer'].includes(flow.host)))
    return composePageAreaBody(content, measure, maxRows, withNotes, options);
  return withNotes(content, measure, maxRows);
}
