import { curvedShapePaintPlan } from './curved-shape-paint-plan.mjs';
import { mapCurveCommands } from './curve-command-geometry.mjs';
export function curvePaintPlan(content, item) {
  return item.source?.hwp5Curve?.paintPlan ?? curvedShapePaintPlan(content, item, 'Curve');
}

export function paintCurve(ctx, item, scrollTop = 0) {
  const p = item?.paintPlan;
  if (
    item?.state !== 'placed' ||
    p?.state !== 'planned' ||
    !Number.isFinite(scrollTop) ||
    !['none', 'solid'].includes(p.fill?.state) ||
    (p.fill.state === 'solid' && !/^#[0-9a-f]{6}$/i.test(p.fill.color ?? '')) ||
    (p.strokeEnabled !== false &&
      (!Number.isFinite(p.lineWidth) ||
        p.lineWidth <= 0 ||
        !/^#[0-9a-f]{6}$/i.test(p.strokeColor ?? '') ||
        !Array.isArray(p.dash) ||
        !p.dash.every((value) => Number.isFinite(value) && value >= 0)))
  )
    return false;
  const commands = mapCurveCommands(item.commands, (point) => [point[0], point[1] - scrollTop]);
  if (!commands) return false;
  ctx.save();
  try {
    ctx.beginPath();
    traceCurvePath(ctx, commands);
    if (p.fill.state === 'solid') {
      ctx.fillStyle = p.fill.color;
      ctx.fill();
    }
    if (p.strokeEnabled !== false) {
      styleCurveStroke(ctx, p, p.lineWidth);
      ctx.stroke();
    }
  } finally {
    ctx.restore();
  }
  return true;
}

function traceCurvePath(path, commands) {
  for (const c of commands) {
    if (c.kind === 'closePath') path.closePath();
    else if (c.kind === 'bezierCurveTo')
      path.bezierCurveTo(c.cp1x, c.cp1y, c.cp2x, c.cp2y, c.x, c.y);
    else path[c.kind](c.x, c.y);
  }
}

function styleCurveStroke(ctx, plan, width) {
  ctx.strokeStyle = plan.strokeColor;
  ctx.lineWidth = width;
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'miter';
  ctx.miterLimit = 10;
  ctx.setLineDash(plan.dash);
  ctx.lineDashOffset = 0;
}

/** Only call with a successful foreground curve paint from the current frame. */
export function paintedCurveChild(ctx, item, Path = globalThis.Path2D) {
  const plan = item.paintPlan;
  const filled = plan.fill.state === 'solid',
    outlined = plan.strokeEnabled !== false;
  if ((!filled && !outlined) || typeof Path !== 'function') return null;
  let path;
  return {
    ...item,
    hit(x, y, tolerance) {
      if (![x, y, tolerance].every(Number.isFinite) || tolerance <= 0) return false;
      if (!path) {
        path = new Path();
        traceCurvePath(path, item.commands);
      }
      ctx.save();
      try {
        // Commands and input are both on the logical document axis.
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        if (filled && ctx.isPointInPath(path, x, y)) return true;
        if (!outlined) return false;
        styleCurveStroke(ctx, plan, plan.lineWidth + tolerance * 2);
        return ctx.isPointInStroke(path, x, y);
      } finally {
        ctx.restore();
      }
    },
  };
}
