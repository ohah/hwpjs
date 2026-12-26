import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createExperimentalHwp5Editor } from '../js/hwp5-editor.mjs';
import { createHwpxEditor } from '../js/hwpx-editor.mjs';
import { paragraphMarkerPlan } from '../web/preview/paragraph-marker.mjs';
import { createReaderRuntime } from '../web/preview/reader-runtime.mjs';

const wasm = readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm');
const wasmModule = await WebAssembly.compile(wasm);
const file = (path) => new Uint8Array(readFileSync(new URL(`../${path}`, import.meta.url)));
const picture = file('src/testing/fixtures/image-source-crop/own-quadrants.png');
const other = file('src/testing/fixtures/image-source-crop/own-quadrants.jpg');
const measure = () => ({ width: 7, height: 16, em: 12 });

for (const format of ['hwpx', 'hwp5']) {
  const hwpx = format === 'hwpx';
  const source = file(
    `legacy/rust/crates/hwp-core/tests/fixtures/parashape.${hwpx ? 'hwpx' : 'hwp'}`,
  );
  const open = async () => {
    const editor = hwpx
      ? await createHwpxEditor(wasm)
      : await createExperimentalHwp5Editor(wasm, source);
    if (hwpx) editor.open(source);
    editor.enableHistoryDefault();
    const save = () => {
      const saved = hwpx ? editor.save() : editor.save({ allowStaleLayout: true });
      return new Uint8Array(saved.bytes ?? saved);
    };
    return {
      editor,
      save,
      insert(index, numbering) {
        const options = { kind: 'numbering', numbering };
        if (!hwpx) {
          const { references } = editor.currentReferences(0, { count: 1024 });
          return editor.insertControl({ reference: references[index], start: 0, ...options });
        }
        const place = { section: 0, paragraph: index + 1 };
        const { owner, ...rest } = editor.inlineObjectOwner(place);
        const expected_text = rest.expected_text ?? rest.text;
        return editor.insertControl({
          target: { ...place, owner, unit: 0, expected_text },
          ...options,
        });
      },
      async read() {
        const reader = createReaderRuntime({ wasmModule });
        const { content } = await reader.request({ kind: 'load', format, bytes: save() });
        const prefixes = content.paragraphs.map(
          (row) => paragraphMarkerPlan(row, 600, measure)?.prefix,
        );
        return {
          reader,
          letters: prefixes.map((prefix) => prefix?.text?.replace('\ufe0e', '') ?? ''),
          prefixes,
        };
      },
    };
  };
  test(`${format}: boxes are put before paragraphs, ticked, emptied and saved`, async () => {
    const { editor, insert, read } = await open();
    const applied = (result) => assert.equal(result.application, 'applied', result.error);
    applied(insert(4, { check: true, paragraphs: 3 }));
    assert.deepEqual((await read()).letters.slice(3, 8), ['', '□', '□', '□', '']);
    applied(insert(5, { ticked: true }));
    assert.deepEqual((await read()).letters.slice(3, 8), ['', '□', '☑', '□', '']);
    editor.undo();
    assert.equal((await read()).letters[5], '□');
    editor.redo();
    applied(insert(5, { ticked: false }));
    assert.deepEqual((await read()).letters.slice(3, 8), ['', '□', '□', '□', '']);
    const refused = (() => {
      try {
        return insert(2, { ticked: true }).error;
      } catch (error) {
        return error.message;
      }
    })();
    assert.ok(refused, 'a paragraph without a box cannot be ticked');
  });

  test(`${format}: a picture bullet shows another file in every paragraph`, async () => {
    const { editor, insert, read } = await open();
    insert(4, { picture, paragraphs: 2 });
    const shown = async () => {
      const { reader, prefixes } = await read();
      assert.equal(prefixes[4].picture, prefixes[5].picture);
      const target = { section: 0, listNode: prefixes[4].picture };
      return Buffer.from(
        (await reader.request({ kind: 'table-background-bytes', ...target })).bytes,
      );
    };
    assert.deepEqual(await shown(), Buffer.from(picture));
    const result = insert(4, { picture: other, id: 1 });
    assert.equal(result.application, 'applied', result.error);
    assert.deepEqual(await shown(), Buffer.from(other));
    editor.undo();
    assert.deepEqual(await shown(), Buffer.from(picture));
  });
}
