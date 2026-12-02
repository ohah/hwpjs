import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { deflateRawSync } from 'node:zlib';
import { createCfbReader } from '../../js/cfb.mjs';
import { createExperimentalHwp5Editor } from '../../js/hwp5-editor.mjs';
import { objectGeometryMessage } from '../../js/object-geometry-edit.mjs';
import { encodeRecord, inspect, records } from './style-preservation/text-record-oracle.mjs';

const path = process.env.HWPJS_TEST_WASM;
const expected = process.env.HWPJS_TEST_WASM_SHA256;
assert(path && /^[a-f0-9]{64}$/u.test(expected ?? ''), 'ExplicitCandidateWasmAndShaRequired');
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const wasm = await readFile(path);
assert.equal(sha256(wasm), expected);
const module = await WebAssembly.compile(wasm);
const source = await readFile(
  new URL('../../apps/docs/docs/public/editor/fixtures/shapeline.hwp', import.meta.url),
);
assert.equal(sha256(source), '3de8278a5598d9b8bb883d2fe4159784f1bb200edbf060ce1f6b8522c91ecd60');

function lineAt(editor, component) {
  const matches = editor
    .drawingLineEndpoints(0)
    .filter((line) => line.component_node === component);
  assert.equal(matches.length, 1);
  return matches[0];
}

function bounds(line) {
  const [[x0, y0], [x1, y1]] = line.points;
  return [Math.min(x0, x1), Math.min(y0, y1), Math.abs(x0 - x1), Math.abs(y0 - y1)];
}

test('HWP5 line size and position preserve its painted origin and the other line', async () => {
  const editor = await createExperimentalHwp5Editor(module, source);
  try {
    editor.enableHistoryV2();
    const selected = lineAt(editor, 13);
    const peer = lineAt(editor, 16);
    const before = editor.objectGeometry({
      kind: 'drawing',
      section: 0,
      node: selected.component_node,
    });
    assert.deepEqual(before.editable, { size: true, position: true, inlinePlacement: false });
    const patch = {
      width: 3200,
      height: 1600,
      horizontalOffset: before.frame.horizontalOffset + 750,
      verticalOffset: before.frame.verticalOffset + 1500,
    };
    const { request } = objectGeometryMessage(before, patch);
    assert.equal(editor.setObjectGeometry(request).application, 'applied');
    assert.equal(editor.historyStats().undoCount, 1);
    assert.throws(() => editor.save(), /LayoutReflowRequired/u);
    const saved = Buffer.from(editor.save({ allowStaleLayout: true }).bytes);
    editor.undo();
    assert.deepEqual(Buffer.from(editor.save().bytes), source);
    editor.redo();
    assert.deepEqual(Buffer.from(editor.save({ allowStaleLayout: true }).bytes), saved);

    const reopened = await createExperimentalHwp5Editor(module, saved);
    try {
      reopened.enableHistoryV2();
      const after = lineAt(reopened, 13);
      const frame = reopened.objectGeometry({
        kind: 'drawing',
        section: 0,
        node: after.component_node,
      });
      assert.deepEqual(frame.frame, { ...before.frame, ...patch });
      const [left, top] = bounds(selected);
      const expectedBounds = [left, top, patch.width, patch.height];
      for (const [index, value] of bounds(after).entries()) {
        assert(Math.abs(value - expectedBounds[index]) < 1e-6);
      }
      assert.deepEqual(after.raw_points, selected.raw_points);
      assert.deepEqual(lineAt(reopened, 16), peer);
    } finally {
      reopened.close();
    }
  } finally {
    editor.close();
  }
});

async function ellipseFixture(arc) {
  const input = inspect(source);
  const rows = records(input.sections[0].bytes);
  assert.equal(rows[16].tag, 76);
  assert.equal(rows[17].tag, 78);
  const component = Buffer.from(rows[16].payload);
  for (const at of [0, 4]) component.write('lle$', at, 4, 'ascii');
  const leaf = Buffer.alloc(60);
  leaf.writeUInt32LE(arc ? 2 : 0);
  for (const [index, value] of [3000, 2000, 4200, 2000, 3000, 3175].entries())
    leaf.writeInt32LE(value, 4 + 4 * index);
  const section = Buffer.concat(
    rows.map((row, index) => {
      if (index === 16) return encodeRecord(76, row.level, component);
      if (index === 17) return encodeRecord(80, row.level, leaf);
      return row.raw;
    }),
  );
  const cfb = await createCfbReader(module);
  cfb.parse(source, { strict: true });
  const document = cfb.document();
  const stream = document.nodes.find((node) => node.kind === 2 && node.name === 'Section0');
  assert(stream);
  stream.content = input.compressed ? deflateRawSync(section) : section;
  return Buffer.from(cfb.write(document));
}

