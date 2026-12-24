import { tableInsets } from './table-insets.mjs';

/**
 * The space around an object with a caption. The outer margins lie outside both: the 82 lines saved
 * with a captioned object in them are as high as the object, the gap, the caption and the margins.
 * A caption above or below that is as wide as the margins only uses them.
 */
export function captionBoundsInsets(rectangle, bounds, outerInsets, side) {
  const margins = tableInsets(outerInsets);
  if (
    !margins ||
    !rectangle ||
    !bounds ||
    ![rectangle, bounds].every(
      (box) =>
        [box.x, box.y, box.width, box.height, box.x + box.width, box.y + box.height].every(
          Number.isFinite,
        ) &&
        box.width > 0 &&
        box.height >= 0,
    )
  )
    return null;
  const beside = side === 0 || side === 1;
  const across = (margin, extent) =>
    beside ? margin + Math.max(0, extent) : Math.max(margin, extent);
  const reserved = {
    left: across(margins.left, rectangle.x - bounds.x),
    right: across(margins.right, bounds.x + bounds.width - (rectangle.x + rectangle.width)),
    top: margins.top + Math.max(0, rectangle.y - bounds.y),
    bottom:
      margins.bottom + Math.max(0, bounds.y + bounds.height - (rectangle.y + rectangle.height)),
  };
  return Object.values(reserved).every((value) => Number.isFinite(value) && value >= 0)
    ? reserved
    : null;
}
