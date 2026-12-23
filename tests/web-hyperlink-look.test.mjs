import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createExperimentalHwp5Editor } from '../js/hwp5-editor.mjs';
import { createHwpxEditor } from '../js/hwpx-editor.mjs';

const wasm = readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm');
const fixture = (name) =>
  readFileSync(new URL('../apps/docs/docs/public/editor/fixtures/' + name, import.meta.url));
const address = 'https://example.org/';

const formats = {
  hwp5: {
    mark: 8,
    async open(name) {
      const editor = await createExperimentalHwp5Editor(wasm, fixture(name + '.hwp'));
      editor.enableHistoryV2();
      return editor;
    },
    save: (editor) => Buffer.from(editor.save({ allowStaleLayout: true }).bytes),
    text: (editor, paragraph) => editor.text(0, paragraph - 1),
    ranges: (editor, paragraph) => editor.characterRanges(0, paragraph - 1),
    link(editor, paragraph, start, end) {
      const [reference] = editor.currentSourceReferences(0, {
        first: paragraph - 1,
        count: 1,
      }).references;
      const label = editor.text(0, paragraph - 1).slice(start, end);
      return editor.insertWebHyperlink({
        reference,
        startUnit: start,
        endUnit: end,
        label,
        address,
      });
    },
  },
  hwpx: {
    mark: 0,
    async open(name) {
      const editor = await createHwpxEditor(wasm);
      editor.open(fixture(name + '.hwpx'));
      editor.enableHistoryV2();
      return editor;
    },
    save: (editor) => Buffer.from(editor.save()),
    text: (editor, paragraph) => editor.anchorText(0, paragraph),
    ranges: (editor, paragraph) => editor.characterRanges(0, paragraph),
    link(editor, paragraph, start, end) {
      const witness = editor.hyperlinkOptions({
        operation: 'insert',
        section: 0,
        paragraph,
        range: { start, end },
      });
      return editor.applyHyperlink({ witness, url: address });
    },
  },
};

const styleAt = (ranges, unit) =>
  ranges.find((range) => range.start <= unit && unit < range.end)?.charShapeId;

for (const [name, format] of Object.entries(formats)) {
  test(name + ': only the text of a new link turns blue with a line below', async (t) => {
    const editor = await format.open('charshape');
    t.after(() => editor.close());
    const before = format.save(editor);
    const source = styleAt(format.ranges(editor, 3), 0);
    const spacing = editor.characterShapes().find((shape) => shape.id === source);
    // The second and third letter of "밑줄없음".
    assert.equal(format.link(editor, 3, 1, 3).changed, true);

    const ranges = format.ranges(editor, 3);
    const start = 1 + format.mark;
    const id = styleAt(ranges, start);
    assert.notEqual(id, source);
    assert.deepEqual(
      ranges.filter((range) => range.charShapeId === id),
      [{ start, end: start + 2, charShapeId: id }],
    );
    assert.equal(styleAt(ranges, 0), source);
    assert.equal(styleAt(ranges, start + 2), source);
    const find = (rows) => rows.find((row) => row.id === id);
    assert.equal(find(editor.characterTextColors()).color, 0x0000ff);
    assert.equal(find(editor.characterUnderlines()).kind, 'bottom');
    // The rest of the style stays.
    assert.equal(find(editor.characterShapes()).height, spacing.height);
    assert.equal(find(editor.characterShapes()).bold, spacing.bold);

    // One step takes the link and its style back, and one step returns them.
    const after = format.save(editor);
    assert.equal(editor.undo(), true);
    assert.deepEqual(format.save(editor), before);
    assert.equal(editor.redo(), true);
    assert.deepEqual(format.save(editor), after);
  });

  test(name + ': text beside a note mark takes a link and its look', async (t) => {
    const editor = await format.open('footnote-endnote');
    t.after(() => editor.close());
    const read = (paragraph) => {
      try {
        return format.text(editor, paragraph);
      } catch {
        return '';
      }
    };
    const paragraph = Array.from({ length: 40 }, (_, index) => index + 1).find((value) =>
      read(value).startsWith('미주참조'),
    );
    assert.equal(format.link(editor, paragraph, 0, 2).changed, true);
    const id = styleAt(format.ranges(editor, paragraph), format.mark);
    assert.equal(editor.characterTextColors().find((row) => row.id === id).color, 0x0000ff);
  });
}
