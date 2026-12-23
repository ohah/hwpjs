/** A labelled box in the place of an object that has no preview. */
export function paintPlaceholderBox(ctx, box, scrollTop, label, clip = () => {}) {
  ctx.save();
  try {
    clip();
    const y = box.y - scrollTop;
    ctx.fillStyle = '#f1f4f8';
    ctx.fillRect(box.x, y, box.width, box.height);
    ctx.strokeStyle = '#697586';
    ctx.lineWidth = 1;
    ctx.strokeRect(box.x, y, box.width, box.height);
    if (box.width < 24 || box.height < 18) return;
    ctx.fillStyle = '#394352';
    ctx.font = '12px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, box.x + box.width / 2, y + box.height / 2, box.width - 12);
  } finally {
    ctx.restore();
  }
}
