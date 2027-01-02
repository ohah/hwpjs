import { chartFont } from './chart-look.mjs';
import { paintChartMarker } from './chart-marker-paint.mjs';
import { fillPageText } from './page-text-layer.mjs';

/** Side of a legend square and its drop below the middle of the text. */
const KEY_SQUARE = 0.62;
const KEY_DROP = 0.1;
const KEY_CENTER = 0.55;
const KEY_LINE = 0.98;
// The middle baseline of the default canvas font puts the ink slightly
// above the center of the printed Hangul labels.
const drop = (style) => (style.font === '함초롬돋움' ? style.size * 0.16 : 0);

function rule(ctx, shape) {
  if (shape.line === 'none') return false;
  ctx.strokeStyle = shape.line;
  ctx.lineWidth = shape.width;
  return true;
}
function segment(ctx, ...points) {
  ctx.beginPath();
  for (const [i, [x, y]] of points.entries()) ctx[i ? 'lineTo' : 'moveTo'](x, y);
  ctx.stroke();
}
function label(ctx, style, align, baseline) {
  ctx.font = chartFont(style);
  ctx.fillStyle = style.color;
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
}

/** Background and border of the whole chart. */
export function paintChartFrame(ctx, look, item, scrollTop) {
  const y = item.y - scrollTop;
  if (look.frame.fill !== 'none') {
    ctx.fillStyle = look.frame.fill;
    ctx.fillRect(item.x, y, item.width, item.height);
  }
  if (rule(ctx, look.frame)) {
    const half = look.frame.width / 2;
    ctx.strokeRect(item.x + half, y + half, item.width - 2 * half, item.height - 2 * half);
  }
}

/** Plot background and grid lines, which the data covers. */
export function paintChartPreviewGrid(ctx, layout, item, scrollTop) {
  const { plot, look, depth } = layout;
  const x = item.x + plot.x;
  const y = item.y + plot.y - scrollTop;
  const back = depth ?? { x: 0, y: 0 };
  if (look.plot.fill !== 'none') {
    ctx.fillStyle = look.plot.fill;
    ctx.fillRect(x + back.x, y + back.y, plot.width, plot.height);
  }
  if (rule(ctx, look.plot)) ctx.strokeRect(x + back.x, y + back.y, plot.width, plot.height);
  const across = layout.direction === 'bar';
  const upright = (fraction) => {
    const px = x + fraction * plot.width;
    const bottom = y + plot.height;
    segment(
      ctx,
      ...(depth ? [[px, bottom]] : []),
      [px + back.x, bottom + back.y],
      [px + back.x, y + back.y],
    );
  };
  const level = (fraction) => {
    const py = y + (1 - fraction) * plot.height;
    segment(
      ctx,
      ...(depth ? [[x, py]] : []),
      [x + back.x, py + back.y],
      [x + plot.width + back.x, py + back.y],
    );
  };
  if (layout.grid.value.length && rule(ctx, look.axes.value.grid))
    for (const { fraction } of layout.grid.value) (across ? upright : level)(fraction);
  if (layout.grid.category.length && rule(ctx, look.axes.category.grid))
    for (const { fraction } of layout.grid.category) (across ? level : upright)(fraction);
}

function paintAxisLabels(ctx, layout, x, y) {
  const { plot, styles, label_gap: gap, label_middle: middle } = layout;
  const across = layout.direction === 'bar';
  const onRight = layout.axis_positions?.value === 'r';
  const onTop = layout.axis_positions?.category === 't';
  const beside = (rows, style, right) => {
    label(ctx, style, right ? 'left' : 'right', 'middle');
    const at = right ? x + plot.width + gap : x - gap;
    const room = Math.max(1, right ? plot.width : plot.x - gap);
    for (const row of rows)
      if (row.text !== null)
        fillPageText(ctx, row.text, at, y + (1 - row.fraction) * plot.height + drop(style), room);
  };
  const below = (rows, style, room) => {
    label(ctx, style, 'center', 'middle');
    const at = onTop ? y - middle : y + plot.height + middle;
    for (const row of rows) {
      if (row.text === null) continue;
      const anchor = x + row.fraction * plot.width;
      if (!layout.diagonal_label_width) {
        fillPageText(ctx, row.text, anchor, at + drop(style), room);
        continue;
      }
      ctx.save();
      try {
        // Align the right edge of the tilted label with its tick.
        ctx.translate(anchor - (style.size / 2) * Math.SQRT1_2, at);
        ctx.rotate(-Math.PI / 4);
        ctx.textAlign = 'right';
        fillPageText(ctx, row.text, 0, 0, layout.diagonal_label_width);
      } finally {
        ctx.restore();
      }
    }
  };
  if (across) {
    beside(layout.categories, styles.category, onRight);
    below(layout.tick_labels, styles.value, plot.width);
  } else {
    beside(layout.tick_labels, styles.value, onRight);
    below(layout.categories, styles.category, layout.category_slot);
  }
  if (layout.right_ticks) beside(layout.right_tick_labels, styles.right, true);
}

