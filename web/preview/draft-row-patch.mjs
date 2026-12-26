import { DISPLAY_BOUNDS } from './display-bounds.mjs';
import { layoutContent } from './layout.mjs';
import { isHardLineBreak } from './hard-line-break.mjs';
import { nextTextRow } from './next-text-row.mjs';
import { paragraphMarkerPlan } from './paragraph-marker.mjs';
import { measureReservedBodyRow } from './reserved-body-row.mjs';

const PROBE_WIDTH = 10000;
const MAX_ROWS = DISPLAY_BOUNDS.maxRows;
const EPSILON = 1e-6;
// How pages, cells and the plain flow of a document that cannot be paginated build their lines.
const calculations = [
  { documentBody: true, compactLines: true, includeTerminalAfter: false },
  { documentBody: true, compactLines: false, includeTerminalAfter: false },
  {},
  { cell: true },
  { page: true },
  { page: true, reserved: true },
];
// The page decides where a row stands and how far the next one is.
const placed = new Set(['y', 'height']);
// The plain flow gives a line in a cell the space right of its start.
const inCell = (width) => (line) => ({ ...line, width: Math.max(1, width - line.paragraphX) });

function same(one, two) {
  if (Object.is(one, two)) return true;
  if (typeof one === 'number' && typeof two === 'number') return Math.abs(one - two) < EPSILON;
  if (!one || !two || typeof one !== 'object' || typeof two !== 'object') return false;
  if (Array.isArray(one) !== Array.isArray(two)) return false;
  const keys = Object.keys(one);
  return (
    keys.length === Object.keys(two).length &&
    keys.every((key) => Object.hasOwn(two, key) && same(one[key], two[key]))
  );
}

// What typing changes in its paragraph. Anything else can move lines, tables or pages.
const typed = new Set(['text', 'characterRanges', 'sourceOffsets', 'tabSources', 'fieldLabels']);
// What an edit makes possible or counts, which no line depends on.
const status = /(?:Available|Version|Scope|Epoch|Revision)$/;
const fieldsOf = (one, two) => new Set([...Object.keys(one), ...Object.keys(two)]);

/**
 * The index of the one paragraph whose text differs between two contents, -1 when nothing a layout
 * uses differs, and null when more does. Parts that stay the same are the same objects, so this
 * looks at each only once.
 */
export function changedParagraph(before, after) {
  for (const field of fieldsOf(before, after)) {
    if (field === 'paragraphs' || Object.is(before[field], after[field])) continue;
    const plain = [before[field], after[field]].every((value) => typeof value !== 'object');
    if (!plain || !status.test(field)) return null;
  }
  if (before.paragraphs.length !== after.paragraphs.length) return null;
  let found = -1;
  for (const [index, paragraph] of after.paragraphs.entries()) {
    const previous = before.paragraphs[index];
    if (previous === paragraph || same(previous, paragraph)) continue;
    if (found >= 0) return null;
    for (const field of fieldsOf(previous, paragraph))
      if (!typed.has(field) && !Object.is(previous[field], paragraph[field])) return null;
    found = index;
  }
  return found;
}

/** Rows of one showing of the paragraph. A repeated table header shows it on every page. */
function showings(rows, paragraph) {
  const start = paragraph.textStartUnit ?? 0;
  const end = start + paragraph.text.length;
  const found = [];
  for (const [index, row] of rows.entries()) {
    if (
      row.kind !== 'text' ||
      row.section !== paragraph.section ||
      row.paragraph !== paragraph.paragraph
    )
      continue;
    // Such a row belongs to a cell of a new table, or carries another paragraph along.
    if (row.createdCell || (row.paragraphSource && row.paragraphSource !== paragraph)) return null;
    const last = found.at(-1);
    if (!last || rows[last.at(-1)].endUnit === end) {
      if (row.startUnit !== start) return null;
      found.push([index]);
    } else {
      if (rows[last.at(-1)].endUnit !== row.startUnit) return null;
      last.push(index);
    }
  }
  return found.length && rows[found.at(-1).at(-1)].endUnit === end ? found : null;
}

/**
 * The lines of a page that builds them one by one: those in columns, and those of a page that
 * leaves room for notes or objects, here where it has none. Only for a paragraph that keeps to one
 * zone of columns and one width.
 */
