import { decodeBitmapTone } from './bitmap-tone.mjs';

// Display-only effects verified against independent image/PDF pixels.
const TABLE_IMAGE_TONES = Object.freeze(['brightness10', 'grayscale601']);
export function validTableImageTone(tone) {
  return TABLE_IMAGE_TONES.includes(tone);
}
export function applyTableImageTone(pixels, tone) {
  if (!validTableImageTone(tone)) throw Error('UnsupportedTableImageTone');
  if (!(pixels instanceof Uint8ClampedArray) || pixels.length % 4)
    throw Error('InvalidTableImagePixels');
  const output = new Uint8ClampedArray(pixels);
  for (let i = 0; i < output.length; i += 4) {
    if (tone === 'brightness10')
      for (let c = 0; c < 3; c++) output[i + c] = Math.min(255, output[i + c] + 25);
    else {
      const gray = Math.floor((299 * output[i] + 587 * output[i + 1] + 114 * output[i + 2]) / 1000);
      output[i] = gray;
      output[i + 1] = gray;
      output[i + 2] = gray;
    }
  }
  return output;
}
export function decodeTableImageTone(bytes, tone, options) {
  if (!validTableImageTone(tone)) return Promise.reject(Error('UnsupportedTableImageTone'));
  return decodeBitmapTone(
    bytes,
    (pixels) => pixels.set(applyTableImageTone(pixels, tone)),
    options,
  );
}

export function applyTableImageTone10(pixels) {
  return applyTableImageTone(pixels, 'brightness10');
}
export function decodeTableImageTone10(bytes, options) {
  return decodeTableImageTone(bytes, 'brightness10', options);
}
