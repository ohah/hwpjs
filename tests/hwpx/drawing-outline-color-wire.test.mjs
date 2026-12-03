import assert from 'node:assert/strict';
import test from 'node:test';
import { createEditor } from '../../packages/core/src/editor/create-editor.ts';
import {
  projectedHwpxDrawingOutlineColor,
  projectedHwp5DrawingOutlineColor,
} from '../../packages/core/src/commands/hwpx-drawing-outline-color.ts';
import {
  createHwpxDrawingOutlineColorApi,
  createHwp5DrawingOutlineColorApi,
} from '../../js/hwpx-drawing-outline-color.mjs';
const target = { kind: 'drawing', section: 0, drawingNode: 31 };
const capture = {
  schemaVersion: 1,
  lease: '17',
  section: 0,
  drawingNode: 31,
  historyRevision: 2,
  colorRgb: 0x010203,
};
const change = { expectedColorRgb: capture.colorRgb, colorRgb: 0x102030 };
function harness(code, value = capture, format = 'hwpx') {
  const prefix = format + '_edit_';
  const create =
    format === 'hwpx' ? createHwpxDrawingOutlineColorApi : createHwp5DrawingOutlineColorApi;
  const bytes = new TextEncoder().encode(JSON.stringify(value)),
    writes = [],
    releases = [];
  let body;
  const api = create({
    check() {},
    memory: {
      copy: () => bytes,
      error: () => Error('NativeOutlineRefused'),
      withBytes(data, cb) {
        body = JSON.parse(new TextDecoder().decode(data));
        return cb(0, data.length);
      },
    },
    wasm: {
      [prefix + 'drawing_outline_color_version']: () => 1,
      [prefix + 'drawing_outline_color_capture'](section, node) {
        assert.deepEqual([section, node], [0, 31]);
        return 1;
      },
      [prefix + 'output_ptr']: () => 0,
      [prefix + 'output_len']: () => bytes.length,
      [prefix + 'output_free']() {},
      [prefix + 'drawing_outline_color_apply'](ptr, len) {
        assert.equal(ptr, 0);
        assert.ok(len);
        writes.push(body);
        return code;
      },
      [prefix + 'drawing_outline_color_release'](ptr, len) {
        assert.equal(ptr, 0);
        assert.ok(len);
        releases.push(body);
        return 1;
      },
    },
  });
  return { api, writes, releases };
}
test('outline color uses exact u24 and independent one-shot completion', () => {
  for (const [code, application] of [
    [0, 'unapplied'],
    [1, 'applied'],
    [2, 'unapplied'],
    [3, 'unknown'],
  ]) {
    const h = harness(code);
    assert.equal(h.api.hwpxDrawingOutlineColorVersion(), 1);
    assert.deepEqual(h.api.captureHwpxDrawingOutlineColor(target), capture);
    assert.throws(() => h.api.applyHwpxDrawingOutlineColor('18', change), /Stale/);
    assert.throws(
      () => h.api.applyHwpxDrawingOutlineColor('17', { ...change, colorRgb: 0x1000000 }),
      /Invalid/,
    );
    assert.throws(
      () => h.api.applyHwpxDrawingOutlineColor('17', { ...change, expectedColorRgb: 0 }),
      /Stale/,
    );
    const input = code === 2 ? { ...change, colorRgb: capture.colorRgb } : change;
    const result = h.api.applyHwpxDrawingOutlineColor('17', input);
    assert.equal(result.nativeCode, code);
    assert.equal(result.application, application);
    assert.deepEqual(h.writes, [{ schemaVersion: 1, lease: '17', ...input }]);
    assert.throws(() => h.api.applyHwpxDrawingOutlineColor('17', input), /Stale/);
  }
  const foreign = harness(1, { ...capture, drawingNode: 32 });
  assert.throws(() => foreign.api.captureHwpxDrawingOutlineColor(target), /BindingMismatch/);
  assert.deepEqual(foreign.releases, [{ schemaVersion: 1, lease: '17' }]);
  const old = createHwpxDrawingOutlineColorApi({ wasm: {}, memory: {}, check() {} });
  assert.equal(old.hwpxDrawingOutlineColorVersion(), 0);
});
test('Core only accepts an exact direct visible line and rejects raw operation', async () => {
  const line = {
    section: 0,
    lineNode: 31,
    anchorNode: 31,
    state: 'located',
    stroke: { color: 0, width: 100, style: 1 },
  };
  assert.equal(projectedHwpxDrawingOutlineColor({ lines: [line] }, target), 0);
  for (const lines of [
    [line, line],
    [{ ...line, groupContext: {} }],
    [{ ...line, anchorNode: 30 }],
    [{ ...line, state: 'reference_located' }],
    [{ ...line, stroke: { ...line.stroke, width: 0 } }],
    [{ ...line, stroke: { ...line.stroke, style: 0 } }],
    [{ ...line, stroke: { ...line.stroke, color: null } }],
  ]) {
    assert.equal(projectedHwpxDrawingOutlineColor({ lines }, target), null);
  }
  assert.equal(
    projectedHwpxDrawingOutlineColor(
      {
        rectangles: [
          { section: 0, drawingNode: 31, anchorNode: 31, source: { group_context: null } },
        ],
      },
      target,
    ),
    null,
  );
  const editor = createEditor({ runtimeFactory: () => assert.fail('no runtime') });
  try {
    for (const name of ['capture', 'apply', 'release']) {
      const kind = 'hwpx-drawing-outline-color-' + name;
      assert.throws(
        () => editor.requestExperimental({ kind, target }, { mutation: true }),
        /UseTypedEditorOperation/,
      );
      await assert.rejects(editor.readResource({ kind, target }), /UseTypedEditorOperation/);
    }
  } finally {
    await editor.dispose();
  }
});

test('HWP5 outline binds the direct line component and preserves canonical RGB', () => {
  const h = harness(1, capture, 'hwp5');
  assert.equal(h.api.hwp5DrawingOutlineColorVersion(), 1);
  assert.deepEqual(h.api.captureHwp5DrawingOutlineColor(target), capture);
  assert.equal(h.api.applyHwp5DrawingOutlineColor(capture.lease, change).nativeCode, 1);
  assert.throws(
    () => h.api.applyHwp5DrawingOutlineColor(capture.lease, change),
    /StaleHwp5DrawingOutlineColorCapture/,
  );
  const owner = { component_node: 31, control_node: 30 };
  const root = {
    section: 0,
    componentNode: 31,
    controlNode: 30,
    anchor: owner,
    source: { ...owner, kind_id: 0x246c696e },
  };
  const line = {
    section: 0,
    lineNode: 32,
    anchorNode: 31,
    state: 'located',
    rawSource: { component_node: 31, owner_node: 30, line_node: 32 },
    stroke: { color: 0xff9900, width: 33, style: 1 },
  };
  const content = { hwp5Drawings: [root], lines: [line] };
  assert.equal(projectedHwp5DrawingOutlineColor(content, target), 0xff9900);
  assert.equal(projectedHwp5DrawingOutlineColor(content, { ...target, drawingNode: 32 }), null);
  assert.equal(
    projectedHwp5DrawingOutlineColor(
      { ...content, lines: [{ ...line, groupContext: {} }] },
      target,
    ),
    null,
  );
  assert.equal(
    projectedHwp5DrawingOutlineColor(
      { ...content, lines: [{ ...line, rawSource: { ...line.rawSource, owner_node: 29 } }] },
      target,
    ),
    null,
  );
});
