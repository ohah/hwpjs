// Pictures, equations and charts in the text of boxes, headers, footers and notes.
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
];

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

for (const [format, extension, open] of [
  ['hwp5', 'hwp', openHwp5],
  ['hwpx', 'hwpx', openHwpx],
])
  for (const [name, text] of places)
    test(`${format}: objects go into the text of ${name} (${text})`, async () => {
      const source = fixture(`${name}.${extension}`);
      const row = rowOf(await read(format, source), text);
      for (const kind of ['picture', 'equation', 'chart']) {
        const editor = await open(source);
        if (!editor[kind]) continue;
        const before = editor.save();
        const result = editor[kind](row.paragraph);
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
        editor.undo();
        assert.ok(editor.save().equals(before), `${kind} undo`);
      }
    });
