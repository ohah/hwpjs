/**
 * How round the corners of a rectangle are: the radius in percent of the shorter side, where 50
 * makes a half circle. Null for a value that no document should have.
 */
export function cornerRatio(source) {
  const ratio = source?.rectangle_ratio ?? source?.round_rate ?? 0;
  return source?.rectangle_ratio_invalid || !Number.isInteger(ratio) || ratio < 0 || ratio > 50
    ? null
    : ratio;
}

/** The placed text boxes, with the source of those whose filling has round corners. */
export function withRoundedSources(placed, drawings) {
  const rounded = new Map(
    (drawings ?? [])
      .filter(({ source }) => cornerRatio(source) !== 0)
      .map((drawing) => [`${drawing.section}:${drawing.drawingNode}`, drawing.source]),
  );
  if (!rounded.size) return placed;
  return placed.map((item) => {
    const source = rounded.get(`${item.section}:${item.drawingNode}`);
    return source ? { ...item, source } : item;
  });
}

/** Whether four corners make an upright rectangle, from the upper left one clockwise. */
export function uprightCorners(points) {
  if (points?.length !== 4) return false;
  const [[left, top], [right, second], [far, bottom], [last, fourth]] = points;
  const same = (a, b) => Math.abs(a - b) < 0.01;
  return (
    right > left &&
    bottom > top &&
    same(top, second) &&
    same(right, far) &&
    same(bottom, fourth) &&
    same(left, last)
  );
}

export function traceRoundedRectangle(ctx, points, ratio) {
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
