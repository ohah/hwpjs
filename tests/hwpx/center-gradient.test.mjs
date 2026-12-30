// Radial fills of shapes: the first color at the center, the last one at the farthest corner.
import assert from 'node:assert/strict';
import test from 'node:test';
import { paintDrawingFill, drawingFillStyle } from '../../web/preview/drawing-fill-paint.mjs';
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

test('a cone starts on the upward ray at the box origin, with no linear fallback', () => {
  const cone = { ...fill, state: 'conical_gradient', angle: 90, center: [0, 0] };
  const box = { x: 21, y: 43, width: 91, height: 57 },
    calls = [];
  const paint = {
    addColorStop(...stop) {
      calls.push(stop);
    },
  };
  assert.equal(
    drawingFillStyle(
      {
        createConicGradient(...args) {
          calls.push(args);
          return paint;
        },
      },
      cone,
      box,
    ),
    paint,
  );
  assert.deepEqual(calls, [
    [-Math.PI / 2, 21, 43],
    [0, '#ffffff'],
    [1, '#008000'],
  ]);
  assert.equal(drawingFillStyle({}, cone, box), null);
  assert.equal(validDrawingFill(cone), true);
  assert.equal(validDrawingFill({ ...cone, angle: 270 }), true);
  assert.equal(validDrawingFill({ ...cone, center: [1, 0] }), true);
  assert.equal(validDrawingFill({ ...cone, angle: NaN }), false);
  assert.equal(validDrawingFill({ ...cone, center: [1.01, 0] }), false);
  assert.equal(validDrawingFill({ ...cone, center: [null, 0] }), false);
  const offset = { ...cone, angle: 10, center: [0.1, 0.1] };
  const ctx = {
    createConicGradient(...args) {
      assert.deepEqual(args, [-Math.PI / 18, 30.1, 48.7]);
      return paint;
    },
  };
  assert.equal(drawingFillStyle(ctx, offset, box), paint);
});

test('a square gradient clips its bands inside an ellipse and restores the ellipse before stroking', () => {
  const paths = [];
  let path,
    depth = 0;
  const ctx = {
    save() {
      depth++;
    },
    restore() {
      depth--;
    },
    beginPath() {
      path = null;
    },
    ellipse() {
      path = 'ellipse';
    },
    rect() {
      path = 'rect';
    },
    clip() {
      paths.push('clip ' + path);
    },
    fillRect() {
      assert.equal(depth, 3);
    },
    translate() {},
    rotate() {},
    stroke() {
      paths.push('stroke ' + path);
    },
    setLineDash() {},
  };
  const item = {
    center: [10, 20],
    u: [5, 0],
    v: [0, 10],
    bounds: { x: 5, y: 10, width: 10, height: 20 },
    paintPlan: {
      state: 'planned',
      strokeEnabled: true,
      lineWidth: 1,
      strokeColor: '#000000',
      dash: [],
      fill: { ...fill, angle: 40, state: 'square_gradient' },
    },
  };
  assert(paintEllipse(ctx, item, 3));
  assert.deepEqual(paths, ['clip ellipse', 'clip rect', 'stroke ellipse']);
  assert.equal(depth, 0);
});
