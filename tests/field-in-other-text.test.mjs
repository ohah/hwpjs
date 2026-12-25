import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createExperimentalHwp5Editor } from '../js/hwp5-editor.mjs';
import { createHwpxEditor } from '../js/hwpx-editor.mjs';
import { selectMemoPane } from '../web/preview/memo-pane-content.mjs';
import { createReaderRuntime } from '../web/preview/reader-runtime.mjs';
import { sourceTextChange } from '../web/preview/text-offsets.mjs';

const wasm = readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm');
const wasmModule = await WebAssembly.compile(wasm);
const fixture = (name) =>
  new Uint8Array(
    readFileSync(new URL(`../legacy/rust/crates/hwp-core/tests/fixtures/${name}`, import.meta.url)),
  );
const load = async (format, bytes) =>
  (await createReaderRuntime({ wasmModule }).request({ kind: 'load', format, bytes })).content;

// Each of the two leaves the text of the document open for the other.
for (const kinds of [
  ['memo', 'click-field'],
  ['click-field', 'memo'],
])
  test(`hwp5: the text stays open after ${kinds.join(' and ')}`, async () => {
    let bytes = fixture('headerfooter.hwp');
    for (const kind of kinds) {
      const { paragraphs } = await load('hwp5', bytes);
      const row = paragraphs.find((p) =>
        p.selectionOwner?.includes(kind === 'memo' ? 'footer' : 'header'),
      );
      const options =
        kind === 'memo'
          ? { kind, memo: { length: 2 } }
          : { kind, clickField: { guide: '이름', length: 0 } };
      bytes = (await insert('hwp5', bytes, row, options)).save();
    }
    const { paragraphs } = await load('hwp5', bytes);
    assert.ok(paragraphs.every((p) => p.editable));
    const editor = await createExperimentalHwp5Editor(wasm, bytes);
    editor.enableHistoryDefault();
    // It throws when the text is locked.
    for (const index of paragraphs.keys()) {
      const reference = editor.currentReferences(0, { count: 1024 }).references[index];
      const unit = index === 0 ? 16 : 0;
      editor.spliceCurrent({ reference, startUnit: unit, endUnit: unit, text: '가' });
    }
    const typed = new Uint8Array(editor.save({ allowStaleLayout: true }).bytes);
    assert.ok(
      (await load('hwp5', typed)).paragraphs.filter((p) => p.text.includes('가')).length > 1,
    );
  });

/** The first two letters behind the number of a note. */
const place = (row) => row.text.search(/[가-힣A-Za-z]{2}/);

async function insert(format, bytes, row, options) {
  const hwpx = format === 'hwpx';
  const unit = place(row);
  const editor = hwpx
    ? await createHwpxEditor(wasm)
    : await createExperimentalHwp5Editor(wasm, bytes);
  if (hwpx) editor.open(bytes);
  editor.enableHistoryDefault();
  const save = () => {
    const saved = hwpx ? editor.save() : editor.save({ allowStaleLayout: true });
    return new Uint8Array(saved.bytes ?? saved);
  };
  let result;
  if (hwpx) {
    const { schemaVersion: _, ...owner } = editor.inlineObjectOwner({
      section: 0,
      paragraph: row.paragraph + 1,
    });
    // The page shows the number of a note as a label, not as a letter.
    const labels = row.automaticNumberPrefixes?.length ?? 0;
    result = editor.insertControl({ target: { ...owner, unit: unit + labels }, ...options });
  } else {
    const { references } = editor.currentReferences(0, { count: 1024 });
    const { startUnit: start } = sourceTextChange(
      { startUnit: unit, endUnit: unit },
      row.sourceOffsets,
    );
    result = editor.insertControl({ reference: references[row.paragraph], start, ...options });
  }
  assert.equal(result.application, 'applied', result.error);
  return { result, save, undo: () => editor.undo() };
}

for (const [format, suffix] of [
  ['hwpx', 'hwpx'],
  ['hwp5', 'hwp'],
])
  for (const [name, owner] of [
    ['headerfooter', ':header:'],
    ['headerfooter', ':footer:'],
    ['footnote-endnote', ':footnote:'],
    ['footnote-endnote', ':endnote:'],
    ['textbox', 'drawingText'],
  ])
    test(`${format}: the text of ${name} ${owner} takes memos and click fields`, async () => {
      const bytes = fixture(`${name}.${suffix}`);
      const before = await load(format, bytes);
      const row = before.paragraphs.find(
        (p) => place(p) >= 0 && (p.drawingText ? 'drawingText' : p.selectionOwner)?.includes(owner),
      );
      const memo = { kind: 'memo', memo: { length: 2, author: '사용자' } };
      const noted = await insert(format, bytes, row, memo);
      const content = await load(format, noted.save());
      const pane = selectMemoPane(content);
      assert.deepEqual([pane.state, pane.groups.length], ['selected', 1], pane.error);
      const [group] = pane.groups;
      assert.equal(group.anchorParagraph, row.paragraph);
      const { start, end } = group.text;
      const about = content.paragraphs[start.paragraph].text.slice(start.unit, end.unit);
      assert.equal(about, row.text.slice(place(row), place(row) + 2));
      const { paragraph } = noted.result.controlCaret;
      assert.deepEqual(
        group.paragraphs.map((p) => p.paragraph),
        [paragraph],
      );
      assert.equal(content.paragraphs.length, before.paragraphs.length + 1);
      // The text around the memo and what stands beside it stay open.
      const open = (rows) => rows.filter((p) => p.editable).length;
      assert.equal(open(content.paragraphs), open(before.paragraphs) + 1);
      noted.undo();
      assert.deepEqual(noted.save(), bytes);

      const click = { kind: 'click-field', clickField: { guide: '이름', length: 0 } };
      const asked = await insert(format, bytes, row, click);
      const after = (await load(format, asked.save())).paragraphs[row.paragraph];
      const plain = (text) => text.replace(/[«»\ufffc]/g, '');
      assert.equal(
        plain(after.text),
        plain(`${row.text.slice(0, place(row))}이름${row.text.slice(place(row))}`),
      );
      assert.equal(after.editable, true);
      // It keeps its look, also behind the number of a note.
      assert.equal(after.characterRanges.at(-1).end, after.text.length);
    });
