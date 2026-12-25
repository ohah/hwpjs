import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createExperimentalHwp5Editor } from '../js/hwp5-editor.mjs';
import { createHwpxEditor } from '../js/hwpx-editor.mjs';
import { createReaderRuntime } from '../web/preview/reader-runtime.mjs';

const wasm = readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm');
const wasmModule = await WebAssembly.compile(wasm);
const fixture = (name) =>
  readFileSync(new URL(`../legacy/rust/crates/hwp-core/tests/fixtures/${name}`, import.meta.url));
const read = async (format, bytes, kinds) => {
  const runtime = createReaderRuntime({ wasmModule });
  const load = { kind: 'load', format, bytes: new Uint8Array(bytes) };
  const replies = [await runtime.request(load)];
  for (const kind of kinds) replies.push(await runtime.request({ kind }));
  return replies;
};

const formats = {
  async hwpx() {
    const source = fixture('noori.hwpx');
    const editor = await createHwpxEditor(wasm);
    editor.open(source);
    editor.enableHistoryDefault();
    const insert = (paragraph, unit, name) => {
      const { owner, ...place } = editor.inlineObjectOwner({
        section: 0,
        paragraph: paragraph + 1,
      });
      const expected_text = place.expected_text ?? place.text;
      const target = { section: 0, paragraph: paragraph + 1, owner, unit, expected_text };
      return editor.insertControl({ target, kind: 'bookmark', bookmark: { name } });
    };
    return { source, editor, insert, save: () => editor.save() };
  },
  async hwp5() {
    const source = fixture('noori.hwp');
    const editor = await createExperimentalHwp5Editor(wasm, source);
    editor.enableHistoryDefault();
    const insert = (paragraph, start, name) =>
      editor.insertControl({
        reference: editor.currentReferences(0, { count: 1024 }).references[paragraph],
        start,
        kind: 'bookmark',
        bookmark: { name },
      });
    const save = () => {
      const saved = editor.save({ allowStaleLayout: true });
      return saved.bytes ?? saved;
    };
    return { source, editor, insert, save };
  },
};

for (const [format, open] of Object.entries(formats))
  test(`${format}: a bookmark is listed at its place, and no name twice`, async () => {
    const { source, editor, insert, save } = await open();
    const [{ content }] = await read(format, source, []);
    const [first, second] = content.paragraphs.filter(
      (row) => !row.tableCell && !row.drawingText && /^[^\ufffc]{12}/.test(row.text),
    );
    const old = editor.bookmarks();
    for (const [row, unit, name] of [
      [second, 5, '둘 & "셋"'],
      [first, 3, '하나'],
    ]) {
      const result = insert(row.paragraph, unit, name);
      assert.deepEqual([result.application, result.controlCaret], ['applied', null], result.error);
    }
    const twice = insert(first.paragraph, 0, '하나');
    assert.deepEqual([twice.application, twice.error], ['unapplied', 'BookmarkNameExists']);
    assert.throws(() => insert(first.paragraph, 0, ' '), /InvalidBookmarkName/);

    const [, { bookmarks }] = await read(format, save(), ['bookmarks']);
    assert.deepEqual(
      bookmarks.filter((row) => !old.some((kept) => kept.name === row.name)),
      [
        { section: 0, paragraph: first.paragraph, unit: 3, name: '하나' },
        { section: 0, paragraph: second.paragraph, unit: 5, name: '둘 & "셋"' },
      ],
    );
    editor.undo();
    editor.undo();
    assert.deepEqual(editor.bookmarks(), old);
    assert.deepEqual(Buffer.from(save()), Buffer.from(source));
  });

// The layout of a note differs between these versions.
for (const [version, name] of Object.entries({
  '5.0.1.7': 'table.hwp',
  '5.0.3.0': 'noori.hwp',
  '5.1.1.0': 'software.hwp',
}))
  test(`hwp5 ${version}: new notes are saved, read back and deleted`, async () => {
    const source = fixture(name);
    const editor = await createExperimentalHwp5Editor(wasm, source);
    editor.enableHistoryDefault();
    const save = (from) => {
      const saved = from.save({ allowStaleLayout: true });
      return saved.bytes ?? saved;
    };
    const [{ content }] = await read('hwp5', source, []);
    assert.equal(content.version, version);
    const row = content.paragraphs.findLast(
      (item) => !item.tableCell && !item.drawingText && !item.text.includes('\ufffc'),
    );
    const start = row.text.length;
    const at = (from) => from.currentReferences(0, { count: 1024 }).references[row.paragraph];
    const old = editor.noteSources(0).length;
    for (const kind of ['footnote', 'endnote']) {
      const body = `${kind} 내용`;
      const resources = { paragraph: 0, character: 0, style: 0 };
      const result = editor.insertNote({ reference: at(editor), start, kind, body, resources });
      assert.equal(result.application, 'applied', result.error);
    }
    const saved = save(editor);
    const reopened = await createExperimentalHwp5Editor(wasm, saved);
    assert.equal(reopened.noteSources(0).length, old + 2);
    const [reply] = await read('hwp5', saved, []);
    assert.equal(reply.content.noteCreationAvailable, false);
    const texts = reply.content.paragraphs.map((item) => item.text.replace('\ufffc', '').trim());
    for (const body of ['footnote 내용', 'endnote 내용']) assert.ok(texts.includes(body), body);
    reopened.enableHistoryDefault();
    for (let left = 2; left > 0; left--) {
      const result = reopened.deleteNote({ reference: at(reopened), start });
      assert.equal(result.application, 'applied', result.error);
    }
    assert.equal(reopened.noteSources(0).length, old);
    editor.undo();
    editor.undo();
    assert.deepEqual(Buffer.from(save(editor)), Buffer.from(source));
  });
