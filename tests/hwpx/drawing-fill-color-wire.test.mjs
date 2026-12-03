import assert from 'node:assert/strict';
import test from 'node:test';
import { createEditor } from '../../packages/core/src/editor/create-editor.ts';
import {
  projectedHwpxDrawingFillColor,
  projectedHwp5DrawingFillColor,
} from '../../packages/core/src/commands/hwpx-drawing-outline-color.ts';
import {
  createHwpxDrawingFillColorApi,
  createHwpxDrawingOutlineColorApi,
} from '../../js/hwpx-drawing-outline-color.mjs';
const target = { kind: 'drawing', section: 0, drawingNode: 31 };
const capture = {
  schemaVersion: 1,
  lease: '19',
  section: 0,
  drawingNode: 31,
  historyRevision: 2,
  colorRgb: 0xffcc66,
};

test('exact opaque unhatched source brush only and unique bare rect', () => {
  const rectangle = {
    section: 0,
    drawingNode: 31,
    anchorNode: 31,
    source: { group_context: null, paint: { fill_node: 42 } },
  };
  const brush = {
    element_index: 42,
    parent_element_index: 31,
    part_kind: 'section',
    section_ordinal: 0,
    direct_children: 1,
    other_attributes: 0,
  };
  const node = {
    brush_index: 0,
    kind: 'win_brush',
    direct_children: 0,
    other_attributes: 0,
    unknown_enums: 0,
    raw: ['#FFCC66', 'none', null, '0'],
  };
  const content = {
    rectangles: [rectangle],
    drawings: [],
    fillBrushReports: [{ section: 0, report: { brushes: [brush], nodes: [node] } }],
  };
  assert.equal(projectedHwpxDrawingFillColor(content, target), 0xffcc66);
  assert.equal(projectedHwpxDrawingFillColor({ ...content, drawings: [rectangle] }, target), null);
  assert.equal(
    projectedHwpxDrawingFillColor({ ...content, rectangles: [rectangle, rectangle] }, target),
    null,
  );
  assert.equal(
    projectedHwpxDrawingFillColor(
      { ...content, rectangles: [{ ...rectangle, anchorNode: 30 }] },
      target,
    ),
    null,
  );
  for (const bad of [
    { ...node, kind: 'gradation' },
    { ...node, raw: ['#FFCC66', 'none', 'CROSS', '0'] },
    { ...node, raw: ['#FFCC66', 'none', null, '1'] },
  ]) {
    assert.equal(
      projectedHwpxDrawingFillColor(
        {
          ...content,
          fillBrushReports: [{ section: 0, report: { brushes: [brush], nodes: [bad] } }],
        },
        target,
      ),
      null,
    );
  }
});

test('fill ABI is independently optional and raw operations are private', async () => {
  let output,
    last,
    calls = [];
  const memory = {
    copy: () => output,
    error: () => Error('NativeFillRefused'),
    withBytes(bytes, fn) {
      last = JSON.parse(new TextDecoder().decode(bytes));
      return fn(0, bytes.length);
    },
  };
  const wasm = {
    hwpx_edit_output_len: () => output.length,
    hwpx_edit_output_ptr: () => 0,
    hwpx_edit_output_free() {},
  };
  for (const kind of ['fill', 'outline']) {
    const prefix = 'hwpx_edit_drawing_' + kind + '_color_';
    wasm[prefix + 'version'] = () => 1;
    wasm[prefix + 'capture'] = (section, node) => {
      assert.deepEqual([section, node], [0, 31]);
      output = new TextEncoder().encode(
        JSON.stringify({ ...capture, lease: kind === 'fill' ? '19' : '21' }),
      );
      return 1;
    };
    wasm[prefix + 'apply'] = (ptr, len) => {
      assert.equal(ptr, 0);
      assert.ok(len);
      calls.push([kind, last]);
      return 1;
    };
    wasm[prefix + 'release'] = (ptr, len) => {
      assert.equal(ptr, 0);
      assert.ok(len);
      return 1;
    };
  }
  const options = { wasm, memory, check() {} };
  const fill = createHwpxDrawingFillColorApi(options),
    outline = createHwpxDrawingOutlineColorApi(options);
  const f = fill.captureHwpxDrawingFillColor(target),
    o = outline.captureHwpxDrawingOutlineColor(target);
  const change = { expectedColorRgb: capture.colorRgb, colorRgb: 0x010203 };
  assert.throws(
    () => fill.applyHwpxDrawingFillColor(o.lease, change),
    /StaleHwpxDrawingFillColorCapture/,
  );
  assert.equal(fill.applyHwpxDrawingFillColor(f.lease, change).nativeCode, 1);
  assert.equal(outline.applyHwpxDrawingOutlineColor(o.lease, change).nativeCode, 1);
  assert.deepEqual(
    calls.map(([kind, value]) => [kind, value.lease]),
    [
      ['fill', '19'],
      ['outline', '21'],
    ],
  );
  delete wasm.hwpx_edit_drawing_fill_color_version;
  assert.equal(createHwpxDrawingFillColorApi(options).hwpxDrawingFillColorVersion(), 0);
  assert.equal(outline.hwpxDrawingOutlineColorVersion(), 1);
  const editor = createEditor({ runtimeFactory: () => assert.fail('no runtime') });
  try {
    for (const step of ['capture', 'apply', 'release']) {
      const kind = 'hwpx-drawing-fill-color-' + step;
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

test('HWP5 matches direct component/control and solid authoritative paint only', () => {
  const target = { kind: 'drawing', section: 0, drawingNode: 13 };
  const owner = { component_node: 13, control_node: 12 };
  const root = {
    section: 0,
    componentNode: 13,
    controlNode: 12,
    anchor: owner,
    source: { ...owner, kind_id: 0x24726563 },
  };
  const row = {
    section: 0,
    drawingNode: 13,
    controlNode: 12,
    source: { group_context: null, text: null, caption: null },
    fillPlan: { state: 'solid', color: '#66ccff' },
  };
  const match = (drawings) =>
    projectedHwp5DrawingFillColor({ hwp5Drawings: [root], drawings }, target);
  assert.equal(match([row]), 0x66ccff);
  assert.equal(match([row, row]), null);
  assert.equal(match([{ ...row, controlNode: 10 }]), null);
  assert.equal(match([{ ...row, source: { ...row.source, text: {} } }]), null);
  assert.equal(match([{ ...row, source: { ...row.source, caption: {} } }]), null);
  assert.equal(match([{ ...row, fillPlan: { state: 'pattern', color: '#66ccff' } }]), null);
});
