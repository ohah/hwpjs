import { validateHwp5DrawingStyleSources } from '../../js/hwp5-drawing-style-sources.mjs';
import { hwp5HatchStyle } from '../../js/hwp5-hatch-style.mjs';
import { gradientStepStops, supportsCone, coneGradient } from './gradient-step-stops.mjs';
import { hwp5DrawingPaintTail } from './hwp5-drawing-paint-tail.mjs';
import { colorrefCss } from './colorref-css.mjs';
import { parallelShadow } from './drawing-shadow-policy.mjs';
import { hwp5StrokeDisplay } from './hwp5-stroke-display.mjs';
import { hwp5RectangleImage, rectangleImageGeometry } from './rectangle-image.mjs';
// A flat brush may accompany a gradient. Only the opaque, unhatched
// pair has the same precedence as the two HWPX children in selectedFillPlan.
function gradientWithBase(style, ellipse) {
  const { pattern, gradient, alpha } = style;
  return (
    style.fill_flags === 5 &&
    pattern?.kind === -1 &&
    colorrefCss(pattern.background) !== null &&
    (pattern.foreground === 0xffffffff || colorrefCss(pattern.foreground) !== null) &&
    alpha?.pattern === 0 &&
    ((ellipse && gradient?.kind === 2) ||
      (style.fileVersion === 0x05010001 &&
        style.tailLayout === 'alpha_shadow_metadata' &&
        style.borderLayout === 'observed13' &&
        [1, 2, 3, 4].includes(gradient?.kind))) &&
    gradient.blur >= 2 &&
    gradient.blur <= 100
  );
}

export function hwp5DrawingPaintPlan(style, { ellipse = false, rectangle } = {}) {
  const fail = (error) => ({ state: 'unavailable', error });
  try {
    validateHwp5DrawingStyleSources([style]);
  } catch (error) {
    return fail(error.message);
  }
  const tail = hwp5DrawingPaintTail(style);
  if (tail.state !== 'selected') return tail;
  const color = colorrefCss;
  const line = style.border.attributes.raw & 63;
  const cap = (style.border.attributes.raw >>> 6) & 15;
  const closedSolid = style.closedPolygon === true && line === 1;
  const stroke = hwp5StrokeDisplay(style.border, closedSolid);
  const headArrow = (style.border.attributes.raw >>> 10) & 63;
  const endArrow = (style.border.attributes.raw >>> 16) & 63;
  // A rectangle has no open endpoints. Preserve the stored settings, including those on
  // a grouped rectangle, without applying them to the border or accepting unknown enums.
  const inactiveArrows = style.closedRectangle === true && headArrow <= 8 && endArrow <= 8;
  const polygonArrow =
    (style.concaveEnd === 'last' && style.border.attributes.raw === 0xc1030041) ||
    (style.concaveEnd === 'first' && style.border.attributes.raw === 0xd0000c41);
  if (
    !stroke ||
    (line === 0 || closedSolid ? cap > 1 : cap !== 1) ||
    (!inactiveArrows &&
      !polygonArrow &&
      (headArrow !== 0 || (endArrow !== 0 && !(line === 0 && endArrow === 1)))) ||
    style.border.outline !== 0
  )
    return fail('UnsupportedHwp5DrawingStroke');
  let fill;
  if (style.fill_flags === 0 && style.additional_bytes === 0) fill = { state: 'none' };
  else if (style.fill_flags === 1 && style.additional_bytes === 0 && !style.alpha?.pattern) {
    const pattern = style.pattern,
      background = color(pattern.background),
      foreground = color(pattern.foreground);
    // A solid brush never uses its hatch color. The unused field can be COLORREF_NONE.
    if (!background || (!foreground && !(pattern.kind === -1 && pattern.foreground === 0xffffffff)))
      return fail('UnsupportedHwp5DrawingFillColor');
    if (pattern.kind === -1) fill = { state: 'solid', color: background };
    // A shape and a cell keep their fill in the same way.
    else if (hwp5HatchStyle(pattern.kind))
      fill = {
        state: 'pattern',
        background,
        color: foreground,
        kind: hwp5HatchStyle(pattern.kind),
        rasterParity: 'unverified',
      };
    else return fail('UnsupportedHwp5DrawingHatch');
  } else if (
    (style.fill_flags === 4 || gradientWithBase(style, ellipse)) &&
    style.additional_bytes === 1 &&
    style.alpha?.gradient === 0
  ) {
    const g = style.gradient;
    const center = [g?.center_x, g?.center_y];
    if (
      !g ||
      !(
        [1, 2, 4].includes(g.kind) ||
        (g.kind === 3 && supportsCone(g.angle, g.center_x, g.center_y))
      ) ||
      (g.kind !== 1 && !center.every((v) => Number.isInteger(v) && v >= 0 && v <= 100)) ||
      g.positions.length !== 0 ||
      g.blur_center === null
    )
      return fail('UnsupportedHwp5DrawingGradient');
    try {
      const stops = gradientStepStops(g.colors.map(color), g.blur, g.blur_center);
      fill = !stops.length
        ? { state: 'none' }
        : g.kind === 3
          ? coneGradient(stops, g.angle, g.center_x, g.center_y)
          : g.kind !== 1
            ? {
                state: g.kind === 4 ? 'square_gradient' : 'center_gradient',
                ...(g.kind === 4 && { angle: g.angle }),
                center: center.map((v) => v / 100),
                stops,
                rasterParity: 'unverified',
              }
            : { state: 'linear_gradient', angle: g.angle, stops, rasterParity: 'unverified' };
    } catch (error) {
      return fail(error.message);
    }
  } else if (!ellipse && style.fill_flags === 3 && rectangleImageGeometry(rectangle)) {
    fill = hwp5RectangleImage(style);
    if (!fill) return fail('UnsupportedHwp5DrawingFill');
  } else return fail('UnsupportedHwp5DrawingFill');
  // The writer retains the brush of a two-point open polygon along with
  // the brush of the enclosing rectangle. Only the stroke has an area.
  if (
    style.openSegment === true &&
    fill.state === 'conical_gradient' &&
    line === 1 &&
    stroke.width > 0
  )
    fill = { state: 'none' };
  const paint = {
    shadow_type: tail.shadowType,
    ...(tail.shadow && { shadow: tail.shadow, hollow: fill.state === 'none' }),
  };
  const shadow = fill.state === 'none' ? null : parallelShadow(paint);
  if (shadow) fill.shadow = shadow;
  return { state: 'planned', stroke, fill, paint, tailPolicy: tail.policy };
}
