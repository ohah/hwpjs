// Pictures, equations, charts and shapes in the text of boxes, headers, footers, notes and captions.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createExperimentalHwp5Editor } from '../js/hwp5-editor.mjs';
import { createHwpxEditor } from '../js/hwpx-editor.mjs';
import { previewDrawingOutlineLayers } from '../web/preview/drawing-outline-layers.mjs';
import { layoutHwp5PageContent } from '../web/preview/hwp5-page-layout.mjs';
import { previewLineLayers } from '../web/preview/line-layers.mjs';
import { createPlaceholderPageLayout } from '../web/preview/object-placeholder-layout.mjs';
import { createReaderRuntime } from '../web/preview/reader-runtime.mjs';
import { previewRectangleLayers } from '../web/preview/rectangle-layers.mjs';

const wasm = readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm');
const wasmModule = await WebAssembly.compile(wasm);
const fixture = (name) =>
  readFileSync(new URL(`../legacy/rust/crates/hwp-core/tests/fixtures/${name}`, import.meta.url));
const picture = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
const equation = {
  script: 'x over 2',
  width: 3000,
  height: 2000,
  baseLine: 85,
  baseUnit: 1000,
  version: 'Equation Version 60',
  font: 'HancomEQN',
};
const places = [
  ['textbox', '글상자'],
  ['headerfooter', '머리말'],
  ['headerfooter', '꼬리말'],
  ['footnote-endnote', '각주입니다'],
  ['table-caption', '위 캡션'],
  ['textbox', '캡션'],
];
const shapes = ['rectangle', 'ellipse', 'line', 'triangle', 'arc', 'polygon', 'textbox'];
const box = (kind) => ({
  width: 3000,
  height: 2000,
  inLine: true,
  ...(kind === 'polygon' && {
    points: [
      [0, 0],
      [3000, 1000],
      [1000, 2000],
    ],
  }),
});

async function read(format, bytes) {
  const reader = createReaderRuntime({ wasmModule });
  const reply = await reader.request({ kind: 'load', format, bytes });
  assert.equal(reply.kind, 'load', reply.error);
  return reply.content;
}
const measure = (text) => ({ width: text.length * 9, height: 40 / 3 });
const layouts = {
  hwp5: (content) => layoutHwp5PageContent(content, measure, 20000, { wideTables: true }),
  hwpx: (content) =>
    createPlaceholderPageLayout()(content, measure, 20000, {
      wideTables: true,
      chartDisplay: () => ({ error: 'NoChartDisplay' }),
    }),
};
const rowOf = (content, text) => {
  const rows = content.paragraphs.filter((p) => p.text.replaceAll('\ufffc', '').includes(text));
  assert.equal(rows.length, 1);
  return rows[0];
};

async function openHwpx(bytes) {
  const editor = await createHwpxEditor(wasm);
  editor.open(bytes);
  editor.enableHistoryDefault();
  const target = (paragraph) => {
    const { schemaVersion: _, ...place } = editor.inlineObjectOwner({
      section: 0,
      paragraph: paragraph + 1,
    });
    // The number of a note stands first.
    const unit = place.expected_text.lastIndexOf('\ufffc', 1) + 1;
    return { ...place, unit };
  };
  return {
    save: () => Buffer.from(editor.save()),
    undo: () => editor.undo(),
    picture: (p) =>
      editor.insertImage({ target: target(p), imageBytes: picture, width: 3000, height: 2000 }),
    equation(p) {
      const { expected_text, unit, ...place } = target(p);
      return editor.insertEquation({
        ...place,
        start: unit,
        expectedText: expected_text,
        ...equation,
      });
    },
    shape(p, kind) {
      const { schemaVersion: _, ...place } = target(p);
      return editor.insertControl({ target: place, kind, box: box(kind) });
    },
    chart: (p) =>
      editor.createChart({
        target: target(p),
        size: { width: 9000, height: 5400 },
        data: { categories: ['가', '나'], series: [{ name: '값', values: ['1', '2'] }] },
      }),
  };
}
async function openHwp5(bytes) {
  const editor = await createExperimentalHwp5Editor(wasm, bytes);
  editor.enableHistoryDefault();
  const place = (p) => {
    const reference = editor.currentReferences(0, { count: 1024 }).references[p];
    // The number of a note takes eight units.
    return { reference, start: editor.currentText(reference).charCodeAt(0) === 18 ? 8 : 0 };
  };
  return {
    save: () => Buffer.from(editor.save({ allowStaleLayout: true }).bytes),
    undo: () => editor.undo(),
    picture: (p) =>
      editor.insertImage({ ...place(p), imageBytes: picture, width: 3000, height: 2000 }),
    shape: (p, kind) => editor.insertControl({ ...place(p), kind, box: box(kind) }),
    equation: (p) =>
      editor.insertEquation({
        ...place(p),
        ...equation,
        font: 'HYhwpEQ',
        colorRgb: 0,
        lineMode: false,
      }),
  };
}

