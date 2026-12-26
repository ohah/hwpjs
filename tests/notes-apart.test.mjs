import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createPlaceholderPageLayout } from '../web/preview/object-placeholder-layout.mjs';
import { layoutHwp5PageContent } from '../web/preview/hwp5-page-layout.mjs';
import { createReaderRuntime } from '../web/preview/reader-runtime.mjs';
import { noteColumnBottom } from '../web/preview/note-slots.mjs';

const wasmModule = await WebAssembly.compile(
  readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm'),
);
const measure = (text) => ({ width: text.length * 9, height: 40 / 3 });
const resources = { paragraph: 0, character: 0, style: 0 };

/** The pages of a sample after a note went into the paragraph that `pick` gives. */
async function noted(name, kind, pick) {
  const format = name.endsWith('x') ? 'hwpx' : 'hwp5';
  const runtime = createReaderRuntime({ wasmModule });
  const send = async (message) => {
    const reply = await runtime.request(message);
    if (reply.error) throw Error(reply.error);
    return reply;
  };
  const bytes = readFileSync(`legacy/rust/crates/hwp-core/tests/fixtures/${name}`);
  const loaded = await send({ kind: 'load', format, bytes: new Uint8Array(bytes) });
  const content = (await send({ kind: 'enable' })).content ?? loaded.content;
  const row = pick(content),
    start = row.text.length;
  let request = { reference: row.currentReference, start, kind, body: '주석 글', resources };
  if (format === 'hwpx') {
    const selector = { section: 0, paragraph: row.paragraph + 1 };
    const { inlineObjectOwner } = await send({ kind: 'inline-object-owner', selector });
    const { schemaVersion: _, ...owner } = inlineObjectOwner;
    request = {
      target: { ...owner, unit: start },
      kind: kind === 'footnote' ? 'foot' : 'end',
      resources,
      format: {
        number_type: 'DIGIT',
        user_char: '',
        prefix_char: '',
        suffix_char: ')',
        superscript: false,
      },
      body: '주석 글',
    };
  }
  const changed = (await send({ kind: `insert-${kind}`, request })).content;
  const layout = format === 'hwp5' ? layoutHwp5PageContent : createPlaceholderPageLayout();
  const page = layout(changed, measure, 20000, { wideTables: true });
  assert.equal(page.state, 'paginated', page.error);
  return { row, page, note: page.rows.filter((item) => item.text?.includes('주석 글')) };
}
const inColumns = ({ paragraphs }) =>
  paragraphs.find(({ paragraph, tableCell }) => paragraph === 1 && !tableCell);
const inNestedCell = ({ tables, paragraphs }) => {
  const at = (id) => paragraphs.find(({ paragraph }) => paragraph === id);
  const table = tables.find((item) => at(item.hostParagraph)?.tableCell);
  return table.cells
    .flatMap((cell) => cell.paragraphs.map(at))
    .find((row) => row && !row.text.includes('\ufffc'));
};

for (const name of ['multicolumns.hwp', 'multicolumns.hwpx'])
  for (const kind of ['footnote', 'endnote'])
    test(`${name}: a ${kind} stands in a column of its page`, async () => {
      const { row, page, note } = await noted(name, kind, inColumns);
      assert.equal(note.length, 1);
      const { column } = note[0].referenceBoxes,
        { page: area, columns } = page.pages[note[0].pageOrdinal];
      assert(columns.length > 1);
      assert(column.width < area.width / 2);
      const above = page.rows.filter(
        (item) =>
          item !== note[0] &&
          item.pageOrdinal === note[0].pageOrdinal &&
          item.referenceBoxes?.column.x === column.x,
      );
      assert(above.every((item) => item.y < note[0].y));
      if (kind === 'endnote') return assert.equal(note[0].pageOrdinal, page.pages.length - 1);
      // The mark is in the column above, and the note ends where the page does.
      assert(above.some((item) => item.paragraph === row.paragraph));
      assert(Math.abs(note[0].y + note[0].height - area.y - area.height) < 1);
    });

for (const name of ['table-bug.hwp', 'table-bug.hwpx'])
  test(`${name}: a cell of a table in a table takes a footnote`, async () => {
    const { row, page, note } = await noted(name, 'footnote', inNestedCell);
    const mark = page.rows.find((item) => item.paragraph === row.paragraph);
    assert.equal(note.length, 1);
    assert.equal(note[0].pageOrdinal, mark.pageOrdinal);
    assert(note[0].y > mark.y);
  });

test('a line leaves room for the notes of the lines above it, and not for its own', () => {
  const note = { section: 0, height: 30, rows: [{ kind: 'text', y: 0, height: 30 }] };
  const bottom = noteColumnBottom([{ note, top: 4, unit: 2 }], () => ({
    overhead: 10,
    between: 5,
  }));
  const column = { x: 0, y: 100, width: 50, height: 200 };
  const line = (paragraph, y) => ({
    kind: 'text',
    section: 0,
    paragraph,
    startUnit: 0,
    endUnit: 9,
    y,
    height: 20,
    pageOrdinal: 0,
    columnOrdinal: 0,
    referenceBoxes: { column },
  });
  const rows = [];
  const at = (paragraph, over = {}) =>
    bottom(line(paragraph, 0), {
      column,
      pageOrdinal: 0,
      columnOrdinal: 0,
      columnCount: 2,
      placedRows: rows,
      ...over,
    });
  assert.equal(at(4), 300);
  rows.push(line(4, 100));
  assert.equal(at(5), 260);
  // The column beside it is free, unless the note did not fit below its line.
  const beside = { column: { ...column, x: 60 }, columnOrdinal: 1 };
  assert.equal(at(5, beside), 300);
  rows.push(line(5, 270));
  assert.equal(at(6, beside), 260);
});
