import { projectRightAngleChartBarFaces } from './chart-bar-3d-primitives.mjs';
import { validChartBar3D } from './chart-bar-3d-paint.mjs';
import { verifiedBarGeometry } from './print-chart-bars.mjs';
import { completeBarGrid } from './print-chart-series.mjs';

const warnings = new Set([
  'PreviewDefaultOverlap',
  'SourceStylesNotApplied',
  'PreviewRightAngleShear',
  'PreviewNormalized3DDepth',
  'Preview3DFaceOrder',
  'Preview3DAxesOmitted',
  'PreviewZeroBarAxes',
]);

// The painter hides all three axes. Reprojection alone cannot reveal a
// dangling crossAx or a series axis bound to a different chart.
export function supportedPrintBar3DResource(display) {
  const [plot] = display.plots;
  const settings = display.plot_settings?.[0];
  const refs = settings?.axis_references;
  const { axes, axis_links: links, view_3d: view } = display;
  if (
    plot?.kind !== 'bar3DChart' ||
    view?.right_angle_axes?.value !== true ||
    view.perspective != null ||
    settings?.spatial?.shape?.value !== 'box' ||
    settings.overlap != null ||
    axes?.length !== 3 ||
    links?.length !== 3 ||
    refs?.length !== 3 ||
    new Set(axes.map((axis) => axis.node)).size !== 3 ||
    new Set(axes.map((axis) => axis.id?.value)).size !== 3 ||
    new Set(refs.map((ref) => ref.node)).size !== 3
  )
    return false;
  const horizontal = settings.direction?.value === 'bar';
  const category = axes.find((axis) => axis.kind === 'catAx');
  const value = axes.find((axis) => axis.kind === 'valAx');
  const series = axes.find((axis) => axis.kind === 'serAx');
  if (!category || !value || !series) return false;
  return axes.every((axis) => {
    const id = axis.id?.value;
    const ref = refs.find((row) => row.value === id);
    const link = links.find((row) => row.reference_node === ref?.node);
    const scaling = axis.scaling;
    return (
      Number.isSafeInteger(id) &&
      id >= 0 &&
      axis.area_node === plot.area_node &&
      ref &&
      link?.id === id &&
      link.plot_node === plot.node &&
      link.target?.status === 'resolved' &&
      link.target.node === axis.node &&
      axis.cross_axis?.value === (axis === value ? category : value).id?.value &&
      axis.position?.value === (axis === (horizontal ? category : value) ? 'l' : 'b') &&
      (axis.deleted == null || axis.deleted.value === false) &&
      scaling?.orientation?.value === 'minMax' &&
      scaling.minimum == null &&
      scaling.maximum == null &&
      scaling.log_base == null
    );
  });
}

export function supportedPrintBar3D(primitives, display) {
  const { direction, categories, spacing, bar_3d: geometry } = primitives;
  if (!geometry || !supportedPrintBar3DResource(display)) return false;
  const { camera, base_bars: bars } = geometry;
  if (!Array.isArray(bars) || !bars.length) return false;
  const zeroPlane = bars.every((bar) => bar?.value === 0);
  if (
    primitives.warnings?.some((warning) => !warnings.has(warning)) ||
    primitives.warnings?.includes('PreviewZeroBarAxes') !== zeroPlane ||
    primitives.warnings?.includes('Preview3DAxesOmitted') === zeroPlane ||
    primitives.axes_hidden?.value !== !zeroPlane ||
    primitives.axes_hidden?.category !== !zeroPlane ||
    primitives.title != null ||
    spacing?.gap_width_defaulted !== false ||
    spacing.gap_width !== 150 ||
    spacing.overlap_defaulted !== true ||
    camera?.rotation_x !== 15 ||
    camera.rotation_y !== 20 ||
    camera.height_percent !== 100 ||
    camera.depth_percent !== 100 ||
    camera.gap_depth !== 150 ||
    primitives.grouping !== display.plot_settings[0].grouping?.value ||
    direction !== display.plot_settings[0].direction?.value ||
    !verifiedBarGeometry(primitives, bars, 'bar3DChart') ||
    !completeBarGrid(display, categories.length, bars) ||
    bars.some(
      (bar) =>
        !Number.isSafeInteger(bar.ordinal) ||
        (bar.value !== 0 && (bar.rectangle.width === 0 || bar.rectangle.height === 0)),
    )
  )
    return false;
  const expected = projectRightAngleChartBarFaces(
    bars,
    direction,
    camera,
    primitives.grouping === 'standard' ? display.plots[0].series_nodes : null,
  );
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
