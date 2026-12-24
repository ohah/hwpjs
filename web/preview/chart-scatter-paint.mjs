import { clipChartSegment } from './chart-segment-clip.mjs';
import { paintChartMarker } from './chart-marker-paint.mjs';
import { validChartCurvePaths } from './chart-curve-paths.mjs';
/** Straight or smooth XY paths and their markers. style(node) gives the color
 * and the width of a series. */
export function paintChartScatter(ctx, scatter, plot, x, y, style) {
  const pixels = (segment) => [
    segment.start.x * plot.width + x,
    segment.start.y * plot.height + y,
    segment.control1.x * plot.width + x,
    segment.control1.y * plot.height + y,
    segment.control2.x * plot.width + x,
    segment.control2.y * plot.height + y,
    segment.end.x * plot.width + x,
    segment.end.y * plot.height + y,
  ];
  for (const row of scatter.rows) {
    if (['smooth', 'smoothMarker'].includes(scatter.style) && row.curves === undefined)
      return false;
    if (row.curves !== null && row.curves !== undefined) {
      if (!validChartCurvePaths(row.curves)) return false;
      for (const path of row.curves)
        for (const segment of path) if (!pixels(segment).every(Number.isFinite)) return false;
    }
  }
  ctx.save();
  try {
    ctx.lineJoin = 'round';
    for (const row of scatter.rows) {
      const { line: color, line_width: width, marker: markerColor } = style(row.series_node);
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      if (color !== 'none' && scatter.style !== 'marker' && scatter.style !== 'none') {
        ctx.beginPath();
        if (row.curves)
          for (const path of row.curves) {
            for (const [index, segment] of path.entries()) {
              const values = pixels(segment);
              if (index === 0) ctx.moveTo(values[0], values[1]);
              ctx.bezierCurveTo(...values.slice(2));
            }
          }
        else
          for (let i = 1; i < row.points.length; i++) {
            if (row.points[i].break_before) continue;
            const segment = clipChartSegment(row.points[i - 1], row.points[i]);
            if (!segment) continue;
            const [a, b] = segment;
            ctx.moveTo(x + a.x * plot.width, y + a.y * plot.height);
            ctx.lineTo(x + b.x * plot.width, y + b.y * plot.height);
          }
        ctx.stroke();
      }
      ctx.strokeStyle = markerColor;
      ctx.fillStyle = markerColor;
      const marker = row.marker ?? {
        symbol: ['none', 'line', 'smooth'].includes(scatter.style) ? 'none' : 'circle',
        radius: 3,
      };
      for (const point of row.points) {
        if (point.x < 0 || point.x > 1 || point.y < 0 || point.y > 1) continue;
        paintChartMarker(ctx, marker, x + point.x * plot.width, y + point.y * plot.height);
      }
    }
    return true;
  } finally {
    ctx.restore();
  }
}
