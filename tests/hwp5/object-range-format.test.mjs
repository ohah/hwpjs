import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createExperimentalHwp5Editor } from '../../js/hwp5-editor.mjs';

const root = new URL('../../', import.meta.url);
const wasm = await WebAssembly.compile(
  await readFile(process.env.HWPJS_TEST_WASM ?? new URL('packages/hwpjs/dist/hwpjs.wasm', root)),
);
const open = async (bytes) => {
  const editor = await createExperimentalHwp5Editor(wasm, bytes);
  editor.enableHistoryV2();
  return editor;
};
const save = (editor) => Buffer.from(editor.save({ allowStaleLayout: true }).bytes);
const format = (editor, paragraph, startUnit, endUnit) => {
  const query = editor.queryFormatting({
    schemaVersion: 1,
    binding: editor.atomicFormattingCapabilities().binding,
    selectors: [
      { kind: 'original-paragraph', section: 0, paragraph, ranges: [{ startUnit, endUnit }] },
    ],
    fields: ['character.bold', 'character.size'],
  });
  return editor.applyFormattingPatch({
    schemaVersion: 1,
    binding: query.binding,
    targets: query.targets,
    patch: { character: { bold: true, size: 2300 } },
  });
};

for (const [name, paragraph, code] of [
  ['hyperlink.hwp', 2, 3],
  ['table-caption.hwp', 0, 11],
  ['footnote-endnote.hwp', 0, 17],
])
  test(`${name}: a range that holds a control takes a character style as a whole`, async () => {
    const editor = await open(
      await readFile(new URL(`apps/docs/docs/public/editor/fixtures/${name}`, root)),
    );
    let reopened;
    try {
      const before = save(editor);
      const text = editor.text(0, paragraph);
      const at = [...text].findIndex((unit) => unit.charCodeAt(0) === code);
      assert(at >= 0, 'the paragraph holds the control');
      const end = text.length - 1;
      const result = format(editor, paragraph, 0, end);
      assert.equal(result.error, undefined);
      const saved = save(editor);
      reopened = await open(saved);
      for (const current of [editor, reopened]) {
        assert.equal(current.text(0, paragraph), text);
        const shapes = current.characterShapes();
        for (const range of current
          .characterRanges(0, paragraph)
          .filter((row) => row.start < end)) {
          const shape = shapes[range.charShapeId];
          assert.equal(shape.height, 2300);
          assert.equal(shape.bold, true);
        }
      }
      editor.undo();
      assert.deepEqual(save(editor), before);
      editor.redo();
      assert.deepEqual(save(editor), saved);
      // A range may hold a control but not cut one.
      assert.throws(() => format(editor, paragraph, at + 1, end), /SplitControlToken/);
      assert.deepEqual(save(editor), saved);
    } finally {
      reopened?.close();
      editor.close();
    }
  });
