import { createFootnoteColumnReservation } from './footnote-column-reservation.mjs';
import { placeFootnoteArea } from './footnote-area-placement.mjs';
import { affineBox } from './affine-point-geometry.mjs';
import { rowLeft } from './row-geometry.mjs';
import { isHiddenEmptyLine, shownRowHeight } from './page-row-extents.mjs';

/**
 * Where the body of a page ends: `shown` for what it shows, and `bottom` for where the next line
 * would go. The space below the last line may run past the page, but nothing goes there.
 */ export function bodyPageOccupiedBottom(body, page) {
  let occupied = page?.page?.y,
    shown = occupied;
  const end = occupied + page?.page?.height;
  if (!Number.isFinite(occupied) || !Array.isArray(body?.rows))
    return { state: 'unavailable', error: 'InvalidFootnoteBodyGeometry' };
  const include = (rectangle, shownHeight = rectangle?.height) => {
    if (
      !rectangle ||
      !Number.isFinite(rectangle.y) ||
      !Number.isFinite(rectangle.height) ||
      rectangle.height < 0 ||
      !Number.isFinite(rectangle.y + rectangle.height)
    )
      throw Error('InvalidFootnoteBodyGeometry');
    occupied = Math.max(occupied, rectangle.y + rectangle.height);
    shown = Math.max(shown, rectangle.y + shownHeight);
  };
  // What lies over the text takes no room from what follows it.
  const over = new Set(
    (Array.isArray(body.placedDrawings) ? body.placedDrawings : [])
      .filter((item) => item.overText)
      .map((item) => `${item.section}:${item.drawingNode}`),
  );
  const isOver = (item) => over.has(`${item.section}:${item.drawingNode}`);
  try {
    for (const row of body.rows)
      if (row.pageOrdinal === page.ordinal && !isOver(row) && !isHiddenEmptyLine(row)) {
        if (row.transform === undefined) include(row, shownRowHeight(row));
        else
          include(
            affineBox(row.transform, {
              x: rowLeft(row),
              y: row.y,
              width: row.width,
              height: row.height,
            }),
          );
      }
    for (const key of ['boxes', 'placedDrawings', 'flowPictures', 'noteAreas']) {
      if (body[key] !== undefined && !Array.isArray(body[key]))
        throw Error('InvalidFootnoteBodyGeometry');
      for (const item of body[key] ?? [])
        if (item.pageOrdinal === page.ordinal && !(key === 'placedDrawings' && isOver(item)))
          include(key === 'boxes' ? item : item.rectangle);
    }
  } catch (error) {
    return { state: 'unavailable', error: error.message };
  }
  return { state: 'measured', shown, bottom: Math.max(shown, Math.min(occupied, end)) };
}

const PAGE_GAP = 20;
export function pageAfter(pages) {
  const last = pages.at(-1),
    previous = pages.at(-2) ?? last;
  const step = previous === last ? last.paper.height + PAGE_GAP : last.paper.y - previous.paper.y;
  const below = (box) => ({ ...box, y: box.y + step });
  return {
    ...last,
    ordinal: last.ordinal + 1,
    paper: below(last.paper),
    page: below(last.page),
    columns: last.columns.map(below),
  };
}

/** Project measured notes onto their proven body-reference page, never array order. */
export function projectBodyFootnotes(body, notes, policy, separator, maxRows) {
  const fail = (error) => ({ state: 'unavailable', error });
  if (
    body?.state !== 'paginated' ||
    body.limited ||
    !Array.isArray(body.pages) ||
    !Array.isArray(body.rows) ||
    (body.hostNumberPrefixes !== undefined && !Array.isArray(body.hostNumberPrefixes)) ||
    !Number.isSafeInteger(maxRows) ||
    maxRows < 1 ||
    body.rows.length > maxRows
  )
    return fail('InvalidFootnoteBodyLayout');
  const baseCount = body.rows.length + (body.hostNumberPrefixes?.length ?? 0);
  if (baseCount > maxRows) return fail('NotePageLayoutLimit');
  const reservation = createFootnoteColumnReservation(notes, policy, separator?.height, {
    split: true,
  });
  if (reservation.state !== 'ready') return reservation;
  const rows = [],
    boxes = [],
    numberPrefixes = [],
    separators = [],
    flowPictures = [],
    seen = new Set();
  const ordinals = new Set(),
    pages = [...body.pages];
  for (const page of pages) {
    if (
      !page ||
      !Array.isArray(page.columns) ||
      page.columns.length !== 1 ||
      !page.page ||
      ![page.page.x, page.page.y, page.page.width, page.page.height].every(Number.isFinite) ||
      !Number.isSafeInteger(page.ordinal) ||
      page.ordinal < 0 ||
      ordinals.has(page.ordinal) ||
      (page.section !== undefined && page.section !== policy.section)
    )
      return fail('UnsupportedFootnoteBodyColumns');
    ordinals.add(page.ordinal);
    const { placed: selected, rest } = reservation.areaFor(body.rows, page.ordinal);
    // What is left of the notes goes on after the last page of the text.
    if (rest.length && page === pages.at(-1)) pages.push(pageAfter(pages));
    if (!selected.length) continue;
    for (const note of selected) {
      if (note.continuation) continue;
      if (seen.has(note.noteNode)) return fail('AmbiguousFootnoteBodyPage');
      seen.add(note.noteNode);
    }
    const occupied = bodyPageOccupiedBottom(body, page);
    if (occupied.state !== 'measured') return occupied;
    const placed = placeFootnoteArea(
      selected,
      policy,
      page.page,
      occupied.shown,
      separator.height,
      maxRows - baseCount - rows.length - numberPrefixes.length,
      occupied.bottom,
    );
    if (placed.state !== 'placed') return placed;
    const project = (item) => ({
      ...item,
      pageOrdinal: page.ordinal,
      columnOrdinal: 0,
      referenceBoxes: { paper: page.paper, page: page.page, column: page.page },
    });
    rows.push(...placed.rows.map(project));
    boxes.push(...placed.boxes.map(project));
    flowPictures.push(...placed.flowPictures.map(project));
    numberPrefixes.push(
      ...placed.numberPrefixes.map((item) => ({ ...project(item), pageClip: page.page })),
    );
    if (separator.height > 0)
      separators.push({
        section: policy.section,
        x: page.page.x,
        y: placed.separatorY,
        width: separator.width,
        height: separator.height,
        color: separator.color,
        pageOrdinal: page.ordinal,
        ...(separator.bands ? { bands: separator.bands } : {}),
      });
  }
  if (seen.size !== notes.length) return fail('MissingFootnoteBodyPage');
  return {
    state: 'projected',
    rows,
    boxes,
    numberPrefixes,
    separators,
    flowPictures,
    ...(pages.length > body.pages.length ? { pages } : {}),
  };
}
