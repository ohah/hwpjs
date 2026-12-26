import { hwpUnitPixels } from './hwp-units.mjs';
import { pageContainsPoint } from './page-visible-rectangle.mjs';
import {
  pictureResizeBasis,
  pictureResizeHandles,
  resizedPicture,
  pictureResizeGuideGeometry,
} from './picture-resize-geometry.mjs';

export function chartResizeBasis(rectangle, frame) {
  if (!rectangle || rectangle.transform !== undefined) return null;
  return pictureResizeBasis({ ...rectangle, paintPlan: { state: 'plain' } }, frame, {
    allowPartialHandles: true,
  });
}

export function chartResizeHit(basis, point) {
  if (!basis || (basis.pageClip !== undefined && !pageContainsPoint(basis.pageClip, ...point)))
    return null;
  let closest = null;
  let distance = 7;
  for (const handle of pictureResizeHandles(basis)) {
    const next = Math.hypot(handle.point[0] - point[0], handle.point[1] - point[1]);
    if (next <= distance) {
      closest = handle;
      distance = next;
    }
  }
  return closest;
}

export function chartResizePatch(basis, handle, point) {
  const size = resizedPicture(basis, point, handle);
  if (!size) return null;
  const patch = {};
  if (size.width !== basis.width) patch.width = size.width;
  if (size.height !== basis.height) patch.height = size.height;
  return Object.keys(patch).length ? patch : null;
}

