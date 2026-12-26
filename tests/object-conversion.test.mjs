import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createExperimentalHwp5Editor } from '../js/hwp5-editor.mjs';
import { createHwpxEditor } from '../js/hwpx-editor.mjs';
import { createNewDocumentBytes } from '../js/new-document.mjs';
import { convertObjectDocument } from '../web/preview/object-conversion.mjs';
import { describeObjects } from '../web/preview/object-description.mjs';
import { createReaderRuntime } from '../web/preview/reader-runtime.mjs';

const wasm = await WebAssembly.compile(
  readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm'),
);
const equation = {
  script: 'x over y',
  width: 3000,
  height: 2000,
  baseLine: 60,
  baseUnit: 1000,
  version: 'Equation Version 60',
  font: 'HYhwpEQ',
};
const shapes = [
  [
    'ellipse',
    {
      width: 5000,
      height: 3000,
      x: 9000,
      y: 9000,
      look: { fill: null, lineColor: 0x3366cc, lineWidth: 100, wrap: 'behind-text' },
    },
  ],
  [
    'line',
    {
      width: 4000,
      height: 2000,
      x: 30000,
      y: -500,
      rising: true,
      arrow: 'end',
    },
  ],
  ['rectangle', { width: 5000, height: 3000, inLine: true, corner: 20, look: { fill: 0xffcc66 } }],
  [
    'polygon',
    {
      width: 4000,
      height: 4000,
      x: 20000,
      y: 9000,
      points: [
        [0, 0],
        [4000, 0],
        [2000, 4000],
        [0, 0],
      ],
      look: { lineStyle: 'dash' },
    },
  ],
  [
    'textbox',
    { width: 8000, height: 4000, x: 100, y: 200, look: { down: 'para', across: 'column' } },
  ],
];
async function read(format, bytes) {
  const runtime = createReaderRuntime({ wasmModule: wasm });
  await runtime.request({ kind: 'load', format, bytes: bytes.slice() });
  return (await runtime.request({ kind: 'enable' })).content;
}
async function open(format, bytes) {
  if (format === 'hwp5') return createExperimentalHwp5Editor(wasm, bytes);
  const editor = await createHwpxEditor(wasm);
  editor.open(bytes);
  return editor;
}
/** An equation and one shape of each kind, in a new document. */
async function document(format) {
  const h5 = format === 'hwp5',
    unit = (index) => (h5 ? 16 + 8 * index : index);
  const editor = await open(format, await createNewDocumentBytes(wasm, format));
  editor.enableHistoryDefault();
  const place = (index) => {
    if (h5)
      return {
        reference: editor.currentReferences(0, { count: 1 }).references[0],
        start: unit(index),
      };
    const { schemaVersion: _, ...owner } = editor.inlineObjectOwner({ section: 0, paragraph: 1 });
    return { target: { ...owner, unit: index } };
  };
  const { target, ...at } = place(0);
  const { expected_text: expectedText, unit: start, ...owner } = target ?? {};
  editor.insertEquation({
    ...(h5 ? { ...at, colorRgb: 0, lineMode: false } : { ...owner, start, expectedText }),
    ...equation,
  });
  for (const [index, [kind, box]] of shapes.entries())
    assert.equal(editor.insertControl({ ...place(index + 1), kind, box }).application, 'applied');
  const bytes = h5 ? editor.save({ allowStaleLayout: true }).bytes : editor.saveForDisplay();
  editor.close();
  const [object, ...others] = [equation, ...shapes].map((_, index) => ({
    section: 0,
    paragraph: h5 ? 0 : 1,
    unit: unit(index),
  }));
  return { bytes, object, others };
}
async function described(format, { bytes, object, others = [] }) {
  const editor = await open(format, bytes);
  const specs = describeObjects(
    await read(format, bytes),
    editor,
    [object, ...others].map((place) => place.unit),
    () => ({}),
  );
  editor.close();
  // Each format has numbers and settings of its own for the paragraphs.
  return specs.map((spec) => ({
    ...spec,
    ...(spec.lines && { lines: spec.lines.map(({ runs, shape }) => [runs, shape.look]) }),
  }));
}

for (const [from, to] of [
  ['hwp5', 'hwpx'],
  ['hwpx', 'hwp5'],
])
  test(`${from}: an equation and simple shapes go into ${to}`, async () => {
    const source = await document(from);
    const copied = await convertObjectDocument(wasm, { from, to, ...source }, read);
    assert.equal(copied.skipped, undefined);
    const [before, after] = [await described(from, source), await described(to, copied)];
    assert.equal(before.length, 6);
    assert.deepEqual(after, before);
  });

for (const [from, to, suffix, unit] of [
  ['hwp5', 'hwpx', 'hwp', 24],
  ['hwpx', 'hwp5', 'hwpx', 1],
])
  test(`${from}: a box keeps its text in ${to}`, async () => {
    const bytes = readFileSync(`legacy/rust/crates/hwp-core/tests/fixtures/shaperect.${suffix}`);
    const object = { section: 0, paragraph: from === 'hwp5' ? 0 : 1, unit };
    const source = { bytes: new Uint8Array(bytes), object };
    const copied = await convertObjectDocument(wasm, { from, to, ...source }, read);
    const [spec] = await described(to, copied);
    assert.equal(spec.kind, 'textbox');
    assert.equal(spec.stroke.style, 3);
    assert.deepEqual(
      spec.lines.map(([runs]) => runs.map((run) => run.text).join('')),
      ['글 상자'],
    );
  });

test('an object that only its own format can hold stays out', async () => {
  const bytes = await createNewDocumentBytes(wasm, 'hwpx');
  await assert.rejects(
    convertObjectDocument(
      wasm,
      { from: 'hwpx', to: 'hwp5', bytes, object: { section: 0, paragraph: 1, unit: 0 } },
      read,
    ),
    /ObjectHasNoOtherFormat/,
  );
});
