import { metafileClipReference } from './wmf-picture.mjs';

// Select an explicit display basis without rewriting stored image dimensions.
export function pictureCropSourceOptions(crop, bitmap = null) {
  if (!Array.isArray(crop?.imageDimensions) || crop.imageDimensions.length !== 2)
    throw new Error('InvalidPictureCropReference');
  if (
    !Array.from(crop.imageDimensions).every(
      (value) => value === null || (Number.isInteger(value) && value >= 0 && value <= 0xffffffff),
    )
  )
    throw new Error('InvalidPictureCropReference');
  const [referenceWidth, referenceHeight] = crop.imageDimensions;
  const square = metafileClipReference(bitmap);
  const fallback = square
    ? { referenceWidth: square, referenceHeight: square }
    : { unitsPerPixel: 75 };
  if (referenceWidth === 0 && referenceHeight === 0 && crop.zeroSizeUnitsPerPixel === 75)
    return fallback;
  // A full HWPX raster clip can differ by less than one pixel after conversion
  // from HWPUNIT. Do not use the clip as the dimensions of a cropped picture.
  if (
    referenceWidth === 0 &&
    referenceHeight === 0 &&
    crop.hwpxZeroDimensions === true &&
    !square &&
    Array.isArray(crop.clip) &&
    crop.clip.length === 4 &&
    crop.clip[0] === 0 &&
    crop.clip[2] === 0 &&
    [bitmap?.width, bitmap?.height].every((pixels, i) => {
      const end = crop.clip[1 + i * 2];
      return (
        Number.isSafeInteger(pixels) &&
        pixels > 0 &&
        pixels <= 0xffffffff &&
        Number.isSafeInteger(end) &&
        end > 0 &&
        end <= 0xffffffff &&
        Math.abs(end - 75 * pixels) < 75
      );
    })
  )
    return { unitsPerPixel: 75 };
  return referenceWidth !== null || referenceHeight !== null
    ? { referenceWidth, referenceHeight }
    : fallback;
}