const turned = ({ x, y }) => x[1] !== 0 || y[0] !== 0 || x[0] < 0 || y[1] < 0;
const outline = ({ origin, x, y }) => [
  origin,
  [origin[0] + x[0], origin[1] + x[1]],
  [origin[0] + x[0] + y[0], origin[1] + x[1] + y[1]],
  [origin[0] + y[0], origin[1] + y[1]],
];
/** The upright box around an object. */
function upright(basis) {
  const points = outline(basis);
  const [left, top] = [0, 1].map((axis) => Math.min(...points.map((point) => point[axis])));
  const [right, bottom] = [0, 1].map((axis) => Math.max(...points.map((point) => point[axis])));
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** The pointer over a handle, which turns with the object. */
export function resizeCursor({ x, y }, { xSide, ySide }) {
  const direction = [0, 1].map(
    (axis) => (x[axis] / Math.hypot(...x)) * xSide + (y[axis] / Math.hypot(...y)) * ySide,
  );
  const eighth = Math.round((Math.atan2(direction[1], direction[0]) / Math.PI) * 4);
  return ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'][(eighth + 8) % 4];
}

const signedOffset = (value) =>
  Number.isInteger(value) && value >= -2147483648 && value <= 2147483647;

// Both chart placement paths use placeFloatingPicture. End alignment has
// the opposite sign from start and center in alignedReferenceCoordinate.
export function chartMovePlacement({ geometry, position }) {
  const relations = position?.relations;
  if (
    geometry?.treatAsCharacter !== false ||
    geometry.widthRelative !== 4 ||
    geometry.heightRelative !== 2 ||
    !Array.isArray(relations) ||
    relations.length !== 4 ||
    !relations.every(Number.isInteger) ||
    relations[0] < 0 ||
    relations[0] > 2 ||
    relations[1] < 0 ||
    relations[1] > 3 ||
    ![0, 1, 2].includes(relations[2]) ||
    ![0, 1, 2].includes(relations[3]) ||
    ![geometry.horizontalOffset, geometry.verticalOffset].every(signedOffset)
  )
    return null;
  return {
    horizontalOffset: geometry.horizontalOffset,
    verticalOffset: geometry.verticalOffset,
    verticalReference: relations[0],
    horizontalReference: relations[1],
    verticalAlignment: relations[2],
    horizontalAlignment: relations[3],
  };
}

export function chartMoveBasis(rectangle, frame) {
  const placement = rectangle?.movePlacement;
  if (
    !placement ||
    rectangle.placeholder ||
    rectangle.provisional ||
    frame.treatAsCharacter !== false ||
    placement.horizontalOffset !== frame.horizontalOffset ||
    placement.verticalOffset !== frame.verticalOffset ||
    Math.abs(rectangle.width - hwpUnitPixels(frame.width)) > 1e-8 ||
    Math.abs(rectangle.height - hwpUnitPixels(frame.height)) > 1e-8
  )
    return null;
  const basis = chartResizeBasis(rectangle, frame);
  return basis && { ...basis, ...placement };
}

export function chartMoveHit(basis, point) {
  if (turned(basis)) return false; // The painted shape itself tells.
  return (
    basis &&
    point[0] > basis.origin[0] &&
    point[1] > basis.origin[1] &&
    point[0] < basis.origin[0] + basis.x[0] &&
    point[1] < basis.origin[1] + basis.y[1] &&
    (basis.pageClip === undefined || pageContainsPoint(basis.pageClip, ...point))
  );
}

const offsetDirection = (alignment) => (alignment === 2 ? -1 : 1);

export function chartMovePatch(basis, start, end) {
  if (basis.pageClip !== undefined && !pageContainsPoint(basis.pageClip, ...end)) return null;
  const dx = Math.round((end[0] - start[0]) * 75);
  const dy = Math.round((end[1] - start[1]) * 75);
  const horizontalOffset = basis.horizontalOffset + dx * offsetDirection(basis.horizontalAlignment);
  const verticalOffset = basis.verticalOffset + dy * offsetDirection(basis.verticalAlignment);
  if (![horizontalOffset, verticalOffset].every(signedOffset) || (!dx && !dy)) return null;
  return {
    ...(dx ? { horizontalOffset } : {}),
    ...(dy ? { verticalOffset } : {}),
  };
}

export const objectMoving = (patch) =>
  patch?.horizontalOffset !== undefined || patch?.verticalOffset !== undefined;

function strokeOutline(ctx, basis, dx, dy) {
  ctx.beginPath();
  for (const [index, [x, y]] of outline(basis).entries())
    ctx[index ? 'lineTo' : 'moveTo'](x + dx, y + dy);
  ctx.closePath();
  ctx.stroke();
}

/**
 * `paintPreview(from, to)` shows the object itself at the place or size a drag would give it.
 * `anchor` names the side that a new size leaves alone.
 */
export function paintChartResize(
  ctx,
  basis,
  patch,
  scrollTop,
  handles = true,
  paintPreview,
  anchor = null,
) {
  const from = upright(basis);
  ctx.save();
  try {
    ctx.strokeStyle = '#145b96';
    ctx.fillStyle = '#145b96';
    if (objectMoving(patch)) {
      const dx =
        hwpUnitPixels((patch.horizontalOffset ?? basis.horizontalOffset) - basis.horizontalOffset) *
        offsetDirection(basis.horizontalAlignment);
      const dy =
        hwpUnitPixels((patch.verticalOffset ?? basis.verticalOffset) - basis.verticalOffset) *
        offsetDirection(basis.verticalAlignment);
      paintPreview?.(from, { ...from, x: from.x + dx, y: from.y + dy });
      ctx.setLineDash([4, 2]);
      if (turned(basis)) strokeOutline(ctx, basis, dx, dy - scrollTop);
      else ctx.strokeRect(from.x + dx, from.y + dy - scrollTop, from.width, from.height);
    } else if (patch) {
      const size = { width: basis.width, height: basis.height, ...patch };
      const guide = pictureResizeGuideGeometry({
        basis,
        size,
        ...(anchor && { mode: 'anchored', anchor }),
      });
      if (guide && turned(basis)) {
        ctx.setLineDash([4, 2]);
        strokeOutline(ctx, guide, 0, -scrollTop);
      } else if (guide) {
        paintPreview?.(from, {
          x: guide.origin[0],
          y: guide.origin[1],
          width: guide.x[0],
          height: guide.y[1],
        });
        ctx.setLineDash([4, 2]);
        ctx.strokeRect(guide.origin[0], guide.origin[1] - scrollTop, guide.x[0], guide.y[1]);
      }
    }
    // The handles belong to the object's old place, so a move hides them until it ends.
    for (const {
      point: [x, y],
    } of handles && !objectMoving(patch) ? pictureResizeHandles(basis) : [])
      ctx.fillRect(x - 4, y - scrollTop - 4, 8, 8);
  } finally {
    ctx.restore();
  }
}
