import assert from 'node:assert/strict';
import test from 'node:test';
import {
  chartResizeBasis,
  chartResizeHit,
  chartResizePatch,
  paintChartResize,
} from '../../web/preview/chart-resize-geometry.mjs';

const rect = { x: 20, y: 30, width: 100, height: 50 };
const frame = { width: 6000, height: 3500, horizontalOffset: 9, verticalOffset: -4 };

test('all eight handles emit independent Native dimensions and leave position untouched', () => {
  const basis = chartResizeBasis(rect, frame);
  const positions = [
    [20, 30],
    [70, 30],
    [120, 30],
    [20, 55],
    [120, 55],
    [20, 80],
    [70, 80],
    [120, 80],
  ];
  for (const point of positions) {
    const handle = chartResizeHit(basis, point);
    assert.deepEqual(handle.point, point);
    assert.equal(chartResizePatch(basis, handle, point), null);
    const moved = [point[0] + handle.xSide * 10, point[1] + handle.ySide * 10];
    assert.deepEqual(chartResizePatch(basis, handle, moved), {
      ...(handle.horizontal ? { width: 6600 } : {}),
      ...(handle.vertical ? { height: 4200 } : {}),
    });
  }
});

test('clip, invalid frames and transformed chart rectangles do not grant handle targets', () => {
  assert.equal(chartResizeBasis({ ...rect, transform: [1, 0, 0, 1, 0, 0] }, frame), null);
  assert.equal(chartResizeBasis(rect, { ...frame, width: 0 }), null);
  const basis = chartResizeBasis(
    { ...rect, pageClip: { x: 25, y: 20, width: 150, height: 100 } },
    frame,
  );
  assert.equal(chartResizeHit(basis, [20, 30]), null);
  assert.ok(chartResizeHit(basis, [70, 30]));
  assert.equal(chartResizeHit(basis, [60, 55]), null);
});

test('guide uses the requested size at the layout origin and paints all handle positions', () => {
  const basis = chartResizeBasis(rect, frame);
  const fills = [],
    strokes = [];
  paintChartResize(
    {
      save() {},
      restore() {},
      setLineDash() {},
      fillRect(...args) {
        fills.push(args);
      },
      strokeRect(...args) {
        strokes.push(args);
      },
    },
    basis,
    { width: 6600 },
    5,
  );
  assert.equal(fills.length, 8);
  assert.ok(fills.some((args) => args.join() === '16,21,8,8'));
  assert.deepEqual(strokes, [[20, 25, 110, 50]]);
});
