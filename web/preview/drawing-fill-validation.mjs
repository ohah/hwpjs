import { DRAWING_PATTERN_KINDS } from './drawing-pattern-fill.mjs';
import { validTableImageFill } from './table-image-fill.mjs';
const color = (value) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
export function validDrawingFill(fill) {
  if (fill?.state === 'image')
    return (
      fill.mode === 'TOTAL' &&
      color(fill.baseColor) &&
      fill.tone === undefined &&
      fill.decodeProfile === undefined &&
      !fill.shadow &&
      validTableImageFill(fill)
    );
  if (fill?.state === 'solid') return color(fill.color);
  if (fill?.state === 'pattern')
    return DRAWING_PATTERN_KINDS.includes(fill.kind) && color(fill.background) && color(fill.color);
  const placed =
    fill?.state === 'conical_gradient'
      ? Array.isArray(fill.center) &&
        fill.center.length === 2 &&
        Number.isSafeInteger(fill.angle) &&
        [fill.center[0], fill.center[1]].every((v) => Number.isFinite(v) && v >= 0 && v <= 1)
      : fill?.state === 'center_gradient' || fill?.state === 'square_gradient'
        ? fill.center?.length === 2 &&
          fill.center.every((value) => value >= 0 && value <= 1) &&
          (fill.state === 'center_gradient' || Number.isFinite(fill.angle))
        : fill?.state === 'linear_gradient' && Number.isFinite(fill.angle);
  if (!placed || !Array.isArray(fill.stops) || fill.stops.length < 2) return false;
  let previous = -Infinity;
  for (const stop of fill.stops) {
    if (
      !stop ||
      !Number.isFinite(stop.offset) ||
      stop.offset < 0 ||
      stop.offset > 1 ||
      stop.offset < previous ||
      !color(stop.color)
    )
      return false;
    previous = stop.offset;
  }
  return true;
}
