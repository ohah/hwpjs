import { drawingAxisGeometry } from './drawing-axis-geometry.mjs';
import { hwpUnitPixels } from './hwp-units.mjs';
import { drawingPathPoints, traceDrawingPath } from './drawing-path-points.mjs';
import { strokeDashPattern } from './stroke-dash-pattern.mjs';

function roundedTextboxOutline(source) {
  return (
    source.rectangle_ratio === 50 &&
    source.text != null &&
    source.group_context === null &&
    source.caption == null &&
    source.geometry?.treat_as_character === false &&
    source.flow?.text_wrap === 3 &&
    source.stroke.style === 1 &&
    source.paint?.fill_node === null &&
    drawingAxisGeometry(source)
  );
}

function traceRoundedRectangle(ctx, points) {
  const [[left, top], , [right, bottom]] = points;
  const radius = Math.min(right - left, bottom - top) / 2;
  ctx.beginPath();
  ctx.moveTo(left + radius, top);
  ctx.arcTo(right, top, right, bottom, radius);
  ctx.arcTo(right, bottom, left, bottom, radius);
  ctx.arcTo(left, bottom, left, top, radius);
  ctx.arcTo(left, top, right, top, radius);
  ctx.closePath();
}

// 꼭짓점에는 renderingInfo가 이미 적용되어 있습니다. 배율을 다시 적용하지 않습니다.
export function drawingOutlinePoints(source, origin, scrollTop = 0) {
  const { color, width, style } = source?.stroke ?? {};
  if (
    !strokeDashPattern(style) ||
    !Number.isInteger(color) ||
    color < 0 ||
    color > 0xffffff ||
    !Number.isInteger(width) ||
    width < (source.hwpxPolygon === true ? 0 : 1) ||
    width > 0xffffffff
  )
    return null;
  if (
    source.rectangle_ratio_invalid ||
    (source.rectangle_ratio != null &&
      source.rectangle_ratio !== 0 &&
      !roundedTextboxOutline(source))
  )
    return null;
  if (source.rendering_polygon !== undefined && typeof source.polygon_closed !== 'boolean')
    return null;
  return drawingPathPoints(source, origin, scrollTop);
}

export function paintDrawingOutline(ctx, source, origin, scrollTop = 0) {
  const points = drawingOutlinePoints(source, origin, scrollTop);
  if (!points) return false;
  ctx.save();
  try {
    ctx.strokeStyle = `#${source.stroke.color.toString(16).padStart(6, '0')}`;
    ctx.lineWidth = source.stroke.width === 0 ? 0.5 : hwpUnitPixels(source.stroke.width);
    ctx.lineJoin = 'miter';
    ctx.lineCap = source.hwpxPolygon === true ? source.polygon_line_cap : 'butt';
    ctx.lineDashOffset = 0;
    ctx.setLineDash(strokeDashPattern(source.stroke.style));
    if (source.rectangle_ratio === 50) traceRoundedRectangle(ctx, points);
    else
      traceDrawingPath(
        ctx,
        points,
        source.rendering_polygon === undefined || source.polygon_closed,
      );
    ctx.stroke();
  } finally {
    ctx.restore();
  }
  return true;
}
