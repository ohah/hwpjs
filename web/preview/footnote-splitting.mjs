import { shownRowHeight } from './page-row-extents.mjs';

const ROUNDING = 1e-6;
const isPlain = (row) =>
  ['text', 'gap'].includes(row?.kind) &&
  row.transform === undefined &&
  row.pageClip === undefined &&
  (row.keepNextHeight ?? 0) === 0;
const canDivide = (note) =>
  !note.atomicScene &&
  !note.boxes?.length &&
  !note.flowPictures?.length &&
  note.rows.length > 1 &&
  note.rows.every(isPlain);
const bottomOf = (row) => row.y + shownRowHeight(row);

function part(note, start, end) {
  const base = start === 0 ? 0 : note.rows[start].y,
    whole = end === note.rows.length,
    until = whole ? Infinity : note.rows[end].y;
  const rows = note.rows.slice(start, end).map((row) => ({ ...row, y: row.y - base }));
  // The space below the last line stays behind.
  if (!whole) rows.push({ ...rows.pop(), height: shownRowHeight(note.rows[end - 1]) });
  return {
    ...note,
    rows,
    height: Math.max(whole ? note.height - base : 0, rows.at(-1).y + rows.at(-1).height),
    ...(note.numberPrefixes
      ? {
          numberPrefixes: note.numberPrefixes
            .filter((item) => item.y >= base && item.y < until)
            .map((item) => ({ ...item, y: item.y - base })),
        }
      : {}),
    ...(start > 0 || note.continuation ? { continuation: true } : {}),
  };
}

/**
 * The notes that a page holds in `room`, and what goes on at the foot of the next one. Hancom Office
 * leaves the line that names a note where it is, however little room is left below it: all 4 saved
 * lines of this kind stay, two with the first lines of the note and two with nothing of it.
 */
export function splitFootnotes(notes, room, { overhead, between }) {
  const placed = [];
  let used = overhead;
  for (const [index, note] of notes.entries()) {
    const top = used + (placed.length ? between : 0);
    if (top + note.height <= room + ROUNDING) {
      placed.push(note);
      used = top + note.height;
      continue;
    }
    let end = 0;
    if (canDivide(note))
      while (end + 1 < note.rows.length && top + bottomOf(note.rows[end]) <= room - ROUNDING) end++;
    if (end) placed.push(part(note, 0, end));
    return {
      placed,
      rest: [end ? part(note, end, note.rows.length) : note, ...notes.slice(index + 1)],
    };
  }
  return { placed, rest: [] };
}
