import { isHiddenEmptyLine, shownRowHeight } from './page-row-extents.mjs';
import { splitFootnotes } from './footnote-splitting.mjs';

const ROUNDING = 1e-6;
/** Where notes can stand: one column of one page, whatever zone of columns it belongs to. */
export const slotKey = (pageOrdinal, column) =>
  `${pageOrdinal}:${Math.round(column.x * 100)}:${Math.round(column.width * 100)}`;
export const overlapsColumn = (a, b) =>
  a.x < b.x + b.width - ROUNDING && b.x < a.x + a.width - ROUNDING;
export const notesHeight = (notes, { overhead, between }) =>
  notes.length
    ? overhead + notes.reduce((sum, note) => sum + note.height, 0) + between * (notes.length - 1)
    : 0;

/**
 * Keeps the foot of every column free for the footnotes that the lines above name. A line makes no
 * room for the notes it names itself, so a note can go on at the foot of the next column.
 *
 * An item is { note, top, unit, known }: `top` is the paragraph of the body that holds the mark,
 * `unit` its place there, or null when it stands in a table or a shape. `known` is the slot of
 * such a mark in the layout before this one.
 */
export function noteColumnBottom(items, spacesOf) {
  const byTop = new Map();
  for (const item of items) {
    const key = `${item.note.section}:${item.top}`;
    byTop.set(key, [...(byTop.get(key) ?? []), item]);
  }
  const names = (item, row, key) =>
    item.known
      ? item.known === key
      : item.unit === null ||
        (row.kind === 'text' && row.startUnit <= item.unit && item.unit < row.endUnit);
  const read = new WeakMap();
  const split = (notes, room) =>
    notes.length ? splitFootnotes(notes, room, spacesOf(notes[0])) : { placed: [], rest: [] };
  const height = (notes) => (notes.length ? notesHeight(notes, spacesOf(notes[0])) : 0);
  /** The areas of other columns at the foot of this one. */
  const below = (state, slot) =>
    state.slots
      .filter(
        (other) =>
          other !== slot && other.page === slot.page && overlapsColumn(other.column, slot.column),
      )
      .reduce((sum, other) => sum + height(areaOf(state, other).placed), 0);
  const areaOf = (state, slot) => {
    const room = slot.column.y + slot.column.height - slot.bottom - slot.below;
    return split([...slot.carried, ...slot.own], room);
  };
  /** What the columns up to `last` leave for a column that is `steps` further on. */
  const carriedTo = (state, last, steps, column) => {
    let { rest } = last ? areaOf(state, last) : { rest: [] };
    for (let step = 1; step < steps && rest.length; step++) rest = split(rest, column.height).rest;
    return rest;
  };
  const steps = (last, page, columnOrdinal, columnCount) =>
    last === undefined
      ? 1
      : last.page === page
        ? Math.max(1, columnOrdinal - last.columnOrdinal)
        : (page - last.page) * columnCount + columnOrdinal - last.columnOrdinal;
  const openSlot = (state, page, column, columnOrdinal, columnCount) => {
    const last = state.slots.at(-1);
    const slot = {
      key: slotKey(page, column),
      page,
      column,
      columnOrdinal,
      own: [],
      bottom: column.y,
      carried: carriedTo(state, last, steps(last, page, columnOrdinal, columnCount), column),
    };
    slot.below = below(state, slot);
    return slot;
  };
  const stateOf = (rows, columnCount) => {
    let state = read.get(rows);
    if (!state) read.set(rows, (state = { next: 0, slots: [], byKey: new Map(), seen: new Set() }));
    for (; state.next < rows.length; state.next++) {
      const row = rows[state.next],
        column = row.referenceBoxes?.column;
      if (!column || isHiddenEmptyLine(row)) continue;
      const key = slotKey(row.pageOrdinal, column);
      let slot = state.byKey.get(key);
      if (!slot) {
        slot = openSlot(state, row.pageOrdinal, column, row.columnOrdinal, columnCount);
        state.slots.push(slot);
        state.byKey.set(key, slot);
      }
      slot.bottom = Math.max(slot.bottom, row.y + shownRowHeight(row));
      for (const item of byTop.get(`${row.section}:${row.paragraph}`) ?? [])
        if (!state.seen.has(item) && names(item, row, key)) {
          state.seen.add(item);
          slot.own.push(item.note);
        }
    }
    return state;
  };
  return (candidate, { column, pageOrdinal, columnOrdinal, placedRows, columnCount = 1 }) => {
    const state = stateOf(placedRows, columnCount);
    const slot =
      state.byKey.get(slotKey(pageOrdinal, column)) ??
      openSlot(state, pageOrdinal, column, columnOrdinal, columnCount);
    const kept = slot.below + height([...slot.carried, ...slot.own]);
    const bottom = column.y + column.height;
    return Math.max(column.y, Math.min(bottom, bottom - kept));
  };
}
