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

function uprightFrame(angle) {
  const unit = [1, 0, 0, 0, 1, 0];
  return {
    pictureNode: 11,
    paragraph: 2,
    anchorUnit: 3,
    owner: { paragraph: 2, anchorNode: 11, anchorUnit: 3 },
    geometry: {
      width: 600,
      height: 400,
      widthRelative: 4,
      heightRelative: 2,
      treatAsCharacter: false,
    },
    imageSource: {
      state: 'observed',
      borderState: 'absent',
      effectsState: 'empty',
      unknownAttributes: 0,
      quarterTurn: { angle, rotateImage: true, current: [400, 600], center: [300, 200] },
    },
    crop: { clip: [0, 800, 0, 200], imageDimensions: [800, 200] },
    transform: {
      identity: false,
      angle,
      flip: [false, false],
      reverse: false,
      unknownMatrixNodes: 0,
      matrices: [
        { kind: 'translation', values: [...unit] },
        { kind: 'scale', values: [0.5, 0, 0, 0, 0.5, 0] },
        { kind: 'rotation', values: [...unit] },
      ],
    },
    renderingCorners: [
      [0, 0],
      [400, 0],
      [400, 100],
      [0, 100],
    ],
  };
}

test('회전 행렬이 항등이고 현재 크기가 뒤바뀐 독립 그림은 바깥 틀에 바로 그린다', () => {
  for (const angle of [90, 270]) {
    const p = uprightFrame(angle);
    const before = structuredClone(p);
    assert.deepEqual(picturePaintPlan(p), { state: 'plain' });
    assert.deepEqual(p, before);
  }
  const rotated = uprightFrame(90);
  rotated.transform.matrices[2].values = [0, -1, 600, 1, 0, 0];
  rotated.renderingCorners = [
    [600, 0],
    [600, 400],
    [0, 400],
    [0, 0],
  ];
  const plan = picturePaintPlan(rotated);
  assert.equal(plan.state, 'quad');
  assert.deepEqual(plan.corners, rotated.renderingCorners);
});

test('회전 여부와 틀을 확인할 수 없는 그림에는 회전각을 무시하지 않는다', () => {
  for (const alter of [
    (p) => delete p.imageSource.quarterTurn,
    (p) => (p.imageSource.quarterTurn.rotateImage = false),
    (p) => (p.imageSource.quarterTurn.angle = 270),
    (p) => p.imageSource.quarterTurn.center[1]++,
    (p) => p.imageSource.quarterTurn.current.reverse(),
    (p) => (p.imageSource.effectsState = 'unsupported'),
    (p) => (p.geometry.treatAsCharacter = true),
    (p) => (p.geometry.widthRelative = 2),
    (p) => p.owner.anchorNode++,
    (p) => p.owner.anchorUnit++,
    (p) => p.crop.clip[2]++,
    (p) => (p.transform.flip[0] = true),
    (p) => (p.transform.matrices[0].values[2] = 0.1),
    (p) => (p.transform.matrices[1].values[4] = -1),
    (p) => (p.transform.matrices[2].values[1] = 0.01),
    (p) => (p.renderingCorners[1][1] = 1),
    (p) => (p.renderingCornersError = 'MissingPictureTransform'),
  ]) {
    const p = uprightFrame(90);
    alter(p);
    assert.equal(picturePaintPlan(p).state, 'unsupported_transform', String(alter));
  }
});
