/** The dashes, dots or parallel strokes of a straight line between two points. */
export function paintStrokeParts(ctx, [[x1, y1], [x2, y2]], parts) {
  const length = Math.hypot(x2 - x1, y2 - y1) || 1;
  // The first stroke of a compound line is the upper or the left one.
  const [down, across] = x2 < x1 ? [x1 - x2, y2 - y1] : [x2 - x1, y1 - y2];
  const [nx, ny] = x1 === x2 ? [1, 0] : [across / length, down / length];
  ctx.lineDashOffset = 0;
  for (const part of parts) {
    ctx.lineWidth = part.width;
    ctx.lineCap = part.round ? 'round' : 'butt';
    ctx.setLineDash(part.dash);
    ctx.beginPath();
    ctx.moveTo(x1 + nx * part.offset, y1 + ny * part.offset);
    ctx.lineTo(x2 + nx * part.offset, y2 + ny * part.offset);
    ctx.stroke();
  }
}
