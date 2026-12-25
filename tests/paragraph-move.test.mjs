import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createExperimentalHwp5Editor } from '../js/hwp5-editor.mjs';
import { createHwpxEditor } from '../js/hwpx-editor.mjs';
import { createReaderRuntime } from '../web/preview/reader-runtime.mjs';

const wasm = readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm');
const wasmModule = await WebAssembly.compile(wasm);
const formats = {
  async hwpx(source) {
    const editor = await createHwpxEditor(wasm);
    editor.open(source);
    editor.enableHistoryDefault();
    const at = (paragraph) => ({ section: 0, paragraph });
    return { editor, at, save: () => editor.save() };
  },
  async hwp5(source) {
    const editor = await createExperimentalHwp5Editor(wasm, source);
    editor.enableHistoryDefault();
    const at = (paragraph) => ({
      reference: editor.currentReferences(0, { count: 1024 }).references[paragraph],
    });
    const save = () => {
      const saved = editor.save({ allowStaleLayout: true });
      return saved.bytes ?? saved;
    };
    return { editor, at, save };
  },
};
async function open(format, name) {
  const file = `${name}.${format === 'hwp5' ? 'hwp' : 'hwpx'}`;
  const source = readFileSync(
    new URL(`../legacy/rust/crates/hwp-core/tests/fixtures/${file}`, import.meta.url),
  );
  const { editor, at, save } = await formats[format](source);
  const rows = async () => {
    const reader = createReaderRuntime({ wasmModule });
    const load = { kind: 'load', format, bytes: new Uint8Array(save()) };
    return (await reader.request(load)).content.paragraphs;
  };
  const move = (paragraph, direction, count = 1) =>
    editor.moveParagraphs({ direction, count, ...at(paragraph) });
  return { editor, source, save, rows, move };
}
const body = (rows) => rows.filter((row) => !row.tableCell && !row.drawingText);
const texts = (rows) => rows.map((row) => row.text);

for (const format of Object.keys(formats)) {
  test(`${format}: body paragraphs and tables trade places and undo is exact`, async () => {
    const { editor, source, save, rows, move } = await open(format, 'noori');
    const before = await rows();
    const lines = body(before);
    const at = lines.findIndex((row) => row.text.startsWith('□'));
    const { paragraph } = lines[at];
    const down = move(paragraph, 'down');
    assert.deepEqual([down.application, down.movedParagraph], ['applied', paragraph + 1]);
    const swapped = texts(lines);
    swapped.splice(at, 2, swapped[at + 1], swapped[at]);
    assert.deepEqual(texts(body(await rows())), swapped);
    const up = move(paragraph + 1, 'up');
    assert.deepEqual([up.application, up.movedParagraph], ['applied', paragraph]);
    assert.deepEqual(texts(await rows()), texts(before));

    // The table above goes past the paragraph with all of its cells.
    const table = lines.findLastIndex((row, i) => i > 0 && i < at && row.text.includes('\ufffc'));
    const last = lines[table + 1].paragraph;
    const passed = move(last, 'up');
    assert.deepEqual(
      [passed.application, passed.movedParagraph],
      ['applied', lines[table].paragraph],
    );
    const after = await rows();
    assert.equal(after[lines[table].paragraph].text, lines[table + 1].text);
    assert.equal(after.length, before.length);

    editor.undo();

    // Two paragraphs go together.
    const two = move(paragraph, 'down', 2);
    assert.equal(two.application, 'applied', two.error);
    const three = texts(lines);
    three.splice(at, 3, three[at + 2], three[at], three[at + 1]);
    assert.deepEqual(texts(body(await rows())), three);
    for (let i = 0; i < 3; i++) editor.undo();
    assert.deepEqual(Buffer.from(save()), Buffer.from(source));
  });

  test(`${format}: paragraphs keep to their own cell and to the section`, async () => {
    const { editor, source, save, rows, move } = await open(format, 'noori');
    const all = await rows();
    const listOf = (row) => row?.tableCell?.listNode;
    const cell = all.findIndex(
      (row, i) => row.tableCell && row.text && listOf(all[i + 1]) === listOf(row),
    );
    const end = all.findLastIndex((row) => listOf(row) === listOf(all[cell]));
    const expected = texts(all);
    expected.splice(end - 1, 2, expected[end], expected[end - 1]);
    assert.equal(move(all[end].paragraph, 'up').application, 'applied');
    assert.deepEqual(texts(await rows()), expected);
    assert.equal(move(all[end].paragraph, 'down').error, 'NoParagraphBeside');
    editor.undo();
    const alone = all.find((row) => row.tableCell && row.text);
    assert.equal(move(alone.paragraph, 'down').error, 'NoParagraphBeside');
    assert.equal(move(0, 'down').error, 'ParagraphHoldsSection');
    assert.equal(move(0, 'up').error, 'NoParagraphBeside');
    assert.throws(() => move(1, 'left'), /InvalidParagraphMoveDirection/);
    assert.throws(() => move(1, 'up', 0), /InvalidParagraphMoveInteger/);
    assert.deepEqual(Buffer.from(save()), Buffer.from(source));
  });
}
