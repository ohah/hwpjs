import { chartBarLayout } from './chart-bar-layout.mjs';
import { validChartView3D } from '../../js/chart-view-3d.mjs';
const unavailable = (reason) => ({ state: 'unavailable', reason });

/** Flat bars and the view that gives them depth; chart-bar-3d-scene.mjs draws them. */
export function chartBar3DPrimitives(display, plotNode) {
  const index = display.plots.findIndex((plot) => plot.node === plotNode);
  if (index < 0) return unavailable('MissingChartPlot');
  if (display.plots[index].kind !== 'bar3DChart') return unavailable('UnsupportedBar3DPlotKind');
  const view = display.view_3d,
    spatial = display.plot_settings[index].spatial;
  if (!view || !validChartView3D(view)) return unavailable('MissingChart3DView');
  if (view.unparsed_children) return unavailable('UnsupportedChart3DViewChildren');
  if (view.right_angle_axes?.value !== true) return unavailable('UnsupportedPerspectiveBar3D');
  if (
    [view.rotation_x, view.rotation_y, view.height_percent, view.depth_percent].some(
      (field) => field?.value == null,
    )
  )
    return unavailable('MissingChart3DViewValue');
  if (spatial?.shape?.value !== 'box') return unavailable('UnsupportedChart3DBarShape');
  const gap = spatial.gap_depth?.value;
  if (!Number.isInteger(gap) || gap < 0 || gap > 500) return unavailable('MissingChart3DGapDepth');
  const layout = chartBarLayout(display, plotNode);
  if (layout.state !== 'ready') return layout;
  const camera = {
    depth_percent: view.depth_percent.value,
    height_percent: view.height_percent.value,
    rotation_x: view.rotation_x.value,
    rotation_y: view.rotation_y.value,
    gap_depth: gap,
  };
  const { bars, ...metadata } = layout;
  return {
    ...metadata,
    warnings: [...layout.warnings, 'PreviewRightAngleShear'],
    bar_3d: {
      camera,
      base_bars: bars,
      series_layers: layout.grouping === 'standard' ? display.plots[index].series_nodes : null,
    },
  };
}
