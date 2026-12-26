import { validChartCircularGroup, paintChartCircularGroup } from './chart-pie-paint.mjs';

/** Share of the plot width that both groups and the gap take up. */
const FILL = 0.96;
const BAR_WIDTH = 0.5;
const CONNECTOR = '#000000';

/** The gap is a percentage of the radius of the first pie, and half of that before a bar. */
export function placeOfPieGroups(value, plot, x, y) {
  const ratio = value.second_pie_size / 100;
  const shares = 1 + ratio + value.gap_width / 200;
  const size = Math.min(plot.height, (plot.width * FILL) / shares);
  const middle = y + plot.height / 2;
  const second = (size * ratio) / 2;
  if (value.plot_type === 'bar') {
    const barSize = Math.min(
      plot.height,
      (plot.width * FILL) / (1 + ratio * BAR_WIDTH + value.gap_width / 200),
    );
    const bar = barSize * ratio * BAR_WIDTH,
      gap = (barSize * value.gap_width) / 400,
      start = x + (plot.width - barSize - gap - bar) / 2;
    return {
      primary: { x: start + barSize / 2, y: middle, radius: barSize / 2 },
      secondary: {
        x: start + barSize + gap + bar / 2,
        y: middle,
        radius: (barSize * ratio) / 2,
      },
    };
  }
  const left = x + (plot.width - size * shares) / 2;
  return {
    primary: { x: left + size / 2, y: middle, radius: size / 2 },
    secondary: { x: left + size * shares - second, y: middle, radius: second },
  };
}

/** Lines from the edges of the combined slice that touch the second group. */
function paintConnectors(ctx, value, { primary, secondary }) {
  const combined = value.groups[0].slices.at(-1);
  if (combined?.kind !== 'combined' || combined.end_angle <= combined.start_angle) return;
  ctx.strokeStyle = CONNECTOR;
  ctx.lineWidth = 1;
  for (const [angle, side] of [
    [combined.start_angle, -1],
    [combined.end_angle, 1],
  ]) {
    const from = {
      x: primary.x + Math.cos(angle) * primary.radius,
      y: primary.y + Math.sin(angle) * primary.radius,
    };
    let to = {
      x: secondary.x - secondary.radius * BAR_WIDTH,
      y: secondary.y + side * secondary.radius,
    };
    if (value.plot_type === 'pie') {
      const distance = Math.hypot(secondary.x - from.x, secondary.y - from.y);
      if (distance <= secondary.radius) continue;
      const turn =
        Math.atan2(secondary.y - from.y, secondary.x - from.x) +
        side * Math.asin(secondary.radius / distance);
      const length = Math.sqrt(distance ** 2 - secondary.radius ** 2);
      to = { x: from.x + Math.cos(turn) * length, y: from.y + Math.sin(turn) * length };
    }
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
  }
}

export function validChartOfPie(value) {
  return (
    value &&
    ['pie', 'bar'].includes(value.plot_type) &&
    Number.isFinite(value.second_pie_size) &&
    value.second_pie_size > 0 &&
    Number.isFinite(value.gap_width) &&
    value.gap_width >= 0 &&
    Array.isArray(value.groups) &&
    value.groups.length === (value.plot_type === 'pie' ? 2 : 1) &&
    value.groups.every((group) => validChartCircularGroup(group, group.origin_angle)) &&
    Array.isArray(value.bars) &&
    (value.plot_type !== 'pie' || value.bars.length === 0) &&
    value.bars.every(
      ({ rectangle: r, color_index: color }) =>
        r &&
        Number.isInteger(color) &&
        color >= 0 &&
        [r.x, r.y, r.width, r.height].every(Number.isFinite) &&
        r.x >= 0 &&
        r.y >= 0 &&
        r.width >= 0 &&
        r.height >= 0 &&
        r.x + r.width <= 1 &&
        r.y + r.height <= 1,
    )
  );
}

export function paintChartOfPie(ctx, value, plot, x, y, color) {
  if (
    !validChartOfPie(value) ||
    ![x, y, plot?.width, plot?.height].every(Number.isFinite) ||
    plot.width <= 0 ||
    plot.height <= 0
  )
    return false;
  const places = placeOfPieGroups(value, plot, x, y);
  ctx.save();
  try {
    paintConnectors(ctx, value, places);
    for (const group of value.groups)
      if (
        !paintChartCircularGroup(
          ctx,
          group,
          group.origin_angle,
          plot,
          x,
          y,
          color,
          places[group.kind],
        )
      )
        return false;
    const { x: center, y: middle, radius } = places.secondary;
    let top = middle - radius;
    const total = value.bars.reduce((sum, bar) => sum + bar.rectangle.height, 0);
    for (const bar of value.bars) {
      const height = total > 0 ? (bar.rectangle.height / total) * 2 * radius : 0;
      const fill = color(bar.color_index, bar.index);
      if (fill !== 'none') {
        ctx.fillStyle = fill;
        ctx.fillRect(center - radius * BAR_WIDTH, top, 2 * radius * BAR_WIDTH, height);
      }
      top += height;
    }
    return true;
  } finally {
    ctx.restore();
  }
}
