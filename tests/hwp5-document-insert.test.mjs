import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createExperimentalHwp5Editor } from '../js/hwp5-editor.mjs';
import { layoutHwp5PageContent } from '../web/preview/hwp5-page-layout.mjs';
import { createReaderRuntime } from '../web/preview/reader-runtime.mjs';

const wasm = readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm');
const wasmModule = await WebAssembly.compile(wasm);
const fixture = (name) =>
  readFileSync(new URL(`../legacy/rust/crates/hwp-core/tests/fixtures/${name}`, import.meta.url));
const measure = (text) => ({ width: text.length * 9, height: 40 / 3 });

async function display(bytes) {
  const runtime = createReaderRuntime({ wasmModule });
  const { content } = await runtime.request({ kind: 'load', format: 'hwp5', bytes });
  const { pages, error } = layoutHwp5PageContent(content, measure, 20000, { wideTables: true });
  // Settings of the page and the columns stay behind, and objects show as marks.
  const words = content.paragraphs
    .map(({ text }) => text.replaceAll('\ufffc', ''))
    .filter((text) => /[가-힣]/.test(text));
  return { content, words, pages: pages?.length ?? error };
}

for (const [target, donor, unit] of [
  // Versions 5.0.3.0 in 5.1.0.1, 5.1.0.1 in 5.0.1.7, and the other way around.
  ['footnote-endnote.hwp', 'noori.hwp', 16],
  ['charshape.hwp', 'table-bug.hwp', 17],
  ['noori.hwp', 'sample-5017-pics.hwp', 16],
  ['textbox.hwp', 'table.hwp', 16],
])
  test(`${donor} goes into ${target} with its tables and pictures`, async () => {
    const editor = await createExperimentalHwp5Editor(wasm, fixture(target));
    editor.enableHistoryDefault();
    assert.equal(editor.supportsDocumentInsertionAbi(), true);
    const save = () => {
      const saved = editor.save({ allowStaleLayout: true });
      return saved.bytes ?? saved;
    };
    const before = Buffer.from(save());
    const [reference] = editor.currentReferences(0, { count: 1 }).references;
    const outcome = editor.insertDocument({
      reference,
      start: unit,
      bytes: new Uint8Array(fixture(donor)),
    });
    assert.equal(outcome.application, 'applied', outcome.error);
    const [own, theirs, both] = await Promise.all([before, fixture(donor), save()].map(display));
    assert.equal(typeof both.pages, 'number', String(both.pages));
    for (const kind of ['tables', 'pictures', 'drawings'])
      assert.equal(
        both.content[kind]?.length ?? 0,
        (own.content[kind]?.length ?? 0) + (theirs.content[kind]?.length ?? 0),
        kind,
      );
    for (const text of [...own.words.slice(1), ...theirs.words])
      assert.ok(both.words.includes(text), text);
    // The caret goes to the text that stood behind it.
    assert.ok(both.content.paragraphs[outcome.documentCaret.paragraph]);
    editor.undo();
    assert.deepEqual(Buffer.from(save()), before);
  });

for (const [place, target, donor, find, unit] of [
  ['a cell', 'table-bug.hwp', 'footnote-endnote.hwp', (row) => row.tableCell && row.text === '', 0],
  ['the middle of a cell', 'table-bug.hwp', 'lists.hwp', (row) => row.text === '차기', 1],
  ['a text box', 'textbox.hwp', 'table.hwp', (row) => row.text === '글상자', 1],
  ['a header', 'headerfooter.hwp', 'lists.hwp', (row) => row.text.startsWith('Header'), 0],
  // Tables with captions, and tables and pictures that floated on their own page.
  ['a text box', 'textbox.hwp', 'table-caption.hwp', (row) => row.text === '글상자', 0],
  ['a text box', 'textbox.hwp', 'sample-5017-pics.hwp', (row) => row.text === '글상자', 0],
  ['a header', 'headerfooter.hwp', 'table2.hwp', (row) => row.text.startsWith('Header'), 0],
  ['a cell', 'table-bug.hwp', 'table-position.hwp', (row) => row.tableCell && row.text === '', 0],
])
  test(`${donor} goes into ${place}`, async () => {
    const editor = await createExperimentalHwp5Editor(wasm, fixture(target));
    editor.enableHistoryDefault();
    const save = () => Buffer.from(editor.save({ allowStaleLayout: true }).bytes);
    const before = save();
    const own = await display(before);
    const row = own.content.paragraphs.find(find);
    const { references } = editor.currentReferences(0, { first: row.paragraph, count: 1 });
    const bytes = new Uint8Array(fixture(donor));
    const outcome = editor.insertDocument({ reference: references[0], start: unit, bytes });
    assert.equal(outcome.application, 'applied', outcome.error);
    const [theirs, both] = await Promise.all([bytes, save()].map(display));
    assert.equal(typeof both.pages, 'number', String(both.pages));
    for (const text of theirs.words) assert.ok(both.words.includes(text), text);
    const behind = both.content.paragraphs[outcome.documentCaret.paragraph];
    assert.equal(behind.text, row.text.slice(unit));
    // What came in stands in the list of the caret, before the rest of its paragraph.
    const list = (item) => item.selectionOwner?.replace(/\d+/g, '#');
    const first = both.content.paragraphs[row.paragraph + (unit ? 1 : 0)];
    assert.deepEqual([list(first), list(behind)], [list(row), list(row)]);
    editor.undo();
    assert.deepEqual(save(), before);
  });
test('a document with notes stays out of a text box', async () => {
  const editor = await createExperimentalHwp5Editor(wasm, fixture('textbox.hwp'));
  editor.enableHistoryDefault();
  const { content } = await display(fixture('textbox.hwp'));
  const { paragraph } = content.paragraphs.find((row) => row.text === '글상자');
  const [reference] = editor.currentReferences(0, { first: paragraph, count: 1 }).references;
  const bytes = new Uint8Array(fixture('footnote-endnote.hwp'));
  const outcome = editor.insertDocument({ reference, start: 0, bytes });
  assert.deepEqual([outcome.application, outcome.error], ['unapplied', 'UnsupportedInsertNote']);
});
