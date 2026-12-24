/** How a chart looks apart from its data. The defaults are the ones Hangul
 * draws with, measured on the page pictures it stores in HWPX files. */
import { quoteCssFontFamily } from './character-font-display.mjs';

export const chartColors = Object.freeze([
  '#6182D6',
  '#FF843A',
  '#B2B2B2',
  '#FFD700',
  '#289B6E',
  '#9D5CBB',
]);
/** Axes, grid lines and the frame around the chart. */
export const chartRuleColor = '#868686';
export const chartTextColor = '#000000';

const PIXELS_PER_POINT = 96 / 72;
const EMU_PER_PIXEL = 9525;
const LABEL_POINTS = 10;
const TITLE_POINTS = 14;
const CIRCULAR = new Set(['pieChart', 'pie3DChart', 'ofPieChart']);
/** Axes of these charts keep the ticks of their own projection. */
const OWN_TICKS = new Set(['surfaceChart', 'surface3DChart', 'radarChart']);

export const isCircularChart = (kind) => CIRCULAR.has(kind);

const lineWidth = (emu, fallback) =>
  Number.isFinite(emu) && emu > 0 ? Math.max(0.5, emu / EMU_PER_PIXEL) : fallback;

function textLook(row, points, base) {
  return {
    size: (row?.size ? row.size / 100 : points) * PIXELS_PER_POINT,
    font: row?.font ?? base?.font ?? null,
    color: (row?.color === 'none' ? null : row?.color) ?? base?.color ?? chartTextColor,
    bold: row?.bold ?? false,
  };
}

const shapeLook = (row, fill, line) => ({
  fill: row?.fill ?? fill,
  line: row?.line ?? line,
  width: lineWidth(row?.line_width, 1),
});

function axisRoles(display, primitives) {
  const area = display.plots[0].area_node;
  const axes = (display.axes ?? []).filter((axis) => axis.area_node === area);
  const values = axes.filter((axis) => axis.kind === 'valAx');
  if (['scatterChart', 'bubbleChart'].includes(display.plots[0].kind)) {
    const category = values.find((axis) => ['b', 't'].includes(axis.position?.value)) ?? values[0];
    return { category, value: values.find((axis) => axis !== category) };
  }
  const right = primitives.right_value_axis
    ? values.find((axis) => axis.position?.value === 'r')
    : undefined;
  return {
    category: axes.find((axis) => axis.kind === 'catAx' || axis.kind === 'dateAx'),
    value: values.find((axis) => axis !== right),
    right,
  };
}

function axisLook(display, axis, gridlines, base, sourceFormat = null) {
  const row = display.appearance?.axes.find((item) => item.node === axis?.node);
  const bound = (field) => field?.value?.kind === 'finite';
  return {
    nice: !OWN_TICKS.has(display.plots[0].kind) && axis?.scaling?.log_base == null,
    fixed_minimum: bound(axis?.scaling?.minimum),
    fixed_maximum: bound(axis?.scaling?.maximum),
    unit: row?.major_unit ?? null,
    format: row?.number_format ?? sourceFormat ?? null,
    gridlines: row ? row.gridlines : gridlines,
    grid: shapeLook(row?.grid, 'none', chartRuleColor),
    line: shapeLook(row?.shape, 'none', chartRuleColor),
    text: textLook(row?.text, base.size / PIXELS_PER_POINT, base),
    tick_mark: axis?.major_tick_mark ?? null,
    position: axis?.position?.value ?? null,
  };
}

/** Hangul lists the legend beside the plot in the order the eye meets the
 * bars: from the top down for stacks, and for bars that lie on their side. */
function legendReversed({ direction, grouping }) {
  const stacked = grouping === 'stacked' || grouping === 'percentStacked';
  return direction === 'col' ? stacked : direction === 'bar' && !stacked;
}

export function chartLook(display, primitives) {
  const { appearance } = display;
  const label = textLook(appearance?.text, LABEL_POINTS);
  const formats = new Map((appearance?.series ?? []).map((row) => [row.node, row.number_format]));
  const formatOf = (plot) => formats.get(plot?.series_nodes[0]);
  const roles = axisRoles(display, primitives);
  const side = appearance ? appearance.legend : 'r';
  const look = {
    label,
    title: textLook(appearance?.title_text, TITLE_POINTS, label),
    legend: side && {
      side,
      // Lines beside the columns keep the order of the file.
      reversed:
        !primitives.lines && (!!primitives.bars || !!primitives.bar_3d)
          ? legendReversed(primitives)
          : false,
      text: textLook(appearance?.legend_text, label.size / PIXELS_PER_POINT, label),
    },
    frame: shapeLook(appearance?.frame, '#FFFFFF', chartRuleColor),
    plot: shapeLook(appearance?.plot, 'none', 'none'),
    axes: {
      category: axisLook(display, roles.category, false, label),
      value: axisLook(display, roles.value, true, label, formatOf(display.plots[0])),
      ...(roles.right
        ? { right: axisLook(display, roles.right, false, label, formatOf(display.plots.at(-1))) }
        : {}),
    },
    series: [],
    points: (appearance?.points ?? [])
      .filter((row) => row.shape.fill)
      .map((row) => ({ series_node: row.series_node, index: row.index, fill: row.shape.fill })),
  };
  const settings = new Map((display.series_settings ?? []).map((row) => [row.series_node, row]));
  const shapes = new Map((appearance?.series ?? []).map((row) => [row.node, row]));
  let position = 0;
  for (const plot of display.plots)
    for (const node of plot.series_nodes) {
      const index = settings.get(node)?.index?.value;
      const color = chartColors[(Number.isInteger(index) ? index : position) % chartColors.length];
      const { shape, labels } = shapes.get(node) ?? {};
      look.series.push({
        node,
        fill: shape?.fill ?? color,
        outline: shape?.line ?? 'none',
        outline_width: lineWidth(shape?.line_width, 1),
        line: shape?.line ?? color,
        line_width: lineWidth(shape?.line_width, 3),
        marker: color,
        ...(labels && [labels.value, labels.percent, labels.category, labels.series].some(Boolean)
          ? {
              labels: {
                value: labels.value,
                percent: labels.percent,
                category: labels.category,
                series: labels.series,
                place: labels.place,
                format: labels.number_format ?? formats.get(node) ?? null,
                style: textLook(labels.text, label.size / PIXELS_PER_POINT, label),
              },
            }
          : {}),
      });
      position++;
    }
  return look;
}

/** Tests and older engines hand over primitives without a look. */
export function defaultChartLook(primitives) {
  const nodes = [...new Set((primitives.legend ?? []).map((row) => row.series_node))];
  return chartLook(
    { plots: [{ kind: null, area_node: null, series_nodes: nodes }], axes: [] },
    primitives,
  );
}

export const chartFont = ({ size, font, bold }) =>
  `${bold ? 'bold ' : ''}${size}px ${font ? `${quoteCssFontFamily(font)}, ` : ''}sans-serif`;

/** A darker face of the same color, for the sides of a solid. */
export function shadeChartColor(color, share) {
  const value = Number.parseInt(color.slice(1), 16);
  return `#${[16, 8, 0]
    .map((shift) =>
      Math.round(((value >> shift) & 255) * share)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}
