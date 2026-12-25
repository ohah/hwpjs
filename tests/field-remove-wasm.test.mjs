import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { checkedFieldPlace } from '../js/field-remove.mjs';
import { createExperimentalHwp5Editor } from '../js/hwp5-editor.mjs';
import { createHwpxReader } from '../js/hwpx.mjs';
import { createHwpxEditor } from '../js/hwpx-editor.mjs';

const wasm = readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm');
const fixture = (name) =>
  readFileSync(new URL(`../legacy/rust/crates/hwp-core/tests/fixtures/${name}`, import.meta.url));
const letters = (text) => text.replace(/[^가-힣]/g, '');
const memo = { length: 2, author: '검토자', created: 1776170204841, offsetMinutes: 540 };

// The two formats differ in how a place is named. HWP5 counts each mark as eight units.
const formats = {
  async hwpx(name) {
    const editor = await createHwpxEditor(wasm);
    editor.open(fixture(`${name}.hwpx`));
    editor.enableHistoryDefault();
    const reader = await createHwpxReader(wasm);
    return {
      editor,
      start: 0,
      rows() {
        const { paragraphCount, events } = reader.readTextEvents(editor.save());
        const rows = Array.from({ length: paragraphCount }, () => '');
        for (const { kind, paragraph, value } of events)
          if (kind === 'content') rows[paragraph - 1] += value;
        return rows;
      },
      save: () => editor.save(),
      insert(options) {
        const { owner, ...place } = editor.inlineObjectOwner({ section: 0, paragraph: 1 });
        const expected_text = place.expected_text ?? place.text;
        return editor.insertControl({
          target: { section: 0, paragraph: 1, owner, unit: 0, expected_text },
          ...options,
        });
      },
      type: (paragraph, text) => editor.splice(0, paragraph + 1, 0, 0, text),
      remove: (kind, paragraph, at = 0) =>
        editor.removeField({ kind, section: 0, paragraph, start: at, end: at }),
    };
  },
  async hwp5(name) {
    const editor = await createExperimentalHwp5Editor(wasm, fixture(`${name}.hwp`));
    editor.enableHistoryDefault();
    const references = () => editor.currentReferences(0, { count: 1024 }).references;
    return {
      editor,
      start: 16,
      rows: () => references().map((reference) => editor.currentText(reference)),
      save: () => {
        const saved = editor.save({ allowStaleLayout: true });
        return saved.bytes ?? saved;
      },
      insert: (options) =>
        editor.insertControl({ reference: references()[0], start: 16, ...options }),
      type: (paragraph, text) =>
        editor.spliceCurrent({
          reference: references()[paragraph],
          startUnit: 0,
          endUnit: 0,
          text,
        }),
      remove: (kind, paragraph, at = 0) =>
        editor.removeField({
          kind,
          reference: references()[paragraph],
          start: kind === 'hyperlink' ? 24 + at : 0,
        }),
    };
  },
};

