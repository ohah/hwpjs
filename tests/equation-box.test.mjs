import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { equationRoom, equationBoxWithin } from '../web/preview/equation-room.mjs';
import { createReaderRuntime } from '../web/preview/reader-runtime.mjs';

const wasmModule = await WebAssembly.compile(
  readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm'),
);
// The widths of the equation font are known. The canvas only has to answer.
const context = {
  save() {},
  restore() {},
  measureText: (text) => ({
    width: text.length * 8,
    actualBoundingBoxAscent: 9,
    actualBoundingBoxDescent: 3,
  }),
};
globalThis.OffscreenCanvas ??= class {
  getContext = () => context;
};
async function open(format, bytes) {
  const runtime = createReaderRuntime({ wasmModule });
  let content;
  const send = async (message) => {
    const reply = await runtime.request(message);
    if (reply.error) throw Error(reply.error);
    if (reply.content?.paragraphs) content = reply.content;
    return reply;
  };
  await send({ kind: 'load', format, bytes: new Uint8Array(bytes) });
  await send({ kind: 'enable' });
  const paints = () => content.paragraphs.flatMap((row) => row.equationPaint ?? []);
  return { send, paints };
}
const latex = (name) => readFileSync(`legacy/rust/crates/hwp-core/tests/fixtures/${name}`);
const boxOf = ({ sourceStyle }) => [
  Number(sourceStyle.source_size.width),
  Number(sourceStyle.source_size.height),
  Number(sourceStyle.base_line),
];

for (const [format, name] of [
  ['hwpx', 'latex.hwpx'],
  ['hwp5', 'latex.hwp'],
])
  test(`${format}: an equation takes the size of its new script, in one step`, async () => {
    const { send, paints } = await open(format, latex(name));
    const [{ node, sourceStyle }] = paints();
    const before = boxOf(paints()[0]);
    const script = '{a+b+c+d+e+f+g+h} over {2}';
    const { box } = await send({
      kind: 'equation-box',
      script,
      font: sourceStyle.font,
      baseUnit: sourceStyle.base_unit,
    });
    assert.ok(box.width > 3000 && box.height > 2000);
    if (format === 'hwpx') {
      const { equation } = await send({
        kind: 'equation-script-query',
        requestId: 1,
        section: 0,
        node,
      });
      await send({
        kind: 'equation-script-set',
        requestId: 2,
        section: 0,
        node,
        before: equation.value,
        expectedRevision: equation.revision,
        value: script,
      });
    } else {
      const { equationScriptCapture } = await send({
        kind: 'hwp5-equation-script-capture',
        section: 0,
        equationNode: node,
        layout: 'version-only',
      });
      const { leaseKey } = equationScriptCapture;
      await send({ kind: 'hwp5-equation-script-edit', leaseKey, script });
    }
    const expected = [box.width, box.height, box.baseLine];
    assert.deepEqual(boxOf(paints()[0]), expected);
    const { bytes } = await send({
      kind: 'save',
      ...(format === 'hwp5' && { allowStaleLayout: true }),
    });
    const again = await open(format, bytes);
    assert.deepEqual(boxOf(again.paints()[0]), expected);
    await send({ kind: 'undo' });
    assert.deepEqual(boxOf(paints()[0]), before);
  });

test('an equation of a cell is no wider than the cell', () => {
  const content = {
    paragraphs: [
      { section: 0, equations: [{ node: 5 }], tableCell: { tableNode: 1, listNode: 2 } },
      { section: 0, equations: [{ node: 6 }] },
    ],
    tables: [
      {
        section: 0,
        tableNode: 1,
        cells: [{ listNode: 2, width: 4000, sourceMargin: { margin: [510, 490, 0, 0] } }],
      },
    ],
  };
  assert.equal(equationRoom(content, 0, 5), 3000);
  assert.equal(equationRoom(content, 0, 6), null);
  const table = content.tables[0];
  table.sourceGeometry = { in_margin: [45, 55, 0, 0] };
  const cell = table.cells[0];
  cell.sourceMargin = { has_margin: true, margin: [-1, 0xffffffff, 0, 0] };
  assert.equal(equationRoom(content, 0, 5), 4000);
  cell.sourceMargin.has_margin = false;
  assert.equal(equationRoom(content, 0, 5), 3900);
  cell.sourceMargin = { has_margin: true, margin: [-2, 0, 0, 0] };
  assert.equal(equationRoom(content, 0, 5), null);
  const box = { width: 3500, height: 1000, baseLine: 85 };
  assert.deepEqual(equationBoxWithin(box, 3000), { ...box, width: 3000 });
  assert.equal(equationBoxWithin(box, null), box);
});
