// A new document has no border resource and no page border, and its first paragraph holds the
// settings of the section. What a user does first has to work there too.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createExperimentalHwp5Editor } from '../js/hwp5-editor.mjs';
import { createHwpxEditor } from '../js/hwpx-editor.mjs';
import { createNewDocumentBytes } from '../js/new-document.mjs';

const wasm = await WebAssembly.compile(
  readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm'),
);
async function openHwp5(bytes) {
  const editor = await createExperimentalHwp5Editor(wasm, bytes);
  editor.enableHistoryDefault();
  return editor;
}
async function openHwpx(bytes) {
  const editor = await createHwpxEditor(wasm);
  editor.open(bytes);
  editor.enableHistoryDefault();
  return editor;
}
const place = (editor) => {
  const { owner, ...rest } = editor.inlineObjectOwner({ section: 0, paragraph: 1 });
  return {
    section: 0,
    paragraph: 1,
    owner,
    unit: 0,
    expected_text: rest.expected_text ?? rest.text,
  };
};
const formats = {
  hwp5: {
    first: 0,
    start: 16,
    open: openHwp5,
    save: (editor) => editor.save({ allowStaleLayout: true }).bytes,
    target: (editor) => ({
      reference: editor.currentReferences(0, { count: 1 }).references[0],
      start: 16,
    }),
    type: (editor, paragraph, unit, text) =>
      editor.splice({ section: 0, paragraph, startUnit: unit, endUnit: unit, text }),
  },
  hwpx: {
    first: 1,
    start: 0,
    open: openHwpx,
    save: (editor) => editor.save(),
    target: (editor) => ({ target: place(editor) }),
    type: (editor, paragraph, unit, text) => editor.splice(0, paragraph, unit, 0, text),
  },
};
const line = { style: 'SOLID', width: 12, color: 0 };
const none = { style: 'NONE', width: 10, color: 0 };

for (const [format, api] of Object.entries(formats)) {
  test(`${format}: the pages of a new document take a border`, async () => {
    const editor = await api.open(await createNewDocumentBytes(wasm, format));
    const { offsets, basis } = editor.pageBorder(0);
    assert.deepEqual(
      [offsets, basis],
      [{ left: 1417, right: 1417, top: 1417, bottom: 1417 }, 'page'],
    );
    const lines = { left: line, right: line, top: none, bottom: line };
    const pageBorder = { lines, background: null, offsets, pages: 'all' };
    const result = editor.insertControl({ ...api.target(editor), kind: 'page-border', pageBorder });
    assert.equal(result.application, 'applied', result.error);
    const saved = await api.open(api.save(editor));
    assert.deepEqual(saved.pageBorder(0).lines, lines);
  });

  test(`${format}: Enter behind the first line of a new document keeps its letters`, async () => {
    const editor = await api.open(await createNewDocumentBytes(wasm, format));
    api.type(editor, api.first, api.start, '제목');
    const range = { startUnit: api.start, endUnit: api.start + 2 };
    const { binding, targets } = editor.queryFormatting({
      schemaVersion: 1,
      binding: editor.atomicFormattingCapabilities().binding,
      selectors: [
        { kind: 'original-paragraph', section: 0, paragraph: api.first, ranges: [range] },
      ],
      fields: ['character.size'],
    });
    const patch = { character: { size: 1730 } };
    assert.equal(
      editor.applyFormattingPatch({ schemaVersion: 1, binding, targets, patch }).error,
      undefined,
    );
    editor.splitParagraph({ section: 0, paragraph: api.first, atUnit: range.endUnit });
    api.type(editor, api.first + 1, 0, '나');
    const height = new Map(editor.characterShapes().map((shape) => [shape.id, shape.height]));
    const [run] = editor.characterRanges(0, api.first + 1);
    assert.equal(height.get(run.charShapeId), 1730);
  });
}

test('hwpx: a paragraph that holds a header takes an equation', async () => {
  const fixture = '../legacy/rust/crates/hwp-core/tests/fixtures/headerfooter.hwpx';
  const editor = await openHwpx(readFileSync(new URL(fixture, import.meta.url)));
  const { expected_text: expectedText, unit: start, ...target } = place(editor);
  const equation = { script: 'x over y', width: 1500, height: 2600, baseLine: 66, baseUnit: 1000 };
  const style = { version: 'Equation Version 60', font: 'HancomEQN' };
  const result = editor.insertEquation({ ...target, start, expectedText, ...equation, ...style });
  assert.equal(result.application, 'applied', result.error);
});

test('hwpx: a paragraph with notes and a header splits on each side of a note', async () => {
  const fixture = '../legacy/rust/crates/hwp-core/tests/fixtures/footnote-endnote.hwpx';
  const area = { width: 42520, height: 4252 };
  const notes = ['\ufffc 각주입니다.', '\ufffc 각주 두 번째입니다.'];
  // The header has a paragraph of its own behind the one that holds it.
  for (const [atUnit, texts] of [
    [2, ['각주', '', '참조\ufffc\ufffc', ...notes]],
    [5, ['각주참조\ufffc', '', notes[0], '\ufffc', notes[1]]],
  ]) {
    const editor = await openHwpx(readFileSync(new URL(fixture, import.meta.url)));
    const target = place(editor);
    assert.equal(editor.insertControl({ target, kind: 'header', area }).application, 'applied');
    editor.splitParagraphAnchored({ section: 0, paragraph: 1, atUnit });
    const saved = await openHwpx(editor.save());
    assert.deepEqual(
      texts.map((_, index) => saved.anchorText(0, index + 1)),
      texts,
    );
  }
});

test('hwpx: the first paragraph beside a header splits after typing and keeps the header', async () => {
  const editor = await openHwpx(await createNewDocumentBytes(wasm, 'hwpx'));
  editor.splice(0, 1, 0, 0, '제목글');
  const target = { ...place(editor), unit: 1 };
  const area = { width: 42520, height: 4252 };
  assert.equal(editor.insertControl({ target, kind: 'header', area }).application, 'applied');
  editor.spliceAnchored(0, 1, 2, 0, '가');
  editor.spliceAnchored(0, 2, 0, 0, '머리');
  editor.splitParagraph({ section: 0, paragraph: 1, atUnit: 3 });
  editor.spliceAnchored(0, 1, 3, 0, '나');
  const saved = await openHwpx(editor.save());
  const texts = [1, 2, 3].map((paragraph) => saved.anchorText(0, paragraph));
  assert.deepEqual(texts, ['제목가나', '머리', '글']);
});
