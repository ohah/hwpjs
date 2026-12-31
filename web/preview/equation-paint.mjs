import { configureEquationText, equationFont } from './equation-font-measure.mjs';
import { fillPageText, pageTextLayer } from './page-text-layer.mjs';

// The two cubic arcs from delimiter_geometry.zig share a vertical tangent
// and have horizontal ends. Integral signs, angle brackets and braces do not.
function recordParenthesis(layer, { points, thickness }, x, baseline) {
  const [top, a, b, center, c, d, bottom] = points;
  if (
    top.x !== bottom.x ||
    top.y !== a.y ||
    bottom.y !== d.y ||
    a.x !== d.x ||
    b.x !== center.x ||
    c.x !== center.x ||
    !(top.y < b.y && b.y < center.y && center.y < c.y && c.y < bottom.y) ||
    !((top.x < a.x && a.x < center.x) || (top.x > a.x && a.x > center.x))
  )
    return;
  layer.line();
  layer.letter(
    top.x > center.x ? '(' : ')',
    x + Math.min(top.x, center.x) - thickness / 2,
    baseline + top.y - thickness / 2,
    Math.abs(top.x - center.x) + thickness,
    bottom.y - top.y + thickness,
  );
  layer.line();
}

/** Paint only a complete native layout. Coordinates are logical CSS pixels. */
export function paintEquation(ctx, plan, layout, family, x, baseline, containsInk) {
  if (layout?.hidden) return;
  const finite = (value) => Number.isFinite(value) && Math.abs(value) <= 1_000_000;
  const dimension = (value) => finite(value) && value >= 0;
  const invalid = () => {
    throw new Error('InvalidEquationPaintPlan');
  };
  if (
    !plan?.ready ||
    !Array.isArray(plan.blockers) ||
    plan.blockers.length ||
    !Array.isArray(plan.requests) ||
    !Array.isArray(layout?.glyphs) ||
    !Array.isArray(layout?.rules) ||
    !finite(x) ||
    !finite(baseline)
  )
    invalid();
  if (
    !dimension(layout.box?.width) ||
    !dimension(layout.box?.ascent) ||
    !dimension(layout.box?.descent) ||
    !dimension(layout.box.ascent + layout.box.descent) ||
    layout.glyphs.length !== plan.requests.length ||
    layout.glyphs.length > 65536 ||
    layout.rules.length > 65536
  )
    invalid();
  const seen = new Set();
  const glyphs = layout.glyphs.map((glyph) => {
    if (
      !Number.isInteger(glyph?.request) ||
      glyph.request < 0 ||
      glyph.request >= plan.requests.length ||
      seen.has(glyph.request) ||
      !dimension(glyph.x) ||
      glyph.x > layout.box.width ||
      !finite(glyph.baseline) ||
      !finite(x + glyph.x) ||
      !finite(baseline + glyph.baseline)
    )
      invalid();
    seen.add(glyph.request);
    const request = plan.requests[glyph.request];
    if (typeof request?.text !== 'string' || !request.text.isWellFormed()) invalid();
    if (glyph.width !== undefined && (!dimension(glyph.width) || !dimension(glyph.space)))
      invalid();
    // A keyboard hyphen in an equation is a minus sign.
    const text = request.text === '-' ? '−' : request.text;
    return { ...glyph, text, font: equationFont(request, family) };
  });
  for (const rule of layout.rules) {
    if (
      !dimension(rule?.x) ||
      !finite(rule?.y) ||
      !dimension(rule?.width) ||
      !dimension(rule?.thickness) ||
      rule.x + rule.width > layout.box.width ||
      !finite(x + rule.x) ||
      !finite(baseline + rule.y - rule.thickness / 2)
    )
      invalid();
  }
  const paths = layout.paths ?? [];
  const curves = layout.curves ?? [];
  const rectangles = layout.rectangles ?? [];
  if (!Array.isArray(rectangles) || rectangles.length > 65536) invalid();
  for (const rect of rectangles) {
    if (
      !dimension(rect?.x) ||
      !finite(rect?.y) ||
      !dimension(rect?.width) ||
      !dimension(rect?.height) ||
      rect.x + rect.width > layout.box.width ||
      rect.y < -layout.box.ascent ||
      rect.y + rect.height > layout.box.descent ||
      !finite(x + rect.x) ||
      !finite(baseline + rect.y)
    )
      invalid();
  }
  if (!Array.isArray(paths) || !Array.isArray(curves) || paths.length + curves.length > 65536)
    invalid();
  const prepareStroke = (value, count, build) => {
    if (
      !dimension(value?.thickness) ||
      value.thickness <= 0 ||
      !Array.isArray(value.points) ||
      value.points.length !== count
    )
      invalid();
    const half = value.thickness / 2;
    for (const point of value.points) {
      if (
        !dimension(point?.x) ||
        point.x - half < 0 ||
        point.x + half > layout.box.width ||
        !finite(point?.y) ||
        point.y - half < -layout.box.ascent ||
        point.y + half > layout.box.descent ||
        (containsInk &&
          !containsInk(
            x + point.x - half,
            baseline + point.y - half,
            x + point.x + half,
            baseline + point.y + half,
          )) ||
        !finite(x + point.x) ||
        !finite(baseline + point.y)
      )
        invalid();
    }
    // Path2D keeps the caller's current Canvas path intact (save does not).
    const path = new Path2D();
    build(path, value.points);
    return { path, thickness: value.thickness };
  };
  const strokes = paths.map((value) =>
    prepareStroke(value, 5, (path, points) =>
      points.forEach((point, index) =>
        path[index ? 'lineTo' : 'moveTo'](x + point.x, baseline + point.y),
      ),
    ),
  );
  for (const value of curves)
    strokes.push(
      prepareStroke(value, 7, (path, points) => {
        path.moveTo(x + points[0].x, baseline + points[0].y);
        for (const start of [1, 4])
          path.bezierCurveTo(
            x + points[start].x,
            baseline + points[start].y,
            x + points[start + 1].x,
            baseline + points[start + 1].y,
            x + points[start + 2].x,
            baseline + points[start + 2].y,
          );
      }),
    );
  // Another font stands in for that of the document. Its letters take the room that they would have.
  const place = (glyph) => {
    if (glyph.width === undefined) return { left: x + glyph.x, scale: 1 };
    const natural = ctx.measureText(glyph.text).width,
      room = Math.max(0, glyph.width - 2 * glyph.space);
    const scale = natural > 0 ? Math.max(0.8, Math.min(1.2, room / natural)) : 1;
    return { left: x + glyph.x + glyph.space + (room - natural * scale) / 2, scale };
  };
  ctx.save();
  try {
    configureEquationText(ctx);
    if (containsInk) {
      for (const glyph of glyphs) {
        ctx.font = glyph.font;
        const metrics = ctx.measureText(glyph.text);
        const at = place(glyph);
        const left = at.left - metrics.actualBoundingBoxLeft * at.scale;
        const right = at.left + metrics.actualBoundingBoxRight * at.scale;
        const top = baseline + glyph.baseline - metrics.actualBoundingBoxAscent;
        const bottom = baseline + glyph.baseline + metrics.actualBoundingBoxDescent;
        if (right <= left || bottom <= top || !containsInk(left, top, right, bottom)) invalid();
      }
      for (const rule of layout.rules) {
        const left = x + rule.x;
        const top = baseline + rule.y - rule.thickness / 2;
        if (!containsInk(left, top, left + rule.width, top + rule.thickness)) invalid();
      }
      for (const rectangle of rectangles) {
        const left = x + rectangle.x;
        const top = baseline + rectangle.y;
        if (!containsInk(left, top, left + rectangle.width, top + rectangle.height)) invalid();
      }
    }
    for (const glyph of glyphs) {
      ctx.font = glyph.font;
      const { left, scale } = place(glyph);
      // Keep a keyboard minus searchable as typed, with the width of the ink.
      const copy = plan.requests[glyph.request].text;
      if (scale === 1)
        fillPageText(ctx, glyph.text, left, baseline + glyph.baseline, undefined, copy);
      else {
        ctx.save();
        ctx.translate(left, baseline + glyph.baseline);
        ctx.scale(scale, 1);
        fillPageText(ctx, glyph.text, 0, 0, undefined, copy);
        ctx.restore();
      }
    }
    for (const rule of layout.rules)
      ctx.fillRect(x + rule.x, baseline + rule.y - rule.thickness / 2, rule.width, rule.thickness);
    for (const rect of rectangles)
      ctx.fillRect(x + rect.x, baseline + rect.y, rect.width, rect.height);
    if (strokes.length) {
      ctx.strokeStyle = ctx.fillStyle;
      ctx.lineCap = 'butt';
      ctx.lineJoin = 'round';
      ctx.setLineDash([]);
      ctx.lineDashOffset = 0;
      for (const stroke of strokes) {
        ctx.lineWidth = stroke.thickness;
        ctx.stroke(stroke.path);
      }
      const layer = pageTextLayer(ctx);
      if (layer && plan.matrix_delimiters)
        for (const curve of curves) recordParenthesis(layer, curve, x, baseline);
    }
  } finally {
    ctx.restore();
  }
}
