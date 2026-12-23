import { drawingAxisGeometry } from './drawing-axis-geometry.mjs';
import { hwpUnitPixels } from './hwp-units.mjs';
import { drawingPathPoints, traceDrawingPath } from './drawing-path-points.mjs';
import { drawingStrokeParts } from './stroke-dash-pattern.mjs';

function roundedTextboxOutline(source) {
  return (
    Number.isInteger(source.rectangle_ratio) &&
    source.rectangle_ratio > 0 &&
    source.rectangle_ratio <= 50 &&
    source.group_context === null &&
    source.caption == null &&
    source.geometry?.treat_as_character === false &&
    source.flow?.text_wrap === 3 &&
    source.stroke.style === 1 &&
    source.paint?.fill_node === null &&
    drawingAxisGeometry(source)
  );
}

/** The ratio is the corner radius in percent of the shorter side; 50 makes a half circle. */
function traceRoundedRectangle(ctx, points, ratio) {
  const [[left, top], , [right, bottom]] = points;
  const radius = (Math.min(right - left, bottom - top) * ratio) / 100;
  ctx.beginPath();
  ctx.moveTo(left + radius, top);
  ctx.arcTo(right, top, right, bottom, radius);
  ctx.arcTo(right, bottom, left, bottom, radius);
  ctx.arcTo(left, bottom, left, top, radius);
  ctx.arcTo(left, top, right, top, radius);
  ctx.closePath();
}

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
    width < (source.hwpxPolygon === true ? 0 : 1) ||
    width > 0xffffffff
  )
    return null;
  if (
    source.rectangle_ratio_invalid ||
    (source.rectangle_ratio != null &&
      source.rectangle_ratio !== 0 &&
      !roundedTextboxOutline(source))
  )
    return null;
  if (source.rendering_polygon !== undefined && typeof source.polygon_closed !== 'boolean')
    return null;
  return drawingPathPoints(source, origin, scrollTop);
}

export function paintDrawingOutline(ctx, source, origin, scrollTop = 0) {
  const points = drawingOutlinePoints(source, origin, scrollTop);
  if (!points) return false;
  ctx.save();
  try {
    ctx.strokeStyle = `#${source.stroke.color.toString(16).padStart(6, '0')}`;
    const width = source.stroke.width === 0 ? 0.5 : hwpUnitPixels(source.stroke.width);
    const closed = source.rendering_polygon === undefined || source.polygon_closed;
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
      if (source.rectangle_ratio > 0) traceRoundedRectangle(ctx, path, source.rectangle_ratio);
      else traceDrawingPath(ctx, path, closed);
      ctx.stroke();
    }
  } finally {
    ctx.restore();
  }
  return true;
}
