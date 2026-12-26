// Shapes in a line of any text are selected, resized, saved and restored like those of the body.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createExperimentalHwp5Editor } from '../js/hwp5-editor.mjs';
import { createHwpxEditor } from '../js/hwpx-editor.mjs';
import { createDrawingSelectionObservationQuery } from '../web/preview/drawing-observation.mjs';
import { layoutHwp5PageContent } from '../web/preview/hwp5-page-layout.mjs';
import { createReaderRuntime } from '../web/preview/reader-runtime.mjs';
import { growTextBoxes } from '../web/preview/text-box-growth.mjs';

const wasm = readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm');
const wasmModule = await WebAssembly.compile(wasm);
const fixture = (name) =>
  readFileSync(new URL(`../legacy/rust/crates/hwp-core/tests/fixtures/${name}`, import.meta.url));
const box = { width: 3000, height: 2000, inLine: true };
const places = [
  ['textbox', '글상자'],
  ['headerfooter', '머리말'],
  ['footnote-endnote', '각주입니다'],
  ['table-caption', '위 캡션'],
  ['table-bug', '(학번:0000) 홍길동'],
  ['headerfooter', '첫 페이지'],
];

async function read(format, bytes) {
  const reader = createReaderRuntime({ wasmModule });
  const reply = await reader.request({ kind: 'load', format, bytes });
  assert.equal(reply.kind, 'load', reply.error);
  return reply.content;
}
const plain = (row) => row.text.replaceAll('\ufffc', '').trim();
const rowOf = (content, text) => {
  const rows = content.paragraphs.filter((row) => plain(row).includes(text));
  assert.equal(rows.length, 1, text);
  return rows[0];
};
/** The only shape in the line of this text, by the name that the selection uses. */
function shapeBeside(content, text, kind) {
  const query = createDrawingSelectionObservationQuery(content),
    { paragraph } = rowOf(content, text);
  const found = nodesOf(content).filter(
    (node) =>
      query.get(0, node)?.row.hostParagraph === paragraph && query.get(0, node).activationSafe,
  );
  assert.equal(found.length, 1, kind);
  return found[0];
}
const nodesOf = (content) => [
  ...new Set([
    ...(content.drawings ?? []).map((row) => row.drawingNode),
    ...(content.rectangles ?? []).map((row) => row.drawingNode),
    ...(content.lines ?? []).map((row) => row.anchorNode),
    ...(content.ellipses ?? []).map((row) => row.source.node),
  ]),
];

const formats = {
  hwp5: async (bytes) => {
    const editor = await createExperimentalHwp5Editor(wasm, bytes);
    editor.enableHistoryDefault();
    return {
      editor,
      save: () => Buffer.from(editor.save({ allowStaleLayout: true }).bytes),
      insert(paragraph, kind) {
        const reference = editor.currentReferences(0, { count: 1024 }).references[paragraph];
        const start = editor.currentText(reference).replace(/\r$/, '').length;
        return editor.insertControl({ reference, start, kind, box });
      },
    };
  },
  hwpx: async (bytes) => {
    const editor = await createHwpxEditor(wasm);
    editor.open(bytes);
    editor.enableHistoryDefault();
    return {
      editor,
      save: () => Buffer.from(editor.save()),
      insert(paragraph, kind) {
        const place = { section: 0, paragraph: paragraph + 1 };
        const { schemaVersion: _, ...owner } = editor.inlineObjectOwner(place);
        const target = { ...owner, unit: owner.expected_text.length };
        return editor.insertControl({ target, kind, box });
      },
    };
  },
};

for (const [format, extension] of [
  ['hwp5', 'hwp'],
  ['hwpx', 'hwpx'],
])
  for (const [name, text] of places)
    test(`${format}: a shape beside ${text} of ${name} is selected and resized`, async () => {
      const source = fixture(`${name}.${extension}`);
      const { paragraph } = rowOf(await read(format, source), text);
      // The large table takes long to read again.
      const kinds = ['rectangle', 'line', 'ellipse', 'triangle', 'arc', 'textbox'];
      for (const kind of name === 'table-bug' ? kinds.slice(0, 2) : kinds) {
        const first = await formats[format](source);
        const placed = first.insert(paragraph, kind);
        assert.equal(placed.application, 'applied', `${kind} ${placed.error}`);
        // The saved file names its nodes as the editor that opens it does.
        const bytes = first.save();
        const { editor, save } = await formats[format](bytes);
        const node = shapeBeside(await read(format, bytes), text, kind);
        const before = editor.objectGeometry({ kind: 'drawing', section: 0, node });
        assert.equal(before.editable.size, true, `${kind} ${before.reason}`);
        const { selector, owner, frame, historyRevision, binding } = before;
        const reply = editor.setObjectGeometry({
          selector,
          owner,
          expected: frame,
          historyRevision,
          binding,
          patch: { width: 4500, height: 3600 },
        });
        assert.equal(reply.application, 'applied', reply.error);
        const resized = await formats[format](save());
        const { frame: saved } = resized.editor.objectGeometry({
          kind: 'drawing',
          section: 0,
          node: shapeBeside(await read(format, save()), text, kind),
        });
        assert.deepEqual([saved.width, saved.height], [4500, 3600]);
        assert.equal(saved.treatAsCharacter, true);
        editor.undo();
        assert.ok(save().equals(bytes), `${kind} undo`);
      }
    });

for (const [format, extension] of [
  ['hwp5', 'hwp'],
  ['hwpx', 'hwpx'],
])
  test(`${format}: a text box grows with the shapes in its lines`, async () => {
    const source = fixture(`textbox.${extension}`);
    const { insert, save } = await formats[format](source);
    const { paragraph } = rowOf(await read(format, source), '글상자');
    const kinds = ['rectangle', 'ellipse', 'triangle', 'line'];
    for (const kind of [...kinds, ...kinds])
      assert.equal(insert(paragraph, kind).application, 'applied');
    const content = await read(format, save());
    const measure = (text) => ({ width: text.length * 14, height: 40 / 3 });
    const height = (value) => value.drawings[0].source.geometry.height;
    // At most three of these shapes stand side by side.
    assert.ok(height(growTextBoxes(content, measure)) >= Math.max(height(content), 6000));
  });

test('hwp5: a note keeps its page with a picture beside shapes', async () => {
  const { editor, insert, save } = await formats.hwp5(fixture('footnote-endnote.hwp'));
  const { paragraph } = rowOf(await read('hwp5', save()), '각주입니다');
  for (const kind of ['rectangle', 'ellipse', 'triangle', 'line'])
    assert.equal(insert(paragraph, kind).application, 'applied');
  const image = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64',
  );
  const reference = editor.currentReferences(0, { count: 1024 }).references[paragraph];
  const start = editor.currentText(reference).replace(/\r$/, '').length;
  const added = editor.insertImage({
    reference,
    start,
    imageBytes: image,
    width: 900,
    height: 900,
  });
  assert.equal(added.application, 'applied', added.error);
  const measure = (text) => ({ width: text.length * 9, height: 40 / 3 });
  const layout = layoutHwp5PageContent(await read('hwp5', save()), measure, 20000, {
    wideTables: true,
  });
  assert.equal(layout.state, 'paginated', layout.error);
});
