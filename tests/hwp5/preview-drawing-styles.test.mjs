import assert from 'node:assert/strict';
import test from 'node:test';
import { attachHwp5DrawingStyles } from '../../web/preview/hwp5-drawing-style-content.mjs';
import { hwp5DrawingPaintPlan } from '../../web/preview/hwp5-drawing-paint-plan.mjs';

const source = {
  component_node: 3,
  owner_node: 2,
  border: { color: 0, width: 33, attributes: { raw: 0x41 }, outline: 0 },
  fill_flags: 0,
  fill_known: true,
  pattern: null,
  gradient_colors: null,
  gradient: null,
  image: null,
  additional_bytes: 0,
  alpha: { pattern: null, gradient: null, image: null },
  shadow: { kind: 0, color: 0, offset_x: 0, offset_y: 0 },
  metadata: { instance_id: 5, reserved: 0, shadow_alpha: 0 },
  extra_bytes: 0,
};
const preliminary = { ...source, alpha: null, shadow: null, metadata: null, extra_bytes: 22 };
const assemble = (first, second, version = 0x05000204) => {
  const seen = [];
  const content = {
    hwp5Drawings: [{ section: 0 }],
    hwp5DrawingMatrices: [{ section: 0, kind: 'translation', component_node: 3, owner_node: 2 }],
  };
  const editor = {
    fileVersion: () => version,
    drawingStyleSources(section, { tail }) {
      seen.push(tail);
      return [tail === 'fill_only' ? first : second];
    },
  };
  attachHwp5DrawingStyles(editor, content);
  return { ...content, seen };
};
test('the observed older style requires a complete second reading with the same owner', () => {
  const ok = assemble(preliminary, source);
  assert.deepEqual(ok.seen, ['fill_only', 'alpha_shadow_metadata']);
  assert.deepEqual(ok.hwp5DrawingStyleErrors, []);
  assert.equal(ok.hwp5DrawingStyles[0].metadata.instance_id, 5);
  assert.equal(hwp5DrawingPaintPlan(ok.hwp5DrawingStyles[0]).state, 'planned');
  for (const v of [
    { ...source, owner_node: 1 },
    { ...source, extra_bytes: 1 },
    { ...source, metadata: { ...source.metadata, reserved: 1 } },
  ]) {
    const bad = assemble(preliminary, v);
    assert.equal(bad.hwp5DrawingStyles.length, 0);
    assert.equal(bad.hwp5DrawingStyleErrors.length, 1);
  }
  assert.deepEqual(assemble(preliminary, source, 0x05000107).seen, ['fill_only']);
  for (const n of [0, 1, 21, 23]) {
    const prev = assemble({ ...preliminary, extra_bytes: n }, source);
    assert.deepEqual(prev.seen, ['fill_only']);
    assert.equal(
      hwp5DrawingPaintPlan(prev.hwp5DrawingStyles[0]).state,
      n ? 'unavailable' : 'planned',
    );
  }
});
test('a stored end arrow cannot turn on an absent border', () => {
  const paint = (raw) =>
    hwp5DrawingPaintPlan({ ...source, border: { ...source.border, attributes: { raw } } });
  const blank = paint(0xc0010040);
  assert.equal(blank.state, 'planned');
  assert.equal(blank.stroke.style, 0);
  for (const raw of [0xc0010041, 0xc0020040, 0xc0000440])
    assert.equal(paint(raw).error, 'UnsupportedHwp5DrawingStroke');
});

test('solid fill ignores an absent hatch color only where no hatch can be painted', () => {
  const pattern = { kind: -1, background: 0x3456ab, foreground: 0xffffffff };
  const paint = (fields) =>
    hwp5DrawingPaintPlan({
      ...source,
      fill_flags: 1,
      pattern: { ...pattern, ...fields },
      alpha: { ...source.alpha, pattern: 0 },
    });
  assert.deepEqual(paint({}).fill, { state: 'solid', color: '#ab5634' });
  for (const bad of [{ kind: 0 }, { foreground: 0x01000000 }, { background: 0xffffffff }])
    assert.equal(paint(bad).error, 'UnsupportedHwp5DrawingFillColor');
});

test('only a rectangle with its owner and corners can disregard open endpoint arrows', () => {
  const draw = (raw, kind_id = 0x24726563, owner_node = 2, withCorners = true) => {
    const row = { ...source, border: { ...source.border, attributes: { raw } } };
    const content = {
      hwp5Drawings: [{ section: 0 }],
      hwp5DrawingMatrices: [{ section: 0, kind: 'translation', component_node: 3, owner_node: 2 }],
      hwp5DrawingComponents: [{ section: 0, component_node: 3, owner_node, kind_id }],
      hwp5DrawingCorners: withCorners ? [{ section: 0, component_node: 3 }] : [],
    };
    attachHwp5DrawingStyles(
      { fileVersion: () => 0x05010001, drawingStyleSources: () => [row] },
      content,
    );
    assert.equal(content.hwp5DrawingStyles[0].border.attributes.raw, raw);
    return hwp5DrawingPaintPlan(content.hwp5DrawingStyles[0]);
  };
  assert.equal(draw(0xc0010041).stroke.style, 1);
  assert.equal(draw(0xc1030040).stroke.style, 0);
  for (const bad of [
    draw(0xc0090041),
    draw(0xc0010041, 0x24706f6c),
    draw(0xc0010041, 0x24726563, 1),
    draw(0xc0010041, 0x24726563, 2, false),
  ])
    assert.equal(bad.error, 'UnsupportedHwp5DrawingStroke');
});

test('an absent outline leaves the fill intact when its own alpha is 255', () => {
  const draw = (raw, reserved = 255, fileVersion = 0x05010001) =>
    hwp5DrawingPaintPlan({
      ...source,
      fileVersion,
      tailLayout: 'alpha_shadow_metadata',
      borderLayout: 'observed13',
      metadata: { ...source.metadata, reserved },
      border: { ...source.border, attributes: { raw } },
      fill_flags: 1,
      pattern: { kind: -1, background: 0x00ff00, foreground: 0 },
      alpha: { ...source.alpha, pattern: 0 },
    });
  assert.deepEqual(draw(0xd1000040).fill, { state: 'solid', color: '#00ff00' });
  for (const bad of [draw(0xd1000041), draw(0xd1000040, 1), draw(0xd1000040, 255, 0x05000300)])
    assert.equal(bad.error, 'UnsupportedHwp5DrawingPaintTail');
});

test('only closed polygons can draw a zero-width solid line with a round cap', () => {
  const style = {
    ...source,
    closedPolygon: true,
    border: { ...source.border, width: 0, attributes: { raw: 0xc0000001 } },
  };
  const before = structuredClone(style);
  for (const raw of [1, 0xc0000001, 65]) {
    const plan = hwp5DrawingPaintPlan({
      ...style,
      border: { ...style.border, attributes: { raw } },
    });
    assert.equal(plan.state, 'planned');
    assert.deepEqual(plan.stroke, { style: 1, width: 0, color: 0 });
  }
  for (const patch of [
    { closedPolygon: false },
    { closedPolygon: undefined, closedRectangle: true },
    ...[
      { width: -1 },
      { color: 0xffffffff },
      { outline: 1 },
      ...[0x81, 2, 0x401, 0x10001].map((raw) => ({ attributes: { raw } })),
    ].map((x) => ({ border: { ...style.border, ...x } })),
  ]) {
    assert.equal(
      hwp5DrawingPaintPlan({ ...style, ...patch }).error,
      'UnsupportedHwp5DrawingStroke',
    );
  }
  assert.deepEqual(style, before);
});
