import { paintChartMarker } from './chart-marker-paint.mjs';
import { validChartMarker } from './chart-marker-policy.mjs';
import {
  validRadarAxes,
  paintRadarGrid,
  paintRadarSpokes,
  paintRadarLabels,
} from './chart-radar-axes-paint.mjs';
import { surfaceContourStrokesPerCell } from './chart-surface-contours.mjs';
import { chartFamilyCellBudget, finitePoint } from './chart-family-geometry.mjs';
const kinds = new Set([
  'areaChart',
  'area3DChart',
  'line3DChart',
  'doughnutChart',
  'radarChart',
  'bubbleChart',
  'surfaceChart',
  'surface3DChart',
]);
const colorIndex = (i) => i === undefined || (Number.isInteger(i) && i >= 0 && i <= 16384);
const unitPoint = (p) => finitePoint(p) && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1;
function validFamilyPolygons(g) {
  let radarVerticesRemaining = chartFamilyCellBudget;
  return g.polygons.every((polygon) => {
    const points = polygon.points;
    if (!colorIndex(polygon.color_index) || !Array.isArray(points) || points.length < 3)
      return false;
    if (g.kind === 'radarChart') {
      radarVerticesRemaining -= points.length;
      if (radarVerticesRemaining < 0) return false;
    } else if (points.length > 12) return false;
    return points.every(unitPoint);
  });
}

