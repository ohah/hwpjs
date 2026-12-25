// A paragraph takes a number of a definition in the document, and gives it back.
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

for (const [name, { first, open, save }] of Object.entries(formats))
  test(`${name}: a paragraph number has a definition and a level`, async () => {
    const file = `apps/docs/docs/public/editor/fixtures/parashape.${name === 'hwp5' ? 'hwp' : 'hwpx'}`;
    const editor = await open(await readFile(new URL(file, root)));
    let reopened;
    try {
      editor.enableHistoryV2();
      const before = save(editor);
      const query = (target, fields) =>
        target.queryFormatting({
          schemaVersion: 1,
          binding: target.atomicFormattingCapabilities().binding,
          selectors: [{ kind: 'original-paragraph', section: 0, paragraph: first + 2 }],
          fields,
        });
      const read = (target) =>
        query(target, ['paragraph.bullet']).observations.aggregate['paragraph.bullet'].value;
      const apply = (bullet) => {
        const { binding, targets } = query(editor, []);
        return editor.applyFormattingPatch({
          schemaVersion: 1,
          binding,
          targets,
          patch: { paragraph: { bullet } },
        }).error;
      };
      const [id] = editor.atomicFormattingCapabilities().numberings;
      assert.ok(id > 0);
      assert.deepEqual(read(editor), { kind: 'none' });
      for (const level of [0, 3]) {
        assert.equal(apply({ kind: 'number', id, level }), undefined);
        assert.deepEqual(read(editor), { kind: 'number', id, level });
      }
      assert.equal(apply({ kind: 'number', id: 9999, level: 0 }), 'UnknownNumberingDefinition');
      assert.ok(apply({ kind: 'number', id, level: 7 }));
      reopened = await open(save(editor));
      assert.deepEqual(read(reopened), { kind: 'number', id, level: 3 });
      assert.equal(apply({ kind: 'none' }), undefined);
      assert.deepEqual(read(editor), { kind: 'none' });
      for (let count = 0; count < 3; count++) editor.undo();
      assert.deepEqual(save(editor), before);
    } finally {
      reopened?.close();
      editor.close();
    }
  });
