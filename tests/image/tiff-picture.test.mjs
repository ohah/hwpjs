import assert from 'node:assert/strict';
import test from 'node:test';
import { decodeTiff, isTiff } from '../../web/preview/tiff-picture.mjs';

test('an uncompressed RGB TIFF gives its pixels and a compressed one is refused', () => {
  const make = (compression) => {
    const tags = [
      [256, 2],
      [257, 1],
      [258, 8],
      [259, compression],
      [262, 2],
      [273, 8],
      [277, 3],
    ];
    const bytes = new Uint8Array(16 + 2 + tags.length * 12);
    const view = new DataView(bytes.buffer);
    bytes.set([0x49, 0x49, 42, 0, 16, 0, 0, 0, 1, 2, 3, 4, 5, 6]);
    view.setUint16(16, tags.length, true);
    for (const [index, [tag, value]] of tags.entries()) {
      const at = 18 + index * 12;
      view.setUint16(at, tag, true);
      view.setUint16(at + 2, 3, true);
      view.setUint32(at + 4, 1, true);
      view.setUint16(at + 8, value, true);
    }
    return bytes;
  };
  assert.equal(isTiff(make(1)), true);
  assert.deepEqual([...decodeTiff(make(1)).rgba], [1, 2, 3, 255, 4, 5, 6, 255]);
  assert.throws(() => decodeTiff(make(5)), /UnsupportedTiff/);
});
