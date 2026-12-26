import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { deflateSync } from 'node:zlib';
import { createExperimentalHwp5Editor } from '../js/hwp5-editor.mjs';
import { createHwpxEditor } from '../js/hwpx-editor.mjs';
import { createNewDocumentBytes } from '../js/new-document.mjs';
import { convertObjectDocument } from '../web/preview/object-conversion.mjs';
import { describeObjects, shapeNodeAt } from '../web/preview/object-description.mjs';
import { groupMembers } from '../web/preview/object-details.mjs';
import { floatingObjects } from '../web/preview/object-arrangement.mjs';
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

/** Shapes in a group and turned ones beside it, and what the other format has to show of them. */
const turnedShapes = [
  ['rectangle', { width: 5000, height: 3000, x: 3000, y: 20000, corner: 20 }],
  ['line', { width: 4000, height: 2000, x: 9000, y: 20000, rising: true }],
  [
    'curve',
    {
      width: 4000,
      height: 3000,
      x: 14000,
      y: 20000,
      points: [
        [0, 3000],
        [2000, 0],
        [4000, 3000],
      ],
    },
  ],
  ['arc', { width: 4000, height: 3000, x: 19000, y: 20000, quadrant: 'top-right' }],
  ['ellipse', { width: 5000, height: 2000, x: 24000, y: 20000, look: { fill: 0x3366cc } }],
];
for (const [from, to] of [
  ['hwp5', 'hwpx'],
  ['hwpx', 'hwp5'],
])
  test(`${from}: a group, a curve, an arc and turned shapes go into ${to}`, async () => {
    const h5 = from === 'hwp5',
      unit = (index) => (h5 ? 16 + 8 * index : index);
    const runtime = createReaderRuntime({ wasmModule: wasm });
    const ask = async (message) => {
      const reply = await runtime.request(message);
      assert.equal(reply.error, undefined, reply.error);
      return reply;
    };
    await ask({ kind: 'load', format: from, bytes: await createNewDocumentBytes(wasm, from) });
    let { content } = await ask({ kind: 'enable' });
    const edit = async (...edits) => {
      ({ content } = await ask({ kind: 'edit-objects', edits }));
    };
    const change = (name, node, more) =>
      edit({ action: 'rewrite', change: name, section: 0, node, ...more });
    for (const [index, [kind, box]] of [...turnedShapes, ...turnedShapes].entries())
      await edit({
        action: 'insert',
        section: 0,
        paragraph: 0,
        unit: unit(index),
        options: { kind, box },
      });
    const objects = () => floatingObjects(content, 0);
    // The rectangle and the ellipse of either set.
    for (const index of [0, 4, 5, 9])
      await change('turn-to', objects()[index].node, { value: 30 + index });
    await change('flip-horizontal', objects()[9].node);
    await change('group', objects()[0].node, {
      members: objects()
        .slice(0, 5)
        .map(({ node }, index) => ({ node, x: index * 6000, y: 0 })),
    });
    const { bytes } = await ask({ kind: 'save', allowStaleLayout: true });
    const [object, ...others] = Array.from({ length: 6 }, (_, index) => ({
      section: 0,
      paragraph: h5 ? 0 : 1,
      unit: unit(index),
    }));
    const source = { bytes, object, others };
    const copied = await convertObjectDocument(wasm, { from, to, ...source }, read);
    assert.equal(copied.skipped, undefined);
    const [before, after] = [await described(from, source), await described(to, copied)];
    assert.deepEqual(
      before.map(({ kind }) => kind),
      ['group', 'rectangle', 'line', 'curve', 'arc', 'ellipse'],
    );
    assert.equal(before[0].members.length, 5);
    assert.deepEqual(before[5].place.turn, { angle: 321, flip: [true, false] });
    // A box of a turned shape can be a unit wider.
    const near = (left, right) => {
      if (typeof left === 'number' && typeof right === 'number')
        return assert.ok(Math.abs(left - right) <= 2, `${left} is not ${right}`);
      if (!left || typeof left !== 'object') return assert.equal(right, left);
      assert.deepEqual(Object.keys(right), Object.keys(left));
      for (const key of Object.keys(left)) near(left[key], right[key]);
    };
    near(before, after);
  });

