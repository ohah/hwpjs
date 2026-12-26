import { measureNoteBodies } from './note-body-measurement.mjs';
import { selectNoteSourceTables } from './note-source-table-owners.mjs';
import { contentNotePagePolicy } from './content-note-page-policy.mjs';
import { normalizedNotePagePolicy } from './normalized-note-page-policy.mjs';
import { noteSeparatorGeometry } from './note-separator-geometry.mjs';
import { pageReferenceBoxes } from './page-reference-boxes.mjs';
import { columnReferenceBoxes } from './column-reference-boxes.mjs';
import { notelessContent } from './noteless-content.mjs';
import { noteColumnBottom } from './note-slots.mjs';
import { noteTracks } from './note-tracks.mjs';
import { placeNotesOnTracks } from './note-track-placement.mjs';

const NOTES = ['footnote', 'endnote'];
// What a new document of Hancom Office says, for one that says nothing usable.
const USUAL = {
  beneathText: false,
  below: 567,
  above: 850,
  length: -1,
  type: 'SOLID',
  width: '0.12 mm',
  color: '#000000',
};
const KINDS = {
  footnote: { kind: 'footnote', placement: 'EACH_COLUMN', between: 283 },
  endnote: { kind: 'endnote', placement: 'END_OF_DOCUMENT', between: 0 },
};
const MAX_PASSES = 4;
const paginated = (layout) => layout.state === 'paginated';
const id = ({ section, paragraph }) => `${section}:${paragraph}`;

/**
 * Pages whose notes the exact layouts do not take, as with several columns or a mark in a table of
 * a table. The body is laid out by itself, and every note then stands at the foot of the column that
 * holds its mark. The lines above leave room for it where their layout can. A note that finds none
 * goes on at the foot of the next column, and what is left at the end gets pages of its own.
 */
