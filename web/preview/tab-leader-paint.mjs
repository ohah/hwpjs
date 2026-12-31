/** Canvas display policy; source leader names stay distinct from underline styles. */
export function canPaintTabLeader(leader) {
  return leader === null || ['NONE', 'SOLID', 'DASH', 'CIRCLE'].includes(leader);
}

/** Return the cells of the dots actually painted in the measured tab gap. */
export function paintTabLeader(ctx, leader, x, width, y, height, color) {
  if (
    !canPaintTabLeader(leader) ||
    leader === null ||
    leader === 'NONE' ||
    ![x, width, y, height].every(Number.isFinite) ||
    width <= 0 ||
    height <= 0 ||
    !Number.isFinite(x + width) ||
    typeof color !== 'string'
  )
    return null;
  const thickness =
    leader === 'CIRCLE'
      ? Math.max(1.2, height / 9)
      : leader === 'DASH'
        ? Math.max(1, height / 13)
        : Math.max(0.5, height / 24);
  const pitch = Math.max(thickness * 2, height / 4);
  // Leave one pitch at each end, then share the remaining width equally.
  // A short stroke with round caps puts its centre halfway through a cell.
  const count = Math.floor(width / pitch) - 2;
  if (leader === 'DASH' && (!Number.isSafeInteger(count) || count < 1)) return null;
  const dots =
    leader === 'DASH' ? { left: x + pitch, count, step: (width - 2 * pitch) / count } : null;
  const mark = 0.1;
  const inset = dots ? pitch + (dots.step - mark) / 2 : Math.min(thickness / 2, width / 2),
    left = x + inset,
    right = x + width - inset;
  const at = y + height * (dots ? 0.47 : 0.65);
  if (right <= left || !Number.isFinite(at)) return null;
  ctx.save();
  try {
    ctx.strokeStyle = color;
    ctx.lineWidth = thickness;
    ctx.lineCap = leader === 'SOLID' ? 'butt' : 'round';
    ctx.lineDashOffset = 0;
    ctx.setLineDash(leader === 'SOLID' ? [] : [mark, (dots?.step ?? pitch) - mark]);
    ctx.beginPath();
    ctx.moveTo(left, at);
    ctx.lineTo(right, at);
    ctx.stroke();
  } finally {
    ctx.restore();
  }
  return dots;
}
