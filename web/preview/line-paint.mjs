import { hwpUnitPixels } from './hwp-units.mjs';
import { pixelWidth } from './device-lines.mjs';
import { paintDecoratedLine } from './decorated-line-paint.mjs';
import { drawingStrokeParts } from './stroke-dash-pattern.mjs';

/** Endpoints already carry renderingInfo; never apply display size scaling twice. */
export function linePaintPoints(line, origin, scrollTop = 0) {
  const { color, width, style } = line.stroke ?? {};
  if (
    !drawingStrokeParts(style) ||
    !Number.isInteger(color) ||
    color < 0 ||
    color > 0xffffff ||
    !Number.isInteger(width) ||
    width <= 0 ||
    width > 0xffffffff
  )
    return null;
  if (
    !Array.isArray(line.endpoints) ||
    line.endpoints.length !== 2 ||
    line.endpoints.some(
      (point) => !Array.isArray(point) || point.length !== 2 || !point.every(Number.isFinite),
    )
  )
    return null;
  if (![origin?.x, origin?.y, scrollTop].every(Number.isFinite)) return null;
  const points = line.endpoints.map(([x, y]) => [
    origin.x + hwpUnitPixels(x),
    origin.y + hwpUnitPixels(y) - scrollTop,
  ]);
  return points.flat().every(Number.isFinite) ? points : null;
}

export function paintLine(ctx, line, origin, scrollTop = 0) {
  if (line.state === 'reference_located' && line.referencePlan)
    return paintDecoratedLine(ctx, line.referencePlan, origin, scrollTop);
  const points = linePaintPoints(line, origin, scrollTop);
  if (!points) return false;
  const { color, width, style } = line.stroke;
  ctx.save();
  try {
    ctx.strokeStyle = `#${color.toString(16).padStart(6, '0')}`;
    ctx.lineDashOffset = 0;
    const [[x1, y1], [x2, y2]] = points;
    const length = Math.hypot(x2 - x1, y2 - y1) || 1;
    // The first stroke of a compound line is the upper or the left one.
    const [down, across] = x2 < x1 ? [x1 - x2, y2 - y1] : [x2 - x1, y1 - y2];
    const [nx, ny] = x1 === x2 ? [1, 0] : [across / length, down / length];
    for (const part of drawingStrokeParts(style, Math.max(hwpUnitPixels(width), pixelWidth(ctx)))) {
      ctx.lineWidth = part.width;
      ctx.lineCap = part.round ? 'round' : 'butt';
      ctx.setLineDash(part.dash);
      ctx.beginPath();
      ctx.moveTo(x1 + nx * part.offset, y1 + ny * part.offset);
      ctx.lineTo(x2 + nx * part.offset, y2 + ny * part.offset);
      ctx.stroke();
    }
  } finally {
    ctx.restore();
  }
  return true;
}
