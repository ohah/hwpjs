// A paragraph style brings its two shapes to the whole paragraph, an empty one included.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createExperimentalHwp5Editor } from '../js/hwp5-editor.mjs';
import { createHwpxEditor } from '../js/hwpx-editor.mjs';

const root = new URL('../', import.meta.url);
const wasm = await WebAssembly.compile(
  await readFile(process.env.HWPJS_TEST_WASM ?? new URL('packages/hwpjs/dist/hwpjs.wasm', root)),
);
const formats = {
  hwp5: {
    first: 0,
    open: (bytes) => createExperimentalHwp5Editor(wasm, bytes),
    save: (editor) => Buffer.from(editor.save({ allowStaleLayout: true }).bytes),
  },
  hwpx: {
    first: 1,
    async open(bytes) {
      const editor = await createHwpxEditor(wasm);
      editor.open(bytes);
      return editor;
    },
    save: (editor) => Buffer.from(editor.save()),
  },
};
const shapes = [
  'character.size',
  'character.bold',
  'character.fontNames',
  'paragraph.margins.left',
];

for (const [name, { first, open, save }] of Object.entries(formats))
  test(`${name}: a style replaces the shape of the paragraph and of its letters`, async () => {
    const file = `apps/docs/docs/public/editor/fixtures/parashape.${name === 'hwp5' ? 'hwp' : 'hwpx'}`;
    const bytes = await readFile(new URL(file, root));
    const editor = await open(bytes);
    let reopened;
    try {
      editor.enableHistoryV2();
      // An empty paragraph between the first two.
      editor.splitParagraph({ section: 0, paragraph: first + 1, atUnit: 0 });
      const query = (target, paragraph, fields, endUnit) =>
        target.queryFormatting({
          schemaVersion: 1,
          binding: target.atomicFormattingCapabilities().binding,
          selectors: [
            {
              kind: 'original-paragraph',
              section: 0,
              paragraph: first + paragraph,
              ...(endUnit ? { ranges: [{ startUnit: 0, endUnit }] } : {}),
            },
          ],
          fields,
        });
      const { styles } = editor.atomicFormattingCapabilities();
      assert.ok(styles.length > 5 && styles.some((style) => style.name === '개요 1'));
      const outline = styles.find((style) => style.name === '개요 1').id;
      const apply = (paragraph, style, more = {}) => {
        const { binding, targets } = query(editor, paragraph, []);
        return editor.applyFormattingPatch({
          schemaVersion: 1,
          binding,
          targets,
          patch: { paragraph: { style, ...more } },
        });
      };
      const styleOf = (target, paragraph) =>
        query(target, paragraph, ['paragraph.style']).observations.aggregate['paragraph.style']
          .value;
      const plain = styleOf(editor, 2);
      assert.notEqual(plain, outline);
      // Bold letters lose their own shape.
      const written = query(editor, 2, [], 3);
      editor.applyFormattingPatch({
        schemaVersion: 1,
        binding: written.binding,
        targets: written.targets,
        patch: { character: { bold: true, size: 2400 } },
      });
      assert.equal(apply(2, outline, { grid: false }).error, 'ConflictingParagraphStyle');
      assert.equal(apply(2, 60000).error, 'MissingResetStyle');
      for (const paragraph of [2, 1]) assert.equal(apply(paragraph, outline).error, undefined);
      const look = query(editor, 2, shapes, 3).observations.aggregate;
      assert.notEqual(look['character.size'].value, 2400);
      assert.equal(look['character.bold'].value, false);
      reopened = await open(save(editor));
      for (const target of [editor, reopened]) {
        assert.deepEqual(
          [1, 2].map((paragraph) => styleOf(target, paragraph)),
          [outline, outline],
        );
        assert.deepEqual(
          shapes.map((field) => query(target, 2, shapes, 3).observations.aggregate[field].value),
          shapes.map((field) => look[field].value),
        );
      }
      for (let count = 0; count < 3; count++) editor.undo();
      assert.equal(styleOf(editor, 2), plain);
    } finally {
      reopened?.close();
      editor.close();
    }
  });
