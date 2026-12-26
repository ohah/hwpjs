import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createExperimentalHwp5Editor } from '../js/hwp5-editor.mjs';
import { createHwpxEditor } from '../js/hwpx-editor.mjs';
import { layoutHwp5PageContent } from '../web/preview/hwp5-page-layout.mjs';
import { createPlaceholderPageLayout } from '../web/preview/object-placeholder-layout.mjs';
import { createReaderRuntime } from '../web/preview/reader-runtime.mjs';

const wasm = readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm');
const wasmModule = await WebAssembly.compile(wasm);
const fixture = (name) =>
  readFileSync(new URL(`../legacy/rust/crates/hwp-core/tests/fixtures/${name}`, import.meta.url));

const formats = {
  async hwpx(bytes) {
    const editor = await createHwpxEditor(wasm);
    editor.open(bytes);
    editor.enableHistoryDefault();
    return {
      undo: () => editor.undo(),
      save: () => editor.save(),
      type: ({ section, paragraph }, unit, text) =>
        editor.spliceAnchored(section, paragraph + 1, unit, 0, text),
      insert({ section, paragraph, unit }, options) {
        const { owner, ...place } = editor.inlineObjectOwner({ section, paragraph: paragraph + 1 });
        const expected_text = place.expected_text ?? place.text;
        const target = { section, paragraph: paragraph + 1, owner, unit, expected_text };
        return editor.insertControl({ target, ...options });
      },
    };
  },
  async hwp5(bytes) {
    const editor = await createExperimentalHwp5Editor(wasm, bytes);
    editor.enableHistoryDefault();
    return {
      undo: () => editor.undo(),
      save() {
        const saved = editor.save({ allowStaleLayout: true });
        return saved.bytes ?? saved;
      },
      type({ section, paragraph, text: before }, unit, text) {
        const { references } = editor.currentReferences(section, { count: 1024 });
        const at = unit + 7 * (before.slice(0, unit).split('\ufffc').length - 1);
        editor.spliceCurrent({
          reference: references[paragraph],
          startUnit: at,
          endUnit: at,
          text,
        });
      },
      insert({ section, paragraph, unit, text }, options) {
        const { references } = editor.currentReferences(section, { count: 1024 });
        // An object takes eight units of the stored text.
        const start = unit + 7 * (text.slice(0, unit).split('\ufffc').length - 1);
        return editor.insertControl({ reference: references[paragraph], start, ...options });
      },
    };
  },
};

async function open(format, name) {
  const source = fixture(`${name}.${format === 'hwp5' ? 'hwp' : 'hwpx'}`);
  const document = await formats[format](source);
  const content = async () => {
    const bytes = new Uint8Array(document.save());
    return (await createReaderRuntime({ wasmModule }).request({ kind: 'load', format, bytes }))
      .content;
  };
  return { ...document, source, content };
}
const rowAt = (content, { section, paragraph }) =>
  content.paragraphs.find((row) => row.section === section && row.paragraph === paragraph);

for (const format of Object.keys(formats)) {
  test(`${format}: a table takes one caption, with its number among all tables`, async () => {
    const document = await open(format, 'sample-5017');
    const before = await document.content();
    const number = (row) => row.automaticNumbers[0].source.values.num;
    // Hangul counts every table: the only caption of this file already has the number 3.
    const kept = before.paragraphs.filter((row) => row.text.startsWith('표 \ufffc'));
    assert.deepEqual(kept.map(number), [3]);
    const place = before.tables
      .filter((table) => !rowAt(before, { ...table, paragraph: table.hostParagraph }).tableCell)
      .map((table) => ({
        section: table.section,
        paragraph: table.hostParagraph,
        unit: table.anchorUnit,
        text: rowAt(before, { ...table, paragraph: table.hostParagraph }).text,
      }))[0];
    const result = document.insert(place, { kind: 'caption', caption: {} });
    assert.equal(result.application, 'applied', result.error);
    const after = await document.content();
    assert.equal(rowAt(after, result.controlCaret).text, '표 \ufffc ');
    assert.equal(after.paragraphs.length, before.paragraphs.length + 1);
    assert.equal(after.tables.length, before.tables.length);
    const captions = after.paragraphs.filter((row) => row.text.startsWith('표 \ufffc'));
    assert.deepEqual(captions.map(number), [1, 3]);
    const again = document.insert(place, { kind: 'caption', caption: { side: 'top' } });
    assert.deepEqual([again.application, again.error], ['unapplied', 'ControlCaptionExists']);
    document.undo();
    assert.deepEqual(Buffer.from(document.save()), Buffer.from(document.source));
  });

  test(`${format}: the pages show the caption of an equation behind its paragraph`, async () => {
    const document = await open(format, 'latex');
    const before = await document.content();
    const row = before.paragraphs.find((item) => item.equations?.length);
    const place = { ...row, unit: row.equations[0].unit };
    const result = document.insert(place, { kind: 'caption', caption: {} });
    assert.equal(result.application, 'applied', result.error);
    const after = await document.content();
    const caption = rowAt(after, result.controlCaret);
    assert.match(caption.text, /^수식 \ufffc $/);
    assert.match(caption.selectionOwner, /^section:0:drawing:\d+:caption:list:\d+$/);
    const layoutPages = format === 'hwp5' ? layoutHwp5PageContent : createPlaceholderPageLayout();
    const layout = layoutPages(after, () => ({ width: 9, height: 13 }));
    assert.equal(layout.state, 'paginated', layout.error);
    const shown = layout.rows.map(({ paragraph }) => paragraph);
    assert.ok(shown.indexOf(row.paragraph) < shown.indexOf(row.paragraph + 1));
    document.type(caption, caption.text.length, '넓이');
    assert.equal(rowAt(await document.content(), caption).text, '수식 \ufffc 넓이');
    document.undo();
    document.undo();
    assert.deepEqual(Buffer.from(document.save()), Buffer.from(document.source));
  });

  test(`${format}: a click field holds its guide or the text it goes around`, async () => {
    const document = await open(format, 'noori');
    const { paragraphs } = await document.content();
    const guide = '이름을 적으세요';
    for (const cell of [false, true]) {
      const row = paragraphs.find(
        (p) => !p.drawingText && !p.tableCell === !cell && /^[가-힣 □]{4}/.test(p.text),
      );
      for (const length of [0, 2]) {
        const clickField = { guide, name: '성명', help: '도움말', length };
        const result = document.insert({ ...row, unit: 1 }, { kind: 'click-field', clickField });
        assert.deepEqual([result.application, result.controlCaret], ['applied', null]);
        const [text] = [rowAt(await document.content(), row).text];
        const inside = length ? row.text.slice(1, 1 + length) : guide;
        const marked = `${row.text[0]}«${inside}»${row.text.slice(1 + length)}`;
        // The marks have a place in the text of HWP5 only.
        assert.equal(text, format === 'hwp5' ? marked : marked.replace(/[«»]/g, ''));
        document.undo();
      }
    }
    for (const clickField of [{ guide: '' }, { guide: 'a\nb' }, { guide, length: -1 }])
      assert.throws(
        () => document.insert({ ...paragraphs[0], unit: 0 }, { kind: 'click-field', clickField }),
        /InvalidControlInsert/,
      );
    assert.deepEqual(Buffer.from(document.save()), Buffer.from(document.source));
  });
}
