import { chartCircularIntervals } from './chart-circular-intervals.mjs';
import { chartFamilyCellBudget, familyWarnings } from './chart-family-geometry.mjs';
import { validChartFamily } from './chart-family-paint.mjs';

const warnings = new Set([
  ...familyWarnings,
  'PreviewConcentricRings',
  'SourcePieDataLabelsNotApplied',
]);
const angleFields = ['start_fraction', 'end_fraction', 'start_angle', 'end_angle'];

export function supportedPrintDoughnut(primitives, isHwp5) {
  const { family_geometry: geometry, rings } = primitives;
  if (
    geometry.kind !== 'doughnutChart' ||
    !validChartFamily(geometry) ||
    geometry.polygons.length ||
    geometry.strokes.length ||
    geometry.circles.length ||
    geometry.disclosure !== undefined ||
    primitives.title != null ||
    primitives.hole_size !== 50 ||
    primitives.first_slice_angle !== 0 ||
    primitives.warnings?.some((warning) => !warnings.has(warning)) ||
    !Array.isArray(rings) ||
    rings.length !== (isHwp5 ? 1 : 2) ||
    new Set(rings.map(({ series_node }) => series_node)).size !== rings.length
  )
    return false;
  const hole = (0.42 * primitives.hole_size) / 100;
  const width = (0.42 - hole) / rings.length;
  let nextSector = 0;
  let remaining = chartFamilyCellBudget;
  for (const [i, ring] of rings.entries()) {
    const { series_node: series, points } = ring;
    const inner = hole + i * width;
    const outer = inner + width;
    if (
      !Number.isSafeInteger(series) ||
      !Array.isArray(points) ||
      !points.length ||
      points.length > remaining ||
      ring.empty !== false ||
      ring.inner_radius !== inner ||
      ring.outer_radius !== outer ||
      !points.every(
        ({ index, ordinal, value }, j) =>
          Number.isSafeInteger(index) &&
          Number.isSafeInteger(ordinal) &&
          Number.isFinite(value) &&
          value >= 0 &&
          (!j || points[j - 1].index < index),
      )
    )
      return false;
    remaining -= points.length;
    const angles = chartCircularIntervals(
      points.map(({ value }) => value),
      -Math.PI / 2,
    );
    if (angles.state !== 'ready' || angles.empty || angles.intervals.at(-1).end_fraction !== 1)
      return false;
    for (const [j, point] of points.entries()) {
      if (point.value === 0) continue;
      const sector = geometry.sectors[nextSector++];
      const expected = angles.intervals[j];
      if (
        sector?.series_node !== series ||
        sector.index !== point.index ||
        sector.ordinal !== point.ordinal ||
        sector.value !== point.value ||
        sector.color_index !== j ||
        sector.x !== 0.5 ||
        sector.y !== 0.5 ||
        sector.inner_radius !== inner ||
        sector.outer_radius !== outer ||
        angleFields.some((key) => sector[key] !== expected[key])
      )
        return false;
    }
  }
  return geometry.sectors.length === nextSector;
}
