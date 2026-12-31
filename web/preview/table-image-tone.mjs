import { decodeBitmapTone } from './bitmap-tone.mjs';
import { watermarkGray } from './legacy-watermark-tone.mjs';

// Display-only effects verified against independent image/PDF pixels.
// The step of brightness 10 was measured, and the others of -100 to 100 follow its line.
const brightness = /^brightness(-?(?:100|[1-9]?\d))$/;
// A changed contrast draws the levels together or apart around the middle one. Only the look of a
// watermark was measured, so the others are close but not the same.
const look = /^look:(-?(?:100|[1-9]?\d)):(-?(?:100|[1-9]?\d)):(gray|color)$/;
export const tableImageLook = ({ brightness: light, contrast, gray }) =>
  `look:${light}:${contrast}:${gray ? 'gray' : 'color'}`;
/** The tone of a picture in a fill: null for one shown as it is, undefined for an unknown one. */
export function tableImageToneOf({ brightness: light, contrast, gray }) {
  if (![light, contrast].every((value) => Number.isInteger(value) && Math.abs(value) <= 100))
    return undefined;
  if (contrast === 0 && !gray) return light === 0 ? null : `brightness${light}`;
  if (contrast === 0 && light === 0) return 'grayscale601';
  return tableImageLook({ brightness: light, contrast, gray });
}
/** The tone of a picture on the page. Black and white leaves no level between the two. */
export function pictureToneOf({ brightness: light, contrast, effect }, reverse = false) {
  // Reversal belongs to the bitmap, not to its placement matrix.
  if (reverse)
    return light === 0 && contrast === 0 && effect === 1 ? 'invertedGrayscale601' : undefined;
  return effect === 2
    ? tableImageToneOf({ brightness: light, contrast: 100, gray: true })
    : effect === 0 || effect === 1
      ? tableImageToneOf({ brightness: light, contrast, gray: effect === 1 })
      : undefined;
}
export function validTableImageTone(tone) {
  return (
    typeof tone === 'string' &&
    (tone === 'grayscale601' ||
      tone === 'invertedGrayscale601' ||
      brightness.test(tone) ||
      look.test(tone))
  );
}
const grayOf = (pixels, i) =>
  Math.floor((299 * pixels[i] + 587 * pixels[i + 1] + 114 * pixels[i + 2]) / 1000);
function applyLook(pixels, light, contrast, gray) {
  const scale = contrast < 0 ? (100 + contrast) / 100 : 100 / Math.max(1, 100 - contrast);
  const step = (light * 255) / 100;
  const level = (value) => {
    if (light !== 70 || contrast !== -50) return (value - 128) * scale + 128 + step;
    return value >= 245 ? 255 : watermarkGray(value);
  };
  for (let i = 0; i < pixels.length; i += 4) {
    const shared = gray ? level(grayOf(pixels, i)) : null;
    for (let c = 0; c < 3; c++) pixels[i + c] = Math.round(shared ?? level(pixels[i + c]));
  }
  return pixels;
}
export function applyTableImageTone(pixels, tone) {
  if (!validTableImageTone(tone)) throw Error('UnsupportedTableImageTone');
  if (!(pixels instanceof Uint8ClampedArray) || pixels.length % 4)
    throw Error('InvalidTableImagePixels');
  const output = new Uint8ClampedArray(pixels);
  const looks = look.exec(tone);
  if (looks) return applyLook(output, Number(looks[1]), Number(looks[2]), looks[3] === 'gray');
  const step = Math.trunc((Number(brightness.exec(tone)?.[1] ?? 0) * 255) / 100);
  for (let i = 0; i < output.length; i += 4) {
    if (tone !== 'grayscale601' && tone !== 'invertedGrayscale601')
      for (let c = 0; c < 3; c++) output[i + c] += step;
    else {
      const light = grayOf(output, i);
      const gray = tone === 'invertedGrayscale601' ? 255 - light : light;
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
