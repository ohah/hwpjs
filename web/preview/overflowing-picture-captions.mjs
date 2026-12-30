import { layoutHwp5ControlledPages } from './hwp5-controlled-page-layout.mjs';
import { restrictsToBody } from './object-body-restriction.mjs';
import { layoutAroundObjects, withTableAnchors, withoutPaperClip } from './object-reservations.mjs';
import { projectFloatingObjectPage } from './ole-page-projection.mjs';

function bottomCaption(object) {
  const { position, flow } = object.source;
  return (
    object.kind === 'pictures' &&
    !object.inCell &&
    !object.inShape &&
    object.caption?.side === 3 &&
    object.captionRows?.length &&
    [0, 1].includes(flow.text_wrap) &&
    restrictsToBody(position) &&
    position.flags[2] === false &&
    position.relations[1] === 2 &&
    position.relations[2] === 0
  );
}

// A failed combined wrap can leave a picture's caption outside the paper.
// Keep other positions and reserve just these pictures above the footnotes.
export function wrapOverflowingCaptions(
  content,
  objects,
  plain,
  measure,
  maxRows,
  options,
  layoutBody,
) {
  if (
    !objects.some(bottomCaption) ||
    content.pageSettings?.length !== 1 ||
    content.createdTables?.length ||
    !content.tables?.length ||
    !content.paragraphFlows?.some((f) => f.host === 'footnote') ||
    content.paragraphFlows.some(
      (f) =>
        ['endnote', 'header', 'footer'].includes(f.host) ||
        (f.top_level && f.column_declaration?.count > 1),
    ) ||
    options.pageNumbers !== undefined ||
    options.columnBottom ||
    options.paginateRows ||
    options.minimumRowPage ||
    options.rowY
  )
    return null;
  const { paragraphs } = content;
  const anchored = withTableAnchors(paragraphs, withoutPaperClip(plain));
  const selected = [];
  for (const object of objects) {
    if (!bottomCaption(object)) continue;
    const place = projectFloatingObjectPage({ ...object, state: 'located' }, paragraphs, anchored);
    const paper = place.referenceBoxes?.paper;
    if (!paper || !place.rectangle) continue;
    const bottom = paper.y + paper.height;
    if (object.captionRows.some((row) => place.rectangle.y + row.y + row.height > bottom + 1e-6))
      selected.push({ ...object, deferCaption: true, originalPage: place.pageOrdinal });
  }
  if (!selected.length) return null;
  const numbered = content.hwp5PageNumberSource;
  const wrap = (body) =>
    layoutAroundObjects(body, selected, measure, (flow) =>
      Object.keys(flow).length ? layoutBody({ ...flow, footnotePictureWrap: true }, body) : plain,
    );
  const result =
    numbered?.page_controls?.length || numbered?.section_starts?.length
      ? layoutHwp5ControlledPages(content, measure, maxRows, wrap)
      : wrap(content);
  const reservations = result.placeholderReservations;
  return result.state === 'paginated' &&
    !result.limited &&
    reservations?.length === selected.length &&
    // Reflow around an earlier picture may carry a later anchor along with it.
    reservations.every((r, i) => {
      const picture = selected[i];
      const paper = result.pages.find((p) => p.ordinal === r.pageOrdinal)?.paper;
      return (
        r.drawingNode === picture.node &&
        r.section === picture.section &&
        r.pageOrdinal > picture.originalPage &&
        paper &&
        picture.captionRows.every(
          (row) => r.rectangle.y + row.y + row.height <= paper.y + paper.height + 1e-6,
        )
      );
    })
    ? result
    : null;
}