for (const [from, to, suffix, unit] of [
  ['hwp5', 'hwpx', 'hwp', 16],
  ['hwpx', 'hwp5', 'hwpx', 0],
])
  test(`${from}: a group keeps its picture in ${to}`, async () => {
    const bytes = readFileSync(
      `legacy/rust/crates/hwp-core/tests/fixtures/shapecontainer-2.${suffix}`,
    );
    const object = { section: 0, paragraph: from === 'hwp5' ? 0 : 1, unit };
    const source = { bytes: new Uint8Array(bytes), object };
    const copied = await convertObjectDocument(wasm, { from, to, ...source }, read);
    const [[before], [after]] = [await described(from, source), await described(to, copied)];
    assert.deepEqual(
      after.members.map(({ kind }) => kind),
      before.members.map(({ kind }) => kind),
    );
    const [old, now] = [before, after].map(({ members }) =>
      members.find(({ kind }) => kind === 'picture'),
    );
    assert.deepEqual([now.place, now.picture.bytes], [old.place, old.picture.bytes]);
  });

/** One black point beside a white one. */
const twoPoints = () => {
  const table = Array.from({ length: 256 }, (_, n) => {
    for (let bit = 0; bit < 8; bit++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
    return n >>> 0;
  });
  const chunk = (name, data) => {
    const body = Buffer.concat([Buffer.from(name), data]),
      out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length);
    body.copy(out, 4);
    const sum = body.reduce((crc, byte) => table[(crc ^ byte) & 255] ^ (crc >>> 8), 0xffffffff);
    out.writeUInt32BE((sum ^ 0xffffffff) >>> 0, body.length + 4);
    return out;
  };
  const head = Buffer.from([0, 0, 0, 2, 0, 0, 0, 1, 8, 0, 0, 0, 0]);
  return new Uint8Array(
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]),
      chunk('IHDR', head),
      chunk('IDAT', deflateSync(Buffer.from([0, 0, 255]))),
      chunk('IEND', Buffer.alloc(0)),
    ]),
  );
};
for (const [from, to] of [
  ['hwp5', 'hwpx'],
  ['hwpx', 'hwp5'],
])
  test(`${from}: a group of nothing but pictures goes into ${to} with its place and its crop`, async () => {
    const h5 = from === 'hwp5',
      unit = (index) => (h5 ? 16 + 8 * index : index);
    const editor = await open(from, await createNewDocumentBytes(wasm, from));
    editor.enableHistoryDefault();
    const save = () =>
      new Uint8Array(h5 ? editor.save({ allowStaleLayout: true }).bytes : editor.saveForDisplay());
    const place = (index) => {
      if (h5)
        return {
          reference: editor.currentReferences(0, { count: 1 }).references[0],
          start: unit(index),
        };
      const { schemaVersion: _, ...owner } = editor.inlineObjectOwner({ section: 0, paragraph: 1 });
      return { target: { ...owner, unit: index } };
    };
    const image = { imageBytes: twoPoints(), width: 6000, height: 3000 };
    for (const index of [0, 1]) editor.insertImage({ ...place(index), ...image });
    const { pictures } = await read(from, save());
    const own = h5 ? pictures[0].recordNode : pictures[0].pictureNode;
    const { leaseKey } = editor.capturePictureCrop({ section: 0, pictureNode: own });
    editor.commitPictureCrop({ leaseKey, crop: { left: 0, top: 0, right: 75, bottom: 75 } });
    const box = { width: 1000, height: 1000, x: 9000, y: 8000 };
    editor.insertControl({ ...place(2), kind: 'rectangle', box });
    const nodes = async () => {
      const content = await read(from, save());
      return [0, 1, 2].map((index) => shapeNodeAt(content, unit(index)));
    };
    const rewrite = (action, node, values) =>
      editor.rewriteSection({
        section: 0,
        action,
        node,
        historyRevision: editor.historyRevision(),
        ...values,
      });
    for (const index of [0, 1]) rewrite('stand', (await nodes())[index], { value: 0 });
    const [left, right, helper] = await nodes();
    rewrite('group', helper, {
      members: [
        { node: helper, x: 0, y: 0 },
        { node: left, x: 0, y: 0 },
        { node: right, x: 7000, y: 500 },
      ],
    });
    const object = { section: 0, paragraph: h5 ? 0 : 1, unit: unit(0) };
    let source = { bytes: save(), object };
    // The rectangle only told from where the place is measured.
    const shown = await read(from, source.bytes),
      group = shapeNodeAt(shown, unit(0));
    const inside = groupMembers(shown, { section: 0, drawingNode: group }).at(-1).nodes[0];
    rewrite('part-remove', group, { inside });
    source = { bytes: save(), object };
    editor.close();
    const copied = await convertObjectDocument(wasm, { from, to, ...source }, read);
    const [[before], [after]] = [await described(from, source), await described(to, copied)];
    assert.equal(before.members.length, 2);
    assert.deepEqual([before.place.x, before.place.y], [9000, 8000]);
    assert.deepEqual(after, before);
    assert.deepEqual(after.members[0].picture.crop, [0, 0, 75, 75]);
    assert.equal(after.members[1].picture.crop, null);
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
