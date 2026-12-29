import { bodyPageOccupiedBottom, pageAfter } from './body-footnote-projection.mjs';
import { placeFootnoteArea } from './footnote-area-placement.mjs';
import { splitFootnotes } from './footnote-splitting.mjs';
import { affineBox } from './affine-point-geometry.mjs';
import { rowLeft } from './row-geometry.mjs';
import { noteTracks } from './note-tracks.mjs';
import { overlapsColumn } from './note-slots.mjs';

const LISTS = ['boxes', 'placedDrawings', 'flowPictures', 'noteAreas'];
const boxOf = (row) => {
  const box = { x: rowLeft(row), y: row.y, width: row.width, height: row.height };
  return row.transform ? (affineBox(row.transform, box) ?? box) : box;
};

/** Where the body of one column ends, with what crosses it from the columns beside it. */
function occupied(body, track) {
  const { page } = track,
    here = (item) => item.pageOrdinal === page.ordinal;
  const within = (box) => box && overlapsColumn(box, track);
  const scoped = { rows: body.rows.filter((row) => here(row) && within(boxOf(row))) };
  for (const list of LISTS)
    scoped[list] = (body[list] ?? []).filter(
      (item) => here(item) && within(list === 'boxes' ? item : item.rectangle),
    );
  for (const item of body.placeholderReservations ?? []) {
    const box = item.collisionFootprint ?? item.rectangle;
    if (here(item) && within(box)) scoped.boxes.push({ ...box, pageOrdinal: item.pageOrdinal });
  }
  const bottom = bodyPageOccupiedBottom(scoped, { ...page, page: { ...page.page, y: track.y } });
  return bottom.state === 'measured'
    ? { shown: Math.max(track.y, bottom.shown), bottom: Math.max(track.y, bottom.bottom) }
    : { shown: track.y, bottom: track.y };
}

