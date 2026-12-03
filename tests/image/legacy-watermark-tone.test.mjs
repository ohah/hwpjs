import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  applyLegacyWatermarkTone,
  decodeLegacyWatermarkTone,
  legacyWatermarkTone,
  LEGACY_WATERMARK_TONE,
} from '../../web/preview/legacy-watermark-tone.mjs';

test('legacy watermark tone requires a direct 5.0.4.0 picture with the observed source values', () => {
  const source = {
    effect: 1,
    brightness: 70,
    contrast: -50,
    border_width: 0,
    border_attributes: 0,
    crop: [0, 0, 54600, 54660],
  };
  const tail = {
    fileVersion: 0x05000400,
    layout: 'dimensions8',
    border_opacity: 0,
    effects_flags: 0,
    shadow: null,
    image_alpha: null,
    extra_bytes: 0,
    image_width: 54600,
    image_height: 54660,
  };
  const owner = { direct: true, identity: true, behind: true };
  assert.equal(legacyWatermarkTone(source, tail, owner), LEGACY_WATERMARK_TONE);
  assert.equal(legacyWatermarkTone({ ...source, brightness: 69 }, tail, owner), null);
  assert.equal(legacyWatermarkTone(source, { ...tail, extra_bytes: 1 }, owner), null);
  assert.equal(legacyWatermarkTone(source, tail, { ...owner, direct: false }), null);
});

test('legacy watermark transform preserves alpha and refuses a nonwhite perimeter', async () => {
  const pixels = new Uint8ClampedArray(3 * 3 * 4).fill(255);
  pixels.set([0, 0, 0, 123], 4 * 4);
  applyLegacyWatermarkTone(pixels, 3, 3);
  assert.deepEqual(pixels.slice(16, 20), Uint8ClampedArray.of(198, 198, 198, 123));
  assert.deepEqual(pixels.slice(0, 4), Uint8ClampedArray.of(255, 255, 255, 255));
  assert.throws(
    () => applyLegacyWatermarkTone(new Uint8ClampedArray(3 * 3 * 4), 3, 3),
    /UnsupportedLegacyWatermarkRaster/,
  );
  await assert.rejects(
    decodeLegacyWatermarkTone(Uint8Array.of(137, 80, 78, 71)),
    /UnsupportedLegacyWatermarkRaster/,
  );
});
