import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createHwpxEditor } from '../../js/hwpx-editor.mjs';

const wasm = readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm');
const fixture = (name) =>
  readFileSync(new URL('../../apps/docs/docs/public/editor/fixtures/' + name, import.meta.url));
const address = 'https://example.org/';

async function open(bytes, t) {
  const editor = await createHwpxEditor(wasm);
  t.after(() => editor.close());
  editor.open(bytes);
  editor.enableHistoryV2();
  return editor;
}
const read = (editor, paragraph) => {
  try {
    return editor.anchorText(0, paragraph);
  } catch {
    return editor.fieldLabelDisplayText(0, paragraph);
  }
};
function link(editor, paragraph, start, end) {
  const witness = editor.hyperlinkOptions({
    operation: 'insert',
    section: 0,
    paragraph,
    range: { start, end },
  });
  assert.equal(editor.applyHyperlink({ witness, url: address }).changed, true);
}
const format = (editor, paragraph, startUnit, endUnit, properties) =>
  editor.setCharacterProperties({ section: 0, paragraph, startUnit, endUnit, properties });
function boldAt(editor, paragraph) {
  const bold = new Map(editor.characterShapes().map((shape) => [shape.id, shape.bold]));
  const out = [];
  for (const { start, end, charShapeId } of editor.characterRanges(0, paragraph))
    for (let unit = start; unit < end; unit++) out.push(bold.get(charShapeId) ? 1 : 0);
  return out.join('');
}

// Each paragraph holds a link and an object: notes, an equation with tabs, tables.
for (const [name, paragraph, start] of [
  ['footnote-endnote.hwpx', 1, 0],
  ['footnote-endnote.hwpx', 4, 0],
  ['latex.hwpx', 8, 0],
  ['table-caption.hwpx', 2, 0],
  ['table-position.hwpx', 9, 4],
])
  test(
    name + ' paragraph ' + paragraph + ': text beside an object and a link takes a style',
    async (t) => {
      const editor = await open(fixture(name), t);
      const text = read(editor, paragraph);
      assert(text.includes('\ufffc'));
      link(editor, paragraph, start, start + 2);
      const before = Buffer.from(editor.save());
      const was = boldAt(editor, paragraph);
      assert.equal(was.length, text.length);

      format(editor, paragraph, start + 1, text.length, { bold: true });
      const want = was.slice(0, start + 1) + '1'.repeat(text.length - start - 1);
      assert.equal(boldAt(editor, paragraph), want);
      const after = Buffer.from(editor.save());

      const again = await open(after, t);
      assert.equal(read(again, paragraph), text);
      assert.equal(boldAt(again, paragraph), want);
      assert.equal(
        again.locateHyperlink({ section: 0, paragraph, start, end: start + 2 }).url,
        address,
      );
      // The saved paragraph takes one more style.
      format(again, paragraph, 0, 1, { bold: true });
      assert.equal(boldAt(again, paragraph), '1' + want.slice(1));

      assert.equal(editor.undo(), true);
      assert.deepEqual(Buffer.from(editor.save()), before);
      assert.equal(editor.redo(), true);
      assert.deepEqual(Buffer.from(editor.save()), after);
    },
  );

test('text typed into a link beside an object stays after a style change', async (t) => {
  const paragraph = 2;
  const source = await open(fixture('table-caption.hwpx'), t);
  link(source, paragraph, 0, 1);
  const bytes = source.save();
  const type = (editor) => {
    const target = editor.fieldRangeTarget(0, paragraph, 0, 1);
    editor.spliceFieldLabel(0, paragraph, target.beginElement, 1, 0, '새');
  };
  const style = (editor) => format(editor, paragraph, 0, 1, { bold: true });
  const results = [];
  for (const steps of [
    [type, style],
    [style, type],
  ]) {
    const editor = await open(bytes, t);
    for (const step of steps) step(editor);
    const again = await open(editor.save(), t);
    assert.match(read(again, paragraph), /^표새 /);
    assert.equal(again.locateHyperlink({ section: 0, paragraph, start: 0, end: 2 }).url, address);
    results.push(boldAt(again, paragraph)[0]);
  }
  assert.deepEqual(results, ['1', '1']);
});
