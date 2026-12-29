import { chartCartesianData } from './chart-cartesian-data.mjs';
import { chartBlankPolicy, chartLineBlankSeries } from './chart-blank-policy.mjs';
import { chartPreviewTicks } from './chart-preview-ticks.mjs';
import { shortChartLabel } from './chart-preview-legend-layout.mjs';
import { createChartValueScale } from './chart-value-scale.mjs';
import { niceChartAxis } from './chart-nice-scale.mjs';
import { chartNumberText } from './chart-number-text.mjs';
import { chartMarkerPolicy, chartMarkerSettings } from './chart-marker-policy.mjs';
import { chartFamilySettings } from './chart-family-settings.mjs';
import {
  unavailable,
  familyWarnings,
  familyGeometry,
  familyBudget,
  addFamilyStroke,
  addFamilyPolygon,
} from './chart-family-geometry.mjs';
/** The most rings a radar chart gets between its ends. */
const RINGS = 7;

export function chartRadarPrimitives(display, node) {
  if (display.plots.find((p) => p.node === node)?.kind !== 'radarChart')
    return unavailable('UnsupportedRadarPlotKind');
  const style = chartFamilySettings(display, node, {
    radar_style: (v) => ['standard', 'marker', 'filled'].includes(v),
  });
  if (style.state !== 'ready') return style;
  const data = chartCartesianData(display, node);
  if (data.state !== 'ready') return data;
  if (!familyBudget(data)) return unavailable('ChartFamilyCellBudgetExceeded');
  if (data.series.some((s) => ['x', 'y', 'bubble_size'].some((r) => s.roles[r].length)))
    return unavailable('UnsupportedRadarRoles');
  const blanks = chartBlankPolicy(display);
  if (blanks.state !== 'selected') return blanks;
  if (blanks.value === 'span') return unavailable('UnsupportedRadarSpanBlanks');
  const fill = chartLineBlankSeries(data.series, data.indices, blanks.value);
  if (fill.state !== 'ready') return fill;
  const values = fill.series.flatMap((s) =>
    s.points
      .filter((p) => p.value)
      .map((p) => (p.value.number?.kind === 'finite' ? p.value.number.value : NaN)),
  );
  const { scaling } = data.valueAxis;
  let scale = createChartValueScale(values, scaling);
  if (scale.state !== 'ready') return scale;
  let nice =
    scaling?.log_base == null &&
    niceChartAxis({
      minimum: scale.minimum,
      maximum: scale.maximum,
      fixedMinimum: scaling?.minimum != null,
      fixedMaximum: scaling?.maximum != null,
      length: RINGS,
      spacing: 1,
    });
  // For a positive automatic scale leave at least a quarter of a major
  // interval above the peak. A peak of 14 uses 0, 5, 10, 15, 20.
  if (
    nice &&
    scale.minimum === 0 &&
    scaling?.maximum == null &&
    nice.maximum - scale.maximum < nice.unit / 4 &&
    nice.ticks.length <= RINGS
  ) {
    const upper = nice.maximum + nice.unit;
    if (Number.isFinite(upper))
      nice =
        niceChartAxis({
          minimum: nice.minimum,
          maximum: upper,
          fixedMinimum: true,
          fixedMaximum: true,
          unit: nice.unit,
          length: RINGS,
          spacing: 1,
        }) ?? nice;
  }
  if (nice) {
    const at = (value) => ({ value: { kind: 'finite', value } });
    scale = createChartValueScale([], {
      ...scaling,
      minimum: at(nice.minimum),
      maximum: at(nice.maximum),
    });
    if (scale.state !== 'ready') return scale;
  }
  const directions = data.categories.map(({ text }, i) => {
    const angle =
      ((data.categoryReversed ? -1 : 1) * i * 2 * Math.PI) / data.indices.length - Math.PI / 2;
    return {
      x: Math.cos(angle),
      y: Math.sin(angle),
      text: text === null ? null : shortChartLabel(text),
    };
  });
  const rings = nice
    ? nice.ticks.map((tick) => ({
        fraction: scale.project(tick.value),
        text: chartNumberText(tick.value),
      }))
    : chartPreviewTicks(scale.ticks());
  const ticks = data.axesHidden.value ? [] : rings;
  if (!ticks) return unavailable('InvalidChartPreviewTicks');
  const g = familyGeometry('radarChart'),
    rows = [];
  g.radial_axes = {
    directions,
    ticks,
    category_visible: !data.axesHidden.category,
    gridlines:
      display.appearance?.axes.find((row) => row.node === data.valueAxis.node)?.gridlines ?? true,
    tick_marks_visible: data.valueAxis.major_tick_mark?.value !== 'none',
    radius: 0.42,
  };
  g.markers = [];
  const settings = chartMarkerSettings(display);
  for (const [position, series] of fill.series.entries()) {
    // A single point has nothing but its marker to show.
    const marker = chartMarkerPolicy(
      settings.get(series.node),
      style.radar_style === 'marker' || data.indices.length === 1,
      { position },
    );
    if (marker.state !== 'ready') return marker;
    const byIndex = new Map(series.points.map((p) => [p.index, p]));
    const points = data.indices.map((index, i) => {
      const p = byIndex.get(index);
      if (!p?.value) return null;
      const r = scale.project(p.value.number?.value);
      if (!Number.isFinite(r)) return { x: NaN, y: NaN };
      const direction = directions[i];
      const radius = g.radial_axes.radius * Math.max(0, Math.min(1, r));
      return {
        index,
        ordinal: p.value.ordinal,
        value: p.value.number.value,
        x: 0.5 + radius * direction.x,
        y: 0.5 + radius * direction.y,
      };
    });
    if (points.some((p) => p && ![p.x, p.y].every(Number.isFinite)))
      return unavailable('InvalidChartCoordinate');
    rows.push({ series_node: series.node, points });
    for (let i = 0; i < points.length; i++) {
      const a = points[i],
        b = points[(i + 1) % points.length];
      const hasDistinctEdge = points.length > 2 || (points.length === 2 && i === 0);
      if (hasDistinctEdge && a && b && !addFamilyStroke(g, a, b, series.node))
        return unavailable('InvalidChartCoordinate');
      if (a && marker.symbol !== 'none') g.markers.push({ ...a, series_node: series.node, marker });
    }
    if (style.radar_style === 'filled' && points.length >= 3 && points.every(Boolean))
      addFamilyPolygon(g, points, series.node);
  }
  return {
    state: 'ready',
    exact: false,
    direction: 'col',
    minimum: 0,
    maximum: 1,
    value_ticks: [
      { value: 0, fraction: 0 },
      { value: 1, fraction: 1 },
    ],
    categories: [],
    axes_hidden: { value: true, category: true },
    legend: data.legend,
    family_geometry: g,
    radar_rows: rows,
    radar_style: style.radar_style,
    warnings: [
      ...familyWarnings,
      ...blanks.warnings,
      'PreviewRadarRadialScale',
      'PreviewRadarRadialClipping',
      'PreviewRadarAxisAndLabelLayout',
      ...(data.categories.some(({ ambiguous }) => ambiguous) ? ['AmbiguousCategoryLabels'] : []),
    ],
  };
}
