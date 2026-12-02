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

export function paintChartResize(ctx, basis, patch, scrollTop) {
  ctx.save();
  try {
    ctx.strokeStyle = '#145b96';
    ctx.fillStyle = '#145b96';
    if (patch) {
      const size = { width: basis.width, height: basis.height, ...patch };
      const guide = pictureResizeGuideGeometry({ basis, size });
      if (guide) {
        ctx.setLineDash([4, 2]);
        ctx.strokeRect(guide.origin[0], guide.origin[1] - scrollTop, guide.x[0], guide.y[1]);
      }
    }
    for (const {
      point: [x, y],
    } of pictureResizeHandles(basis))
      ctx.fillRect(x - 4, y - scrollTop - 4, 8, 8);
  } finally {
    ctx.restore();
  }
}
