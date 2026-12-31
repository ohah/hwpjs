import assert from 'node:assert/strict';
import test from 'node:test';
import { pictureCropSourceOptions } from '../../web/preview/picture-crop-source.mjs';
import { picturePaintPlan } from '../../web/preview/picture-paint-plan.mjs';
import { attachHwpxPictureWatermarks } from '../../web/preview/hwpx-picture-content.mjs';
import {
  applyTableImageTone,
  decodeTableImageTone,
  pictureToneOf,
} from '../../web/preview/table-image-tone.mjs';
import { paintInlinePicture } from '../../web/preview/picture-inline.mjs';
import { recordPageText } from '../../web/preview/page-text-layer.mjs';
import {
  decodeWmf,
  isWmf,
  metafileLabels,
  sampleMetafile,
} from '../../web/preview/wmf-picture.mjs';
import { createMetafileLabels } from '../../web/preview/wmf-visible-labels.mjs';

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
      createPattern: (image, repeat) => ({ image, repeat }),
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

test('색조를 바꿔도 WMF 전체 영역과 잘라낸 영역의 기준을 구분한다', async () => {
  const body = wmf([0x041b, 50, 100, 10, 20]);
  const words = new Uint16Array([0xcdd7, 0x9ac6, 0, -996, 79, 584, 1669, 1000, 0, 0, 0]);
  words[10] = words.reduce((value, word) => value ^ word);
  const bytes = new Uint8Array([...new Uint8Array(words.buffer), ...body]);
  const { options } = player();
  const source = await decodeWmf(bytes, options);
  let closed = false;
  source.close = () => {
    closed = true;
  };
  const bitmap = await decodeTableImageTone(bytes, 'invertedGrayscale601', {
    ...options,
    decode: async () => source,
  });
  assert.equal(closed, true);
  const frame = (clip, imageDimensions = [null, null]) =>
    pictureCropSourceOptions({ clip, imageDimensions }, bitmap);
  const square = { referenceWidth: 15000, referenceHeight: 15000 };
  const full = [0, 11400, 0, 11460];
  assert.deepEqual(frame(full), { referenceWidth: 11400, referenceHeight: 11460 });
  assert.deepEqual(frame([3, 11400, 0, 11460]), square);
  assert.deepEqual(frame([0, 11400, 0, 11000]), square);
  assert.deepEqual(frame([0, 11338, 0, 11460]), square);
  assert.deepEqual(frame(full, [25000, 19500]), { referenceWidth: 25000, referenceHeight: 19500 });
});

