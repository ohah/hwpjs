import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { checkedControlCaret, checkedControlInsertOptions } from '../js/control-insert.mjs';
import { createExperimentalHwp5Editor } from '../js/hwp5-editor.mjs';
import { createHwpxReader } from '../js/hwpx.mjs';
import { createHwpxEditor } from '../js/hwpx-editor.mjs';

const wasm = readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm');
const fixture = (name) =>
  readFileSync(new URL(`../legacy/rust/crates/hwp-core/tests/fixtures/${name}`, import.meta.url));
const floating = { width: 11864, height: 8214, x: 11054, y: -5 };
const area = { width: 42520, height: 4252 };
const shapes = [
  { kind: 'rectangle', box: floating },
  { kind: 'ellipse', box: floating },
  { kind: 'line', box: { ...floating, rising: true } },
  { kind: 'line', box: { ...floating, height: 0 } },
];
const texts = [
  { kind: 'textbox', box: floating },
  { kind: 'header', area },
  { kind: 'footer', area: { ...area, pages: 'odd' } },
];

// The two formats differ only in how a place is named and how text is read.
const formats = {
  async hwpx(bytes) {
    const editor = await createHwpxEditor(wasm);
    editor.open(bytes ?? fixture('headerfooter.hwpx'));
    editor.enableHistoryDefault();
    const reader = await createHwpxReader(wasm);
    return {
      editor,
      rows() {
        const { paragraphCount, events } = reader.readTextEvents(editor.save());
        const rows = Array.from({ length: paragraphCount }, () => '');
        for (const { kind, paragraph, value } of events)
          if (kind === 'content') rows[paragraph - 1] += value;
        return rows;
      },
      save: () => editor.save(),
      insert(options, unit = 0) {
        const { owner, ...place } = editor.inlineObjectOwner({ section: 0, paragraph: 1 });
        const text = place.expected_text ?? place.text;
        return editor.insertControl({
          target: { section: 0, paragraph: 1, owner, unit, expected_text: text },
          ...options,
        });
      },
      type: (paragraph, text) => editor.splice(0, paragraph + 1, 0, 0, text),
    };
  },
  async hwp5(bytes) {
    const editor = await createExperimentalHwp5Editor(wasm, bytes ?? fixture('headerfooter.hwp'));
    editor.enableHistoryDefault();
    const references = () => editor.currentReferences(0, { count: 1024 }).references;
    return {
      editor,
      rows: () => references().map((reference) => editor.currentText(reference)),
      save: () => {
        const saved = editor.save({ allowStaleLayout: true });
        return saved.bytes ?? saved;
      },
      // The section and column definitions come before the first paragraph's text.
      insert: (options, unit = 16) =>
        editor.insertControl({ reference: references()[0], start: unit, ...options }),
      type: (paragraph, text) =>
        editor.spliceCurrent({
          reference: references()[paragraph],
          startUnit: 0,
          endUnit: 0,
          text,
        }),
    };
  },
};

function drawing(editor) {
  for (let node = 0; node < 400; node++) {
    try {
      return editor.objectGeometry({ kind: 'drawing', section: 0, node });
    } catch {
      /* Not a drawing. */
    }
  }
  return null;
}

for (const [format, open] of Object.entries(formats)) {
  test(`${format}: a new drawing can be moved, resized, saved and undone`, async () => {
    for (const options of shapes) {
      const document = await open();
      const before = document.save(),
        rows = document.rows();
      const result = document.insert(options);
      assert.equal(result.application, 'applied', result.error);
      assert.equal(result.controlCaret, null);
      assert.equal(document.rows().length, rows.length);

      const reopened = await open(document.save());
      const geometry = drawing(reopened.editor);
      const { box } = options;
      assert.deepEqual(geometry.frame, {
        width: box.width,
        height: box.height,
        horizontalOffset: box.x,
        verticalOffset: box.y,
        treatAsCharacter: false,
      });
      const { selector, owner, historyRevision, binding } = geometry;
      const moved = reopened.editor.setObjectGeometry({
        selector,
        owner,
        expected: geometry.frame,
        historyRevision,
        binding,
        patch: { width: 7000, horizontalOffset: 100 },
      });
      assert.equal(moved.application, 'applied', moved.error);
      const { frame } = drawing((await open(reopened.save())).editor);
      assert.deepEqual([frame.width, frame.height], [7000, box.height]);
      assert.deepEqual([frame.horizontalOffset, frame.verticalOffset], [100, box.y]);

      document.editor.undo();
      assert.deepEqual(Buffer.from(document.save()), Buffer.from(before));
    }
  });

  test(`${format}: new text boxes, headers and footers hold one empty paragraph`, async () => {
    for (const options of texts) {
      const document = await open();
      const rows = document.rows();
      const result = document.insert(options);
      assert.equal(result.application, 'applied', result.error);
      const { section, paragraph } = result.controlCaret;
      assert.equal(section, 0);
      assert.equal(document.rows().length, rows.length + 1);
      document.type(paragraph, '새 글😀');
      const saved = (await open(document.save())).rows();
      assert.match(saved[paragraph], /^새 글😀\r?$/);
      assert.equal(saved.length, rows.length + 1);
    }
  });

  test(`${format}: a refused request leaves the document as it was`, async () => {
    const document = await open();
    const before = document.save();
    for (const [options, unit] of [
      [{ kind: 'header', area, resources: { paragraph: 9999, character: 0, style: 0 } }],
      [{ kind: 'rectangle', box: floating }, 9999],
    ]) {
      const result = document.insert(options, unit);
      assert.equal(result.application, 'unapplied');
      assert.ok(result.error);
    }
    assert.deepEqual(Buffer.from(document.save()), Buffer.from(before));
  });
}

test('options keep each kind to its own fields', () => {
  const checked = checkedControlInsertOptions({
    kind: 'textbox',
    box: { width: 1, height: 2, inLine: true },
  });
  assert.deepEqual(checked, {
    kind: 'textbox',
    box: { width: 1, height: 2, x: 0, y: 0, inLine: true, rising: false },
  });
  const resources = { paragraph: 0, character: 0, style: 0 };
  for (const bad of [
    null,
    { kind: 'star', box: floating },
    { kind: 'rectangle', box: floating, resources },
    { kind: 'rectangle', area },
    { kind: 'rectangle', box: { ...floating, rising: true } },
    { kind: 'rectangle', box: { ...floating, height: 0 } },
    { kind: 'line', box: { ...floating, width: 0, height: 0 } },
    { kind: 'ellipse', box: { ...floating, inLine: true } },
    { kind: 'header', box: floating },
    { kind: 'header', area: { ...area, pages: 'first' } },
    { kind: 'textbox', box: floating, resources: { ...resources, extra: 1 } },
  ])
    assert.throws(() => checkedControlInsertOptions(bad));
  assert.equal(checkedControlCaret(null), null);
  assert.throws(() => checkedControlCaret({ section: 0, paragraph: -1 }));
});
