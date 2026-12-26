import assert from 'node:assert/strict';
import test from 'node:test';
import {
  captureObjectImage,
  groupPartBoxes,
  objectMoveBasis,
  objectMovePlacement,
  objectResizeBasis,
  paintObjectPreview,
  paintPictureResizeGuide,
  pictureMoveRectangle,
} from '../../web/preview/object-move-geometry.mjs';
import { chartMovePatch, paintChartResize } from '../../web/preview/chart-resize-geometry.mjs';

const relations = [2, 3, 0, 2];
const placement = {
  horizontalOffset: 1500,
  verticalOffset: 750,
  verticalReference: 2,
  horizontalReference: 3,
  verticalAlignment: 0,
  horizontalAlignment: 2,
};
const frame = {
  width: 7500,
  height: 3750,
  treatAsCharacter: false,
  horizontalOffset: 1500,
  verticalOffset: 750,
};

function context(canvas = null) {
  const calls = [];
  return {
    calls,
    canvas,
    getTransform: () => ({ a: 2, b: 0, c: 0, d: 2, e: -20, f: 0 }),
    save: () => calls.push(['save']),
    restore: () => calls.push(['restore']),
    fillRect: (...args) => calls.push(['fillRect', ...args]),
    strokeRect: (...args) => calls.push(['strokeRect', ...args]),
    drawImage: (...args) => calls.push(['drawImage', ...args]),
    setLineDash() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    closePath() {},
    stroke: () => calls.push(['stroke']),
  };
}

test('a floating picture moves by its stored offsets and an inline one does not', () => {
  const geometry = { ...frame, widthRelative: 0, heightRelative: 0 };
  const content = {
    pictures: [
      { section: 0, pictureNode: 7, geometry, position: { relations } },
      {
        section: 0,
        pictureNode: 8,
        geometry: { ...geometry, treatAsCharacter: true },
        position: { relations },
      },
    ],
  };
  const target = { kind: 'picture', section: 0, pictureNode: 7 };
  assert.deepEqual(objectMovePlacement(content, target), placement);
  assert.equal(objectMovePlacement(content, { ...target, pictureNode: 8 }), null);
  assert.equal(objectMovePlacement(content, { ...target, pictureNode: 9 }), null);
  assert.equal(objectMovePlacement(content, { kind: 'equation', section: 0 }), null);
  content.pictures.push(content.pictures[0]);
  assert.equal(objectMovePlacement(content, target), null);
});

test('a floating shape moves, also one that is rotated', () => {
  const content = (angle) => ({
    format: 'hwpx',
    paragraphs: [{ section: 0, paragraph: 0 }],
    drawings: [
      {
        section: 0,
        drawingNode: 5,
        hostParagraph: 0,
        anchorUnit: 0,
        source: {
          drawing_node: 5,
          paragraph: 1,
          anchor_unit: 0,
          geometry: { treat_as_character: false, horizontal_offset: 1500, vertical_offset: 750 },
          position: { relations },
          rendering: { angle },
        },
      },
    ],
  });
  const target = { kind: 'drawing', section: 0, drawingNode: 5 };
  assert.deepEqual(objectMovePlacement(content(0), target), placement);
  assert.deepEqual(objectMovePlacement(content(30), target), placement);
});

test('moving needs current offsets while handles need the stored size', () => {
  const rectangle = { x: 20, y: 30, width: 100, height: 50 };
  const basis = objectMoveBasis(rectangle, frame, placement);
  // The right edge is what this offset is measured from.
  assert.deepEqual(chartMovePatch(basis, [50, 50], [60, 55]), {
    horizontalOffset: 750,
    verticalOffset: 1125,
  });
  assert.equal(objectMoveBasis(rectangle, { ...frame, horizontalOffset: 0 }, placement), null);
  assert.equal(objectMoveBasis(rectangle, { ...frame, treatAsCharacter: true }, placement), null);
  assert.equal(objectMoveBasis(rectangle, frame, null), null);
  // A horizontal line is stored with no height and a rotated shape is painted in a wider box.
  assert.ok(objectMoveBasis({ ...rectangle, height: 2 }, { ...frame, height: 0 }, placement));
  assert.equal(objectResizeBasis({ ...rectangle, height: 2 }, { ...frame, height: 0 }), null);
  assert.equal(objectResizeBasis({ ...rectangle, width: 120 }, frame), null);
  assert.ok(objectResizeBasis(rectangle, frame));
  // The painted box of a line holds its stroke, and the handles stand at its ends.
  const line = objectResizeBasis({ x: 18.5, y: 28.5, width: 103, height: 53 }, frame);
  assert.deepEqual([line.origin, line.x[0], line.y[1]], [[20, 30], 100, 50]);
});