test('HWP5 full ellipse resizes without rewriting its source points and arcs refuse', async () => {
  const input = await ellipseFixture(false);
  const editor = await createExperimentalHwp5Editor(module, input);
  const selector = { kind: 'drawing', section: 0, node: 16 };
  try {
    editor.enableHistoryV2();
    const before = editor.objectGeometry(selector);
    const [ellipse] = editor.drawingEllipsePoints(0);
    const patch = { width: 15100, verticalOffset: before.frame.verticalOffset + 450 };
    assert.equal(
      editor.setObjectGeometry(objectGeometryMessage(before, patch).request).application,
      'applied',
    );
    const saved = Buffer.from(editor.save({ allowStaleLayout: true }).bytes);
    editor.undo();
    assert.deepEqual(Buffer.from(editor.save().bytes), input);
    editor.redo();
    assert.deepEqual(Buffer.from(editor.save({ allowStaleLayout: true }).bytes), saved);
    const reopened = await createExperimentalHwp5Editor(module, saved);
    try {
      reopened.enableHistoryV2();
      const [after] = reopened.drawingEllipsePoints(0);
      assert.deepEqual(after.raw_points, ellipse.raw_points);
      assert.deepEqual(reopened.objectGeometry(selector).frame, { ...before.frame, ...patch });
      const [[cx], [ax]] = after.points;
      const [[oldCenter], [oldAxis]] = ellipse.points;
      assert(Math.abs(2 * Math.abs(cx - ax) - patch.width) < 1e-6);
      assert(Math.abs(cx - Math.abs(cx - ax) - (oldCenter - Math.abs(oldCenter - oldAxis))) < 1e-6);
      assert.deepEqual(
        after.points.map((point) => point[1]),
        ellipse.points.map((point) => point[1]),
      );
      assert.deepEqual(lineAt(reopened, 13), lineAt(editor, 13));
    } finally {
      reopened.close();
    }
  } finally {
    editor.close();
  }
  const arc = await ellipseFixture(true);
  const reader = await createExperimentalHwp5Editor(module, arc);
  try {
    reader.enableHistoryV2();
    assert.throws(() => reader.objectGeometry(selector), /UnsupportedDrawingDeletionOwner/u);
    assert.deepEqual(Buffer.from(reader.save().bytes), arc);
  } finally {
    reader.close();
  }
});

test('HWP5 polygon resize preserves the raw point list, owner and sibling', async () => {
  const base = await createExperimentalHwp5Editor(module, source);
  const original = inspect(source);
  const rows = records(original.sections[0].bytes);
  const [first, second] = lineAt(base, 13).raw_points;
  base.close();
  const leaf = Buffer.alloc(32);
  leaf.writeInt32LE(3);
  for (const [i, value] of [...first, second[0], first[1], ...second].entries())
    leaf.writeInt32LE(value, 4 + 4 * i);
  const component = Buffer.from(rows[13].payload);
  assert.equal(rows[13].tag, 76);
  assert.equal(rows[14].tag, 78);
  for (const at of [0, 4]) component.write('lop$', at, 4, 'ascii');
  const section = Buffer.concat(
    rows.map((row, index) => {
      if (index === 13) return encodeRecord(76, row.level, component);
      if (index === 14) return encodeRecord(82, row.level, leaf);
      return row.raw;
    }),
  );
  const cfb = await createCfbReader(module);
  cfb.parse(source, { strict: true });
  const doc = cfb.document();
  const stream = doc.nodes.find((node) => node.kind === 2 && node.name === 'Section0');
  stream.content = original.compressed ? deflateRawSync(section) : section;
  const input = Buffer.from(cfb.write(doc));
  cfb.close();
  const editor = await createExperimentalHwp5Editor(module, input);
  try {
    editor.enableHistoryV2();
    const selector = { kind: 'drawing', section: 0, node: 13 };
    const before = editor.objectGeometry(selector);
    const [polygon] = editor.drawingPolygonPoints(0, 'observed_i32_points');
    const peer = lineAt(editor, 16);
    const patch = {
      width: 3200,
      height: 1600,
      horizontalOffset: before.frame.horizontalOffset + 750,
    };
    assert.deepEqual(before.editable, { size: true, position: true, inlinePlacement: false });
    assert.equal(
      editor.setObjectGeometry(objectGeometryMessage(before, patch).request).application,
      'applied',
    );
    const saved = Buffer.from(editor.save({ allowStaleLayout: true }).bytes);
    editor.undo();
    assert.deepEqual(Buffer.from(editor.save().bytes), input);
    editor.redo();
    assert.deepEqual(Buffer.from(editor.save({ allowStaleLayout: true }).bytes), saved);
    const [updated] = editor.drawingPolygonPoints(0, 'observed_i32_points');
    assert.deepEqual(updated.raw_points, polygon.raw_points);
    assert.deepEqual(lineAt(editor, 16), peer);
    assert.deepEqual(editor.objectGeometry(selector).frame, { ...before.frame, ...patch });
    const reopened = await createExperimentalHwp5Editor(module, saved);
    try {
      assert.deepEqual(reopened.drawingPolygonPoints(0, 'observed_i32_points'), [updated]);
    } finally {
      reopened.close();
    }
  } finally {
    editor.close();
  }
});
