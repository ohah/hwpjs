import { canvasFontSize } from './canvas-font-size.mjs';

/** Where the shadow of a letter falls, in pixels. A continuous one fills the way to the letter. */
export function characterShadowStyle(shadow, font) {
  if (!shadow) return null;
  const size = canvasFontSize(font);
  if (!size) return null;
  const dx = (shadow.offsetX * size.pixels) / 100,
    dy = (shadow.offsetY * size.pixels) / 100;
  const steps =
    shadow.kind === 'continuous'
      ? Math.max(1, Math.min(64, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)))))
      : 1;
  return { dx, dy, steps, color: `#${shadow.color.toString(16).padStart(6, '0')}` };
}

export function paintCharacterShadow(ctx, plan, text, x, y) {
  ctx.save();
  try {
    ctx.fillStyle = plan.color;
    for (let step = plan.steps; step > 0; step--) {
      const part = step / plan.steps;
      ctx.fillText(text, x + plan.dx * part, y + plan.dy * part);
    }
  } finally {
    ctx.restore();
  }
}
