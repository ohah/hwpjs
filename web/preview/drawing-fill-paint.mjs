import { paintTableImageFill } from './table-image-fill.mjs';
import { validDrawingFill } from './drawing-fill-validation.mjs';
import { createDrawingPattern } from './drawing-pattern-fill.mjs';
import { drawingPathPoints, traceDrawingPath } from './drawing-path-points.mjs';
import { cornerRatio, traceRoundedRectangle } from './rounded-rectangle.mjs';
import { hwpUnitPixels } from './hwp-units.mjs';
import { paintSquareGradient } from './square-gradient.mjs';
import { drawingRotatedBounds, drawingRotatedGeometry } from './drawing-rotated-geometry.mjs';
/** What to fill a shape with that is as large as the box on the canvas. Null when it cannot be made. */
export function drawingFillStyle(ctx, fill, box, createPatternCanvas) {
  if (fill.state === 'solid') return fill.color;
  if (fill.state === 'pattern') return createDrawingPattern(ctx, fill, createPatternCanvas) || null;
  const gradient =
    fill.state === 'conical_gradient'
      ? ctx.createConicGradient?.(
          (-(fill.angle % 360) * Math.PI) / 180,
          box.x + box.width * fill.center[0],
          box.y + box.height * fill.center[1],
        )
      : fill.state === 'center_gradient'
        ? centerGradient(ctx, fill, box)
        : linearGradient(ctx, fill, box);
  if (!gradient) return null;
  for (const stop of fill.stops) gradient.addColorStop(stop.offset, stop.color);
  return gradient;
}

function linearGradient(ctx, { angle: source }, { x, y, width, height }) {
  const angle = ((source % 360) + 360) % 360;
  const radians = (angle * Math.PI) / 180;
  const dx = angle % 180 === 0 ? 0 : (Math.sin(radians) * width) / 2;
  const dy = angle % 180 === 90 ? 0 : (Math.cos(radians) * height) / 2;
  const cx = x + width / 2,
    cy = y + height / 2;
  return ctx.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy);
}

/** The first color is at the center, and the last one reaches the farthest corner. */
function centerGradient(ctx, { center: [atX, atY] }, { x, y, width, height }) {
  if (typeof ctx.createRadialGradient !== 'function') return null;
  const cx = x + width * atX,
    cy = y + height * atY;
  const radius = Math.hypot(width * Math.max(atX, 1 - atX), height * Math.max(atY, 1 - atY));
  return ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
}

/** The place that the corners are measured from, for a box that is known to go around them. */
function turnedOrigin(source, box) {
  const { x, y } = drawingRotatedBounds(source);
  return { x: box.x - hwpUnitPixels(x), y: box.y - hwpUnitPixels(y) };
}

export function paintDrawingFill(ctx, drawing, scrollTop, createPatternCanvas, bitmap) {
  if (!validDrawingFill(drawing.fill)) return false;
  const r = drawing.rectangle;
  if (
    !r ||
    ![r.x, r.y, r.width, r.height, scrollTop].every(Number.isFinite) ||
    r.width <= 0 ||
    r.height <= 0
  )
    return false;
  const source = drawing.drawing?.source;
  const shape = source ?? drawing.source;
  const ratio = cornerRatio(shape);
  if (ratio === null) return false;
  const polygon =
    source?.rendering_polygon === undefined
      ? null
      : drawingPathPoints(source, drawing.origin, scrollTop);
  if (source?.rendering_polygon !== undefined && (!polygon || polygon.length < 3)) return false;
  // A rectangle at an angle fills its own sides, not the box around it.
  const quad = drawing.quad
    ? drawing.quad.map(([x, y]) => [x, y - scrollTop])
    : !polygon && shape?.rendering?.angle % 90 && drawingRotatedGeometry(shape)
      ? drawingPathPoints(shape, turnedOrigin(shape, r), scrollTop)
      : null;
  if (drawing.fill.shadow) {
    const { color, x, y } = drawing.fill.shadow;
    const [dx, dy] = [hwpUnitPixels(x), hwpUnitPixels(y)];
    const [left, top] = [r.x, r.y - scrollTop];
    const corners = [
      [left, top],
      [left + r.width, top],
      [left + r.width, top + r.height],
      [left, top + r.height],
    ].map(([a, b]) => [a + dx, b + dy]);
    ctx.save();
    ctx.fillStyle = color;
    if (ratio && !(polygon ?? quad)) traceRoundedRectangle(ctx, corners.slice(0, 3), ratio);
    else traceDrawingPath(ctx, (polygon ?? quad)?.map(([a, b]) => [a + dx, b + dy]) ?? corners);
    ctx.fill();
    ctx.restore();
  }
  ctx.save();
  try {
    if (polygon ?? quad) {
      traceDrawingPath(ctx, polygon ?? quad);
      ctx.clip();
    }
    const box = { x: r.x, y: r.y - scrollTop, width: r.width, height: r.height };
    if (ratio && !quad) {
      const right = box.x + box.width,
        bottom = box.y + box.height;
      traceRoundedRectangle(
        ctx,
        [
          [box.x, box.y],
          [right, box.y],
          [right, bottom],
        ],
        ratio,
      );
      ctx.clip();
    }
    if (drawing.fill.state === 'image') {
      if (!bitmap || ![bitmap.width, bitmap.height].every((n) => Number.isSafeInteger(n) && n > 0))
        return false;
      ctx.fillStyle = drawing.fill.baseColor;
      ctx.fillRect(box.x, box.y, box.width, box.height);
      return paintTableImageFill(ctx, bitmap, r, drawing.fill, scrollTop);
    }
    if (drawing.fill.state === 'square_gradient') {
      paintSquareGradient(ctx, drawing.fill, box);
      return true;
    }
    const style = drawingFillStyle(ctx, drawing.fill, box, createPatternCanvas);
    if (!style) return false;
    ctx.fillStyle = style;
    ctx.fillRect(box.x, box.y, box.width, box.height);
  } finally {
    ctx.restore();
  }
  return true;
}
