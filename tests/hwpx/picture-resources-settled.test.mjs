import test from 'node:test';
import assert from 'node:assert/strict';
import { createPictureResources } from '../../web/preview/picture-resources.mjs';
import { deferred, bitmap, tick } from './helpers/picture-resource-fixture.mjs';
test('warm 판정은 settled pending promise를 무시하고 read/decode pending·error를 거부한다', async () => {
  const read = deferred(),
    decode = deferred();
  const resources = createPictureResources({
    read: () => read.promise,
    decode: () => decode.promise,
  });
  try {
    const p = resources.load(0, 1);
    assert.equal(resources.canRetainSettled(), false);
    read.resolve(new Uint8Array([1]));
    await tick();
    assert.equal(resources.canRetainSettled(), false);
    decode.resolve(bitmap());
    await p;
    assert(resources.status(0, 1).pending instanceof Promise);
    assert.equal(resources.canRetainSettled(), true);
    resources.refresh();
    assert.equal(resources.canRetainSettled(), false);
  } finally {
    resources.close();
  }
  assert.equal(resources.canRetainSettled(), false);
});
test('StaleSurfaceResource 오류 entry는 refresh 뒤 current 재읽기·decode로 복구한다', async () => {
  let fail = true,
    reads = 0;
  const resources = createPictureResources({
    read: async () => {
      reads++;
      if (fail) throw Error('StaleSurfaceResource');
      return new Uint8Array([2]);
    },
    decode: async () => bitmap(),
  });
  try {
    await resources.load(0, 1);
    assert.equal(resources.status(0, 1).error, 'StaleSurfaceResource');
    assert.equal(resources.canRetainSettled(), false);
    fail = false;
    resources.refresh();
    await resources.load(0, 1);
    assert.equal(reads, 2);
    assert.equal(resources.canRetainSettled(), true);
    resources.clear();
    assert.equal(resources.stats().entries, 0);
  } finally {
    resources.close();
  }
});
test('clear가 지난 read의 부활을 막고 새 source의 bitmap만 유지한다', async () => {
  const first = deferred();
  let reads = 0;
  const resources = createPictureResources({
    read: () => (++reads === 1 ? first.promise : Promise.resolve(new Uint8Array([2]))),
    decode: async () => bitmap(),
  });
  try {
    const old = resources.load(0, 1);
    resources.clear();
    await resources.load(0, 1);
    const current = resources.status(0, 1).bitmap;
    first.resolve(new Uint8Array([1]));
    await old;
    assert.equal(resources.status(0, 1).bitmap, current);
    assert.equal(resources.canRetainSettled(), true);
  } finally {
    resources.close();
  }
});
test('pictures that no edit touched are read again only when their reading failed on the way', async () => {
  const asked = [];
  let late = true;
  const resources = createPictureResources({
    read: async (_, node) => {
      asked.push(node);
      if (node === 2) throw Object.assign(Error('ExternalPictureImage'), { answered: true });
      if (node === 3 && late) throw Error('StaleSurfaceResource');
      return new Uint8Array([node]);
    },
    decode: async ([node]) => {
      if (node === 4) throw Error('undecodable');
      return bitmap();
    },
  });
  const load = async () => {
    asked.length = 0;
    await Promise.all([1, 2, 3, 4].map((node) => resources.load(0, node)));
    return [...asked];
  };
  try {
    assert.deepEqual(await load(), [1, 2, 3, 4]);
    late = false;
    resources.refresh(true);
    assert.deepEqual(await load(), [3]);
    resources.refresh(true);
    assert.deepEqual(await load(), []);
    assert.equal(resources.status(0, 2).error, 'ExternalPictureImage');
    // An edit of a picture asks for all of them.
    resources.refresh();
    assert.deepEqual(await load(), [1, 2, 3, 4]);
  } finally {
    resources.close();
  }
});

test('the larger visible part wins the pixel budget in either decode order, then follows scrolling', async () => {
  const { visiblePictureTargets } = await import('../../web/preview/visible-picture-targets.mjs');
  const layers = {
    front: [],
    behind: [1, 2].map((node) => ({
      picture: { section: 0, pictureNode: node },
      x: 0,
      y: (node - 1) * 100,
      width: 80,
      height: 100,
    })),
  };
  const visible = (y) =>
    visiblePictureTargets(new Map(), layers, [], { x: 0, y, width: 80, height: 120 });
  for (const slow of [1, 2]) {
    const waiting = deferred(),
      reads = [],
      closed = [];
    const resources = createPictureResources({
      read: async (_, node) => {
        reads.push(node);
        return new Uint8Array([node]);
      },
      decode: async ([node]) => {
        if (slow === node) await waiting.promise;
        return {
          width: 40,
          height: 20,
          close() {
            closed.push(node);
          },
        };
      },
      maxTotalPixels: 1000,
    });
    const frame = (y) => {
      const targets = visible(y);
      resources.retain(targets);
      return Promise.all(
        targets.map(({ section, pictureNode }) => resources.load(section, pictureNode)),
      );
    };
    try {
      const opening = frame(0);
      await tick();
      assert(resources.get(0, 3 - slow).bitmap);
      waiting.resolve();
      await opening;
      await frame(0);
      assert(resources.get(0, 1).bitmap);
      assert.equal(resources.get(0, 2).error, 'PictureTotalPixelsLimitExceeded');
      assert.deepEqual(reads, [1, 2]);
      assert.deepEqual(closed, [2]);
      await frame(80);
      assert(resources.get(0, 2).bitmap);
      assert.equal(resources.get(0, 1).error, 'PictureTotalPixelsLimitExceeded');
      assert.equal(resources.stats().pixels, 800);
      await frame(0);
      assert(resources.get(0, 1).bitmap);
      assert.deepEqual(reads, [1, 2, 2, 1]);
    } finally {
      resources.close();
    }
    assert.deepEqual(closed, [2, 1, 2, 1]);
    assert.equal(resources.encodedStats().bytes, 0);
  }
});
