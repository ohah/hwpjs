// Each edit multiplies the stored scale by one axis correction. Native accepts
// the same rounding range before it retains a resized neighbor.
const ROUNDING = 64 * Number.EPSILON;

export const samePictureExtent = (actual, expected) =>
  Number.isFinite(actual) && Math.abs(actual - expected) <= ROUNDING * expected;

const samePoint = (point, x, y, equal) =>
  point?.length === 2 &&
  (x === 0 ? point[0] === 0 : equal(point[0], x)) &&
  (y === 0 ? point[1] === 0 : equal(point[1], y));

function sameRectangle(points, width, height, equal) {
  return (
    points?.length === 4 &&
    samePoint(points[0], 0, 0, equal) &&
    samePoint(points[1], width, 0, equal) &&
    samePoint(points[2], width, height, equal) &&
    samePoint(points[3], 0, height, equal)
  );
}

// A local-axis resize of an inserted HWP5 picture keeps its original rectangle.
// Only the displayed size and one pair of axis scales change. Bind that exact
// record shape. Rotation, offsets, grouping and other attributes stay excluded.
export function isResizedInlinePicture(picture, plan, root, raw) {
  const { transform, geometry } = picture;
  const component = root?.source;
  if (
    plan.state !== 'quad' ||
    plan.bounds ||
    plan.corners !== picture.renderingCorners ||
    transform?.identity !== false ||
    transform.angle !== 0 ||
    transform.flip?.length !== 2 ||
    transform.flip.some((value) => value !== false) ||
    transform.reverse !== null ||
    transform.reverseApplicable !== false ||
    transform.unknownMatrixNodes !== 0 ||
    transform.unknownComponentAttributes !== 0 ||
    component?.flags !== 0x000a0315 ||
    component.component_attributes !== 0 ||
    component.rotation_angle !== 0 ||
    component.matrix_pairs !== 1 ||
    component.component_offset_x !== 0 ||
    component.component_offset_y !== 0
  )
    return false;
  const { original_width: width, original_height: height } = component;
  return (
    [width, height, geometry.width, geometry.height].every(
      (value) => Number.isSafeInteger(value) && value > 0,
    ) &&
    component.width === geometry.width &&
    component.height === geometry.height &&
    component.current_width === geometry.width &&
    component.current_height === geometry.height &&
    sameRectangle(raw?.source?.points, width, height, Object.is) &&
    sameRectangle(plan.corners, geometry.width, geometry.height, samePictureExtent)
  );
}

// The row reserves the integer display size while the bitmap keeps the exact
// source quad. Both frames must agree within the accepted rounding range.
export function matchesResizedInlinePaint(plan, source, { width, height }) {
  return (
    plan.state === source.state &&
    plan.corners === source.corners &&
    plan.width === source.width &&
    plan.height === source.height &&
    samePictureExtent(source.width, width) &&
    samePictureExtent(source.height, height)
  );
}
