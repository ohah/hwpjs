import { decodeBitmapTone } from './bitmap-tone.mjs';

// Display-only effects verified against independent image/PDF pixels.
// The step of brightness 10 was measured, and the others of -100 to 100 follow its line.
const brightness = /^brightness(-?(?:100|[1-9]?\d))$/;
export function validTableImageTone(tone) {
  return typeof tone === 'string' && (tone === 'grayscale601' || brightness.test(tone));
}
export function applyTableImageTone(pixels, tone) {
  if (!validTableImageTone(tone)) throw Error('UnsupportedTableImageTone');
  if (!(pixels instanceof Uint8ClampedArray) || pixels.length % 4)
    throw Error('InvalidTableImagePixels');
  const output = new Uint8ClampedArray(pixels);
  const step = Math.trunc((Number(brightness.exec(tone)?.[1] ?? 0) * 255) / 100);
  for (let i = 0; i < output.length; i += 4) {
    if (tone !== 'grayscale601') for (let c = 0; c < 3; c++) output[i + c] += step;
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
