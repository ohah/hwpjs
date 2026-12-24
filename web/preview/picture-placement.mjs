import { hwpUnitPixels } from './hwp-units.mjs';
import { signedInt32 } from './signed-int32.mjs';
import { resolvePictureSize } from './picture-size.mjs';

const validBox = (box) =>
  box &&
  [box.x, box.y, box.width, box.height, box.x + box.width, box.y + box.height].every(
    Number.isFinite,
  ) &&
  box.width >= 0 &&
  box.height >= 0;
export function alignedReferenceCoordinate(origin, extent, size, offset, alignment) {
  if (alignment === 0) return origin + offset;
  if (alignment === 1) return origin + (extent - size) / 2 + offset;
  if (alignment === 2) return origin + extent - size - offset;
  return null;
}

/**
 * The outer margins of an object in pixels: left, right, top, bottom. An object without margins has
 * none.
 */
export function outsideMarginPixels(margins) {
  if (margins === undefined || margins === null) return [0, 0, 0, 0];
  if (!Array.isArray(margins) || margins.length !== 4) return null;
  const values = margins.map(signedInt32);
  return values.includes(null) ? null : values.map(hwpUnitPixels);
}

// The offset of an object is that of the box its outer margins make. In 34 of 34 lines saved beside
// such objects the text ends and begins at that box, and the first pages that Hancom Office drew
// into its files show the object inside it.
// 기준 사각형은 조판 호출자가 제공합니다. 화면 viewport를 페이지로 추정하지 않습니다.
// `margins` in pixels stands for the stored ones where something else belongs to the box, a caption.
export function placeFloatingPicture(picture, boxes, { edgePolicy, margins: given } = {}) {
  const geometry = picture.geometry,
    position = picture.position;
  if (geometry?.treatAsCharacter !== false) return { state: 'not_floating' };
  if (
    ![geometry.width, geometry.height].every(
      (value) => Number.isInteger(value) && value > 0 && value <= 4294967295,
    )
  )
    return { state: 'invalid_size' };
  const size = resolvePictureSize(geometry, boxes);
  if (!size || (geometry.widthRelative === 3 && position?.relations?.[0] !== 2))
    return { state: 'unsupported_size' };
  const relations = position?.relations;
  if (!Array.isArray(relations) || relations.length !== 4 || !relations.every(Number.isInteger))
    return { state: 'missing_position' };
  const [vertical, horizontal, verticalAlignment, horizontalAlignment] = relations;
  if (vertical < 0 || vertical > 2 || horizontal < 0 || horizontal > 3)
    return { state: 'unsupported_reference' };
  const vbox = boxes?.[['paper', 'page', 'paragraph'][vertical]];
  const hbox = boxes?.[['paper', 'page', 'column', 'paragraph'][horizontal]];
  if (!validBox(vbox) || !validBox(hbox)) return { state: 'missing_reference' };
  const resolveAlignment = (alignment) =>
    alignment <= 2 && alignment >= 0
      ? alignment
      : edgePolicy === 'inside-start-outside-end' && [3, 4].includes(alignment)
        ? alignment === 3
          ? 0
          : 2
        : null;
  const va = resolveAlignment(verticalAlignment),
    ha = resolveAlignment(horizontalAlignment);
  if (va === null || ha === null) return { state: 'unsupported_alignment' };
  const dx = signedInt32(geometry.horizontalOffset),
    dy = signedInt32(geometry.verticalOffset);
  if (dx === null || dy === null) return { state: 'missing_offset' };
  const margins = given
    ? [given.left, given.right, given.top, given.bottom]
    : outsideMarginPixels(picture.flow?.outsideMargins);
  if (!margins) return { state: 'missing_margins' };
  const [left, right, top, bottom] = margins;
  const { width, height } = size;
  const x =
    alignedReferenceCoordinate(hbox.x, hbox.width, left + width + right, hwpUnitPixels(dx), ha) +
    left;
  const y =
    alignedReferenceCoordinate(vbox.y, vbox.height, top + height + bottom, hwpUnitPixels(dy), va) +
    top;
  if (![x, y, width, height, x + width, y + height].every(Number.isFinite))
    return { state: 'invalid_bounds' };
  return { state: 'placed', rectangle: { x, y, width, height } };
}
