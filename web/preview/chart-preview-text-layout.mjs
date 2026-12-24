import { chartAxisLayout } from './chart-axis-layout.mjs';
import { chartFrameLayout } from './chart-frame-layout.mjs';
import { chartPieArea, chartPieLegend } from './chart-pie-text-layout.mjs';
import { defaultChartLook } from './chart-look.mjs';

/** Text keeps its size while it fits. A small chart first shrinks it, then
 * gives up the legend and the labels, so that the data itself is drawn. */
const ATTEMPTS = [
  ...[1, 0.85, 0.7, 0.6, 0.5].map((scale) => ({ scale, legend: true, labels: true })),
  { scale: 0.5, legend: false, labels: true },
  { scale: 0.5, legend: false, labels: false },
];

/** Families drawn on flat axes. The others bring axes of their own, or none. */
const FLAT_FAMILIES = new Set(['areaChart', 'bubbleChart']);

function layoutAt(item, look, { scale, legend: withLegend, labels }, measure, options) {
  const p = item.primitives;
  const pie = p.pie || p.pie_3d || p.of_pie;
  const own = p.family_geometry && !FLAT_FAMILIES.has(p.family_geometry.kind);
  const plain = !pie && (own || !Array.isArray(p.categories));
  const rows = pie ? chartPieLegend(p) : (p.legend ?? []);
  const frame = chartFrameLayout(item, look, scale, measure, withLegend ? rows : [], options);
  if (frame.state !== 'ready') return frame;
  const { area, title, legend } = frame;
  const shared = {
    legend,
    ...(title ? { title } : {}),
    look,
  };
  const summary = {
    categoryOmitted: 0,
    legendOmitted: withLegend
      ? frame.omitted
      : look.legend
        ? rows.filter((row) => row.text !== null).length
        : 0,
    shortened: frame.shortened,
    ...(title ? { titlePainted: 1, titleShortened: title.shortened ? 1 : 0 } : {}),
  };
  if (pie || plain) {
    const round = pie || p.family_geometry?.kind === 'doughnutChart';
    const plot = round
      ? chartPieArea(area, scale, look)
      : {
          x: area.left,
          y: area.top,
          width: area.right - area.left,
          height: area.bottom - area.top,
        };
    if (!(plot.width >= 24) || !(plot.height >= 24))
      return { state: 'unavailable', reason: 'ChartPreviewTextSpaceUnavailable' };
    return {
      state: 'ready',
      plot,
      data: plot,
      ticks: [],
      categories: [],
      ...shared,
      ...(pie ? { axes_hidden: { value: true, category: true }, direction: 'pie' } : {}),
      summary,
    };
  }
  const axes = chartAxisLayout({ item, look, scale, measure, area, labels });
  if (axes.state !== 'ready') return axes;
  const {
    shortened,
    category_omitted: categoryOmitted,
    tick_labels_omitted: tickLabelsOmitted,
    ...body
  } = axes;
  return {
    ...body,
    ...shared,
    summary: {
      ...summary,
      categoryOmitted,
      shortened: summary.shortened + shortened,
      ...(tickLabelsOmitted ? { tickLabelsOmitted } : {}),
    },
  };
}

/** measure(text, style) returns the width of text in one of the look's text styles. */
export function chartPreviewTextLayout(item, measure, { requireTitleFit = false } = {}) {
  const look = item.primitives.look ?? defaultChartLook(item.primitives);
  let refused;
  for (const attempt of ATTEMPTS) {
    const layout = layoutAt(item, look, attempt, measure, { requireTitleFit });
    if (layout.state === 'ready') return layout;
    refused ??= layout;
  }
  return refused;
}