test('hwp5: a box goes into a paragraph behind two new page breaks', async () => {
  const editor = await createExperimentalHwp5Editor(wasm, fixture('headerfooter.hwp'));
  editor.enableHistoryDefault();
  const reference = (p) => editor.currentReferences(0, { count: 1024 }).references[p];
  for (const [paragraph, atUnit] of [
    [0, 21],
    [1, 1],
  ]) {
    editor.splitParagraphWithBreak({ section: 0, paragraph, atUnit, kind: 'page' });
    const place = { reference: reference(paragraph + 1), startUnit: 0, endUnit: 0 };
    editor.spliceCurrent({ ...place, text: '가' });
  }
  const placed = editor.insertControl({
    reference: reference(2),
    start: 1,
    kind: 'textbox',
    box: box('textbox'),
  });
  assert.equal(placed.application, 'applied', placed.error);
  const breaks = editor.paragraphFlow(0).map((row) => row.page_break);
  assert.deepEqual(breaks.slice(0, 4), [false, true, true, false]);
});

test('hwp5: a shape in a header stands on every page of the header', async () => {
  for (const [kind, pagesOf] of [
    ['textbox', (content, layout) => previewDrawingOutlineLayers(content, layout).front],
    ['triangle', (content, layout) => previewRectangleLayers(content, layout).front],
    ['line', (content, layout) => previewLineLayers(content, layout, 700).front],
    ['ellipse', (_, layout) => layout.placedEllipses],
  ]) {
    const editor = await createExperimentalHwp5Editor(wasm, fixture('headerfooter.hwp'));
    editor.enableHistoryDefault();
    editor.splitParagraphWithBreak({ section: 0, paragraph: 1, atUnit: 16, kind: 'page' });
    const { paragraph } = editor.paragraphFlow(0).find((flow) => flow.host === 'header');
    const { references } = editor.currentReferences(0, { count: 1024 });
    const request = { reference: references[paragraph], start: 0, kind, box: box(kind) };
    assert.equal(editor.insertControl(request).application, 'applied');
    const content = await read('hwp5', Buffer.from(editor.save({ allowStaleLayout: true }).bytes));
    const layout = layouts.hwp5(content);
    assert.equal(layout.state, 'paginated', layout.error);
    const pages = pagesOf(content, layout).map((item) => item.pageOrdinal);
    assert.deepEqual(pages, [0, 1], kind);
  }
});

for (const [format, extension, open] of [
  ['hwp5', 'hwp', openHwp5],
  ['hwpx', 'hwpx', openHwpx],
])
  for (const [name, text] of places)
    test(`${format}: objects go into the text of ${name} (${text})`, async () => {
      const source = fixture(`${name}.${extension}`);
      const row = rowOf(await read(format, source), text);
      for (const kind of ['picture', 'equation', 'chart', ...shapes]) {
        const editor = await open(source);
        const shape = shapes.includes(kind);
        if (!shape && !editor[kind]) continue;
        const before = editor.save();
        const result = shape ? editor.shape(row.paragraph, kind) : editor[kind](row.paragraph);
        assert.equal(result.application, 'applied', `${kind} ${result.error}`);
        const content = await read(format, editor.save());
        const now = rowOf(content, text);
        // The page shows the number of a note as an object or as a label.
        const marks = (p) =>
          p.text.split('\ufffc').length + (p.automaticNumberPrefixes?.length ?? 0);
        assert.equal(marks(now), marks(row) + 1);
        const layout = layouts[format](content);
        assert.equal(layout.state, 'paginated', `${kind} ${layout.error}`);
        assert.equal(layout.objectPlaceholders?.length ?? 0, 0);
        if (kind === 'chart') assert.equal(layout.chartWrapReservations.length, 1);
        // A box has a place of its own on the page. The other shapes are drawn at their mark.
        if (kind === 'textbox')
          assert.ok(
            layout.placedDrawings.some(
              (item) => item.hostParagraph === now.paragraph && item.rectangle.width === 40,
            ),
          );
        editor.undo();
        assert.ok(editor.save().equals(before), `${kind} undo`);
      }
    });
