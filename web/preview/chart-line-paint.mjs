import { clipChartLineSegment } from './chart-line-clip.mjs';
import { paintChartMarker } from './chart-marker-paint.mjs';
/** Straight strokes cut at the ends of the axis, then the markers on top.
 * style(node) gives the colors and the width of a series. */
export function paintChartLines(ctx, lines, plot, x, y, style) {
  ctx.save();
  try {
    ctx.lineJoin = 'round';
    for (const line of lines) {
      const { line: color, line_width: width, marker } = style(line.series_node);
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      for (const path of color === 'none' ? [] : line.paths) {
        if (path.length < 2) continue;
        ctx.beginPath();
        for (let i = 1; i < path.length; i++) {
          const segment = clipChartLineSegment(path[i - 1], path[i]);
          if (!segment) continue;
          const [start, end] = segment;
          ctx.moveTo(x + start.x * plot.width, y + start.y * plot.height);
          ctx.lineTo(x + end.x * plot.width, y + end.y * plot.height);
        }
        ctx.stroke();
      }
      ctx.strokeStyle = marker;
      ctx.fillStyle = marker;
      if (line.marker)
        for (const path of line.paths)
          for (const point of path) {
            if (point.x < 0 || point.x > 1 || point.y < 0 || point.y > 1) continue;
            paintChartMarker(ctx, line.marker, x + point.x * plot.width, y + point.y * plot.height);
          }
    }
  } finally {
    ctx.restore();
  }
}
