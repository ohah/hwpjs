import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createExperimentalHwp5Editor } from '../js/hwp5-editor.mjs';
import { createHwpxEditor } from '../js/hwpx-editor.mjs';
import { createReaderRuntime } from '../web/preview/reader-runtime.mjs';

const wasm = readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm');
const wasmModule = await WebAssembly.compile(wasm);
const file = (path) => new Uint8Array(readFileSync(new URL(`../${path}`, import.meta.url)));
const picture = (type) => file(`src/testing/fixtures/image-source-crop/own-quadrants.${type}`);

async function open(format, bytes) {
  const hwpx = format === 'hwpx';
  const editor = hwpx
    ? await createHwpxEditor(wasm)
    : await createExperimentalHwp5Editor(wasm, bytes);
  if (hwpx) editor.open(bytes);
  editor.enableHistoryDefault();
  const save = () => {
    const saved = hwpx ? editor.save() : editor.save({ allowStaleLayout: true });
    return new Uint8Array(saved.bytes ?? saved);
  };
  async function saved() {
    const reader = createReaderRuntime({ wasmModule });
    const { content } = await reader.request({ kind: 'load', format, bytes: save() });
    return { reader, content };
  }
  return {
    editor,
    save,
    saved,
    /** The file behind a cell of the saved document. */
    async picture({ listNode }) {
      const { reader } = await saved();
      const cell = { section: 0, listNode };
      return Buffer.from((await reader.request({ kind: 'table-background-bytes', ...cell })).bytes);
    },
    change(paragraph, cellPicture) {
      const options = { kind: 'cell-picture', cellPicture };
      if (!hwpx) {
        const { references } = editor.currentReferences(0, { count: 1024 });
        return editor.insertControl({ reference: references[paragraph], start: 0, ...options });
      }
      const place = { section: 0, paragraph: paragraph + 1 };
      const { owner, ...rest } = editor.inlineObjectOwner(place);
      const expected_text = rest.expected_text ?? rest.text;
      return editor.insertControl({
        target: { ...place, owner, unit: 0, expected_text },
        ...options,
      });
    },
  };
}

for (const [format, name] of [
  ['hwpx', 'noori.hwpx'],
  ['hwp5', 'noori.hwp'],
])
  test(`${format}: a picture is put behind one cell, laid in another way and taken away`, async () => {
    const source = file(`legacy/rust/crates/hwp-core/tests/fixtures/${name}`);
    const document = await open(format, source);
    const { content: before } = await document.saved();
    const index = before.paragraphs.findIndex((row) => row.text?.startsWith('장인숙'));
    const { tableCell: cell } = before.paragraphs[index];
    const change = (value) => {
      const result = document.change(index, value);
      assert.equal(result.application, 'applied', result.error);
    };
    const body = before.paragraphs.findIndex((row) => !row.tableCell && row.text?.length > 20);
    const refused = document.change(body, null);
    assert.equal(refused.application, 'unapplied');
    assert.equal(document.change(index, { mode: 'TILE' }).error, 'MissingBackgroundImage');
    assert.deepEqual(Buffer.from(document.save()), Buffer.from(source));

    // A color that is not saved yet goes with its place in the cell.
    document.editor.setCellBackground({
      section: 0,
      tableNode: cell.tableNode,
      listNode: cell.listNode,
      color: 0xffeecc,
    });
    change({ mode: 'TOTAL', data: picture('png') });
    assert.deepEqual(await document.picture(cell), Buffer.from(picture('png')));
    change({ mode: 'CENTER' });
    change({ mode: 'TILE', data: picture('jpg') });
    assert.deepEqual(await document.picture(cell), Buffer.from(picture('jpg')));
    const { content } = await document.saved();
    // The other cells keep theirs.
    const look = (row) => [row.text, row.tableCell?.listNode, row.tableCell?.borderFillId];
    const others = (rows) => rows.filter((row) => row.tableCell?.listNode !== cell.listNode);
    assert.deepEqual(others(content.paragraphs).map(look), others(before.paragraphs).map(look));
    change(null);
    await assert.rejects(document.picture(cell));
    for (let i = 0; i < 5; i++) document.editor.undo();
    assert.deepEqual(Buffer.from(document.save()), Buffer.from(source));
  });
