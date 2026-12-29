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