/** Puts measured notes at the foot of the columns that name them, and what is left behind them. */
export function placeNotesOnTracks(body, notes, ruleOf, maxRows) {
  const fail = (error) => ({ state: 'unavailable', error });
  const pages = [...body.pages],
    tracks = noteTracks(body),
    order = [...tracks.all],
    ends = new Map(),
    feet = new Map();
  const output = { rows: [], boxes: [], numberPrefixes: [], flowPictures: [], separators: [] };
  const count = () => body.rows.length + output.rows.length + output.numberPrefixes.length;
  const endOf = (track) => {
    if (!ends.has(track)) ends.set(track, occupied(body, track));
    return ends.get(track);
  };
  /** The highest area at the foot of a page that this column meets. */
  const footOf = (track) =>
    (feet.get(track.page.ordinal) ?? [])
      .filter((area) => overlapsColumn(area, track))
      .reduce((top, area) => Math.min(top, area.y), track.y + track.height);
  const nextPage = () => {
    const page = pageAfter(pages);
    pages.push(page);
    const last = order.filter((track) => track.page.ordinal === page.ordinal - 1);
    // A new page has the columns that the text ended with, and they begin at its top.
    const added = page.columns.map((column, ordinal) => ({
      ...last[0],
      key: undefined,
      page: { ...page, columns: page.columns },
      ordinal,
      x: column.x,
      y: page.page.y,
      width: column.width,
      height: page.page.height,
    }));
    order.push(...added);
    for (const track of added) ends.set(track, { shown: track.y, bottom: track.y });
  };
  const place = (track, placed, { policy, separator }, { beneath, first }) => {
    const end = endOf(track),
      foot = footOf(track);
    const own = first ? policy : { ...policy, aboveLine: 0, belowLine: 0 };
    const area = placeFootnoteArea(
      // The area is one of a column, whatever put the notes there.
      placed.map((note) => ({
        ...note,
        kind: 'footnote',
        section: policy.section,
        width: track.width,
      })),
      { ...own, kind: 'footnote', beneathText: beneath || policy.beneathText },
      { x: track.x, y: track.y, width: track.width, height: foot - track.y },
      end.shown,
      first ? separator.height : 0,
      maxRows - count(),
      end.bottom,
    );
    if (area.state !== 'placed') return area;
    const { page } = track,
      column = { x: track.x, y: track.y, width: track.width, height: track.height };
    const project = (item) => ({
      ...item,
      pageOrdinal: page.ordinal,
      columnOrdinal: track.ordinal,
      referenceBoxes: { paper: page.paper, page: page.page, column },
    });
    output.rows.push(...area.rows.map(project));
    output.boxes.push(...area.boxes.map(project));
    output.flowPictures.push(...area.flowPictures.map(project));
    output.numberPrefixes.push(
      ...area.numberPrefixes.map((item) => ({ ...project(item), pageClip: page.page })),
    );
    if (first && separator.height > 0)
      output.separators.push({
        section: policy.section,
        x: track.x,
        y: area.separatorY,
        width: Math.min(track.width, separator.width),
        height: separator.height,
        color: separator.color,
        pageOrdinal: page.ordinal,
        ...(separator.bands ? { bands: separator.bands } : {}),
      });
    if (beneath) {
      const bottom = area.area.y + area.area.height;
      ends.set(track, { shown: bottom, bottom });
    } else feet.set(page.ordinal, [...(feet.get(page.ordinal) ?? []), area.area]);
    return area;
  };
  /** Goes on from column to column until every note stands. */
  const run = (start, ownOf, last, beneath) => {
    let queue = [],
      first = true;
    for (let index = start; index < order.length || queue.length; index++) {
      if (index === order.length) {
        if (pages.length >= 2000) return 'NotePageLayoutLimit';
        nextPage();
      }
      const track = order[index];
      queue.push(...ownOf(track));
      if (!queue.length) {
        if (index >= last) break;
        continue;
      }
      const rule = ruleOf(queue[0]),
        starts = !beneath || first;
      const spaces = {
        overhead: starts
          ? rule.policy.aboveLine + rule.separator.height + rule.policy.belowLine
          : 0,
        between: rule.policy.betweenNotes,
      };
      const end = endOf(track),
        room = footOf(track) - end.shown;
      const { placed, rest } = splitFootnotes(queue, room, spaces);
      if (!placed.length) {
        if (end.shown <= track.y && footOf(track) >= track.y + track.height)
          return 'NoteHigherThanColumn';
        continue;
      }
      const area = place(track, placed, rule, { beneath, first: starts });
      if (area.state !== 'placed') return area.error;
      first = false;
      queue = rest;
    }
    return null;
  };

  const footnotes = new Map();
  for (const note of notes.filter((item) => item.kind === 'footnote')) {
    const track = tracks.of(note) ?? tracks.last(note.section);
    footnotes.set(track, [...(footnotes.get(track) ?? []), note]);
  }
  let error = footnotes.size
    ? run(0, (track) => footnotes.get(track) ?? [], order.length - 1, false)
    : null;
  const endnotes = notes.filter((item) => item.kind === 'endnote');
  if (!error && endnotes.length) {
    const start = order.indexOf(tracks.last(endnotes.at(-1).section));
    error = run(start, (track) => (track === order[start] ? endnotes : []), start, true);
  }
  if (error) return fail(error);
  const rows = [...body.rows, ...output.rows];
  return {
    ...body,
    rows: rows.toSorted((a, b) => a.pageOrdinal - b.pageOrdinal || a.y - b.y),
    boxes: [...(body.boxes ?? []), ...output.boxes],
    hostNumberPrefixes: [...(body.hostNumberPrefixes ?? []), ...output.numberPrefixes],
    flowPictures: [...(body.flowPictures ?? []), ...output.flowPictures],
    noteSeparators: [...(body.noteSeparators ?? []), ...output.separators],
    pages,
    height: Math.max(body.height, pages.at(-1).paper.y + pages.at(-1).paper.height),
    spatialRows: true,
    pageLayoutMode: 'notes-apart',
  };
}
