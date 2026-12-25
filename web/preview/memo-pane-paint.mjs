const visible = (top, bottom, height) => bottom >= 0 && top <= height;
const EDGE = '#d8be69';

/** The cards beside the pages. The rows of the memos are painted on them like any other text. */
export function paintMemoCards(ctx, { memoPaneBoxes: boxes }, top, height) {
  if (!boxes?.length) return;
  ctx.save();
  try {
    ctx.lineWidth = 1;
    ctx.strokeStyle = EDGE;
    ctx.fillStyle = '#fff8d8';
    for (const box of boxes) {
      const y = box.y - top;
      if (!visible(y, y + box.height, height)) continue;
      ctx.fillRect(box.x, y, box.width, box.height);
      ctx.strokeRect(box.x, y, box.width, box.height);
    }
  } finally {
    ctx.restore();
  }
}

/** The text that memos are about and the lines to their cards. They tint a page that is painted
 * already, so that the background of a table cell does not hide them. */
export function paintMemoMarks(ctx, { memoTextMarks: marks }, top, height) {
  if (!marks?.length) return;
  ctx.save();
  try {
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = '#ffec99';
    for (const { rects } of marks)
      for (const rect of rects)
        if (visible(rect.y - top, rect.y + rect.height - top, height))
          ctx.fillRect(rect.x, rect.y - top, rect.width, rect.height);
    ctx.lineWidth = 1;
    ctx.strokeStyle = EDGE;
    ctx.setLineDash([3, 3]);
    for (const { line } of marks) {
      const ys = line.map(([, y]) => y - top);
      if (!visible(Math.min(...ys), Math.max(...ys), height)) continue;
      ctx.beginPath();
      for (const [index, [x, y]] of line.entries())
        if (index === 0) ctx.moveTo(x, y - top);
        else ctx.lineTo(x, y - top);
      ctx.stroke();
    }
  } finally {
    ctx.restore();
  }
}
