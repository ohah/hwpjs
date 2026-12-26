import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createReaderRuntime } from '../../web/preview/reader-runtime.mjs';
import { picturePaintPlan } from '../../web/preview/picture-paint-plan.mjs';
import { paintPictureQuad } from '../../web/preview/picture-quad-paint.mjs';
import { centeredRaster, fullRaster } from '../../web/preview/print-picture-raster.mjs';

const root = new URL('../../apps/docs/docs/public/editor/', import.meta.url);
const wasmModule = await WebAssembly.compile(await readFile(new URL('hwpjs/hwpjs.wasm', root)));
const reader = createReaderRuntime({ wasmModule });
const bytes = await readFile(new URL('fixtures/noori.hwp', root));
const result = await reader.request({ kind: 'load', format: 'hwp5', bytes });
await reader.dispose();
assert.equal(result.kind, 'load', result.error);
const content = result.content;
const sizes = [
  [13, 1200, 153, 90000, 11460],
  [164, 127, 45, 9540, 3360],
  [227, 115, 720, 8640, 54000],
  [235, 92, 410, 6900, 30780],
];
test('5.0.3.0 print keeps fractional crop ends through the actual quad painter', () => {
  for (const [node, width, height, right, bottom] of sizes) {
    const picture = content.pictures.find((p) => p.pictureNode === node);
    const bitmap = { width, height };
    const plan = picturePaintPlan(picture);
    assert.deepEqual(picture.source.crop, [0, 0, right, bottom]);
    assert.equal(fullRaster(picture, bitmap), false);
    assert.equal(centeredRaster(picture, bitmap), true);
    const output = [];
    const ctx = {
      save() {},
      restore() {},
      transform(...args) {
        output.push(args);
      },
      drawImage(...args) {
        output.push(args);
      },
    };
    assert.equal(paintPictureQuad(ctx, bitmap, picture, plan.corners, { x: 6, y: 11 }), true);
    assert.deepEqual(output, [
      [plan.width, 0, 0, plan.height, 6, 11],
      [bitmap, 0, 0, right / 75, bottom / 75, 0, 0, 1, 1],
    ]);
    assert.equal(centeredRaster(picture, { width: width + 1, height }), false);
    assert.equal(centeredRaster(picture, { width, height: height - 1 }), false);
    assert.equal(centeredRaster(picture, null), false);
  }
});
function sample() {
  return structuredClone(content.pictures.find((p) => p.pictureNode === 164));
}
const qualifies = (p) => centeredRaster(p, { width: 127, height: 45 });
test('only the observed legacy source without explicit dimensions is eligible', () => {
  for (const alter of [
    (p) => p.crop.clip[3]++,
    (p) => p.source.crop[2]++,
    (p) => (p.tailPolicy = null),
    (p) => (p.paintError = 'failed'),
    (p) => (p.bitmapTone = {}),
    (p) => (p.crop.imageDimensions = [9600, 3600]),
    (p) => (p.crop.imageDimensions = [0, 0]),
    (p) => (p.source.bin_data_id = 0),
  ]) {
    const p = sample();
    alter(p);
    assert.equal(qualifies(p), false, String(alter));
  }
});

test('a coherent but shifted, off-grid, or larger crop is still outside this print profile', () => {
  for (const [x, y, right, bottom] of [
    [1, 0, 9540, 3360],
    [0, 60, 9540, 3360],
    [0, 0, 9539, 3360],
    [0, 0, 9600, 3360],
    [0, 0, 9480, 3360],
    [0, 0, 9540, 3300],
    [0, 0, 9540, 3420],
  ]) {
    const v = sample();
    v.source.crop = [x, y, right, bottom];
    v.crop.clip = [x, right, y, bottom];
    assert.equal(qualifies(v), false);
  }
});

test('크기를 0보다 작게 줄인 그림은 뒤집지 않고 그 크기로 그린다', async () => {
  const { picturePaintPlan } = await import('../../web/preview/picture-paint-plan.mjs');
  const picture = {
    transform: {
      identity: false,
      flip: [false, false],
      reverse: false,
      angle: 0,
      unknownMatrixNodes: 0,
    },
    renderingCorners: [
      [0, 10886],
      [3508, 10886],
      [3508, 9493],
      [0, 9493],
    ],
  };
  const plan = picturePaintPlan(picture);
  assert.equal(plan.state, 'quad');
  assert.deepEqual(plan.corners[2], [3508, 1393]);
  assert.ok(Math.abs(plan.height - 1393 / 75) < 1e-9);
});
