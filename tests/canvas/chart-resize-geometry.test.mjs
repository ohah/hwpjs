import assert from 'node:assert/strict';
import test from 'node:test';
import {
  chartMoveBasis,
  chartMoveHit,
  chartMovePatch,
  chartMovePlacement,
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

const moveFrame = {
  width: 7500,
  height: 3750,
  horizontalOffset: 1500,
  verticalOffset: 750,
  treatAsCharacter: false,
};
const geometry = { ...moveFrame, widthRelative: 4, heightRelative: 2 };
const place = (relations) => chartMovePlacement({ geometry, position: { relations } });

test('move patch and preview respect start, center and end offset directions', () => {
  for (const alignment of [0, 1, 2]) {
    const basis = chartMoveBasis(
      { ...rect, movePlacement: place([2, 3, alignment, alignment]) },
      moveFrame,
    );
    assert.ok(chartMoveHit(basis, [60, 55]));
    const patch = chartMovePatch(basis, [60, 55], [70, 53]);
    const sign = alignment === 2 ? -1 : 1;
    assert.deepEqual(patch, {
      horizontalOffset: 1500 + sign * 750,
      verticalOffset: 750 - sign * 150,
    });
    const strokes = [];
    paintChartResize(
      {
        save() {},
        restore() {},
        setLineDash() {},
        strokeRect(...args) {
          strokes.push(args);
        },
      },
      basis,
      patch,
      5,
      false,
    );
    assert.deepEqual(strokes, [[30, 23, 100, 50]]);
  }
});

test('move requires a matching physical floating placement and an in-bounds exact patch', () => {
  const placement = place([2, 3, 0, 0]);
  assert.equal(place([2, 3, 3, 0]), null);
  assert.equal(
    chartMovePlacement({
      geometry: { ...geometry, widthRelative: 3 },
      position: { relations: [2, 3, 0, 0] },
    }),
    null,
  );
  const painted = { ...rect, movePlacement: placement };
  for (const frameOverride of [{ horizontalOffset: 0 }, { treatAsCharacter: true }])
    assert.equal(chartMoveBasis(painted, { ...moveFrame, ...frameOverride }), null);
  for (const rectangleOverride of [{ width: 101 }, { placeholder: true }, { provisional: true }])
    assert.equal(chartMoveBasis({ ...painted, ...rectangleOverride }, moveFrame), null);
  const basis = chartMoveBasis(
    { ...painted, pageClip: { x: 30, y: 30, width: 75, height: 50 } },
    moveFrame,
  );
  assert.equal(chartMoveHit(basis, [25, 40]), false);
  assert.equal(chartMovePatch(basis, [60, 50], [110, 50]), null);
  assert.equal(chartMovePatch(basis, [60, 50], [60, 50]), null);
  assert.equal(
    chartMovePatch({ ...basis, horizontalOffset: 2147483647 }, [60, 50], [61, 50]),
    null,
  );
});