function pageLines(rows, paragraph, measure, reserved) {
  const [first] = rows;
  const column = first.referenceBoxes?.column;
  if (
    !(column?.width > 0) ||
    rows.some(
      (row) =>
        row.zoneOrdinal !== first.zoneOrdinal || row.referenceBoxes?.column?.width !== column.width,
    )
  )
    return [];
  const { text } = paragraph;
  const markerPlan = reserved ? null : paragraphMarkerPlan(paragraph, column.width, measure);
  const build = (startUnit) => {
    if (!reserved)
      return nextTextRow(paragraph, startUnit, column.width, measure, {
        endUnit: text.length,
        minimumTextHeight: 0,
        markerPlan,
      });
    const { kind, section, paragraph: ordinal } = first;
    const measured = measureReservedBodyRow(
      { kind, section, paragraph: ordinal, startUnit, paragraphSource: paragraph },
      { column, y: first.y, pageOrdinal: first.pageOrdinal },
      [],
      measure,
    );
    const fragments = measured.row?.positionedFragments;
    return fragments?.length === 1 ? fragments[0] : null;
  };
  const lines = [];
  for (let start = 0; ;) {
    const line = build(start);
    if (!line || (start < text.length && !(line.endUnit > start))) return [];
    lines.push(line);
    const again = start < text.length && isHardLineBreak(text.slice(-1));
    if (line.endUnit >= text.length && !again) return lines;
    start = line.endUnit;
  }
}

/** A table that is placed on the paper and a repeated header keep rows of their own. */
const shownElsewhere = (layout, paragraph) =>
  [
    ...(layout.repeatedTableHeaderRows ?? []),
    ...(layout.paperTableScenes ?? []).flatMap((scene) => scene.rows ?? []),
  ].some((row) => row.section === paragraph.section && row.paragraph === paragraph.paragraph);

/**
 * The rows of a page after a change of text in one paragraph, when nothing but the text of its lines
 * changes: as many lines as before, each as high as before. Null asks for a new layout.
 *
 * The lines are built again for the text as it is shown now. Only if those are the rows of the page
 * does the same calculation speak for the new text. Lines beside a picture or in columns, which
 * another calculation placed, fail that comparison.
 */
export function patchDraftRows(layout, before, after, measure, format) {
  const { rows } = layout;
  if (before.text.includes('\ufffc') || after.text.includes('\ufffc')) return null;
  if (shownElsewhere(layout, before)) return null;
  // Pages treat a paragraph without visible text differently.
  if (/\S/.test(before.text) !== /\S/.test(after.text)) return null;
  const found = showings(rows, before);
  if (!found) return null;
  const lines = (paragraph, width, options) => {
    const flow = layoutContent(
      { format, paragraphs: [paragraph], pictures: [], limited: false },
      width,
      measure,
      MAX_ROWS,
      options,
    );
    return flow.limited ? [] : flow.rows.filter((row) => row.kind === 'text');
  };
  const calculated = new Map();
  const replaced = new Map();
  for (const showing of found) {
    const first = rows[showing[0]];
    let made;
    for (const [kind, options] of calculations.entries()) {
      let width;
      if (options.page) width = first.width;
      else if (options.cell) width = first.width + (first.paragraphX ?? 0);
      else {
        const probe = lines({ ...before, text: '' }, PROBE_WIDTH, options)[0];
        if (!probe) return null;
        const inset = PROBE_WIDTH - probe.width;
        // Rounding must not make room for a letter that does not fit.
        width = Math.abs(inset) < EPSILON ? first.width : first.width + inset;
      }
      if (!(width > 0)) return null;
      const key = `${width}:${kind}`;
      if (!calculated.has(key))
        calculated.set(
          key,
          [before, after].map((paragraph) => {
            if (options.page)
              return pageLines(
                showing.map((at) => rows[at]),
                paragraph,
                measure,
                options.reserved,
              );
            const built = lines(paragraph, width, options);
            return options.cell ? built.map(inCell(width)) : built;
          }),
        );
      const [shown, drafted] = calculated.get(key);
      if (
        shown.length !== showing.length ||
        !shown.every((line, index) =>
          Object.keys(line).every(
            (name) => placed.has(name) || same(line[name], rows[showing[index]][name]),
          ),
        )
      )
        continue;
      if (
        drafted.length !== shown.length ||
        !drafted.every(
          (line, index) =>
            same(line.height, shown[index].height) &&
            same(line.textHeight, shown[index].textHeight),
        )
      )
        return null;
      const next = showing.map((at, index) => {
        const row = { ...rows[at], ...(rows[at].paragraphSource && { paragraphSource: after }) };
        // What the new text leaves alone keeps the exact value of the page.
        for (const name of fieldsOf(shown[index], drafted[index]))
          if (!placed.has(name) && !Object.is(shown[index][name], drafted[index][name])) {
            if (Object.hasOwn(drafted[index], name)) row[name] = drafted[index][name];
            else delete row[name];
          }
        return row;
      });
      // A short text looks the same in several calculations, and a longer one may not.
      if (made && !same(made, next)) return null;
      made ??= next;
    }
    if (!made) return null;
    for (const [index, at] of showing.entries()) replaced.set(at, made[index]);
  }
  return rows.map((row, index) => replaced.get(index) ?? row);
}
