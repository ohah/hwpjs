import { validChartBar3D } from './chart-bar-3d-scene.mjs';
import { verifiedBarGeometry } from './print-chart-bars.mjs';
import { completeBarGrid } from './print-chart-series.mjs';

const warnings = new Set([
  'PreviewDefaultOverlap',
  'SourceStylesNotApplied',
  'PreviewRightAngleShear',
]);

// The bars alone cannot reveal a dangling crossAx or a series axis bound to a
// different chart.
export function supportedPrintBar3DResource(display) {
  const [plot] = display.plots;
  const settings = display.plot_settings?.[0];
  const refs = settings?.axis_references;
  const { axes, axis_links: links, view_3d: view } = display;
  if (
    plot?.kind !== 'bar3DChart' ||
    view?.right_angle_axes?.value !== true ||
    // Right-angle axes have no perspective, whatever its stored value.
    settings?.spatial?.shape?.value !== 'box' ||
    settings.overlap != null ||
    // The series axis is optional. Hangul leaves it out.
    ![2, 3].includes(axes?.length) ||
    links?.length !== axes.length ||
    refs?.length !== axes.length ||
    new Set(axes.map((axis) => axis.node)).size !== axes.length ||
    new Set(axes.map((axis) => axis.id?.value)).size !== axes.length ||
    new Set(refs.map((ref) => ref.node)).size !== axes.length
  )
    return false;
  const horizontal = settings.direction?.value === 'bar';
  const category = axes.find((axis) => axis.kind === 'catAx');
  const value = axes.find((axis) => axis.kind === 'valAx');
  const series = axes.find((axis) => axis.kind === 'serAx');
  if (!category || !value || (axes.length === 3 && !series)) return false;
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
  if (!geometry || !supportedPrintBar3DResource(display) || !validChartBar3D(geometry))
    return false;
  const { camera, base_bars: bars, series_layers: layers } = geometry;
  const grouping = display.plot_settings[0].grouping?.value;
  const view = display.view_3d;
  return (
    bars.length > 0 &&
    !primitives.warnings?.some((warning) => !warnings.has(warning)) &&
    primitives.axes_hidden?.value === false &&
    primitives.axes_hidden.category === false &&
    primitives.title == null &&
    spacing?.gap_width_defaulted === false &&
    spacing.overlap_defaulted === true &&
    camera.rotation_x === view.rotation_x?.value &&
    camera.rotation_y === view.rotation_y?.value &&
    camera.height_percent === view.height_percent?.value &&
    camera.depth_percent === view.depth_percent?.value &&
    camera.gap_depth === display.plot_settings[0].spatial.gap_depth?.value &&
    primitives.grouping === grouping &&
    direction === display.plot_settings[0].direction?.value &&
    verifiedBarGeometry(primitives, bars, 'bar3DChart') &&
    completeBarGrid(display, categories.length, bars) &&
    bars.every(
      (bar) =>
        Number.isSafeInteger(bar.ordinal) &&
        (bar.value === 0 || (bar.rectangle.width > 0 && bar.rectangle.height > 0)),
    ) &&
    JSON.stringify(layers) ===
      JSON.stringify(grouping === 'standard' ? display.plots[0].series_nodes : null)
  );
}
