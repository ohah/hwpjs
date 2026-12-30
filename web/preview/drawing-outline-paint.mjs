import { paintArrowHead } from './arrow-head-paint.mjs';
import { hwpUnitPixels } from './hwp-units.mjs';
import { pixelWidth } from './device-lines.mjs';
import { drawingPathPoints, traceDrawingPath } from './drawing-path-points.mjs';
import { drawingStrokeParts } from './stroke-dash-pattern.mjs';
import { parallelShadow } from './drawing-shadow-policy.mjs';
import { cornerRatio, traceRoundedRectangle, uprightCorners } from './rounded-rectangle.mjs';

/** Moves every side of a closed convex path outwards, or an open path to its right. */
function offsetPath(points, distance, closed) {
  const count = points.length;
  const side = (i) => {
    const [ax, ay] = points[i],
      [bx, by] = points[(i + 1) % count];
    const length = Math.hypot(bx - ax, by - ay);
    return length ? [(by - ay) / length, (ax - bx) / length] : null;
  };
  const area = points.reduce((sum, [x, y], i) => {
    const [nx, ny] = points[(i + 1) % count];
    return sum + x * ny - nx * y;
  }, 0);
  const outwards = closed && area < 0 ? -distance : distance;
  return points.map(([x, y], i) => {
    const before = closed || i ? side((i + count - 1) % count) : null;
    const after = closed || i < count - 1 ? side(i) : null;
    const [a, b] = [before ?? after, after ?? before];
    if (!a) return [x, y];
    const scale = outwards / Math.max(0.25, 1 + a[0] * b[0] + a[1] * b[1]);
    return [x + (a[0] + b[0]) * scale, y + (a[1] + b[1]) * scale];
  });
}

// 꼭짓점에는 renderingInfo가 이미 적용되어 있습니다. 배율을 다시 적용하지 않습니다.
export function drawingOutlinePoints(source, origin, scrollTop = 0) {
  const { color, width, style } = source?.stroke ?? {};
  if (
    !drawingStrokeParts(style) ||
    !Number.isInteger(color) ||
    color < 0 ||
    color > 0xffffff ||
    !Number.isInteger(width) ||
    width <
      (source.hwpxPolygon === true ||
      (source.hwp5Polygon === true &&
        source.polygon_closed === true &&
        style === 1 &&
        source.rendering_polygon?.length >= 4)
        ? 0
        : 1) ||
    width > 0xffffffff
  )
    return null;
  const ratio = cornerRatio(source);
  if (ratio === null) return null;
  if (source.rendering_polygon !== undefined && typeof source.polygon_closed !== 'boolean')
    return null;
  const points = drawingPathPoints(source, origin, scrollTop);
  return ratio && !uprightCorners(points) ? null : points;
}

export function paintDrawingOutline(ctx, source, origin, scrollTop = 0) {
  // The shadow of a filled shape comes with its fill.
  const { fill_node: brush, hollow = brush === null } = source.paint ?? {};
  const shadow = hollow ? parallelShadow(source.paint) : null;
  if (shadow)
    paintDrawingOutline(
      ctx,
      {
        ...source,
        paint: null,
        stroke: { ...source.stroke, color: Number.parseInt(shadow.color.slice(1), 16) },
      },
      { x: origin.x + hwpUnitPixels(shadow.x), y: origin.y + hwpUnitPixels(shadow.y) },
      scrollTop,
    );
  const points = drawingOutlinePoints(source, origin, scrollTop);
  if (!points) return false;
  ctx.save();
  try {
    ctx.strokeStyle = `#${source.stroke.color.toString(16).padStart(6, '0')}`;
    // A thin line and its dashes are as large as those of a line of one pixel.
    const width = Math.max(
      source.stroke.width === 0 ? 0.5 : hwpUnitPixels(source.stroke.width),
      pixelWidth(ctx),
    );
    const closed = source.rendering_polygon === undefined || source.polygon_closed;
    const ratio = cornerRatio(source);
    ctx.lineJoin = 'miter';
    ctx.lineDashOffset = 0;
    for (const part of drawingStrokeParts(source.stroke.style, width)) {
      const path = part.offset ? offsetPath(points, -part.offset, closed) : points;
      ctx.lineWidth = part.width;
      ctx.lineCap = part.round
        ? 'round'
        : source.hwpxPolygon === true
          ? source.polygon_line_cap
          : 'butt';
      ctx.setLineDash(part.dash);
      if (ratio) traceRoundedRectangle(ctx, path, ratio);
      else traceDrawingPath(ctx, path, closed);
      ctx.stroke();
    }
    if (source.concaveEnd && !closed && [3, 4].includes(points.length)) {
      const [a, b] = source.concaveEnd === 'first' ? [points[1], points[0]] : points.slice(-2);
      const direction = [b[0] - a[0], b[1] - a[1]];
      const size = Math.min(
        Math.hypot(...direction) / 3,
        Math.max(3, hwpUnitPixels(source.stroke.width) * 3),
      );
      paintArrowHead(ctx, {
        style: 'CONCAVE_ARROW',
        color: source.stroke.color,
        strokeWidth: width,
        fill: true,
        tip: b,
        direction,
        length: size,
        width: size,
      });
    }
  } finally {
    ctx.restore();
  }
  return true;
}