test('a rotated picture moves with the upright box around it', () => {
  const rectangle = pictureMoveRectangle({
    x: 0,
    y: 0,
    width: 40,
    height: 20,
    paintPlan: { state: 'plain' },
    transform: [0, 1, -1, 0, 100, 10],
  });
  assert.deepEqual(rectangle, { x: 80, y: 10, width: 20, height: 40 });
  assert.equal(pictureMoveRectangle({ paintPlan: { state: 'missing' } }), null);
});

test('the dragged object is copied once and drawn where the pointer takes it', () => {
  const drawn = [];
  globalThis.OffscreenCanvas = class {
    constructor(width, height) {
      Object.assign(this, { width, height });
    }
    getContext() {
      return { drawImage: (...args) => drawn.push(args) };
    }
  };
  try {
    const page = { width: 200, height: 160 };
    const ctx = context(page);
    const preview = captureObjectImage(ctx, { x: 20, y: 130, width: 30, height: 40 }, 100);
    assert.deepEqual(drawn, [[page, -20, -60]]);
    assert.deepEqual(
      [preview.x, preview.y, preview.width, preview.height, preview.image.width],
      [20, 130, 30, 40, 60],
    );
    // Only the part inside the window can be copied.
    const cut = captureObjectImage(ctx, { x: 20, y: 170, width: 30, height: 40 }, 100);
    assert.deepEqual([cut.y, cut.height], [170, 10]);
    assert.equal(captureObjectImage(ctx, { x: 20, y: 300, width: 30, height: 40 }, 100), null);

    const from = { x: 20, y: 130, width: 30, height: 40 };
    assert.equal(
      paintObjectPreview(ctx, preview, from, { x: 50, y: 140, width: 60, height: 40 }, 100),
      true,
    );
    assert.deepEqual(ctx.calls, [
      ['save'],
      ['fillRect', 20, 30, 30, 40],
      ['drawImage', preview.image, 50, 40, 60, 40],
      ['restore'],
    ]);
    assert.equal(paintObjectPreview(ctx, undefined, from, from, 100), false);
  } finally {
    delete globalThis.OffscreenCanvas;
  }
  assert.equal(captureObjectImage(context({}), { x: 0, y: 0, width: 1, height: 1 }, 0), null);
});

test('a dragged group leaves out what stands between its parts', () => {
  const calls = [];
  globalThis.OffscreenCanvas = class {
    getContext() {
      return Object.fromEntries(
        ['beginPath', 'rect', 'clip', 'drawImage'].map((name) => [
          name,
          (...args) => calls.push([name, ...args]),
        ]),
      );
    }
  };
  const box = (x) => ({ x, y: 10, width: 10, height: 10 });
  try {
    const parts = groupPartBoxes({
      rectangles: [{ rectangle: box(10) }],
      lines: [{ rectangle: box(50) }],
    });
    const page = { width: 200, height: 160 };
    captureObjectImage(context(page), { x: 10, y: 10, width: 50, height: 10 }, 0, parts);
    assert.deepEqual(
      calls.map(([name]) => name),
      ['beginPath', 'rect', 'rect', 'clip', 'drawImage'],
    );
    const [, x, , width] = calls[2];
    assert.deepEqual([x, width], [(50 - 2 - 10) * 2, 14 * 2]);
  } finally {
    delete globalThis.OffscreenCanvas;
  }
  // A part without a box shows the whole group as before.
  assert.equal(groupPartBoxes({ rectangles: [{ rectangle: box(0) }], curves: [{}] }), null);
  assert.equal(groupPartBoxes(undefined), null);
});

test('move and resize guides ask for the object at its new place and size', () => {
  const rectangle = { x: 20, y: 30, width: 100, height: 50 };
  const seen = [];
  const show = (from, to) => seen.push([from, to]);
  const basis = objectMoveBasis(rectangle, frame, placement);
  paintChartResize(context(), basis, { horizontalOffset: 750 }, 0, false, show);
  paintChartResize(context(), basis, { width: 15000 }, 0, true, show);
  paintChartResize(context(), basis, undefined, 0, true, show);
  assert.deepEqual(seen, [
    [rectangle, { ...rectangle, x: 30 }],
    [rectangle, { ...rectangle, width: 200 }],
  ]);
  seen.length = 0;
  const upright = { origin: [20, 30], x: [100, 0], y: [0, 50] };
  const grown = { origin: [20, 30], x: [50, 0], y: [0, 25], point: [70, 55] };
  paintPictureResizeGuide(context(), upright, grown, 0, show);
  paintPictureResizeGuide(context(), { ...upright, x: [90, 20] }, grown, 0, show);
  assert.deepEqual(seen, [[rectangle, { x: 20, y: 30, width: 50, height: 25 }]]);
});