for (const [format, open] of Object.entries(formats)) {
  test(`${format}: a memo goes with its own text and leaves the rest`, async () => {
    const document = await open('hyperlink');
    assert.equal(document.editor.supportsFieldRemovalAbi(), true);
    const rows = document.rows().map(letters);
    // The memo is about the whole link, so it stands around another field.
    const { controlCaret, error } = document.insert({
      kind: 'memo',
      memo: { ...memo, length: 9 + (format === 'hwp5' ? 16 : 0) },
    });
    assert.ok(controlCaret, error);
    document.type(controlCaret.paragraph, '메모 글');
    const before = document.save();
    const result = document.remove('memo', controlCaret.paragraph);
    assert.equal(result.application, 'applied', result.error);
    assert.deepEqual(result.fieldPlace, { section: 0, paragraph: 0, unit: document.start });
    assert.deepEqual(document.rows().map(letters), rows);
    // The link inside is still one, and it goes on its own.
    assert.equal(document.remove('memo', 0).error, 'FieldNotFound');
    assert.equal(document.remove('hyperlink', 0, 2).application, 'applied');
    assert.deepEqual(document.rows().map(letters), rows);
    assert.equal(document.remove('hyperlink', 0, 2).error, 'FieldNotFound');
    document.editor.undo();
    document.editor.undo();
    assert.deepEqual(Buffer.from(document.save()), Buffer.from(before));
  });

  test(`${format}: a header goes with its text and the footer stays`, async () => {
    const document = await open('headerfooter');
    const { editor } = document;
    // The engine of HWPX counts paragraphs from one.
    const first = format === 'hwpx' ? 1 : 0;
    const areas = (host) =>
      editor
        .paragraphFlow(0)
        .filter((flow) => flow.host === host)
        .map((flow) => flow.paragraph - first);
    const before = document.save();
    const rows = document.rows();
    const [headers, footers] = ['header', 'footer'].map(areas);
    assert.ok(headers.length && footers.length);
    const [body] = areas('body');
    assert.equal(document.remove('page-area', body).error, 'FieldNotFound');
    // Text that is not saved yet stays.
    const typed = areas('body').at(-1);
    document.type(typed, '새 글');
    const result = document.remove('page-area', headers[0]);
    assert.equal(result.application, 'applied', result.error);
    assert.ok(areas('body').includes(result.fieldPlace.paragraph));
    assert.deepEqual(areas('header'), []);
    assert.equal(areas('footer').length, footers.length);
    const left = document.rows();
    assert.equal(left.length, rows.length - headers.length);
    assert.deepEqual(
      left.map(letters),
      rows
        .map((row, index) => (index === typed ? '새글' : '') + letters(row))
        .filter((_, index) => !headers.includes(index)),
    );
    assert.equal(document.remove('page-area', areas('footer')[0]).application, 'applied');
    assert.deepEqual(areas('footer'), []);
    for (let step = 0; step < 3; step++) editor.undo();
    assert.deepEqual(Buffer.from(document.save()), Buffer.from(before));
  });

  test(`${format}: a malformed request never reaches the engine`, async () => {
    const document = await open('hyperlink');
    assert.throws(() => document.remove('bookmark', 0), /InvalidFieldRemovalKind/);
    assert.throws(() => document.remove('hyperlink', 0, -30), /InvalidFieldRemovalInteger/);
    assert.throws(() => document.editor.removeField({ kind: 'memo' }), /InvalidInlineObject/);
  });
}

// The memos of a section hang below its last paragraph.
test('hwp5: the last paragraph splits and joins while the section holds a memo', async () => {
  const document = await formats.hwp5('charshape');
  const { editor } = document;
  const { controlCaret } = document.insert({ kind: 'memo', memo: { ...memo, length: 1 } });
  document.type(controlCaret.paragraph, '메모 글');
  const rows = document.rows();
  const last = editor.paragraphFlow(0).findLast((flow) => flow.host === 'body').paragraph;
  const text = letters(rows[last]);
  const before = document.save();
  for (const atUnit of [0, 1, rows[last].length - 1]) {
    editor.splitParagraph({ section: 0, paragraph: last, atUnit });
    document.type(last + 1, '새');
    const made = document.rows();
    assert.equal(made.length, rows.length + 1);
    assert.equal(made.at(-1), rows.at(-1));
    editor.mergeParagraph({ section: 0, paragraph: last });
    const joined = letters(document.rows()[last]);
    assert.equal(joined.replace('새', ''), text);
    const memos = editor.paragraphFlow(0).filter((flow) => flow.memo_index !== null);
    assert.deepEqual(
      memos.map((flow) => [flow.memo_anchor, flow.memo_writer.name]),
      [[0, '검토자']],
    );
    for (let step = 0; step < 3; step++) editor.undo();
    assert.deepEqual(Buffer.from(document.save()), Buffer.from(before));
  }
});

test('hwp5: text in a table cell takes a memo and gives it back', async () => {
  const { editor, rows, save, type } = await formats.hwp5('chart');
  const cell = editor
    .paragraphFlow(0)
    .find((flow) => flow.host === 'table_cell' && letters(rows()[flow.paragraph]).length > 1);
  const reference = () => editor.currentReferences(0, { count: 1024 }).references[cell.paragraph];
  const before = save();
  const { controlCaret, error } = editor.insertControl({
    reference: reference(),
    start: 0,
    kind: 'memo',
    memo,
  });
  assert.ok(controlCaret, error);
  type(controlCaret.paragraph, '칸 메모');
  const reopened = await createExperimentalHwp5Editor(wasm, save());
  const [flow] = reopened.paragraphFlow(0).filter((row) => row.memo_index !== null);
  assert.equal(flow.memo_anchor, cell.paragraph);
  assert.deepEqual(flow.memo_text.start, { paragraph: cell.paragraph, unit: 8 });
  editor.undo();
  editor.undo();
  assert.deepEqual(Buffer.from(save()), Buffer.from(before));
});

test('the place of a removed field is three plain numbers', () => {
  const place = { section: 0, paragraph: 3, unit: 7 };
  assert.deepEqual(checkedFieldPlace(place), place);
  for (const bad of [null, {}, { ...place, unit: -1 }, { ...place, unit: 1.5 }, { ...place, x: 1 }])
    assert.throws(() => checkedFieldPlace(bad));
});
