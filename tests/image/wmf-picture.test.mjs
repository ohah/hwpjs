import assert from 'node:assert/strict';
import test from 'node:test';
import { pictureCropSourceOptions } from '../../web/preview/picture-crop-source.mjs';
import { paintInlinePicture } from '../../web/preview/picture-inline.mjs';
import { recordPageText } from '../../web/preview/page-text-layer.mjs';
import { decodeWmf, isWmf, sampleMetafile } from '../../web/preview/wmf-picture.mjs';

/** A metafile with a window of 200 by 100 and the given records. */
function wmf(...records) {
  const words = [[0x020b, 0, 0], [0x020c, 100, 200], ...records, [0]].flatMap(
    ([type, ...values]) => [values.length + 3, 0, type, ...values.map((value) => value & 0xffff)],
  );
  const header = [1, 9, 0x300, words.length + 9, 0, 4, 40, 0, 0];
  return new Uint8Array(new Uint16Array([...header, ...words]).buffer);
}
function player() {
  const calls = [];
  const surface = (width, height) => {
    const known = {
      transferToImageBitmap: () => ({ width, height }),
      measureText: (text) => ({ width: text.length * 10 }),
      getImageData: () => ({ data: new Uint8ClampedArray(width * height * 4) }),
    };
    const ctx = new Proxy(
      {},
      {
        get: (target, key) =>
          known[key] ?? target[key] ?? ((...values) => void calls.push([key, ...values])),
        set: (target, key, value) => {
          target[key] = value;
          if (key === 'fillStyle' || key === 'strokeStyle') calls.push([key, value]);
          return true;
        },
      },
    );
    return { width, height, getContext: () => ctx, ...known };
  };
  return { calls, options: { createSurface: surface, decodeBitmap: async () => null } };
}

test('a metafile is drawn at the size of its window with its pens, brushes and text', async () => {
  const hangul = [0xb0a1, 0xb3aa].map((pair) => ((pair & 255) << 8) | (pair >> 8));
  const bytes = wmf(
    [0x02fc, 0, 0x00ff, 0, 0],
    [0x012d, 0],
    [0x02fa, 5, 0, 0, 0, 0],
    [0x012d, 1],
    [0x041b, 50, 100, 10, 20],
    [0x0209, 0, 0x00ff],
    [0x0a32, 40, 30, 4, 0, ...hangul, 5, 5, 5, 5],
  );
  assert.equal(isWmf(bytes), true);
  const { calls, options } = player();
  const bitmap = await decodeWmf(bytes, options);
  assert.deepEqual([bitmap.width, bitmap.height], [1600, 800]);
  assert.deepEqual(
    calls.filter(([name]) => ['rect', 'stroke', 'fillText'].includes(name)),
    [
      ['rect', 160, 80, 640, 320],
      ['fillText', '가', 0, 0],
      ['fillText', '나', 0, 0],
    ],
  );
  assert.ok(calls.some(([name, value]) => name === 'fillStyle' && value === '#ff0000'));
  assert.ok(calls.some(([name, value]) => name === 'fillStyle' && value === '#0000ff'));
  // Hangul crops every metafile on the same square.
  const crop = { imageDimensions: [null, null] };
  assert.deepEqual(pictureCropSourceOptions(crop, bitmap), {
    referenceWidth: 15000,
    referenceHeight: 15000,
  });
  assert.deepEqual(pictureCropSourceOptions(crop, {}), { unitsPerPixel: 75 });
});

test('a damaged metafile is refused and other pictures are left alone', async () => {
  const bytes = wmf([0x041b, 50, 100, 10, 20]);
  await assert.rejects(decodeWmf(bytes.slice(0, -10), player().options), /InvalidWmfRecord/);
  assert.equal(isWmf(new Uint8Array(40)), false);
});

test('WMF의 마지막 한글 문자 출력은 그림의 위치와 배율을 따라 인쇄 문자로 한 번만 남는다', async () => {
  const font = [0x02fb, -10, 0, 0, 0, 400, 0, 0x8100, 0, 0, 0];
  const letter = [0x0a32, 20, 10, 2, 0, 0xe7a8, 10, 0];
  const draw = async (extra = [], clip = [0, 15000, 0, 15000], opacity = 1) => {
    const { options } = player();
    const bitmap = await decodeWmf(
      wmf(font, [0x012d, 0], [0x0102, 1], letter, letter, ...extra),
      options,
    );
    const ctx = {
      globalAlpha: 1,
      imageSmoothingQuality: 'low',
      getTransform: () => ({ a: 2, b: 0, c: 0, d: 3, e: 10, f: 20 }),
      drawImage() {},
    };
    const layer = recordPageText(ctx);
    const picture = {
      opacity,
      crop: { clip, imageDimensions: [null, null] },
      source: { border_width: 0, border_attributes: 0 },
      tailSource: { effects_flags: 0 },
    };
    const item = { picture, width: 100, height: 25 };
    assert.equal(paintInlinePicture(ctx, bitmap, item, 50, 60), true);
    assert.equal(ctx.globalAlpha, 1);
    assert.equal(ctx.imageSmoothingQuality, 'low');
    return layer.runs();
  };
  const runs = await draw();
  assert.equal(runs.length, 1);
  assert.deepEqual(runs[0].letters, [{ text: '①', x: 0, width: 80 }]);
  assert.deepEqual(runs[0].matrix, [0.125, 0, 0, 0.09375, 120, 215]);
  assert.deepEqual(await draw([], [0, 7500, 0, 15000]), []);
  assert.deepEqual(await draw([], undefined, 0), []);
  assert.deepEqual(await draw([[0x041b, 50, 100, 10, 0]]), []);
  assert.deepEqual(await draw([[0x0102, 2], letter]), []);
});

test('작은 WMF의 가는 선을 단계별로 축소하고 확대하면 원본을 사용한다', async () => {
  const { options, calls } = player();
  const bitmap = await decodeWmf(
    wmf(
      [0x0325, 2, 0, 10, 200, 10],
      [0x02fb, -10, 0, 0, 0, 400, 0, 0x8100, 0, 0, 0],
      [0x012d, 0],
      [0x0102, 1],
      [0x0a32, 20, 10, 2, 0, 0xe7a8, 10, 0],
    ),
    options,
  );
  const ctx = { getTransform: () => ({ a: 0, b: 2, c: -2, d: 0 }) };
  const small = sampleMetafile(bitmap, ctx, 75, 40);
  assert.deepEqual([small.width, small.height], [200, 100]);
  assert.equal(sampleMetafile(bitmap, ctx, 75, 40), small);
  assert.equal(sampleMetafile(bitmap, ctx, 800, 400), bitmap);
  assert.equal(sampleMetafile(bitmap, { ...ctx, imageSmoothingEnabled: false }, 75, 40), bitmap);
  assert.deepEqual(
    calls.filter(([key]) => key === 'drawImage').map((row) => row.slice(-2)),
    [
      [800, 400],
      [400, 200],
      [200, 100],
    ],
  );
});
