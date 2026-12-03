import { projectRightAngleChartBarFaces } from './chart-bar-3d-primitives.mjs';
import { validChartBar3D } from './chart-bar-3d-paint.mjs';
import { chartBarSpacing } from './chart-bar-spacing.mjs';
import { chartFamilyCellBudget } from './chart-family-geometry.mjs';
import { createChartValueScale } from './chart-value-scale.mjs';

const warnings = new Set([
  'PreviewDefaultOverlap',
  'SourceStylesNotApplied',
  'PreviewRightAngleShear',
  'PreviewNormalized3DDepth',
  'Preview3DFaceOrder',
  'Preview3DAxesOmitted',
]);

export function supportedPrintBar3D(primitives, isHwp5) {
  const { direction, grouping, categories, spacing, bar_3d: geometry } = primitives;
  const { camera, base_bars: bars } = geometry;
  if (
    direction !== (isHwp5 ? 'bar' : 'col') ||
    grouping !== (isHwp5 ? 'clustered' : 'stacked') ||
    primitives.value_reversed !== false ||
    primitives.category_reversed !== false ||
    primitives.warnings?.some((warning) => !warnings.has(warning)) ||
    primitives.axes_hidden?.value !== true ||
    primitives.axes_hidden?.category !== true ||
    primitives.title != null ||
    spacing?.gap_width_defaulted !== false ||
    spacing.gap_width !== 150 ||
    spacing.overlap_defaulted !== true ||
    spacing.overlap !== (isHwp5 ? 0 : 100) ||
    camera?.rotation_x !== 15 ||
    camera.rotation_y !== 20 ||
    camera.height_percent !== 100 ||
    camera.depth_percent !== 100 ||
    camera.gap_depth !== 150 ||
    !Array.isArray(bars) ||
    !bars.length ||
    bars.length > chartFamilyCellBudget ||
    !Array.isArray(categories) ||
    categories.length !== bars.length
  )
    return false;
  const series = bars[0]?.series_node;
  const values = bars.map((bar) => bar?.value);
  if (!values.every(Number.isFinite) || !values.some((value) => value !== 0)) return false;
  const scale = createChartValueScale(values);
  const { band, inset, state } = chartBarSpacing(
    { gap_width: { value: spacing.gap_width } },
    1,
    bars.length,
    grouping,
  );
  if (
    !Number.isSafeInteger(series) ||
    scale.state !== 'ready' ||
    scale.minimum !== primitives.minimum ||
    scale.maximum !== primitives.maximum ||
    state !== 'ready'
  )
    return false;
  const zero = scale.project(0);
  if (
    !bars.every((bar, i) => {
      const index = categories[i]?.index;
      const projection = scale.project(bar.value);
      const low = Math.min(zero, projection);
      const extent = Math.abs(projection - zero);
      const slot = i / bars.length + inset;
      const r = bar.rectangle;
      return (
        bar.kind === 'bar' &&
        bar.series_node === series &&
        Number.isSafeInteger(index) &&
        (!i || categories[i - 1].index < index) &&
        bar.index === index &&
        Number.isSafeInteger(bar.ordinal) &&
        bar.normalized_value === bar.value &&
        bar.start_value === 0 &&
        bar.end_value === bar.value &&
        (direction === 'col'
          ? r?.x === slot && r.y === 1 - low - extent && r.width === band && r.height === extent
          : r?.x === low && r.y === 1 - slot - band && r.width === extent && r.height === band)
      );
    })
  )
    return false;
  const expected = projectRightAngleChartBarFaces(bars, direction, camera);
  return (
    validChartBar3D(geometry) &&
    geometry.depth === expected.depth &&
    geometry.height === expected.height &&
    geometry.offset?.x === expected.offset.x &&
    geometry.offset?.y === expected.offset.y &&
    geometry.faces.length === expected.faces.length &&
    geometry.faces.every((face, i) => {
      const match = expected.faces[i];
      return (
        face.kind === match.kind &&
        face.series_node === match.series_node &&
        face.ordinal === match.ordinal &&
        face.index === match.index &&
        face.depth === match.depth &&
        face.points.every(
          ({ x, y }, j) =>
            x >= 0 &&
            x <= 1 &&
            y >= 0 &&
            y <= 1 &&
            x === match.points[j].x &&
            y === match.points[j].y,
        )
      );
    })
  );
}
