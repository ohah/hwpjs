import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createPlaceholderPageLayout } from '../web/preview/object-placeholder-layout.mjs';
import { layoutHwp5PageContent } from '../web/preview/hwp5-page-layout.mjs';
import { createReaderRuntime } from '../web/preview/reader-runtime.mjs';

const wasmModule = await WebAssembly.compile(
  readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm'),
);
const measure = (text) => ({ width: text.length * 9, height: 40 / 3 });
const resources = { paragraph: 0, character: 0, style: 0 };

/** The page of a sample after a footnote went into the first cell of its first table. */
async function noted(format, name) {
  const runtime = createReaderRuntime({ wasmModule });
  const send = async (message) => {
    const reply = await runtime.request(message);
    if (reply.error) throw Error(reply.error);
    return reply;
  };
  const bytes = readFileSync(`legacy/rust/crates/hwp-core/tests/fixtures/${name}`);
  await send({ kind: 'load', format, bytes: new Uint8Array(bytes) });
  const { content } = await send({ kind: 'enable' });
  const table = content.tables[0];
  const row = content.paragraphs.find((p) => p.paragraph === table.cells[0].paragraphs[0]);
  let request = {
    reference: row.currentReference,
    start: 0,
    kind: 'footnote',
    body: '셀 각주',
    resources,
  };
  if (format === 'hwpx') {
    const selector = { section: 0, paragraph: row.paragraph + 1 };
    const { inlineObjectOwner } = await send({ kind: 'inline-object-owner', selector });
    const { schemaVersion: _, ...owner } = inlineObjectOwner;
    request = {
      target: { ...owner, unit: 0 },
      kind: 'foot',
      resources,
      format: {
        number_type: 'DIGIT',
        user_char: '',
        prefix_char: '',
        suffix_char: ')',
        superscript: false,
      },
      body: '셀 각주',
    };
  }
  const changed = (await send({ kind: 'insert-footnote', request })).content;
  const layout = format === 'hwp5' ? layoutHwp5PageContent : createPlaceholderPageLayout();
  return { table, page: layout(changed, measure, 20000, { wideTables: true }) };
}

for (const [name, format, inline] of [
  ['table.hwp', 'hwp5', false],
  ['table.hwpx', 'hwpx', false],
  ['table-caption.hwp', 'hwp5', false],
  ['table-caption.hwpx', 'hwpx', false],
])
  test(`${name} keeps its page when a cell gets a footnote`, async () => {
    const { table, page } = await noted(format, name);
    assert.equal(table.sourceGeometry.geometry.treat_as_character, inline);
    assert.equal(page.state, 'paginated', page.error);
    assert.equal(page.objectPlaceholders?.length ?? 0, 0);
    const note = page.rows.filter((row) => row.text?.includes('셀 각주'));
    assert.equal(note.length, 1);
    assert.equal(page.noteSeparators.length, 1);
    // The note stands at the foot of the page that holds the cell.
    const [separator] = page.noteSeparators;
    const cells = page.boxes.filter((box) => box.pageOrdinal === separator.pageOrdinal);
    assert.equal(note[0].pageOrdinal, separator.pageOrdinal);
    assert(note[0].y > separator.y);
    assert(cells.length > 0);
    assert(cells.every((box) => box.y + box.height <= separator.y));
  });
