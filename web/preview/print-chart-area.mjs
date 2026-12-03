import { addChartAreaBand } from './chart-area-primitives.mjs';
import { familyGeometry, familyWarnings, chartFamilyCellBudget } from './chart-family-geometry.mjs';
import { validChartFamily } from './chart-family-paint.mjs';
import { createChartValueScale } from './chart-value-scale.mjs';

const areaPrintWarnings = new Set([
  ...familyWarnings,
  'PreviewAreaLinearBands',
  'PreviewDefaultBlankPolicy',
  'PreviewGapBlanks',
]);
const percentPrintWarnings = new Set(['PreviewAlgebraicStacks', 'PreviewAbsolutePercentTotal']);

export function supportedPrintArea(primitives, isHwp5) {
  const { family_geometry: geometry, area_rows: rows, categories } = primitives;
  if (
    geometry.kind !== 'areaChart' ||
    !validChartFamily(geometry) ||
    geometry.strokes.length ||
    geometry.circles.length ||
    geometry.sectors.length ||
    geometry.radial_axes !== undefined ||
    geometry.disclosure !== undefined ||
    primitives.direction !== 'col' ||
    primitives.grouping !== (isHwp5 ? 'standard' : 'percentStacked') ||
    primitives.blank_policy !== 'gap' ||
    primitives.value_reversed !== false ||
    primitives.category_reversed !== false ||
    !Array.isArray(rows) ||
    !rows.length ||
    (!isHwp5 && rows.length !== 1) ||
    !Array.isArray(categories) ||
    categories.length < 2 ||
    rows.length * categories.length > chartFamilyCellBudget ||
    primitives.warnings?.some(
      (warning) =>
        !areaPrintWarnings.has(warning) && (isHwp5 || !percentPrintWarnings.has(warning)),
    )
  )
    return false;

  const { minimum, maximum } = primitives;
  const scale = createChartValueScale([minimum, maximum], null, { includeZero: false });
  if (scale.state !== 'ready' || scale.minimum !== minimum || scale.maximum !== maximum)
    return false;
  const baseline = 1 - scale.project(0);
  if (baseline < 0 || baseline > 1) return false;
  const expected = familyGeometry('areaChart');
  const series = new Set();
  for (const row of rows) {
    if (!Number.isInteger(row.series_node) || series.has(row.series_node)) return false;
    series.add(row.series_node);
    const { points } = row;
    if (
      !Array.isArray(points) ||
      points.length !== categories.length ||
      !points.every((point, index) => {
        const value = isHwp5 ? point.value : Number(point.value > 0);
        return (
          Number.isFinite(point.value) &&
          (isHwp5 || point.value >= 0) &&
          point.generated !== true &&
          point.index === categories[index]?.index &&
          (index === 0 || point.index > points[index - 1].index) &&
          point.x === (index + 0.5) / categories.length &&
          point.start_value === 0 &&
          point.normalized_value === value &&
          point.end_value === value &&
          point.base_y === baseline &&
          point.y >= 0 &&
          point.y <= 1 &&
          point.y === 1 - scale.project(value)
        );
      })
    )
      return false;
    for (let i = 1; i < points.length; i++)
      if (!addChartAreaBand(expected, points[i - 1], points[i], row.series_node)) return false;
  }
  return (
    rows.some(({ points }) => points.some(({ value }) => value !== 0)) &&
    geometry.polygons.length === expected.polygons.length &&
    geometry.polygons.every((polygon, index) => {
      const match = expected.polygons[index];
      return (
        polygon.series_node === match.series_node &&
        polygon.color_index === undefined &&
        polygon.indices?.length === match.indices.length &&
        polygon.indices.every((value, i) => value === match.indices[i]) &&
        polygon.points.length === match.points.length &&
        polygon.points.every(({ x, y }, i) => x === match.points[i].x && y === match.points[i].y)
      );
    })
  );
}