function paintAxisLines(ctx, layout, x, y) {
  const { plot, look, depth } = layout;
  const across = layout.direction === 'bar';
  const right = x + plot.width;
  const bottom = y + plot.height;
  const hidden = layout.axes_hidden;
  const crossing = layout.category_axis_fraction;
  const zeroX = x + crossing * plot.width;
  const zeroY = bottom - crossing * plot.height;
  const valueX =
    layout.axis_positions?.value === 'r' ? right : x + layout.value_axis_fraction * plot.width;
  const categoryY = layout.axis_positions?.category === 't' ? y : zeroY;
  if (!hidden.value && rule(ctx, look.axes.value.line))
    segment(
      ctx,
      ...(across
        ? [
            [x, bottom],
            [right, bottom],
          ]
        : [
            [valueX, y],
            [valueX, bottom],
          ]),
    );
  if (layout.right_ticks && rule(ctx, (look.axes.right ?? look.axes.value).line))
    segment(ctx, [right, y], [right, bottom]);
  if (!hidden.category && rule(ctx, look.axes.category.line)) {
    const end = across ? [zeroX, y] : [right, categoryY];
    segment(
      ctx,
      across ? [zeroX, bottom] : [x, categoryY],
      end,
      ...(depth ? [[end[0] + depth.x, end[1] + depth.y]] : []),
    );
  }
  for (const tick of layout.major_tick_segments ?? []) {
    const shape =
      tick.axis === 'category'
        ? look.axes.category.line
        : ((tick.axis === 'rightValue' ? look.axes.right : null) ?? look.axes.value).line;
    if (rule(ctx, shape)) segment(ctx, [x + tick.x1, y + tick.y1], [x + tick.x2, y + tick.y2]);
  }
}

export function paintChartPreviewAxes(ctx, layout, item, scrollTop) {
  const x = item.x + layout.plot.x;
  const y = item.y + layout.plot.y - scrollTop;
  paintAxisLines(ctx, layout, x, y);
  paintAxisLabels(ctx, layout, x, y);
}

/** styleOf(row) gives the fill and the line of the entry's series or slice. */
export function paintChartPreviewLegend(ctx, legend, item, scrollTop, styleOf) {
  for (const row of legend) {
    const x = item.x + row.x;
    const y = item.y + row.y - scrollTop;
    const { size } = row.style;
    const style = styleOf(row);
    const center = x + row.keyWidth / 2 + KEY_CENTER;
    if (!row.key) {
      const side = size * KEY_SQUARE;
      ctx.beginPath();
      ctx.rect(center - side / 2, y + size * KEY_DROP - side / 2, side, side);
      if (style.fill !== 'none') {
        ctx.fillStyle = style.fill;
        ctx.fill();
      }
      if (style.outline !== 'none') {
        ctx.strokeStyle = style.outline;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    } else {
      if (row.key.stroke && style.line !== 'none') {
        ctx.strokeStyle = style.line;
        ctx.lineWidth = style.line_width;
        const half = (row.keyWidth * KEY_LINE) / 2;
        segment(ctx, [center - half, y], [center + half, y]);
      }
      ctx.strokeStyle = style.marker;
      ctx.fillStyle = style.marker;
      if (row.key.marker) paintChartMarker(ctx, row.key.marker, center, y);
    }
    label(ctx, row.style, 'left', 'middle');
    fillPageText(ctx, row.text, item.x + row.textX, y + drop(row.style), row.maxWidth);
  }
}

export function paintChartPreviewTitle(ctx, title, item, scrollTop) {
  label(ctx, title.style, 'center', 'middle');
  for (const [index, text] of title.lines.entries())
    fillPageText(
      ctx,
      text,
      item.x + title.x,
      item.y - scrollTop + title.y + index * title.lineHeight + drop(title.style),
      title.maxWidth,
    );
}
