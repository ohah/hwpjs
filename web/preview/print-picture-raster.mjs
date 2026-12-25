import { pictureCropRect } from './picture-crop-geometry.mjs';
import { pictureCropSourceOptions } from './picture-crop-source.mjs';

function mappedCrop(picture, bitmap) {
  return pictureCropRect(
    picture.crop?.clip,
    bitmap.width,
    bitmap.height,
    pictureCropSourceOptions(picture.crop, bitmap),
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

// Only after matchesInlineCellSource has bound the four edges to the same
// physical record and row. The displayed frame is independent of this crop.
export function croppedInlineCellRaster(picture, bitmap, resized = false) {
  const { source, tailSource: tail, crop } = picture;
  if (
    !bitmap ||
    picture.tailPolicy !== 'selected-tail' ||
    picture.unselectedPictureTail !== 0 ||
    picture.paintError !== null ||
    (picture.transform?.identity !== true && !resized) ||
    tail?.section !== picture.section ||
    tail.owner_node !== source.owner_node ||
    tail.component_node !== picture.pictureNode ||
    tail.picture_node !== picture.recordNode ||
    tail.effects_flags !== 0 ||
    tail.extra_bytes !== 0 ||
    crop.zeroSizeUnitsPerPixel !== null ||
    !Array.isArray(crop.imageDimensions) ||
    crop.imageDimensions.length !== 2 ||
    tail.image_width !== crop.imageDimensions[0] ||
    tail.image_height !== crop.imageDimensions[1]
  )
    return false;
  const width = bitmap.width * 75,
    height = bitmap.height * 75;
  const explicit =
    tail.fileVersion === 0x05010001 &&
    tail.layout === 'with_alpha9' &&
    tail.image_alpha === 0 &&
    tail.image_width === width &&
    tail.image_height === height;
  const inferred =
    tail.fileVersion === 0x05000300 &&
    tail.layout === 'effects_only' &&
    tail.image_alpha === null &&
    tail.image_width === null &&
    tail.image_height === null;
  if (!explicit && !inferred) return false;
  const [left, top, right, bottom] = source.crop;
  if (
    ![left, top, right, bottom].every(Number.isSafeInteger) ||
    left < 0 ||
    top < 0 ||
    right <= left ||
    bottom <= top ||
    right > width ||
    bottom > height
  )
    return false;
  const mapped = mappedCrop(picture, bitmap);
  return (
    mapped.state === 'mapped' &&
    !mapped.outsideSource &&
    mapped.rectangle.x === left / 75 &&
    mapped.rectangle.y === top / 75 &&
    mapped.rectangle.width === (right - left) / 75 &&
    mapped.rectangle.height === (bottom - top) / 75
  );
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
