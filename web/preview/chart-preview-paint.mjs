import { paintPlaceholderBox } from './placeholder-box-paint.mjs';
import { chartCellScale } from './chart-cell-scale.mjs';
import { validChartFamily, paintChartFamily } from './chart-family-paint.mjs';
import { chartMajorTickSegments } from './chart-major-ticks.mjs';
import { chartPreviewTextLayout } from './chart-preview-text-layout.mjs';
import {
  paintChartFrame,
  paintChartPreviewAxes,
  paintChartPreviewGrid,
  paintChartPreviewLegend,
  paintChartPreviewTitle,
} from './chart-preview-annotation-paint.mjs';
import { chartColors, chartFont } from './chart-look.mjs';
import { chartDataLabels, paintChartDataLabels } from './chart-data-labels.mjs';
import { paintChartLines } from './chart-line-paint.mjs';
import { paintChartScatter } from './chart-scatter-paint.mjs';
import { validChartMarker } from './chart-marker-policy.mjs';
import { validChartPie, paintChartPie } from './chart-pie-paint.mjs';
import { validChartOfPie, paintChartOfPie } from './chart-of-pie-paint.mjs';
import { validChartStock, paintChartStock } from './chart-stock-paint.mjs';
import { validChartCurvePaths } from './chart-curve-paths.mjs';
import { validChartBar3D, paintChartBar3D } from './chart-bar-3d-scene.mjs';
import { validChartPie3D, paintChartPie3D } from './chart-pie-3d-paint.mjs';
import { validEmptyCircularPreview } from './chart-empty-circular.mjs';
/** Every named entry is there, whole and unsqueezed. */
function legendFits(ctx, rows, legend) {
  const named = rows.filter((row) => row.text != null);
  if (named.length !== legend.length) return false;
  return named.every((row) => {
    const entry = legend.find(
      (item) => item.series_node === row.series_node && item.color_key === row.color_key,
    );
    if (!entry || entry.text !== row.text) return false;
    ctx.font = chartFont(entry.style);
    return ctx.measureText(entry.text).width <= entry.maxWidth;
  });
}
function clipToCell(ctx, clip, scrollTop) {
  if (!clip) return;
  ctx.beginPath();
  ctx.rect(clip.x, clip.y - scrollTop, clip.width, clip.height);
  ctx.clip();
}
/** Draws the frame, the axes, the data, the legend and the title of a chart. */
export function paintChartPreview(
  ctx,
  item,
  scrollTop,
  report = () => {},
  { requireTitleFit = false, requireLegendFit = false } = {},
) {
  if (
    !item ||
    ![item.x, item.y, item.width, item.height, scrollTop].every(Number.isFinite) ||
    item.width <= 0 ||
    item.height <= 0
  )
    return false;
  if (item.placeholder === true && item.primitives?.state === 'unavailable') {
    paintPlaceholderBox(ctx, item, scrollTop, '차트 미리보기 없음', () =>
      clipToCell(ctx, item.clip, scrollTop),
    );
    return true;
  }
  if (item.primitives?.state !== 'ready') return false;
  const bars = item.primitives.bars ?? [],
    lines = item.primitives.lines ?? [];
  const empty = item.primitives.empty_circular;
  if (
    empty !== undefined &&
    (!validEmptyCircularPreview(empty) ||
      bars.length ||
      lines.length ||
      [
        'pie',
        'pie_3d',
        'of_pie',
        'scatter',
        'stock',
        'bar_3d',
        'family_geometry',
        'categories',
      ].some((key) => item.primitives[key] !== undefined))
  )
    return false;
  if (!Array.isArray(bars) || !Array.isArray(lines)) return false;
  if (
    !bars.every(
      ({ rectangle: r }) =>
        r && [r.x, r.y, r.width, r.height].every(Number.isFinite) && r.width >= 0 && r.height >= 0,
    )
  )
    return false;
  if (
    !lines.every(
      (line) =>
        Array.isArray(line.paths) &&
        line.paths.every(
          (path) =>
            Array.isArray(path) &&
            path.every(
              (point) => [point.x, point.y].every(Number.isFinite) && point.x >= 0 && point.x <= 1,
            ),
        ),
    )
  )
    return false;
  if (lines.some((line) => line.marker && !validChartMarker(line.marker))) return false;
  const scatter = item.primitives.scatter;
  if (
    scatter &&
    (!['none', 'line', 'lineMarker', 'marker', 'smooth', 'smoothMarker'].includes(scatter.style) ||
      !Array.isArray(scatter.rows) ||
      !scatter.rows.every(
        (row) =>
          Array.isArray(row.points) &&
          row.points.every((point) => [point.x, point.y].every(Number.isFinite)),
      ))
  )
    return false;
  if (scatter?.rows.some((row) => row.marker && !validChartMarker(row.marker))) return false;
  if (
    scatter?.rows.some(
      (row) =>
        (row.curves !== null && row.curves !== undefined && !validChartCurvePaths(row.curves)) ||
        (['smooth', 'smoothMarker'].includes(scatter.style) && row.curves === undefined),
    )
  )
    return false;
  const pie = item.primitives.pie;
  if (pie && !validChartPie(pie)) return false;
  const pie3d = item.primitives.pie_3d;
  if (pie3d && !validChartPie3D(pie3d)) return false;
  const ofPie = item.primitives.of_pie;
  if (ofPie && !validChartOfPie(ofPie)) return false;
  const stock = item.primitives.stock;
  if (stock && !validChartStock(stock)) return false;
  const bar3d = item.primitives.bar_3d;
  if (bar3d && !validChartBar3D(bar3d)) return false;
  const family = item.primitives.family_geometry;
  if (family !== undefined && !validChartFamily(family)) return false;
  ctx.save();
  try {
    clipToCell(ctx, item.clip, scrollTop);
    // Size the axes, legend and data together in a narrow cell. The outer
    // frame and its hit target stay in document pixels. Limit downscaling
    // to 2x so that a label stays readable at the default zoom.
    if (item.inCell) {
      const scale = chartCellScale(item.width, item.height);
      if (scale < 1) {
        ctx.translate(item.x, item.y - scrollTop);
        ctx.scale(scale, scale);
        item = { ...item, x: 0, y: 0, width: item.width / scale, height: item.height / scale };
        scrollTop = 0;
      }
    }
    const presentation = chartPreviewTextLayout(
      item,
      (text, style) => {
        ctx.font = chartFont(style);
        return ctx.measureText(text).width;
      },
      { requireTitleFit },
    );
    if (presentation.state !== 'ready') return false;
    if (requireLegendFit && !legendFits(ctx, item.primitives.legend ?? [], presentation.legend))
      return false;
    const { look, plot, data } = presentation;
    if (presentation.direction && presentation.direction !== 'pie') {
      const tickPlan = chartMajorTickSegments(
        presentation,
        {
          ...item.primitives,
          major_tick_marks: item.primitives.major_tick_marks ?? {
            value: look.axes.value.tick_mark,
            category: look.axes.category.tick_mark,
          },
          major_tick_positions: item.primitives.major_tick_positions ?? {
            value: look.axes.value.position,
            category: look.axes.category.position,
          },
        },
        presentation.tick_length,
      );
      if (tickPlan.state !== 'ready') return false;
      presentation.major_tick_segments = tickPlan.segments;
    }
    // The frame already insets its stroke. Clipping that edge a second time
    // drops fractional pixels on an OffscreenCanvas. Keep the cell clip and
    // still confine oversized strokes whose inset would invert the rectangle.
    const fitsFrame = look.frame.width <= Math.min(item.width, item.height);
    if (fitsFrame) paintChartFrame(ctx, look, item, scrollTop);
    ctx.beginPath();
    ctx.rect(item.x, item.y - scrollTop, item.width, item.height);
    ctx.clip();
    if (!fitsFrame) paintChartFrame(ctx, look, item, scrollTop);

    const styles = new Map(look.series.map((row) => [row.node, row]));
    const unnamed = {
      fill: chartColors[0],
      line: chartColors[0],
      line_width: 3,
      outline: 'none',
      marker: chartColors[0],
    };
    const style = (node) => styles.get(node) ?? unnamed;
    const fill = (node) => style(node).fill;
    const slices = new Map(look.points.map((row) => [`${row.series_node}:${row.index}`, row.fill]));
    const own = (node, index) => slices.get(`${node}:${index}`);
    const slice = (position, node, index) =>
      own(node, index) ?? chartColors[position % chartColors.length];
    const circular = pie ?? pie3d?.pie ?? ofPie?.membership;
    const point = (position, index) => slice(position, circular?.series_node, index);
    // Data drawn between the ends of its own axis, which can lie inside the plot.
    const left = item.x + data.x;
    const top = item.y - scrollTop + data.y;

    if (presentation.grid) paintChartPreviewGrid(ctx, presentation, item, scrollTop);
    const drawing = { fill, slice, style, label: look.label };
    if (family && !paintChartFamily(ctx, family, data, left, top, drawing)) return false;
    for (const bar of bars) {
      const r = bar.rectangle;
      const { fill: common, outline, outline_width: width } = style(bar.series_node);
      const color = own(bar.series_node, bar.index) ?? common;
      const box = [
        left + r.x * data.width,
        top + r.y * data.height,
        r.width * data.width,
        r.height * data.height,
      ];
      if (color !== 'none') {
        ctx.fillStyle = color;
        ctx.fillRect(...box);
      }
      if (outline !== 'none' && r.width > 0 && r.height > 0) {
        ctx.strokeStyle = outline;
        ctx.lineWidth = width;
        ctx.strokeRect(...box);
      }
    }
    if (bar3d && !paintChartBar3D(ctx, bar3d, presentation, item.x, item.y - scrollTop, fill))
      return false;
    if (lines.length) {
      const area = presentation.right_data ?? data;
      paintChartLines(ctx, lines, area, item.x + area.x, item.y - scrollTop + area.y, style);
    }
    if (
      stock &&
      !paintChartStock(ctx, stock, data, left, top, {
        x: item.x + plot.x,
        y: item.y - scrollTop + plot.y,
        width: plot.width,
        height: plot.height,
      })
    )
      return false;
    if (scatter && !paintChartScatter(ctx, scatter, data, left, top, style)) return false;
    if (pie && !paintChartPie(ctx, pie, plot, left, top, point)) return false;
    if (pie3d && !paintChartPie3D(ctx, pie3d, plot, left, top, point)) return false;
    if (ofPie && !paintChartOfPie(ctx, ofPie, plot, left, top, point)) return false;
    paintChartDataLabels(ctx, chartDataLabels(item.primitives, presentation), item, scrollTop);
    // A title belongs to the chart, including a chart without axes or a legend.
    if (presentation.title) paintChartPreviewTitle(ctx, presentation.title, item, scrollTop);
    if (presentation.grid) paintChartPreviewAxes(ctx, presentation, item, scrollTop);
    paintChartPreviewLegend(ctx, presentation.legend, item, scrollTop, (row) =>
      row.color_key === undefined
        ? style(row.series_node)
        : { ...unnamed, fill: slice(row.color_key, row.series_node, row.point_index) },
    );
    if (presentation.summary) report(presentation.summary);
    return true;
  } finally {
    ctx.restore();
  }
}
