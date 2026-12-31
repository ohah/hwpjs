import { retainMetafileGeometry } from './wmf-picture.mjs';

export async function decodeBitmapTone(
  bytes,
  transform,
  { decode, createSurface, maxPixels = 16000000 },
  scope = 'Image',
) {
  if (
    !(bytes instanceof Uint8Array) ||
    typeof transform !== 'function' ||
    typeof decode !== 'function' ||
    typeof createSurface !== 'function' ||
    !Number.isSafeInteger(maxPixels) ||
    maxPixels < 1
  )
    throw Error(`Invalid${scope}ToneDecoder`);
  const source = await decode(bytes);
  let surface;
  try {
    const { width, height } = source;
    if (
      !Number.isSafeInteger(width) ||
      !Number.isSafeInteger(height) ||
      width < 1 ||
      height < 1 ||
      width > maxPixels / height
    )
      throw Error(`${scope}TonePixelLimitExceeded`);
    surface = createSurface(width, height);
    const ctx = surface.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw Error(`${scope}ToneContextUnavailable`);
    ctx.drawImage(source, 0, 0);
    const image = ctx.getImageData(0, 0, width, height);
    if (image.data.length !== width * height * 4) throw Error(`Invalid${scope}PixelCount`);
    transform(image.data, width, height);
    ctx.putImageData(image, 0, 0);
    return retainMetafileGeometry(source, surface.transferToImageBitmap());
  } finally {
    source.close();
    if (surface) {
      surface.width = 0;
      surface.height = 0;
    }
  }
}