test('회색 반전은 알파와 위치를 보존하고 지원하지 않는 조합을 그대로 거절한다', () => {
  const tone = pictureToneOf({ brightness: 0, contrast: 0, effect: 1 }, true);
  assert.equal(tone, 'invertedGrayscale601');
  assert.equal(pictureToneOf({ brightness: 1, contrast: 0, effect: 1 }, true), undefined);
  const input = new Uint8ClampedArray([255, 0, 0, 21, 0, 0, 0, 255, 255, 255, 255, 0]);
  assert.deepEqual(
    [...applyTableImageTone(input, tone)],
    [179, 179, 179, 21, 255, 255, 255, 255, 0, 0, 0, 0],
  );
  const pic = (effectRaw) => ({
    imageSource: { state: 'observed', effectRaw },
    transform: { identity: true, reverse: true },
  });
  const pictures = [pic('GRAY_SCALE'), pic('REAL_PIC')];
  attachHwpxPictureWatermarks({ pictures, paragraphs: [] });
  assert.equal(pictures[0].bitmapTone, tone);
  assert.equal(picturePaintPlan(pictures[0]).state, 'plain');
  assert.equal(picturePaintPlan(pictures[1]).state, 'unsupported_transform');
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

test('WMF 차트의 숫자와 따옴표는 자르기 영역에 전부 들어갈 때만 인쇄한다', async () => {
  async function chart({ face = 'Calibri', right = 70, top = 18, byte = 0x91 } = {}) {
    const name = Buffer.alloc(32);
    name.write(face);
    const font = [
      0x02fb,
      -10,
      0,
      0,
      0,
      400,
      0,
      0,
      0,
      0,
      ...new Uint16Array(name.buffer, name.byteOffset, 16),
    ];
    const bytes = wmf(
      font,
      [0x012d, 0],
      [0x0102, 1],
      [0x0416, 60, right, top, 0],
      [0x0a32, 20, 10, 1, 0, byte, 5],
      [0x0a32, 20, 15, 2, 0, 0x3031, 5, 5],
      [0x0a32, 20, 25, 1, 0, 0x92, 5],
    );
    const image = await decodeWmf(bytes, player().options);
    return (metafileLabels(image) ?? []).map((run) => run.letters.map((l) => l.text).join(''));
  }
  assert.deepEqual(await chart({ right: 30, top: 20 }), ['‘', '10', '’']);
  assert.deepEqual(await chart({ right: 24 }), ['‘']);
  assert.deepEqual(await chart({ top: 21 }), []);
  assert.deepEqual(await chart({ face: 'Symbol' }), []);
  assert.deepEqual(await chart({ face: 'Times New Roman', byte: 0x81 }), ['10', '’']);
});

test('WMF 도형 앞에서 그린 글자는 완성된 그림에서 각 글자의 획과 바탕이 확인되어야 남는다', () => {
  const bitmap = { width: 8, height: 2 };
  const make = (text, x = 0, y = 0) => ({
    letters: Array.from(text, (letter, i) => ({ text: letter, x: i * 2, width: 2 })),
    matrix: [1, 0, 0, 1, x, y],
    width: text.length * 2,
    height: 2,
  });
  // A red stroke in the left half of each two-pixel letter cell.
  const surface = (flags) => (width, height) => ({
    getContext() {
      return {
        drawImage(image) {
          assert.equal(image, bitmap);
        },
        clearRect() {},
        save() {},
        translate() {},
        fillText() {},
        restore() {},
        getImageData(x, y, w, h) {
          assert.equal(x + y, 0);
          assert.ok(w <= width && h <= height);
          const data = new Uint8ClampedArray(w * h * 4);
          for (let j = 0; j < h; j++)
            for (let i = 0; i < w; i++) {
              if (width === bitmap.width ? flags[i] : i % 2 === 0)
                data.set([255, 0, 0, 255], (j * w + i) * 4);
            }
          return { data };
        },
      };
    },
  });
  const labels = createMetafileLabels(),
    run = make('가A'),
    tail = make('B', 6);
  labels.add(run, 255, '2px serif', 1);
  labels.barrier();
  labels.add(tail, 255, '2px serif', 1);
  assert.deepEqual(labels.finish(bitmap, surface([1, 0, 1, 0])), [run, tail]);
  for (const pixels of [
    [1, 0, 0, 0],
    [1, 1, 1, 1],
    [0, 0, 1, 0],
  ])
    assert.deepEqual(labels.finish(bitmap, surface(pixels)), [tail]);
  assert.deepEqual(
    labels.finish(bitmap, () => {
      throw Error('ReadbackUnavailable');
    }),
    [tail],
  );
  const redraw = make('가C');
  labels.add(redraw, 255, '2px serif', 1);
  assert.deepEqual(labels.finish(bitmap, surface([1, 0, 1, 0])), [tail, redraw]);
  labels.clear();
  assert.deepEqual(labels.finish(bitmap, surface([1, 0, 1, 0])), []);
});

test('WMF의 글자 그림자를 한 번만 내보내고 다른 문구와 다른 위치의 반복은 보존한다', () => {
  const labels = createMetafileLabels();
  const put = (text, x, y, color) => {
    const run = {
      matrix: [1, 0, 0, 1, x, y],
      width: 10,
      height: 10,
      letters: [{ text, x: 0, width: 10 }],
    };
    labels.add(run, color, '10px sans-serif', 1);
    return run;
  };
  put('가', 11, 11, 0x888888);
  const first = put('가', 10, 10, 0),
    next = put('나', 9, 9, 255),
    far = put('나', 1, 1, 0);
  assert.deepEqual(labels.finish(), [first, next, far]);
  assert.equal(labels.accepts(4096), true);
  assert.equal(labels.accepts(4097), false);
});

test('WMF의 작은 반복 무늬는 글자를 검색할 수 있어도 미리 축소하지 않는다', async () => {
  const { options } = player();
  const tile = [
    0x0142,
    5,
    0,
    12,
    0,
    8,
    8,
    1,
    1,
    0xffff,
    0xccff,
    0x0066,
    ...Array(8).fill([0x88, 0]).flat(),
  ];
  const load = (paint) =>
    decodeWmf(
      wmf(
        tile,
        [0x012d, 0],
        ...(paint ? [[0x041b, 100, 200, 30, 0]] : []),
        [0x02fb, -10, 0, 0, 0, 400, 0, 0x8100, 0, 0, 0],
        [0x012d, 1],
        [0x0102, 1],
        [0x0a32, 20, 10, 2, 0, 0xe7a8, 10, 0],
      ),
      { ...options, decodeBitmap: async () => ({ width: 8, height: 8 }) },
    );
  const ctx = { getTransform: () => ({ a: 1, b: 0, c: 0, d: 1 }) };
  const used = await load(true),
    unused = await load(false);
  assert.equal(metafileLabels(used).length, 1);
  assert.equal(sampleMetafile(used, ctx, 150, 80), used);
  assert.equal(sampleMetafile(unused, ctx, 150, 80).width, 200);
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
