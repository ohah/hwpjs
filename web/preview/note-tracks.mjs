import { slotKey } from './note-slots.mjs';
import { rowLeft } from './row-geometry.mjs';

/**
 * The columns that the pages of a layout show, in the order of the text. Two zones of a page that
 * have a column at the same place share it, as their notes stand at the same foot.
 */
export function noteTracks(body) {
  const pages = body.pages.map((page) => ({ page, tracks: [] })),
    byKey = new Map(),
    lastOf = new Map();
  const track = (ordinal, column, columnOrdinal) => {
    const key = slotKey(ordinal, column),
      { page, tracks } = pages[ordinal];
    let found = byKey.get(key);
    if (!found) {
      found = { key, page, ordinal: columnOrdinal, x: column.x, y: column.y, width: column.width };
      byKey.set(key, found);
      tracks.push(found);
    }
    found.y = Math.min(found.y, column.y);
    found.height = page.page.y + page.page.height - found.y;
    return found;
  };
  const inFlow = (row) => row.listNode === undefined && row.pageArea === undefined;
  for (const row of body.rows)
    if (inFlow(row) && row.referenceBoxes?.column && pages[row.pageOrdinal]) {
      const found = track(row.pageOrdinal, row.referenceBoxes.column, row.columnOrdinal),
        last = lastOf.get(row.section);
      if (!last || row.pageOrdinal >= last.page.ordinal) lastOf.set(row.section, found);
    }
  for (const { page } of pages)
    for (const [ordinal, column] of page.columns.entries()) track(page.ordinal, column, ordinal);

  const all = pages.flatMap((page) => page.tracks);
  const rowsOf = new Map();
  for (const row of body.rows) {
    if (row.kind !== 'text' || row.pageArea !== undefined) continue;
    const key = `${row.section}:${row.paragraph}`;
    rowsOf.set(key, [...(rowsOf.get(key) ?? []), row]);
  }
  return {
    all,
    last: (section) => lastOf.get(section) ?? all.at(-1),
    /** The column that holds the mark of a note. */
    of(note) {
      const rows = rowsOf.get(`${note.section}:${note.hostParagraph}`) ?? [];
      const row =
        rows.find((item) => item.startUnit <= note.anchorUnit && note.anchorUnit < item.endUnit) ??
        rows.at(-1);
      const tracks = pages[row?.pageOrdinal]?.tracks;
      if (!tracks) return null;
      if (inFlow(row) && row.referenceBoxes?.column)
        return byKey.get(slotKey(row.pageOrdinal, row.referenceBoxes.column)) ?? tracks[0];
      const middle = rowLeft(row) + (row.width ?? 0) / 2;
      const holds = tracks.filter((item) => item.x <= middle && middle <= item.x + item.width);
      // The zone that begins last above the line is its own.
      return (
        holds.toSorted((a, b) => a.y - b.y).findLast((item) => item.y <= row.y) ??
        holds[0] ??
        tracks[0]
      );
    },
  };
}
