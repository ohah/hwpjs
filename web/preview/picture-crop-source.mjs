import { metafileClipReference, metafilePhysicalSize } from './wmf-picture.mjs';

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
  // Older full-frame clips may use the placeable header's physical bounds,
  // rounded to the source grid, instead of the usual 15000-unit WMF square.
  const size = metafilePhysicalSize(bitmap);
  if (
    square &&
    size &&
    referenceWidth === null &&
    referenceHeight === null &&
    Array.isArray(crop.clip) &&
    crop.clip.length === 4 &&
    crop.clip[0] === 0 &&
    crop.clip[2] === 0 &&
    size.every((n, i) => {
      const edge = crop.clip[i * 2 + 1];
      return Number.isSafeInteger(edge) && edge > 0 && Math.abs(edge - n) < 37.5;
    })
  )
    return { referenceWidth: crop.clip[1], referenceHeight: crop.clip[3] };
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
