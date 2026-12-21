import { createChartAbsoluteTotal } from './chart-absolute-total.mjs';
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

export function supportedPrintArea(primitives) {
  const percent = primitives.grouping === 'percentStacked';
  const stacked = primitives.grouping === 'stacked' || percent;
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
    (!stacked && primitives.grouping !== 'standard') ||
    primitives.axes_hidden?.category !== false ||
    primitives.axes_hidden?.value !== false ||
    primitives.blank_policy !== 'gap' ||
    primitives.value_reversed !== false ||
    primitives.category_reversed !== false ||
    !Array.isArray(rows) ||
    !rows.length ||
    rows.some((row) => !Array.isArray(row.points) || row.points.length !== categories?.length) ||
    !Array.isArray(categories) ||
    categories.length < 2 ||
    categories.some((row) => row.ambiguous) ||
    rows.length * categories.length > chartFamilyCellBudget ||
    primitives.warnings?.some(
      (warning) =>
        !areaPrintWarnings.has(warning) &&
        !(stacked && warning === 'PreviewAlgebraicStacks') &&
        !(percent && warning === 'PreviewAbsolutePercentTotal'),
    )
  )
    return false;

  const { minimum, maximum } = primitives;
  const scale = createChartValueScale([minimum, maximum], null, { includeZero: false });
  if (scale.state !== 'ready' || scale.minimum !== minimum || scale.maximum !== maximum)
    return false;
  const baseline = 1 - scale.project(0);
  if (baseline < 0 || baseline > 1) return false;
  // Area bands accumulate algebraically. Each percentage column shares an
  // absolute total, even when its bands cross or cancel one another.
  const columns = categories.map((_, i) => {
    const total = percent
      ? createChartAbsoluteTotal(rows.map((row) => row.points[i]?.value))
      : null;
    return { end: 0, total, add: total?.accumulator() };
  });
  const expected = familyGeometry('areaChart');
  const series = new Set();
  for (const row of rows) {
    if (!Number.isInteger(row.series_node) || series.has(row.series_node)) return false;
    series.add(row.series_node);
    const { points } = row;
    if (
      !points.every((point, index) => {
        if (!Number.isFinite(point?.value)) return false;
        const column = columns[index];
        if (percent && !column.total) return false;
        const start = stacked ? column.end : 0;
        const value = percent ? column.total.share(point.value) : point.value;
        const end = percent ? column.add(point.value) : start + value;
        column.end = end;
        return (
          Number.isFinite(end) &&
          point.generated !== true &&
          point.index === categories[index]?.index &&
          (index === 0 || point.index > points[index - 1].index) &&
          point.x === (index + 0.5) / categories.length &&
          point.start_value === start &&
          point.normalized_value === value &&
          point.end_value === end &&
          point.base_y === 1 - scale.project(start) &&
          point.y >= 0 &&
          point.y <= 1 &&
          point.y === 1 - scale.project(end)
        );
      })
    )
      return false;
    for (let i = 1; i < points.length; i++)
      if (!addChartAreaBand(expected, points[i - 1], points[i], row.series_node)) return false;
  }
  return (
    // completeSeriesGrid verifies source zeros. Empty bands must retain the
    // scale ticks and every vertex, even where the top and base coincide.
    (rows.some(({ points }) => points.some(({ y, base_y }) => y !== base_y)) ||
      (rows.every(({ points }) => points.every((point) => point.value === 0)) &&
        JSON.stringify(primitives.value_ticks) === JSON.stringify(scale.ticks()))) &&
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
