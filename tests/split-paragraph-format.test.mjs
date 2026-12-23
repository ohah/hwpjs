// A paragraph made by a split takes formatting wherever it stands: in the body, a cell, a note,
// a header, a caption or a text box. Both formats go through the formatting query and patch that
// the dialogs use.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { inflateRawSync } from 'node:zlib';
import { createExperimentalHwp5Editor } from '../js/hwp5-editor.mjs';
import { createHwpxEditor } from '../js/hwpx-editor.mjs';

const root = new URL('../', import.meta.url);
const wasm = await WebAssembly.compile(
  await readFile(process.env.HWPJS_TEST_WASM ?? new URL('packages/hwpjs/dist/hwpjs.wasm', root)),
);
const fixture = (name) => readFile(new URL('apps/docs/docs/public/editor/fixtures/' + name, root));

const formats = {
  hwp5: {
    first: 0,
    open: (bytes) => createExperimentalHwp5Editor(wasm, bytes),
    text: (editor, paragraph) => editor.text(0, paragraph).replace(/\r$/, ''),
    save: (editor) => Buffer.from(editor.save({ allowStaleLayout: true }).bytes),
    splitAtEnd: (editor, paragraph) =>
      editor.splitParagraph({
        section: 0,
        paragraph,
        atUnit: formats.hwp5.text(editor, paragraph).length,
      }),
    type: (editor, paragraph, text) =>
      editor.splice({ section: 0, paragraph, startUnit: 0, endUnit: 0, text }),
  },
  hwpx: {
    first: 1,
    open: async (bytes) => {
      const editor = await createHwpxEditor(wasm);
      editor.open(bytes);
      return editor;
    },
    text: (editor, paragraph) => editor.anchorText(0, paragraph),
    save: (editor) => Buffer.from(editor.save()),
    splitAtEnd: (editor, paragraph) => {
      if (editor.canEdit(0, paragraph)) {
        const row = editor.paragraphTextSnapshot(0).find((item) => item.paragraph === paragraph);
        editor.splitParagraph({ section: 0, paragraph, atUnit: row.text.length });
      } else {
        const atUnit = editor.anchorText(0, paragraph).length;
        editor.splitParagraphAnchored({ section: 0, paragraph, atUnit });
      }
    },
    type: (editor, paragraph, text) => {
      if (editor.canEdit(0, paragraph)) editor.splice(0, paragraph, 0, 0, text);
      else editor.spliceAnchored(0, paragraph, 0, 0, text);
    },
  },
};

const patch = (editor, paragraph, endUnit) => {
  const query = editor.queryFormatting({
    schemaVersion: 1,
    binding: editor.atomicFormattingCapabilities().binding,
    selectors: [
      { kind: 'original-paragraph', section: 0, paragraph, ranges: [{ startUnit: 0, endUnit }] },
    ],
    fields: ['character.size', 'paragraph.alignment'],
  });
  return editor.applyFormattingPatch({
    schemaVersion: 1,
    binding: query.binding,
    targets: query.targets,
    patch: { character: { size: 1730 }, paragraph: { alignment: 'RIGHT' } },
  });
};
const sizes = (editor, paragraph) => {
  const height = new Map(editor.characterShapes().map((shape) => [shape.id, shape.height]));
  return editor
    .characterRanges(0, paragraph)
    .filter((row) => row.end > row.start)
    .map((row) => height.get(row.charShapeId));
};

// Paragraph numbers count from the body's first paragraph, 0.
for (const [name, place, paragraph] of [
  ['headerfooter', 'body', 0],
  ['footnote-endnote', 'footnote', 1],
  ['footnote-endnote', 'endnote', 4],
  ['headerfooter', 'header', 2],
  ['headerfooter', 'footer', 3],
  ['table', 'cell', 1],
  ['table-caption', 'caption', 1],
  ['textbox', 'text box', 1],
])
  for (const [format, api] of Object.entries(formats))
    test(`${format} ${place}: the paragraph made by a split takes formatting`, async () => {
      const editor = await api.open(await fixture(name + (format === 'hwpx' ? '.hwpx' : '.hwp')));
      let again;
      try {
        editor.enableHistoryV2();
        const first = paragraph + api.first;
        const before = api.text(editor, first);
        api.splitAtEnd(editor, first);
        // Nested paragraphs of the split one stand between the two halves.
        let made = first + 1;
        while (api.text(editor, made) !== '') made += 1;
        api.type(editor, made, '새 문단');
        const typed = api.save(editor);

        assert.equal(patch(editor, made, 4).changed, true);
        assert.equal(sizes(editor, made)[0], 1730);
        again = await api.open(api.save(editor));
        assert.equal(api.text(again, first), before);
        assert.equal(api.text(again, made), '새 문단');
        assert.equal(sizes(again, made)[0], 1730);

        editor.undo();
        assert.deepEqual(api.save(editor), typed);
      } finally {
        again?.close();
        editor.close();
      }
    });

const sectionXml = (bytes) => {
  let end = bytes.length - 22;
  while (bytes.readUInt32LE(end) !== 0x06054b50) end--;
  let count = bytes.readUInt16LE(end + 10);
  for (let at = bytes.readUInt32LE(end + 16); count--;) {
    const size = bytes.readUInt16LE(at + 28);
    if (bytes.toString('utf8', at + 46, at + 46 + size) === 'Contents/section0.xml') {
      const local = bytes.readUInt32LE(at + 42);
      const start = local + 30 + bytes.readUInt16LE(local + 26) + bytes.readUInt16LE(local + 28);
      const data = bytes.subarray(start, start + bytes.readUInt32LE(at + 20));
      return (bytes.readUInt16LE(at + 10) === 8 ? inflateRawSync(data) : data).toString('utf8');
    }
    at += 46 + size + bytes.readUInt16LE(at + 30) + bytes.readUInt16LE(at + 32);
  }
  throw Error('MissingSection');
};
// Everything but the runs and their text, which are what a style changes.
const structure = (bytes) =>
  sectionXml(bytes)
    .replace(/<hp:linesegarray>.*?<\/hp:linesegarray>/gs, '')
    .replace(/<\/?hp:(run|t)(\s[^>]*)?\/?>/g, '');

for (const [name, paragraph] of [
  ['footnote-endnote.hwpx', 1],
  ['footnote-endnote.hwpx', 2],
  ['headerfooter.hwpx', 3],
  ['example.hwpx', 1],
])
  test(`${name} ${paragraph}: section settings and notes stay with one half of a split`, async () => {
    const editor = await formats.hwpx.open(await fixture(name));
    try {
      editor.enableHistoryV2();
      const text = editor.anchorText(0, paragraph);
      for (const atUnit of [text.length, Math.floor(text.length / 2), 0]) {
        editor.splitParagraphAnchored({ section: 0, paragraph, atUnit });
        let made = paragraph + 1;
        while (editor.anchorText(0, made) !== text.slice(atUnit)) made += 1;
        editor.spliceAnchored(0, made, 0, 0, '새 글');
        const want = structure(formats.hwpx.save(editor));
        for (const at of [made, paragraph]) {
          const endUnit = editor.characterRanges(0, at).at(-1).end;
          if (!endUnit) continue;
          for (const startUnit of [0, endUnit - 1]) {
            editor.setCharacterProperties({
              section: 0,
              paragraph: at,
              startUnit,
              endUnit,
              properties: { size: 1730 },
            });
            assert.equal(structure(formats.hwpx.save(editor)), want);
            editor.undo();
          }
        }
        editor.undo();
        editor.undo();
      }
    } finally {
      editor.close();
    }
  });
