import { DISPLAY_BOUNDS } from './display-bounds.mjs';
import { LABEL_SIZE, layoutContent } from './layout.mjs';
import { memoTextRects } from './memo-text-marks.mjs';

// These cards are editor UI and no part of a printed page. A memo stands beside the line it is
// attached to where that is known, and below the memo before it.
export function attachMemoPane(
  layout,
  selection,
  measure,
  { bodyWidth, maxRows = DISPLAY_BOUNDS.maxRows, width = 260 } = {},
) {
  const fail = (error) => ({ state: 'unavailable', error });
  if (selection?.state !== 'selected')
    return fail(selection?.error ?? 'MissingHwp5MemoPaneSelection');
  if (!selection.groups.length) return layout;
  if (
    !Array.isArray(layout.rows) ||
    !Number.isFinite(layout.height) ||
    layout.height < 0 ||
    !Number.isFinite(width) ||
    width <= 24 ||
    !Number.isSafeInteger(maxRows) ||
    maxRows < layout.rows.length
  )
    return fail('InvalidHwp5MemoPaneBounds');
  try {
    const papers = layout.pages?.map((page) => page.paper) ?? [];
    if (
      papers.some(
        (paper) =>
          !paper ||
          ![paper.x, paper.y, paper.width, paper.height].every(Number.isFinite) ||
          paper.width <= 0 ||
          paper.height <= 0,
      )
    )
      return fail('InvalidHwp5MemoPanePages');
    const right = papers.length
      ? Math.max(...papers.map((paper) => paper.x + paper.width))
      : bodyWidth;
    if (!Number.isFinite(right) || right <= 0) return fail('InvalidHwp5MemoPaneBounds');
    const { format, sectionSources, pageSettings } = selection.content;
    const sections =
      sectionSources?.map((source) => source.section) ??
      pageSettings?.map((setting) => setting.section_ordinal);
    const x = right + 24,
      rows = [],
      boxes = [],
      marks = [];
    let bottom = 20;
    for (const group of selection.groups) {
      const firstPage = layout.pages?.find(
        (page) =>
          page.section === group.section ||
          (page.section === undefined && sections?.length === 1 && sections[0] === group.section),
      );
      const anchor =
        group.anchorParagraph === undefined
          ? undefined
          : layout.rows.find(
              (row) =>
                row.kind === 'text' &&
                row.section === group.section &&
                row.paragraph === group.anchorParagraph,
            );
      if (papers.length && !firstPage) return fail('MissingHwp5MemoPanePage');
      const rects = memoTextRects(layout, group);
      const y = Math.max(bottom, rects[0]?.y ?? anchor?.y ?? firstPage?.paper.y ?? 20);
      const remaining = maxRows - layout.rows.length - rows.length - 1;
      if (remaining < 1) return fail('Hwp5MemoPaneRowLimit');
      const measured = layoutContent(
        { format, limited: false, paragraphs: group.paragraphs },
        width - 24,
        measure,
        remaining,
        { documentBody: true },
      );
      if (measured.limited || !Number.isFinite(measured.height))
        return fail('Hwp5MemoPaneRowLimit');
      const height = measured.height + 44;
      if (![x, y, width, height, x + width, y + height].every(Number.isFinite))
        return fail('InvalidHwp5MemoPaneBounds');
      const memoPane = {
        section: group.section,
        memoNode: group.memoNode,
        listNode: group.listNode,
      };
      boxes.push({ ...memoPane, x, y, width, height });
      if (rects.length) {
        const last = rects.at(-1),
          base = last.y + last.height;
        marks.push({
          ...memoPane,
          rects,
          // Along the line to the edge of the page, then to the card.
          line: [
            [last.x + last.width, base],
            [right, base],
            [x, y + 16],
          ],
        });
      }
      rows.push({
        kind: 'label',
        text: fittedTitle(
          boxes.length,
          group.writer,
          (title) =>
            // Plain text is measured at 16 pixels.
            measure(title).width * (LABEL_SIZE / 16) <= width - 24,
        ),
        x: x + 12,
        y: y + 8,
        width: width - 24,
        height: 20,
        textHeight: LABEL_SIZE,
        editable: false,
        selectable: false,
        memoPane,
      });
      for (const row of measured.rows)
        rows.push({ ...row, x: x + 12 + (row.x ?? 0), y: y + 32 + row.y, memoPane });
      bottom = y + height + 16;
    }
    return {
      ...layout,
      rows: [...layout.rows, ...rows].toSorted((a, b) => a.y - b.y),
      spatialRows: true,
      height: Math.max(layout.height, bottom),
      memoPaneBoxes: boxes,
      memoTextMarks: marks,
      memoPaneRight: x + width,
      memoPaneMode: 'editor-annotations',
    };
  } catch (error) {
    return fail(error.message);
  }
}

/** A long name gives way to the time. */
function fittedTitle(number, writer, fits) {
  const title = memoTitle(number, writer);
  const name = [...(writer?.name ?? '')];
  if (fits(title)) return title;
  while (name.length > 1) {
    name.pop();
    const shorter = memoTitle(number, { ...writer, name: `${name.join('')}…` });
    if (fits(shorter)) return shorter;
  }
  return title;
}

/** The number of a memo, its writer and the time on the clock of the reader. */
export function memoTitle(number, writer) {
  const parts = [`메모 ${number}`];
  if (writer?.name) parts.push(writer.name);
  if (writer && writer.created !== null) {
    const time = new Date(writer.created);
    const two = (value) => String(value).padStart(2, '0');
    parts.push(
      `${time.getFullYear()}. ${time.getMonth() + 1}. ${time.getDate()}. ` +
        `${two(time.getHours())}:${two(time.getMinutes())}`,
    );
  }
  return parts.join(' · ');
}

/** Tells the rows of the memo whose card holds a point from all the others. Null beside the cards. */
export function memoCardRows(layout, x, y) {
  const card = layout?.memoPaneBoxes?.find(
    (box) => x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height,
  );
  if (!card) return null;
  return ({ memoPane }) =>
    memoPane?.section === card.section && memoPane.memoNode === card.memoNode;
}