export function layoutNotesApart(content, measure, maxRows, layoutBody) {
  const fail = (error) => ({ state: 'unavailable', error });
  const noteFlows = (content.paragraphFlows ?? []).filter((flow) => NOTES.includes(flow.host));
  if (!noteFlows.length || content.limited || content.noteShapesError)
    return fail('UnsupportedNotesApart');
  const noteParagraphs = new Set(noteFlows.map(id));
  const inNote = (item) => noteParagraphs.has(`${item.section}:${item.hostParagraph}`);
  const noteTables = (content.tables ?? []).filter(inNote);
  const paragraphs = new Map(content.paragraphs.map((row) => [id(row), row]));
  const tables = noteTables.length
    ? selectNoteSourceTables({ ...content, tables: noteTables }, { floatingNotes: true })
    : null;
  if (tables && tables.state !== 'selected') return tables;
  const own = new Set(noteParagraphs);
  for (const table of noteTables)
    for (const cell of table.cells)
      for (const paragraph of cell.paragraphs) own.add(`${table.section}:${paragraph}`);
  const settings = new Map(
    content.pageSettings.map((row) => [row.section_ordinal, row]).toReversed(),
  );
  const pageBox = (section) => {
    const placed = pageReferenceBoxes(settings.get(section) ?? content.pageSettings[0], {
      x: 20,
      y: 20,
    });
    return placed.state === 'placed' ? placed.boxes.page : null;
  };
  if (content.pageSettings.some((row) => !pageBox(row.section_ordinal)))
    return fail('InvalidNotesApartPage');

  const policies = new Map();
  for (const flow of noteFlows) {
    const key = `${flow.section}:${flow.host}`;
    if (policies.has(key)) continue;
    const usual = normalizedNotePagePolicy({
        ...USUAL,
        section: flow.section,
        ...KINDS[flow.host],
      }),
      read = contentNotePagePolicy(content, flow.section, flow.host),
      policy = read.state === 'selected' ? read : usual,
      { width } = pageBox(flow.section),
      drawn = noteSeparatorGeometry(policy, width);
    const separator = drawn.state === 'selected' ? drawn : noteSeparatorGeometry(usual, width);
    policies.set(key, { policy, separator });
  }
  const ruleOf = (note) => policies.get(`${note.section}:${note.kind}`);

  const flows = new Map(content.paragraphFlows.map((flow) => [id(flow), flow]));
  /** The paragraph of the body that holds a place in a cell or a shape. */
  const bodyParagraph = (section, paragraph) => {
    for (let depth = 0; depth < 32; depth++) {
      const row = paragraphs.get(`${section}:${paragraph}`);
      const table =
        row?.tableCell &&
        content.tables?.find(
          (item) => item.section === section && item.tableNode === row.tableCell.tableNode,
        );
      const shape =
        row?.drawingText &&
        content.drawings?.find(
          (item) => item.section === section && item.drawingNode === row.drawingText.drawingNode,
        );
      const host = (table ?? shape)?.hostParagraph;
      if (!Number.isSafeInteger(host) || host === paragraph) return paragraph;
      paragraph = host;
    }
    return paragraph;
  };
  /** Before the pages are known, the width of the first column at the mark. */
  const declaredWidth = (note) => {
    const page = pageBox(note.section),
      flow = flows.get(`${note.section}:${bodyParagraph(note.section, note.hostParagraph)}`),
      placed = flow?.column_declaration && columnReferenceBoxes(page, flow.column_declaration);
    return placed?.state === 'placed' ? placed.boxes[0].width : page.width;
  };
  const widths = new Map();
  const noteKey = (note) => `${note.section}:${note.noteNode}`;
  const measureNotes = () =>
    measureNoteBodies(
      { ...content, createdTables: (content.createdTables ?? []).filter(inNote) },
      pageBox(content.pageSettings[0].section_ordinal).width,
      measure,
      maxRows,
      tables,
      { anyReference: true },
      { widthOf: (note) => widths.get(noteKey(note)) ?? declaredWidth(note) },
    );

  let measured = measureNotes(),
    body = null,
    reserves = true;
  if (measured.state !== 'measured') return measured;
  const source = notelessContent(content, measured.notes, own);
  const budget = maxRows - measured.rowCount;
  if (budget < 1) return fail('NotePageLayoutLimit');
  const known = new Map();
  for (let pass = 0; pass < MAX_PASSES; pass++) {
    const items = measured.notes
      .filter((note) => note.kind === 'footnote')
      .map((note) => {
        const top = bodyParagraph(note.section, note.hostParagraph);
        return {
          note,
          top,
          unit: top === note.hostParagraph ? note.anchorUnit : null,
          known: top === note.hostParagraph ? undefined : known.get(noteKey(note)),
        };
      });
    const spacesOf = (note) => {
      const { policy, separator } = ruleOf(note);
      return {
        overhead: policy.aboveLine + separator.height + policy.belowLine,
        between: policy.betweenNotes,
      };
    };
    const next = layoutBody(
      source,
      measure,
      budget,
      reserves && items.length ? { columnBottom: noteColumnBottom(items, spacesOf) } : {},
    );
    if (!paginated(next)) {
      if (!reserves || !items.length || next.error?.startsWith('Pending')) return next;
      // This layout keeps no room. The notes take what the lines leave.
      reserves = false;
      continue;
    }
    body = next;
    const tracks = noteTracks(body);
    let changed = false;
    for (const note of measured.notes) {
      const track = tracks.of(note),
        key = noteKey(note);
      if (!track) continue;
      const width = note.kind === 'endnote' ? tracks.last(note.section).width : track.width;
      if (Math.abs(note.width - width) > 1e-6) changed = true;
      widths.set(key, width);
      if (known.get(key) !== track.key) {
        if (bodyParagraph(note.section, note.hostParagraph) !== note.hostParagraph) changed = true;
        known.set(key, track.key);
      }
    }
    if (!changed) break;
    const again = measureNotes();
    if (again.state !== 'measured') return again;
    measured = again;
    // Without room to keep, only the width of the notes changes, and not the lines.
    if (!reserves) break;
  }
  if (!body) return fail('NotesApartBodyUnavailable');
  const pages = placeNotesOnTracks(body, measured.notes, ruleOf, maxRows);
  // The notes hold their new tables already, and the body answers for its own.
  const inPages = body.createdTablesPaginated || !source.createdTables?.length;
  return content.createdTables?.length && inPages
    ? { ...pages, createdTablesPaginated: true }
    : pages;
}
