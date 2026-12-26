// 다른 HWPX 문서를 커서 위치에 넣고 자원, 개체, 각주 번호와 되돌리기를 확인합니다.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { inflateRawSync } from 'node:zlib';
import { createHwpxEditor } from '../js/hwpx-editor.mjs';
import { createNewDocumentBytes } from '../js/new-document.mjs';
import { layoutPageContent } from '../web/preview/page-content-layout.mjs';
import { createReaderRuntime } from '../web/preview/reader-runtime.mjs';

const wasm = readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm');
const wasmModule = await WebAssembly.compile(wasm);
const fixture = (name) =>
  readFileSync(new URL(`../legacy/rust/crates/hwp-core/tests/fixtures/${name}`, import.meta.url));
const measure = (text) => ({ width: text.length * 9, height: 40 / 3 });

async function display(bytes) {
  const runtime = createReaderRuntime({ wasmModule });
  const { content, error: failed } = await runtime.request({ kind: 'load', format: 'hwpx', bytes });
  assert.ok(content, failed);
  const { pages, error } = layoutPageContent(content, measure, 20000, { wideTables: true });
  const words = content.paragraphs
    .map(({ text }) => text.replaceAll('\ufffc', ''))
    .filter((text) => /[가-힣]/.test(text));
  return { content, words, pages: pages?.length ?? error };
}
function part(zip, name) {
  let at = zip.readUInt32LE(zip.lastIndexOf('PK\x05\x06', undefined, 'latin1') + 16);
  for (;;) {
    const [size, extra, comment] = [28, 30, 32].map((field) => zip.readUInt16LE(at + field));
    if (zip.toString('utf8', at + 46, at + 46 + size) === name) break;
    at += 46 + size + extra + comment;
  }
  const local = zip.readUInt32LE(at + 42);
  const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
  const bytes = zip.subarray(start, start + zip.readUInt32LE(at + 20));
  return (zip.readUInt16LE(at + 10) ? inflateRawSync(bytes) : bytes).toString('utf8');
}
async function insert(target, donor, find, unit = 0) {
  const editor = await createHwpxEditor(wasm);
  editor.open(typeof target === 'string' ? fixture(target) : target);
  editor.enableHistoryDefault();
  const save = () => Buffer.from(editor.save());
  const before = save();
  const own = await display(before);
  const row = own.content.paragraphs.find(find);
  const { binding } = editor.documentInsertionCapabilities();
  const outcome = editor.insertDocument({
    binding,
    section: row.section,
    paragraph: row.paragraph + 1,
    unit: unit === 'end' ? row.text.length : unit,
    bytes: new Uint8Array(fixture(donor)),
  });
  assert.equal(outcome.application, 'applied', outcome.error);
  const both = await display(save());
  return { editor, save, before, own, both, row, outcome };
}

const rowOf = (text) => (row) => row.text === text;
for (const [target, donor, find, unit] of [
  ['footnote-endnote.hwpx', 'noori.hwpx', (row) => row.paragraph === 0, 0],
  ['charshape.hwpx', 'table-bug.hwpx', (row) => row.paragraph === 1, 1],
  ['noori.hwpx', 'shapepict-scaled.hwpx', (row) => row.paragraph === 0, 0],
  ['textbox.hwpx', 'chart.hwpx', (row) => row.paragraph === 0, 0],
  ['headerfooter.hwpx', 'textbox.hwpx', (row) => row.text === '첫 페이지', 'end'],
])
  test(`${donor} goes into ${target} with its tables and pictures`, async () => {
    const { editor, save, before, own, both, outcome } = await insert(target, donor, find, unit);
    const theirs = await display(fixture(donor));
    assert.equal(typeof both.pages, 'number', String(both.pages));
    for (const kind of ['tables', 'pictures', 'drawings', 'charts', 'equations'])
      assert.equal(
        both.content[kind]?.length ?? 0,
        (own.content[kind]?.length ?? 0) + (theirs.content[kind]?.length ?? 0),
        kind,
      );
    for (const text of [...own.words, ...theirs.words]) {
      if (unit === 1 && !both.words.includes(text)) continue;
      assert.ok(both.words.includes(text), text);
    }
    assert.ok(both.content.paragraphs[outcome.documentCaret.paragraph]);
    editor.undo();
    assert.deepEqual(save(), before);
  });

