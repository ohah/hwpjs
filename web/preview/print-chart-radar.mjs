import { chartCartesianData } from './chart-cartesian-data.mjs';
import { chartRadarPrimitives } from './chart-radar-primitives.mjs';
import { validChartFamily } from './chart-family-paint.mjs';

function qualifiedRadar(display) {
  const plot = display?.plots?.length === 1 ? display.plots[0] : null;
  if (
    plot?.kind !== 'radarChart' ||
    display.blank_policy?.value !== 'gap' ||
    display.plot_settings?.[0]?.vary_colors?.value !== false ||
    display.axes?.length !== 2
  )
    return null;
  const data = chartCartesianData(display, plot.node);
  if (
    data.state !== 'ready' ||
    data.axesHidden.category ||
    data.axesHidden.value ||
    data.categoryAxis.position?.value !== 'b' ||
    data.valueAxis.position?.value !== 'l' ||
    ![data.categoryAxis, data.valueAxis].every(
      ({ scaling }) =>
        scaling?.orientation?.value === 'minMax' &&
        scaling.minimum === null &&
        scaling.maximum === null &&
        scaling.log_base === null,
    ) ||
    data.indices.length < 3 ||
    data.categories.some(({ text, ambiguous }) => typeof text !== 'string' || !text || ambiguous) ||
    data.series.some(
      ({ points }) =>
        points.length !== data.indices.length ||
        points.some(
          (point, index) =>
            point.index !== data.indices[index] ||
            point.value?.number?.kind !== 'finite' ||
            point.value.number.value < 0,
        ),
    )
  )
    return null;
  const expected = chartRadarPrimitives(display, plot.node);
  const geometry = expected.family_geometry;
  if (
    expected.state !== 'ready' ||
    !validChartFamily(geometry) ||
    !geometry.radial_axes.directions.every(
      ({ text }, index) => text === data.categories[index].text,
    ) ||
    geometry.strokes.length !== data.series.length * data.indices.length ||
    !geometry.strokes.some(({ points: [a, b] }) => a.x !== b.x || a.y !== b.y) ||
    (expected.radar_style === 'filled' && geometry.polygons.length !== data.series.length) ||
    (expected.radar_style === 'marker' && geometry.circles.length !== geometry.strokes.length)
  )
    return null;
  return expected;
}

export function supportedPrintRadarResource(display) {
  return qualifiedRadar(display) !== null;
}

export function supportedPrintRadar(primitives, display) {
  const expected = qualifiedRadar(display);
  // Match the whole radial scene to the settled source, including labels,
  // scale ticks and the authored zero-value marker at the center.
  return expected !== null && JSON.stringify(primitives) === JSON.stringify(expected);
}
