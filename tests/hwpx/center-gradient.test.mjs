// Radial fills of shapes: the first color at the center, the last one at the farthest corner.
import assert from 'node:assert/strict';
import test from 'node:test';
import { paintDrawingFill } from '../../web/preview/drawing-fill-paint.mjs';
import { validDrawingFill } from '../../web/preview/drawing-fill-validation.mjs';
import { paintEllipse } from '../../web/preview/ellipse-paint.mjs';

const fill = {
  state: 'center_gradient',
  center: [0.25, 0.5],
  stops: [
    { offset: 0, color: '#ffffff' },
    { offset: 1, color: '#008000' },
  ],
};
function canvas(radial = true) {
  const calls = [];
  const context = {
    save() {},
    restore() {},
    beginPath() {},
    ellipse: (...values) => calls.push(['ellipse', ...values.slice(0, 4)]),
    fill: () => calls.push(['fill', context.fillStyle]),
    fillRect: (...values) => calls.push(['fillRect', ...values]),
  };
  if (radial)
    context.createRadialGradient = (...values) => {
      calls.push(['radial', ...values]);
      return { addColorStop: (...stop) => calls.push(['stop', ...stop]) };
    };
  return { calls, context };
}

test('a rectangle is filled from the center of the gradient to its farthest corner', () => {
  const { calls, context } = canvas();
  const rectangle = { x: 10, y: 120, width: 40, height: 60 };
  assert.equal(paintDrawingFill(context, { rectangle, fill }, 100), true);
  assert.deepEqual(calls, [
    ['radial', 20, 50, 0, 20, 50, Math.hypot(30, 30)],
    ['stop', 0, '#ffffff'],
    ['stop', 1, '#008000'],
    ['fillRect', 10, 20, 40, 60],
  ]);
});

test('an ellipse takes the gradient of the box around it', () => {
  const item = {
    u: [20, 0],
    v: [0, 30],
    center: [30, 150],
    bounds: { x: 10, y: 120, width: 40, height: 60 },
    paintPlan: { state: 'planned', fill, strokeEnabled: false },
  };
  const { calls, context } = canvas();
  assert.equal(paintEllipse(context, item, 100), true);
  assert.deepEqual(calls[0], ['ellipse', 30, 50, 20, 30]);
  assert.deepEqual(calls[1], ['radial', 20, 50, 0, 20, 50, Math.hypot(30, 30)]);
  assert.equal(calls.at(-1)[0], 'fill');
  // A canvas that has no such gradient paints nothing instead of another color.
  const plain = canvas(false);
  assert.equal(paintEllipse(plain.context, item, 100), false);
  assert.deepEqual(plain.calls, [['ellipse', 30, 50, 20, 30]]);
});

test('a gradient needs a center inside the shape and ordered colors', () => {
  assert.equal(validDrawingFill(fill), true);
  for (const change of [
    { center: undefined },
    { center: [0.5] },
    { center: [-0.1, 0] },
    { center: [0, 1.1] },
    { center: [NaN, 0] },
    { stops: fill.stops.toReversed() },
    { stops: fill.stops.slice(1) },
  ])
    assert.equal(validDrawingFill({ ...fill, ...change }), false, JSON.stringify(change));
});
