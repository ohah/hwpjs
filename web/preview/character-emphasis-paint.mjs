/** Marks whose shape is a character of a font. */
const GLYPHS = {
  caron: '\u02c7',
  tilde: '\u02dc',
  grave_accent: '\u02cb',
  acute_accent: '\u02ca',
  circumflex: '\u02c6',
  macron: '\u02c9',
  hook_above: '\u02c0',
};

/** The letters of a stretch of a line that take a mark, as `{ x, width }`. */
export function emphasisedLetters(row, startUnit, endUnit) {
  const stops = row.boundaries.filter(({ unit }) => unit >= startUnit && unit <= endUnit);
  return stops
    .slice(1)
    .map((stop, index) => ({ from: stops[index], stop }))
    .filter(({ from, stop }) =>
      /[^\s\ufffc]/u.test(row.text.slice(from.unit - row.startUnit, stop.unit - row.startUnit)),
    )
    .map(({ from, stop }) => ({ x: from.x, width: stop.x - from.x }));
}

/** Puts `mark` at each letter. `top` is the top of the letters and `size` their size. */
export function paintEmphasisMarks(ctx, mark, letters, left, top, size) {
  const radius = size * 0.065;
  const dot = (x, y) => {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    if (mark === 'ring_above') ctx.stroke();
    else ctx.fill();
  };
  ctx.save();
  try {
    ctx.strokeStyle = ctx.fillStyle;
    ctx.lineWidth = Math.max(0.5, size * 0.03);
    for (const { x, width } of letters) {
      const middle = left + x + width / 2,
        end = left + x + width;
      if (mark === 'dot_above' || mark === 'ring_above') dot(middle, top - radius / 2);
      else if (mark === 'dot_below') dot(middle, top + size + radius);
      else if (mark === 'side') dot(end, top + size / 2);
      else if (mark === 'colon') {
        dot(end, top + size * 0.35);
        dot(end, top + size * 0.65);
      } else if (GLYPHS[mark]) {
        ctx.textAlign = 'center';
        ctx.fillText(GLYPHS[mark], middle, top - size * 0.34);
      }
    }
  } finally {
    ctx.restore();
  }
  return letters.length;
}
