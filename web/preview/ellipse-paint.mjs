import { curvedShapePaintPlan } from './curved-shape-paint-plan.mjs';
import { ellipsePrincipalAxes } from './ellipse-principal-axes.mjs';
import { paintSquareGradient } from './square-gradient.mjs';
import { drawingFillStyle } from './drawing-fill-paint.mjs';
import { hwpUnitPixels } from './hwp-units.mjs';

export function ellipsePaintPlan(content, item) {
  if (content.format === 'hwp5' && item.source?.hwp5) return item.source.hwp5.paintPlan;
  return curvedShapePaintPlan(content, item, 'Ellipse');
}

export function ellipsePaintGeometry(item) {
  const u = item?.u,
    v = item?.v,
    center = item?.center;
  if (![u, v, center].every((a) => Array.isArray(a) && a.length === 2 && a.every(Number.isFinite)))
    return null;
  const rx = Math.hypot(...u),
    ry = Math.hypot(...v),
    dot = u[0] * v[0] + u[1] * v[1];
  if (![rx, ry, dot, rx * ry].every(Number.isFinite) || rx <= 0 || ry <= 0) return null;
  if (Math.abs(dot) > 4 * Number.EPSILON * rx * ry) {
    const axes = ellipsePrincipalAxes(u, v);
    return axes ? { center, ...axes } : null;
  }
  return { center, rx, ry, rotation: Math.atan2(u[1], u[0]) };
}
export function paintEllipse(ctx, item, scrollTop = 0) {
  const p = item?.paintPlan,
    geometry = ellipsePaintGeometry(item);
  if (
    p?.state !== 'planned' ||
    !geometry ||
    !Number.isFinite(scrollTop) ||
    (p.strokeEnabled !== false && (!Number.isFinite(p.lineWidth) || p.lineWidth <= 0))
  )
    return false;
  const { center, rx, ry, rotation } = geometry;
  ctx.save();
  try {
    if (p.fill.shadow) {
      const { color, x, y } = p.fill.shadow;
      const [dx, dy] = [hwpUnitPixels(x), hwpUnitPixels(y) - scrollTop];
      ctx.beginPath();
      ctx.ellipse(center[0] + dx, center[1] + dy, rx, ry, rotation, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    }
    const trace = () => {
      ctx.beginPath();
      ctx.ellipse(center[0], center[1] - scrollTop, rx, ry, rotation, 0, Math.PI * 2);
    };
    trace();
    if (p.fill.state !== 'none') {
      const box = { ...item.bounds, y: (item.bounds?.y ?? 0) - scrollTop };
      if (p.fill.state === 'square_gradient') {
        if (
          ![box.x, box.y, box.width, box.height].every(Number.isFinite) ||
          box.width <= 0 ||
          box.height <= 0
        )
          return false;
        ctx.save();
        try {
          ctx.clip();
          paintSquareGradient(ctx, p.fill, box);
        } finally {
          ctx.restore();
        }
        // The current path is not part of Canvas save/restore.
        if (p.strokeEnabled !== false) trace();
      } else {
        const style = drawingFillStyle(ctx, p.fill, box);
        if (!style) return false;
        ctx.fillStyle = style;
        ctx.fill();
      }
    }
    if (p.strokeEnabled !== false) {
      ctx.strokeStyle = p.strokeColor;
      ctx.lineWidth = p.lineWidth;
      ctx.lineCap = 'butt';
      ctx.lineJoin = 'miter';
      ctx.setLineDash(p.dash);
      ctx.lineDashOffset = 0;
      ctx.stroke();
    }
  } finally {
    ctx.restore();
  }
  return true;
}
