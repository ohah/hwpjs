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
  return referenceWidth !== null || referenceHeight !== null
    ? { referenceWidth, referenceHeight }
    : fallback;
}
