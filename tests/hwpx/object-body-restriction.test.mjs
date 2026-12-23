import test from 'node:test';
import assert from 'node:assert/strict';
import { restrictsToBody } from '../../web/preview/object-body-restriction.mjs';
import { drawingAxisGeometry } from '../../web/preview/drawing-axis-geometry.mjs';
import { drawingScaledGeometry } from '../../web/preview/drawing-scaled-geometry.mjs';
import {
  drawingCollisionPolicy,
  drawingNeedsCollision,
} from '../../web/preview/drawing-collision-policy.mjs';
import { drawingHasOwnWrap } from '../../web/preview/drawing-own-wrap.mjs';
import { drawingPagePolicyError } from '../../web/preview/drawing-page-policy.mjs';
import { alignTableCellFlow } from '../../web/preview/table-cell-vertical-alignment.mjs';

const source = ({
  shift = 0,
  scaleY = 1,
  wrap = 1,
  flags = [false, false, true, false],
  vertical = 2,
  inline = false,
} = {}) => ({
  group_context: null,
  caption: null,
  geometry: {
    width: 8000,
    height: 4000,
    width_relative: 4,
    height_relative: 2,
    treat_as_character: inline,
  },
  rendering: {
    matrix: [1, 0, 0, 0, scaleY, shift],
    angle: 0,
    flip: [false, false],
    reverse: null,
  },
  rendering_corners: [
    [0, shift],
    [8000, shift],
    [8000, 4000 * scaleY + shift],
    [0, 4000 * scaleY + shift],
  ],
  paint: { shadow_node: null, shadow_type: 0 },
  flow: { text_wrap: wrap, text_flow: 0, outside_margins: [0, 0, 0, 0] },
  position: { flags, relations: [vertical, 3, 0, 0] },
});
const policy = (value, fill = 'none') =>
  drawingPagePolicyError(value, value, false, fill, true, true, true);

test('the body restriction applies to paragraph-relative positions only', () => {
  const flags = [false, true, false, false];
  assert.equal(restrictsToBody({ flags, relations: [2, 3, 0, 0] }), true);
  for (const vertical of [0, 1])
    assert.equal(restrictsToBody({ flags, relations: [vertical, 3, 0, 0] }), false);
  assert.equal(restrictsToBody({ flags: [false, false], relations: [2] }), false);
  assert.equal(restrictsToBody(undefined), false);
  assert.deepEqual(drawingCollisionPolicy(source({ flags, vertical: 0 })), {
    state: 'selected',
    restrictToBody: false,
    allowOverlap: false,
  });
  assert.equal(drawingNeedsCollision(source({ flags: [false, true, true], vertical: 0 })), false);
});

test('a restricted or non-overlapping drawing may stand above and below the text', () => {
  for (const wrap of [0, 1])
    for (const flags of [
      [false, true, false, false],
      [false, true, true, false],
      [false, false, false, false],
      [false, false, true, false],
    ])
      assert.equal(policy(source({ wrap, flags })), null);
});

test('wrap and position flags have no effect on a drawing treated as a character', () => {
  const inline = source({ inline: true, flags: [false, true, false, false] });
  assert.equal(policy(inline), null);
  assert.equal(drawingNeedsCollision(inline), false);
  assert.equal(drawingHasOwnWrap({ source: inline }), false);
  assert.equal(drawingHasOwnWrap({ source: source() }), true);
});

test('rounding left over from the matrix product is not a displacement', () => {
  assert.equal(drawingAxisGeometry(source({ shift: -0.033 })), true);
  assert.equal(drawingAxisGeometry(source({ shift: 0.6 })), false);
  assert.equal(drawingScaledGeometry(source({ shift: 0.012, scaleY: 1.5 })), true);
  assert.equal(drawingScaledGeometry(source({ shift: 1, scaleY: 1.5 })), false);
});

test('a scaled drawing keeps its fill', () => {
  const scaled = source({ scaleY: 1.5, inline: true });
  assert.equal(drawingAxisGeometry(scaled), false);
  assert.equal(policy(scaled, 'solid'), null);
});

test('cell content taller than its cell starts at the top', () => {
  const flow = { rows: [{ y: 0 }], height: 40 };
  const insets = { top: 5, bottom: 5 };
  assert.equal(alignTableCellFlow(flow, 45, insets, 1), flow);
  assert.equal(alignTableCellFlow(flow, 60, insets, 1).rows[0].y, 5);
  assert.equal(alignTableCellFlow(flow, 60, insets, 2).rows[0].y, 10);
});
