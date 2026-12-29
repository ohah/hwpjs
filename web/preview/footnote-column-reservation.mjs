import { footnoteTextReference as referencesText } from './footnote-reference-rows.mjs';
import { placeFootnoteArea } from './footnote-area-placement.mjs';
import { splitFootnotes } from './footnote-splitting.mjs';
import { shownRowHeight } from './page-row-extents.mjs';
const ownedReservations = new WeakMap();
export const isFootnoteColumnReservation = (callback) =>
  typeof callback === 'function' && ownedReservations.has(callback);
export const hasCellFootnoteReferences = (callback, section, paragraphs) =>
  (ownedReservations.get(callback) ?? []).some(
    (note) => note.section === section && paragraphs.has(note.hostParagraph),
  );

// 확정 행과 현재 후보의 참조만 예약합니다. 후보를 확정 전 캐시에 저장하지 않습니다.
export function createFootnoteColumnReservation(
  notes,
  policy,
  separatorHeight,
  { split = false, firstEndnoteParagraph } = {},
) {
  const unavailable = (error) => ({ state: 'unavailable', error });
  if (
    !Array.isArray(notes) ||
    policy?.state !== 'selected' ||
    policy.kind !== 'footnote' ||
    !Number.isFinite(separatorHeight) ||
    separatorHeight < 0 ||
    notes.some(
      (note) =>
        note?.kind !== 'footnote' ||
        note.section !== policy.section ||
        !Number.isSafeInteger(note.hostParagraph) ||
        note.hostParagraph < 0 ||
        !Number.isSafeInteger(note.anchorUnit) ||
        note.anchorUnit < 0,
    )
  )
    return unavailable('InvalidFootnoteReservation');
  const byParagraph = new Map();
  for (const note of notes)
    byParagraph.set(note.hostParagraph, [...(byParagraph.get(note.hostParagraph) ?? []), note]);
  // Each new line asks for all lines of its page again, and hardly any of them has a note.
  const collectFrom = (source, row, found) => {
    const own = byParagraph.get(source?.paragraph);
    if (own) for (const note of own) if (!found.has(note) && references(row, note)) found.add(note);
  };
  const collect = (row, found) => {
    collectFrom(row, row, found);
    if (!row) return;
    for (const sources of [row.referenceRows, row.cellReferenceRows, row.sourceTableReferenceRows])
      if (Array.isArray(sources)) for (const source of sources) collectFrom(source, row, found);
  };
  const notesFor = (rows, pageOrdinal, columnOrdinal, candidate) => {
    const found = new Set();
    if (candidate) collect(candidate, found);
    for (const row of rows)
      if (row.pageOrdinal === pageOrdinal && row.columnOrdinal === columnOrdinal)
        collect(row, found);
    return named(found);
  };
  /** Rows come in the order of the pages, so those of the last page are the last ones. */
  const notesOfLastPage = (rows, pageOrdinal, columnOrdinal, candidate) => {
    const found = new Set();
    collect(candidate, found);
    for (let index = rows.length - 1; index >= 0; index--) {
      const row = rows[index];
      if (row.pageOrdinal < pageOrdinal) break;
      if (row.pageOrdinal === pageOrdinal && row.columnOrdinal === columnOrdinal)
        collect(row, found);
    }
    return named(found);
  };
  const named = (found) => (found.size ? notes.filter((note) => found.has(note)) : []);
  const references = (row, note) =>
    referencesText(row, note) ||
    (row?.createdHost !== undefined &&
      Array.isArray(row.referenceRows) &&
      row.referenceRows.some((source) => referencesText(source, note))) ||
    (Number.isSafeInteger(row?.cellFragment ?? row?.mandatoryCellFragment) &&
      (row.cellFragment ?? row.mandatoryCellFragment) >= 0 &&
      Number.isSafeInteger(row.cellTableNode) &&
      row.cellTableNode >= 0 &&
      Array.isArray(row.cellReferenceRows) &&
      row.cellReferenceRows.some((source) => referencesText(source, note))) ||
    (((Number.isSafeInteger(row?.tableIndex) && row.tableIndex >= 0) ||
      Array.isArray(row?.inlineTableAnchors)) &&
      Array.isArray(row.sourceTableReferenceRows) &&
      row.sourceTableReferenceRows.some((source) => referencesText(source, note)));
  // The notes that each page names, read once from rows that only grow at the end.
  const read = new WeakMap();
  const pagesOf = (rows) => {
    let state = read.get(rows);
    if (!state) read.set(rows, (state = { next: 0, pages: new Map(), rest: new Map() }));
    for (; state.next < rows.length; state.next++) {
      const row = rows[state.next],
        found = new Set();
      collect(row, found);
      if (!found.size) continue;
      const page = state.pages.get(row.pageOrdinal) ?? { found: new Set(), last: null };
      for (const note of found) page.found.add(note);
      if (!page.last || row.y >= page.last.y) page.last = row;
      state.pages.set(row.pageOrdinal, page);
    }
    return state;
  };
  const spaces = {
    overhead: policy.aboveLine + separatorHeight + policy.belowLine,
    between: policy.betweenNotes,
  };
  /** The notes at the foot of a page whose rows are all placed, with what the page before left. */
  const areaFor = (rows, pageOrdinal) => {
    if (!split) return { placed: notesFor(rows, pageOrdinal, 0), rest: [] };
    const page = pagesOf(rows).pages.get(pageOrdinal),
      before = carried(rows, pageOrdinal),
      all = [...before, ...(page ? named(page.found) : [])];
    if (!all.length) return { placed: [], rest: [] };
    const last = page?.last,
      column = last?.referenceBoxes?.column;
    // Notes that a table names stay whole.
    const room = !last
      ? before.pageHeight
      : column && last.kind === 'text'
        ? column.y + column.height - last.y - shownRowHeight(last)
        : Infinity;
    const area = splitFootnotes(all, room, spaces);
    area.rest.pageHeight = column?.height ?? before.pageHeight;
    return area;
  };
  const carried = (rows, pageOrdinal) => {
    if (!split || pageOrdinal < 1) return [];
    const { rest } = pagesOf(rows);
    let first = pageOrdinal;
    while (first > 1 && !rest.has(first)) first--;
    for (; first <= pageOrdinal; first++)
      if (!rest.has(first)) rest.set(first, areaFor(rows, first - 1).rest);
    return rest.get(pageOrdinal);
  };
  const columnBottom = (
    candidate,
    { column, pageOrdinal, columnOrdinal, placedRows, endnoteStart = firstEndnoteParagraph },
  ) => {
    const named = notesOfLastPage(placedRows, pageOrdinal, columnOrdinal, candidate),
      before = carried(placedRows, pageOrdinal);
    // A line makes no room for the notes it names itself. They go on at the foot of the next page.
    const selected = [
      ...before,
      ...(split ? named.filter((note) => !referencesText(candidate, note)) : named),
    ];
    if (!selected.length) return column.y + column.height;
    // 각주가 남는 단에는 미주 구분선과 첫 줄이 들어가지 않습니다.
    // 다음 단에서는 그 단의 참조만으로 다시 판정합니다.
    if (named.length && endnoteStart !== undefined && candidate?.paragraph === endnoteStart)
      return column.y;
    const placed = placeFootnoteArea(
      selected,
      { ...policy, beneathText: false },
      column,
      column.y,
      separatorHeight,
    );
    if (placed.state === 'placed') return placed.bodyBottom;
    return placed.error === 'FootnoteAreaOverflow' ? column.y : NaN;
  };
  ownedReservations.set(columnBottom, notes);
  return { state: 'ready', columnBottom, notesFor, areaFor };
}
