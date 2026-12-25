import assert from 'node:assert/strict';
import test from 'node:test';
import { pictureCropSourceOptions } from '../../web/preview/picture-crop-source.mjs';
import { decodeWmf, isWmf } from '../../web/preview/wmf-picture.mjs';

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
