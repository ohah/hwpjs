import { chartFamilyCellBudget } from './chart-family-geometry.mjs';
import { chartFont, chartRuleColor } from './chart-look.mjs';
import { fillPageText } from './page-text-layer.mjs';

const MAX_TICKS = 12;

export function validRadarAxes(axes) {
  return (
    !!axes &&
    typeof axes.category_visible === 'boolean' &&
    typeof axes.tick_marks_visible === 'boolean' &&
    Number.isFinite(axes.radius) &&
    axes.radius > 0 &&
    axes.radius <= 0.5 &&
    Array.isArray(axes.directions) &&
    axes.directions.length > 0 &&
    axes.directions.length <= chartFamilyCellBudget &&
    axes.directions.every(
      (direction) =>
        direction &&
        Number.isFinite(direction.x) &&
        Number.isFinite(direction.y) &&
        Math.abs(Math.hypot(direction.x, direction.y) - 1) < 1e-9 &&
        (direction.text === null ||
          (typeof direction.text === 'string' &&
            direction.text.length <= 258 &&
            direction.text.isWellFormed())),
    ) &&
    Array.isArray(axes.ticks) &&
    axes.ticks.length <= MAX_TICKS &&
    axes.ticks.every(
      (tick) =>
        tick &&
        Number.isFinite(tick.fraction) &&
        tick.fraction >= 0 &&
        tick.fraction <= 1 &&
        typeof tick.text === 'string' &&
        tick.text.length <= 32,
    )
  );
}

export function paintRadarGrid(ctx, axes, { cx, cy, radius }) {
  ctx.lineWidth = 1;
  ctx.strokeStyle = chartRuleColor;
  // Rings use the same fractions and vectors as the plotted values.
  for (const { fraction } of axes.ticks) {
    if (fraction === 0) continue;
    const r = radius * fraction;
    ctx.beginPath();
    if (axes.directions.length < 3) ctx.arc(cx, cy, r, 0, 2 * Math.PI);
    else {
      for (const [i, { x, y }] of axes.directions.entries()) {
        if (i === 0) ctx.moveTo(cx + x * r, cy + y * r);
        else ctx.lineTo(cx + x * r, cy + y * r);
      }
      ctx.closePath();
    }
    ctx.stroke();
  }
  if (axes.category_visible || axes.ticks.length) {
    ctx.strokeStyle = chartRuleColor;
    ctx.beginPath();
    const spokes = axes.category_visible ? axes.directions : axes.directions.slice(0, 1);
    for (const { x, y } of spokes) {
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + x * radius, cy + y * radius);
    }
    ctx.stroke();
  }
}

export function paintRadarLabels(ctx, axes, { cx, cy, radius, nameOffset }, plot, label) {
  ctx.font = chartFont(label);
  ctx.fillStyle = label.color;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'right';
  ctx.strokeStyle = chartRuleColor;
  ctx.lineWidth = 1;
  let lastTickY = -Infinity;
  for (const { fraction, text } of [...axes.ticks].sort((a, b) => b.fraction - a.fraction)) {
    const y = cy - radius * fraction;
    if (axes.tick_marks_visible) {
      ctx.beginPath();
      ctx.moveTo(cx - 3, y);
      ctx.lineTo(cx + 3, y);
      ctx.stroke();
    }
    if (y - lastTickY < label.size) continue;
    fillPageText(ctx, text, cx - 5, y, Math.max(1, cx - 5 - plot.x));
    lastTickY = y;
  }
  if (!axes.category_visible) return;
  // Bound label density independently of how many valid spokes are present.
  const maximumLabels = Math.max(1, Math.min(200, Math.floor((2 * Math.PI * radius) / 18)));
  const step = Math.ceil(axes.directions.length / maximumLabels);
  for (let i = 0; i < axes.directions.length; i += step) {
    const { x, y, text } = axes.directions[i];
    if (!text) continue;
    const px = cx + x * (radius + label.size * 0.45);
    const py = cy + y * (radius + nameOffset);
    const left = px - plot.x,
      right = plot.x + plot.width - px;
    ctx.textAlign = x < -0.1 ? 'right' : x > 0.1 ? 'left' : 'center';
    const available =
      ctx.textAlign === 'right'
        ? left
        : ctx.textAlign === 'left'
          ? right
          : 2 * Math.min(left, right);
    if (available > 0) fillPageText(ctx, text, px, py, Math.min(available, plot.width * 0.35));
  }
}
