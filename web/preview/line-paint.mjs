import { hwpUnitPixels } from './hwp-units.mjs';
import { pixelWidth } from './device-lines.mjs';
import { paintDecoratedLine } from './decorated-line-paint.mjs';
import { drawingStrokeParts } from './stroke-dash-pattern.mjs';
import { paintStrokeParts } from './stroke-parts-paint.mjs';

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
    // A thin line and its dashes are as large as those of a line of one pixel.
    const thick = Math.max(hwpUnitPixels(width), pixelWidth(ctx));
    paintStrokeParts(ctx, points, drawingStrokeParts(style, thick));
  } finally {
    ctx.restore();
  }
  return true;
}