for (const [place, target, donor, find, unit] of [
  [
    'a cell',
    'table-bug.hwpx',
    'footnote-endnote.hwpx',
    (row) => row.tableCell && row.text === '',
    0,
  ],
  ['the middle of a cell', 'table-bug.hwpx', 'lists.hwpx', rowOf('차기'), 1],
  ['a text box', 'textbox.hwpx', 'table.hwpx', rowOf('글상자'), 1],
  ['a header', 'headerfooter.hwpx', 'lists.hwpx', (row) => row.text.startsWith('Header'), 0],
  // Tables with captions, and tables and pictures that floated on their own page.
  ['a text box', 'textbox.hwpx', 'table-caption.hwpx', rowOf('글상자'), 0],
  ['a text box', 'textbox.hwpx', 'sample-5017-pics.hwpx', rowOf('글상자'), 0],
  ['a header', 'headerfooter.hwpx', 'table2.hwpx', (row) => row.text.startsWith('Header'), 0],
  ['a cell', 'table-bug.hwpx', 'table-position.hwpx', (row) => row.tableCell && row.text === '', 0],
])
  test(`${donor} goes into ${place}`, async () => {
    const { editor, save, before, both, row, outcome } = await insert(target, donor, find, unit);
    const theirs = await display(fixture(donor));
    assert.equal(typeof both.pages, 'number', String(both.pages));
    for (const text of theirs.words) assert.ok(both.words.includes(text), text);
    const behind = both.content.paragraphs[outcome.documentCaret.paragraph];
    assert.equal(behind.text, row.text.slice(unit));
    editor.undo();
    assert.deepEqual(save(), before);
  });

test('what floated on a page stands in the line of a text box, and still floats in a cell', async () => {
  const floats = (content) =>
    content.pictures.filter((picture) => picture.geometry.treatAsCharacter === false).length;
  const { content } = await display(fixture('sample-5017-pics.hwpx'));
  assert.ok(floats(content));
  const box = await insert('textbox.hwpx', 'sample-5017-pics.hwpx', rowOf('글상자'));
  assert.equal(floats(box.both.content), 0);
  const empty = (row) => row.tableCell && row.text === '';
  const cell = await insert('table-bug.hwpx', 'sample-5017-pics.hwpx', empty);
  assert.equal(floats(cell.both.content), floats(content));
});

test('notes count on through both documents', async () => {
  const { save } = await insert(
    'footnote-endnote.hwpx',
    'footnote-endnote.hwpx',
    rowOf('미주참조\ufffc\ufffc'),
  );
  const xml = part(save(), 'Contents/section0.xml');
  for (const kind of ['FOOTNOTE', 'ENDNOTE'])
    assert.deepEqual(
      [...xml.matchAll(new RegExp(`<hp:autoNum num="(\\d+)" numType="${kind}"`, 'g'))].map(
        ([, number]) => number,
      ),
      ['1', '2', '3', '4'],
    );
});

test('colors keep their red and blue between documents that write them in another order', async () => {
  const colors = (content) => {
    const known = new Map(content.characterTextColors.map(({ id, color }) => [id, color]));
    return new Map(
      content.paragraphs
        .filter(({ text }) => /[가-힣]/.test(text))
        .map(({ text, characterRanges }) => [
          text,
          characterRanges.map(({ charShapeId }) => known.get(charShapeId)).filter(Boolean),
        ]),
    );
  };
  const donor = 'hyperlink.hwpx';
  const theirs = colors((await display(fixture(donor))).content);
  const uneven = [...theirs.values()].flat().filter((color) => color >> 16 !== (color & 255));
  assert.ok(uneven.length, 'a color that shows the order');
  const target = await createNewDocumentBytes(wasmModule, 'hwpx');
  const { both } = await insert(Buffer.from(target), donor, () => true);
  const found = colors(both.content);
  for (const [text, expected] of theirs) assert.deepEqual(found.get(text), expected, text);
});
