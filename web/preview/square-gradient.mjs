/**
 * A gradation of squares: the first color at the center, the last one at the farthest side of the
 * box. The distance is the same in both directions, so a thin bar changes along its length only.
 */
export function paintSquareGradient(ctx, { center: [atX, atY], angle, stops }, box) {
  const { x, y, width, height } = box;
  const cx = x + width * atX,
    cy = y + height * atY,
    radians = (angle * Math.PI) / 180;
  const [cos, sin] = [Math.cos(radians), Math.sin(radians)];
  let reach = 0;
  for (const px of [x, x + width])
    for (const py of [y, y + height])
      reach = Math.max(
        reach,
        ...(angle % 90 === 0
          ? [Math.abs(px - cx), Math.abs(py - cy)]
          : [
              Math.abs((px - cx) * cos + (py - cy) * sin),
              Math.abs((py - cy) * cos - (px - cx) * sin),
            ]),
      );
  ctx.save();
  try {
    ctx.beginPath();
    ctx.rect(x, y, width, height);
    ctx.clip();
    ctx.fillStyle = stops.at(-1).color;
    ctx.fillRect(x, y, width, height);
    ctx.translate(cx, cy);
    if (angle % 90 !== 0) ctx.rotate(radians);
    // Each pair of stops with one color is one band. The wide bands lie under the narrow ones.
    for (let index = stops.length - 2; index >= 0; index--) {
      const half = reach * stops[index + 1].offset;
      if (half <= reach * stops[index].offset) continue;
      ctx.fillStyle = stops[index].color;
      ctx.fillRect(-half, -half, half * 2, half * 2);
    }
  } finally {
    ctx.restore();
  }
}
