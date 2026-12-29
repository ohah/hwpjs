import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hwp5PictureBorderPlan } from '../../web/preview/hwp5-picture-border-plan.mjs';
import { pictureCropRect } from '../../web/preview/picture-crop-geometry.mjs';
import { pictureCropSourceOptions } from '../../web/preview/picture-crop-source.mjs';
import { paintPictureQuad } from '../../web/preview/picture-quad-paint.mjs';
import { paintInlinePicture } from '../../web/preview/picture-inline.mjs';
import { hwpUnitPixels } from '../../web/preview/hwp-units.mjs';
import { hwp5PictureTailLayout } from '../../web/preview/hwp5-picture-tail-profile.mjs';
const bitmap = { width: 64, height: 32 };
const dest = { width: hwpUnitPixels(7200), height: hwpUnitPixels(3600) };
function contractPicture(clip, dimensions = [null, null]) {
  return {
    crop: { clip, imageDimensions: dimensions },
    paintError: null,
    source: { border_width: 0, border_attributes: 0 },
    tailSource: { effects_flags: 0 },
  };
}
function draw(picture) {
  const calls = [];
  const ctx = {
    drawImage(...args) {
      calls.push(args);
    },
  };
  assert.equal(paintInlinePicture(ctx, bitmap, { picture, ...dest }, 10, 20), true);
  assert.equal(calls.length, 1);
  return calls[0];
}
test('width-zero solid borders paint the bitmap and a hairline at the displayed size', () => {
  const picture = contractPicture([0, 7200, 0, 3600]);
  picture.source = {
    border_width: 0,
    border_attributes: 1,
    border_color: 0x332211,
    points: [
      [0, 0],
      [14400, 0],
      [14400, 4500],
      [0, 4500],
    ],
  };
  picture.tailSource.border_opacity = 0;
  const original = structuredClone(picture);
  const marks = [];
  const ctx = {
    drawImage() {
      marks.push('image');
    },
    save() {},
    restore() {},
    translate() {},
    setLineDash() {},
    scale() {
      assert.fail('bitmap scaling was applied to a hairline');
    },
    strokeRect(...args) {
      marks.push([this.lineWidth, this.lineJoin, this.strokeStyle, ...args]);
    },
  };
  for (const width of [96, 144]) {
    marks.length = 0;
    assert.equal(paintInlinePicture(ctx, bitmap, { picture, width, height: 48 }, 10, 20), true);
    assert.deepEqual(marks, ['image', [0.16, 'round', '#112233', 0, 0, width, 48]]);
  }
  const quad = (points) => {
    marks.length = 0;
    let depth = 0;
    const canvas = {
      ...ctx,
      save() {
        depth++;
      },
      restore() {
        depth--;
      },
      transform(...matrix) {
        marks.push(matrix);
      },
      translate(x, y) {
        assert.equal(depth, 1);
        marks.push([x, y]);
      },
      beginPath() {
        marks.push('path');
      },
      moveTo(x, y) {
        marks.push([x, y]);
      },
      lineTo(x, y) {
        marks.push([x, y]);
      },
      closePath() {
        marks.push('closed');
      },
      stroke() {
        marks.push(this.lineWidth);
      },
    };
    assert.equal(paintPictureQuad(canvas, bitmap, picture, points, { x: 10, y: 20 }), true);
    assert.equal(depth, 0);
    return marks;
  };
  assert.deepEqual(
    quad([
      [0, 0],
      [7200, 0],
      [7200, 3600],
      [0, 3600],
    ]),
    [[96, 0, 0, 48, 10, 20], 'image', [10, 20], [0.16, 'round', '#112233', 0, 0, 96, 48]],
  );
  assert.deepEqual(
    quad([
      [0, 0],
      [0, 7200],
      [-3600, 7200],
      [-3600, 0],
    ]),
    [
      [0, 96, -48, 0, 10, 20],
      'image',
      [10, 20],
      'path',
      [0, 0],
      [0, 96],
      [-48, 96],
      [-48, 0],
      'closed',
      0.16,
    ],
  );
  assert.deepEqual(picture, original);
  const hwpx = {
    crop: picture.crop,
    imageSource: {
      state: 'observed',
      borderState: 'hairline',
      effectsState: 'empty',
      hairlineRgb: 0x123456,
    },
  };
  marks.length = 0;
  assert.equal(paintInlinePicture(ctx, bitmap, { picture: hwpx, ...dest }, 0, 0), true);
  assert.deepEqual(marks, ['image', [0.16, 'round', '#123456', 0, 0, 96, 48]]);
  marks.length = 0;
  hwpx.imageSource.effectsState = 'unsupported';
  assert.equal(paintInlinePicture(ctx, bitmap, { picture: hwpx, ...dest }, 0, 0), true);
  assert.deepEqual(marks, ['image']);
  const plan = (source, tail = {}) =>
    hwp5PictureBorderPlan({
      source: { ...picture.source, ...source },
      tailSource: { ...picture.tailSource, ...tail },
    });
  assert.equal(plan({ border_attributes: 0 }).state, 'none');
  assert.equal(plan({ border_width: 24 }).width, 24);
  for (const bad of [
    plan({ border_width: -1 }),
    plan({ border_attributes: 2 }),
    plan({ border_attributes: 1025 }),
    plan({ points: [] }),
    plan({}, { border_opacity: 1 }),
    plan({}, { effects_flags: 1 }),
  ])
    assert.equal(bad.state, 'unavailable');
});

