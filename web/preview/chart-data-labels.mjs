/** Texts beside the data points: the value, the share, the category or the series. */
import { chartFont } from './chart-look.mjs';
import { chartNumberText } from './chart-number-text.mjs';
import { placeOfPieGroups } from './chart-of-pie-paint.mjs';
import { fillPageText } from './page-text-layer.mjs';

const SEPARATOR = ', ';
const MARKER_ROOM = 7;
const BAR_ROOM = 4;
/** Distances from the center of a slice as shares of the radius. */
const SLICE_PLACES = { ctr: 0.5, inEnd: 0.8, outEnd: 1.12 };
const SLICE_DEFAULT = 0.7;

function labelText(labels, { value, share, category, series }) {
  const parts = [];
  if (labels.series && series) parts.push(series);
  if (labels.category && category) parts.push(category);
  if (labels.value && Number.isFinite(value)) parts.push(chartNumberText(value, labels.format));
  if (labels.percent && Number.isFinite(share)) parts.push(chartNumberText(share, '0%'));
  return parts.join(SEPARATOR);
}

/** The end of the bar is where its value is, also for a value below zero. */
function barPlace(place, box, { across, backwards, stacked }, size) {
  const wanted = place ?? (stacked ? 'ctr' : 'outEnd');
  // A stacked bar has no room beyond its end.
  const at = stacked && wanted === 'outEnd' ? 'ctr' : wanted;
  const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2, align: 'center' };
  if (at === 'ctr') return middle;
  const forwards = !backwards;
  const atEnd = at !== 'inBase';
  if (across) {
    const right = atEnd === forwards;
    const edge = right ? box.x + box.width : box.x;
    const outward = (at === 'outEnd') === right;
    return {
      x: edge + (outward ? BAR_ROOM : -BAR_ROOM),
      y: middle.y,
      align: outward ? 'left' : 'right',
    };
  }
  const top = atEnd === forwards;
  const edge = top ? box.y : box.y + box.height;
  const upward = (at === 'outEnd') === top;
  return { x: middle.x, y: edge + (upward ? -1 : 1) * size * 0.75, align: 'center' };
}

function pointPlace(place, x, y, size) {
  switch (place) {
    case 't':
      return { x, y: y - size, align: 'center' };
    case 'b':
      return { x, y: y + size, align: 'center' };
    case 'l':
      return { x: x - MARKER_ROOM, y, align: 'right' };
    case 'ctr':
      return { x, y, align: 'center' };
    default:
      return { x: x + MARKER_ROOM, y, align: 'left' };
  }
}

/** Positions are in the coordinates of the layout. */
export function chartDataLabels(primitives, layout) {
  const labelled = new Map(
    layout.look.series.filter((row) => row.labels).map((row) => [row.node, row.labels]),
  );
  if (!labelled.size) return [];
  const names = new Map((primitives.legend ?? []).map((row) => [row.series_node, row.text]));
  const categories = new Map((primitives.categories ?? []).map((row) => [row.index, row.text]));
  const result = [];
  const add = (node, facts, placeOf) => {
    const labels = labelled.get(node);
    if (!labels) return;
    const text = labelText(labels, { series: names.get(node), ...facts });
    if (text) result.push({ text, style: labels.style, ...placeOf(labels) });
  };
  const stacked = ['stacked', 'percentStacked'].includes(primitives.grouping);
  const across = primitives.direction === 'bar';
  const { data } = layout;
  for (const bar of [...(primitives.bars ?? []), ...(primitives.bar_3d?.base_bars ?? [])]) {
    const r = bar.rectangle;
    const box = {
      x: data.x + r.x * data.width,
      y: data.y + r.y * data.height,
      width: r.width * data.width,
      height: r.height * data.height,
    };
    const backwards = bar.value < 0 !== !!primitives.value_reversed;
    add(bar.series_node, { value: bar.value, category: categories.get(bar.index) }, (labels) =>
      barPlace(labels.place, box, { across, backwards, stacked }, labels.style.size),
    );
  }
  const own = layout.right_data ?? data;
  const visible = ({ x, y }) => x >= 0 && x <= 1 && y >= 0 && y <= 1;
  for (const line of primitives.lines ?? [])
    for (const point of line.paths.flat().filter(visible))
      add(
        line.series_node,
        { value: point.value, category: categories.get(point.index) },
        (labels) =>
          pointPlace(
            labels.place,
            own.x + point.x * own.width,
            own.y + point.y * own.height,
            labels.style.size,
          ),
      );
  for (const row of primitives.scatter?.rows ?? [])
    for (const point of row.points.filter(visible))
      add(row.series_node, { value: point.y_value }, (labels) =>
        pointPlace(
          labels.place,
          data.x + point.x * data.width,
          data.y + point.y * data.height,
          labels.style.size,
        ),
      );

  const { plot } = layout;
  const size = Math.min(plot.width, plot.height);
  const slices = (node, group, circleOf, { flat = 1, turn = 0 } = {}) => {
    for (const slice of group.slices) {
      const share = slice.end_fraction - slice.start_fraction;
      if (!(share > 0) || slice.kind === 'combined') continue;
      const middle = (slice.start_angle + slice.end_angle) / 2 + turn;
      const circle = circleOf(slice);
      const facts = {
        value: slice.value,
        share: slice.global_fraction ?? share,
        category: slice.category,
      };
      add(node, facts, (labels) => {
        const reach = circle.radius * (SLICE_PLACES[labels.place] ?? SLICE_DEFAULT);
        return {
          x: circle.x + Math.cos(middle) * reach,
          y: circle.y + Math.sin(middle) * reach * flat,
          align: 'center',
        };
      });
    }
  };
  const pie = primitives.pie ?? primitives.pie_3d?.pie;
  if (pie) {
    const { ratio: flat = 1, rotation: turn = 0 } = primitives.pie_3d ?? {};
    slices(
      pie.series_node,
      pie,
      (slice) => ({
        x: plot.x + plot.width / 2 + (slice.center_x - 0.5) * size,
        y: plot.y + plot.height / 2 + (slice.center_y - 0.5) * size * flat,
        radius: slice.radius * size,
      }),
      { flat, turn },
    );
  }
  if (primitives.of_pie) {
    const places = placeOfPieGroups(primitives.of_pie, plot, plot.x, plot.y);
    for (const group of primitives.of_pie.groups)
      slices(primitives.of_pie.membership.series_node, group, () => places[group.kind]);
  }
  return result;
}

export function paintChartDataLabels(ctx, labels, item, scrollTop) {
  ctx.textBaseline = 'middle';
  for (const { text, x, y, align, style } of labels) {
    ctx.font = chartFont(style);
    ctx.fillStyle = style.color;
    ctx.textAlign = align;
    fillPageText(ctx, text, item.x + x, item.y - scrollTop + y);
  }
}
