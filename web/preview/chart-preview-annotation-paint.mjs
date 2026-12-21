/** Basic preview axes/labels. No source font, crossing, tick-unit or legend-layout fidelity claim. */
export function paintChartPreviewGrid(ctx, layout, item, scrollTop) {
  const plot = layout.plot,
    x = item.x + plot.x,
    y = item.y + plot.y - scrollTop;
  ctx.strokeStyle = '#dbe4eb';
  ctx.lineWidth = 1;
  for (const tick of layout.ticks) {
    ctx.beginPath();
    if (layout.direction === 'bar') {
      const px = x + tick.fraction * plot.width;
      ctx.moveTo(px, y);
      ctx.lineTo(px, y + plot.height);
    } else {
      const py = y + (1 - tick.fraction) * plot.height;
      ctx.moveTo(x, py);
      ctx.lineTo(x + plot.width, py);
    }
    ctx.stroke();
  }
}
export function paintChartPreviewAnnotations(ctx, layout, item, scrollTop, color) {
  const plot = layout.plot,
    x = item.x + plot.x,
    y = item.y + plot.y - scrollTop;
  const horizontal = layout.direction === 'bar';
  const valueOnRight = layout.axis_positions?.value === 'r';
  const categoryOnTop = layout.axis_positions?.category === 't';
  const verticalAxis = valueOnRight ? x + plot.width : x;
  const horizontalAxis = categoryOnTop ? y : y + plot.height;
  const axisY = horizontalAxis - (item.primitives.category_axis_fraction ?? 0) * plot.height;
  ctx.lineWidth = 1;
  ctx.font = '12px sans-serif';
  ctx.fillStyle = '#334155';
  for (const tick of layout.tick_labels ?? layout.ticks) {
    const px = x + tick.fraction * plot.width,
      py = y + (1 - tick.fraction) * plot.height;
    ctx.textAlign = horizontal ? 'center' : valueOnRight ? 'left' : 'right';
    ctx.textBaseline = horizontal ? 'top' : 'middle';
    ctx.fillText(
      tick.text,
      horizontal ? px : verticalAxis + (valueOnRight ? 6 : -6),
      horizontal ? y + plot.height + 5 : py,
      horizontal
        ? plot.width
        : Math.max(1, (valueOnRight ? item.width - plot.x - plot.width : plot.x) - 8),
    );
  }
  if (layout.right_ticks) {
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    for (const tick of layout.right_tick_labels ?? layout.right_ticks)
      ctx.fillText(
        tick.text,
        x + plot.width + 6,
        y + (1 - tick.fraction) * plot.height,
        Math.max(1, item.width - plot.x - plot.width - 8),
      );
  }
  for (const row of layout.categories)
    if (row.text !== null) {
      ctx.textAlign = horizontal ? 'right' : 'center';
      ctx.textBaseline = horizontal ? 'middle' : categoryOnTop ? 'bottom' : 'top';
      ctx.fillText(
        row.text,
        horizontal ? x - 6 : x + row.fraction * plot.width,
        horizontal
          ? y + (1 - row.fraction) * plot.height
          : horizontalAxis + (categoryOnTop ? -5 : 5),
        horizontal
          ? Math.max(1, plot.x - 8)
          : plot.width / Math.max(1, layout.category_count ?? item.primitives.categories.length),
      );
    }
  const hidden = layout.axes_hidden ?? { value: false, category: false };
  ctx.strokeStyle = '#64748b';
  if (!(horizontal ? hidden.category : hidden.value)) {
    ctx.beginPath();
    ctx.moveTo(verticalAxis, y);
    ctx.lineTo(verticalAxis, y + plot.height);
    ctx.stroke();
  }
  if (layout.right_ticks) {
    ctx.beginPath();
    ctx.moveTo(x + plot.width, y);
    ctx.lineTo(x + plot.width, y + plot.height);
    ctx.stroke();
  }
  if (!(horizontal ? hidden.value : hidden.category)) {
    ctx.beginPath();
    ctx.moveTo(x, axisY);
    ctx.lineTo(x + plot.width, axisY);
    ctx.stroke();
  }
  for (const segment of layout.major_tick_segments ?? []) {
    ctx.beginPath();
    ctx.moveTo(x + segment.x1, y + segment.y1);
    ctx.lineTo(x + segment.x2, y + segment.y2);
    ctx.stroke();
  }
  for (const entry of layout.legend) {
    ctx.fillStyle = color(entry.color_key ?? entry.series_node);
    ctx.beginPath();
    ctx.rect(item.x + entry.x, item.y - scrollTop + entry.y + 2, 8, 8);
    ctx.fill();
    ctx.fillStyle = '#334155';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(entry.text, item.x + entry.x + 12, item.y - scrollTop + entry.y, entry.maxWidth);
  }
}

export function paintChartPreviewTitle(ctx, title, item, scrollTop) {
  ctx.font = '12px sans-serif';
  ctx.fillStyle = '#334155';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (const [index, text] of title.lines.entries())
    ctx.fillText(
      text,
      item.x + title.x,
      item.y - scrollTop + title.y + index * title.lineHeight,
      title.maxWidth,
    );
}
