/*! Tone curve and white-border test adapted from rhwp (Task #938).
MIT License

Copyright (c) 2025-2026 Edward Kim

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
import { decodeBitmapTone } from './bitmap-tone.mjs';

export const LEGACY_WATERMARK_TONE = 'hwp5-legacy-watermark-gray-v1';

export function legacyWatermarkTone(source, tail, { direct, identity, behind }) {
  return direct &&
    identity &&
    behind &&
    source.effect === 1 &&
    source.brightness === 70 &&
    source.contrast === -50 &&
    source.border_width === 0 &&
    source.border_attributes === 0 &&
    tail?.fileVersion === 0x05000400 &&
    tail.layout === 'dimensions8' &&
    tail.border_opacity === 0 &&
    tail.effects_flags === 0 &&
    tail.shadow === null &&
    tail.image_alpha === null &&
    tail.extra_bytes === 0 &&
    tail.image_width > 0 &&
    tail.image_height > 0 &&
    source.crop[0] === 0 &&
    source.crop[1] === 0 &&
    source.crop[2] === tail.image_width &&
    source.crop[3] === tail.image_height
    ? LEGACY_WATERMARK_TONE
    : null;
}

/** The measured curve of brightness 70 and contrast -50, which Hancom calls a watermark. */
export function watermarkGray(gray) {
  if (gray < 50) return 198 + 0.46 * gray;
  if (gray < 80) return 221 + 0.47 * (gray - 50);
  if (gray < 100) return 235.1 + 0.14 * (gray - 80);
  if (gray < 120) return 237.9 + 0.385 * (gray - 100);
  if (gray < 160) return 245.6 + 0.1625 * (gray - 120);
  return 252.1 + 0.032 * (gray - 160);
}

export function applyLegacyWatermarkTone(pixels, width, height) {
  const white = (i) => pixels[i] >= 245 && pixels[i + 1] >= 245 && pixels[i + 2] >= 245;
  let whitePixels = 0;
  let perimeter = 0;
  let whitePerimeter = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const isWhite = white(i);
      if (isWhite) whitePixels++;
      if (y === 0 || y === height - 1 || x === 0 || x === width - 1) {
        perimeter++;
        if (isWhite) whitePerimeter++;
      }
    }
  }
  if (whitePerimeter / perimeter < 0.85 || whitePixels / (width * height) < 0.2)
    throw Error('UnsupportedLegacyWatermarkRaster');
  for (let i = 0; i < pixels.length; i += 4) {
    const gray = white(i)
      ? 255
      : Math.round(
          watermarkGray(0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2]),
        );
    pixels[i] = pixels[i + 1] = pixels[i + 2] = gray;
  }
}

export async function decodeLegacyWatermarkTone(bytes, options) {
  if (!(bytes instanceof Uint8Array) || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff)
    throw Error('UnsupportedLegacyWatermarkRaster');
  return decodeBitmapTone(bytes, applyLegacyWatermarkTone, options);
}
