import { layoutHwp5ControlledPages } from './hwp5-controlled-page-layout.mjs';
import { restrictsToBody } from './object-body-restriction.mjs';
import { layoutAroundObjects, withTableAnchors, withoutPaperClip } from './object-reservations.mjs';
import { projectFloatingObjectPage } from './ole-page-projection.mjs';
import { containsPictureCaption } from './picture-table-rows.mjs';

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
// Keep later captions above the footnotes. A TOP_AND_BOTTOM picture can
// also be pushed off the page by earlier captions sharing its column.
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
  const candidates = [];
  for (const object of objects) {
    if (!bottomCaption(object)) continue;
    const place = projectFloatingObjectPage({ ...object, state: 'located' }, paragraphs, anchored);
    const paper = place.referenceBoxes?.paper;
    if (!paper || !place.rectangle) continue;
    const bottom = paper.y + paper.height;
    const overflow = object.captionRows.some(
      (row) => place.rectangle.y + row.y + row.height > bottom + 1e-6,
    );
    if (overflow || object.source.flow.text_wrap === 1)
      candidates.push({ ...object, deferCaption: true, originalPage: place.pageOrdinal, overflow });
  }
  const required = candidates.filter((p) => p.overflow);
  if (!required.length) return null;
  // Moving the picture and its cell together shifts the following blocks,
  // even those whose captions were originally above the bottom of the paper.
  const moved = content.tables.some(containsPictureCaption);
  const last = required.findLast((p) => p.source.flow.text_wrap === 1);
  if (moved || last) {
    const group = candidates.filter(
      (p) => p.overflow || moved || p.originalPage <= last.originalPage,
    );
    if (group.length > required.length) {
      const combined = reserve(group);
      if (combined) return combined;
    }
  }
  return reserve(required);

  function reserve(selected) {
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
          (picture.overflow
            ? r.pageOrdinal > picture.originalPage
            : r.pageOrdinal >= picture.originalPage) &&
          paper &&
          picture.captionRows.every(
            (row) => r.rectangle.y + row.y + row.height <= paper.y + paper.height + 1e-6,
          )
        );
      })
      ? result
      : null;
  }
}