export function validChartFamily(g) {
  return (
    !!g &&
    kinds.has(g.kind) &&
    (g.radial_axes === undefined || (g.kind === 'radarChart' && validRadarAxes(g.radial_axes))) &&
    (g.disclosure === undefined ||
      (typeof g.disclosure === 'string' && g.disclosure.length <= 120)) &&
    ['polygons', 'strokes', 'circles', 'sectors'].every(
      (k) =>
        Array.isArray(g[k]) &&
        g[k].length <=
          (k === 'strokes' && g.kind === 'surfaceChart'
            ? surfaceContourStrokesPerCell * chartFamilyCellBudget
            : 65536),
    ) &&
    validFamilyPolygons(g) &&
    g.strokes.every(
      (s) =>
        colorIndex(s.color_index) &&
        Array.isArray(s.points) &&
        s.points.length === 2 &&
        s.points.every(unitPoint),
    ) &&
    (g.markers === undefined ||
      (Array.isArray(g.markers) &&
        g.markers.length <= 65536 &&
        g.markers.every((row) => unitPoint(row) && validChartMarker(row.marker)))) &&
    g.circles.every(
      (c) =>
        finitePoint(c) &&
        Number.isFinite(c.radius) &&
        c.radius >= 0 &&
        c.radius <= 0.27 &&
        typeof c.sphere === 'boolean',
    ) &&
    g.sectors.every(
      (s) =>
        colorIndex(s.color_index) &&
        s.color_index !== undefined &&
        unitPoint(s) &&
        [s.inner_radius, s.outer_radius, s.start_angle, s.end_angle].every(Number.isFinite) &&
        s.inner_radius > 0 &&
        s.inner_radius < s.outer_radius &&
        s.outer_radius <= 0.5 &&
        s.end_angle >= s.start_angle &&
        s.end_angle - s.start_angle <= 2 * Math.PI + 1e-12,
    )
  );
}
/** Plot clipping and isotropic circles/rings; sphere highlights are a preview approximation. */
export function paintChartFamily(ctx, g, plot, x, y, { fill, slice, style, label }) {
  if (
    !validChartFamily(g) ||
    ![plot.width, plot.height, x, y].every(Number.isFinite) ||
    plot.width <= 0 ||
    plot.height <= 0
  )
    return false;
  const radar = g.kind === 'radarChart';
  const axes = g.radial_axes;
  const minimumDimension = Math.min(plot.width, plot.height);
  // The names around a radar chart stand outside its last ring.
  const names = axes?.category_visible && axes.directions.some(({ text }) => text);
  // Reserve one line and a gap above the outer value tick. Keep the
  // category baseline inside the available space on compact charts.
  const nameOffset = axes?.ticks.some(({ fraction }) => fraction === 1) ? 1.3 : 0.8;
  const room = names ? Math.min((nameOffset + 0.6) * label.size, minimumDimension * 0.2) : 0;
  const scale = radar ? (minimumDimension - 2 * room) / (2 * axes.radius) : minimumDimension;
  const width = radar ? scale : plot.width;
  const height = radar ? scale : plot.height;
  const left = x + (plot.width - width) / 2;
  const top = y + (plot.height - height) / 2;
  const px = (p) => left + p.x * width;
  const py = (p) => top + p.y * height;
  const radial = axes && {
    cx: left + width / 2,
    cy: top + height / 2,
    radius: axes.radius * scale,
    nameOffset: Math.max(0, room - 0.6 * label.size),
  };
  ctx.save();
  try {
    ctx.beginPath();
    ctx.rect(x, y, plot.width, plot.height);
    ctx.clip();
    if (radial) paintRadarGrid(ctx, axes, radial);
    for (const polygon of g.polygons) {
      ctx.fillStyle =
        polygon.color_index === undefined ? fill(polygon.series_node) : slice(polygon.color_index);
      ctx.beginPath();
      polygon.points.forEach((p, i) => (i ? ctx.lineTo(px(p), py(p)) : ctx.moveTo(px(p), py(p))));
      ctx.closePath();
      ctx.fill();
    }
    for (const stroke of g.strokes) {
      const own = stroke.color_index === undefined ? style(stroke.series_node) : null;
      ctx.strokeStyle = own?.line ?? slice(stroke.color_index);
      ctx.lineWidth = own?.line_width ?? 1.5;
      ctx.beginPath();
      ctx.moveTo(px(stroke.points[0]), py(stroke.points[0]));
      ctx.lineTo(px(stroke.points[1]), py(stroke.points[1]));
      ctx.stroke();
    }
    if (radial) paintRadarSpokes(ctx, axes, radial);
    for (const row of g.markers ?? []) {
      const { marker } = style(row.series_node);
      ctx.fillStyle = marker;
      ctx.strokeStyle = marker;
      paintChartMarker(ctx, row.marker, px(row), py(row));
    }
    for (const c of g.circles) {
      if (c.x < -0.27 || c.x > 1.27 || c.y < -0.27 || c.y > 1.27) continue;
      const r = c.radius * scale,
        cx = px(c),
        cy = py(c);
      if (
        cx + r < x ||
        cx - r > x + plot.width ||
        cy + r < y ||
        cy - r > y + plot.height ||
        r === 0
      )
        continue;
      ctx.fillStyle = fill(c.series_node);
      ctx.strokeStyle = ctx.fillStyle;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, 2 * Math.PI);
      if (c.size < 0) ctx.stroke();
      else ctx.fill();
      if (c.sphere && c.size >= 0) {
        ctx.fillStyle = '#ffffff';
        ctx.globalAlpha = 0.35;
        ctx.beginPath();
        ctx.arc(cx - r * 0.3, cy - r * 0.3, r * 0.22, 0, 2 * Math.PI);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
    for (const s of g.sectors) {
      ctx.fillStyle = slice(s.color_index, s.series_node, s.index);
      ctx.beginPath();
      ctx.arc(px(s), py(s), s.outer_radius * scale, s.start_angle, s.end_angle);
      ctx.arc(px(s), py(s), s.inner_radius * scale, s.end_angle, s.start_angle, true);
      ctx.closePath();
      ctx.fill();
    }
    if (radial) paintRadarLabels(ctx, axes, radial, { ...plot, x, y }, label);
    if (g.disclosure) {
      ctx.fillStyle = '#334155';
      ctx.font = '11px sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(g.disclosure, x + 4, y + 4, Math.max(1, plot.width - 8));
    }
    return true;
  } finally {
    ctx.restore();
  }
}