test('r4 observed crop contract reproduces 96x48 source over 64x32 bitmap', () => {
  const picture = contractPicture([0, 7200, 0, 3600]);
  const mapped = pictureCropRect(picture.crop.clip, 64, 32, pictureCropSourceOptions(picture.crop));
  assert.equal(mapped.outsideSource, true);
  assert.deepEqual(draw(picture).slice(1), [0, 0, 96, 48, 10, 20, 96, 48]);
  // Canvas clips to the bitmap intersection, yielding the observed 64x32 footprint.
  assert.equal((dest.width * bitmap.width) / mapped.rectangle.width, 64);
  assert.equal((dest.height * bitmap.height) / mapped.rectangle.height, 32);
});
test('proposed legacy full source crop maps all pixels into unchanged 96x48 destination', () => {
  const sourceUnitsPerPixel = 7200 / 96;
  const picture = contractPicture([0, 64 * sourceUnitsPerPixel, 0, 32 * sourceUnitsPerPixel]);
  const mapped = pictureCropRect(picture.crop.clip, 64, 32, pictureCropSourceOptions(picture.crop));
  assert.equal(mapped.outsideSource, false);
  assert.deepEqual(mapped.rectangle, { x: 0, y: 0, width: 64, height: 32 });
  assert.deepEqual(draw(picture).slice(1), [0, 0, 64, 32, 10, 20, 96, 48]);
});
for (const [version, layout] of [
  [0x05000300, 'effects_only'],
  [0x05000302, 'dimensions8'],
  [0x05000304, 'dimensions8'],
  [0x05000400, 'dimensions8'],
  [0x05000500, 'dimensions8'],
  [0x05010000, 'with_alpha9'],
  [0x05010001, 'with_alpha9'],
  [0x05010100, 'with_alpha9'],
])
  test(`version ${version.toString(16)} reader profile retains full raster source contract`, () => {
    assert.equal(hwp5PictureTailLayout(version), layout);
    const dimensions = layout === 'effects_only' ? [null, null] : [4800, 2400];
    const picture = contractPicture([0, 4800, 0, 2400], dimensions);
    assert.deepEqual(draw(picture).slice(1), [0, 0, 64, 32, 10, 20, 96, 48]);
    assert.deepEqual(picture.crop.imageDimensions, dimensions); // Never fabricate legacy dimensions.
  });
test('explicit noncanonical original references are preserved by the existing reader', () => {
  const picture = contractPicture([0, 12800, 0, 6400], [12800, 6400]);
  assert.deepEqual(draw(picture).slice(1), [0, 0, 64, 32, 10, 20, 96, 48]);
});

test('an explicit whole raster with a fractional source scale retains exact pixel bounds', () => {
  const result = pictureCropRect([0, 54600, 0, 54660], 728, 729, {
    referenceWidth: 54600,
    referenceHeight: 54660,
  });
  assert.equal(result.outsideSource, false);
  assert.deepEqual(result.rectangle, { x: 0, y: 0, width: 728, height: 729 });
});
