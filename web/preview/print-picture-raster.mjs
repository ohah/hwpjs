import { pictureCropRect } from './picture-crop-geometry.mjs';
import { pictureCropSourceOptions } from './picture-crop-source.mjs';

function mappedCrop(picture, bitmap) {
  return pictureCropRect(
    picture.crop?.clip,
    bitmap.width,
    bitmap.height,
    pictureCropSourceOptions(picture.crop),
  );
}

function coversRaster(crop, bitmap) {
  return (
    crop.state === 'mapped' &&
    !crop.outsideSource &&
    crop.rectangle.x === 0 &&
    crop.rectangle.y === 0 &&
    crop.rectangle.width === bitmap.width &&
    crop.rectangle.height === bitmap.height
  );
}

export function fullRaster(picture, bitmap) {
  return !!bitmap && coversRaster(mappedCrop(picture, bitmap), bitmap);
}

// For the observed HWP 5.0.3.0 profile both stored ends are on a 60-unit
// grid. This is a source restriction, not an alternative units-per-pixel rule.
// Every pixel center must remain inside the stored span. drawImage uses that
// span verbatim, including proportional clipping outside the decoded raster.
function nearRasterEnd(end, pixels) {
  return (
    Number.isSafeInteger(end) &&
    end > 0 &&
    end <= 0x7fffffff &&
    end % 60 === 0 &&
    Math.abs(end - pixels * 75) < 75 / 2
  );
}

// Called only after centeredPictureSource has bound the native component,
// selected effects-only tail and original control to this picture.
export function centeredRaster(picture, bitmap) {
  const { source, crop } = picture;
  const raw = source?.crop;
  const clip = crop?.clip;
  if (
    !bitmap ||
    picture.tailPolicy !== 'selected-tail' ||
    picture.unselectedPictureTail !== 0 ||
    picture.paintError !== null ||
    picture.bitmapTone !== undefined ||
    !Number.isSafeInteger(source?.bin_data_id) ||
    source.bin_data_id <= 0 ||
    !Array.isArray(raw) ||
    raw.length !== 4 ||
    !Array.isArray(clip) ||
    clip.length !== 4 ||
    raw[0] !== 0 ||
    raw[1] !== 0 ||
    clip[0] !== 0 ||
    clip[2] !== 0 ||
    clip[1] !== raw[2] ||
    clip[3] !== raw[3] ||
    crop.zeroSizeUnitsPerPixel !== null ||
    crop.imageDimensions?.length !== 2 ||
    crop.imageDimensions[0] !== null ||
    crop.imageDimensions[1] !== null ||
    !Number.isSafeInteger(bitmap.width) ||
    !Number.isSafeInteger(bitmap.height) ||
    bitmap.width <= 0 ||
    bitmap.height <= 0 ||
    !raw.every(Number.isSafeInteger)
  )
    return false;
  const mapped = mappedCrop(picture, bitmap);
  return (
    mapped.state === 'mapped' &&
    mapped.basis === 'declared_units' &&
    (coversRaster(mapped, bitmap) ||
      (nearRasterEnd(raw[2], bitmap.width) && nearRasterEnd(raw[3], bitmap.height)))
  );
}
