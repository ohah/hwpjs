import { isChartValueZero } from './chart-series-data.mjs';
import { chartBarLayout } from './chart-bar-layout.mjs';
import { validChartView3D } from '../../js/chart-view-3d.mjs';
const unavailable = (reason) => ({ state: 'unavailable', reason });

/** Right-angle normalized shear preview; no camera or source-state mutation. */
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
  const geometry = projectRightAngleChartBarFaces(
    layout.bars,
    layout.direction,
    camera,
    layout.grouping === 'standard' ? display.plots[index].series_nodes : null,
  );
  // With no faces, keep the source's category and value axes on the front
  // plane. A collapsed projection or a missing point cannot establish zero.
  const zeroPlane =
    geometry.faces.length === 0 &&
    layout.bars.length === display.plots[index].series_nodes.length * layout.categories.length &&
    layout.bars.every((bar) => bar.value === 0 && isChartValueZero(display, bar.ordinal));
  const { bars: _geometryBars, ...metadata } = layout;
  return {
    ...metadata,
    axes_hidden: zeroPlane ? layout.axes_hidden : { value: true, category: true },
    warnings: [
      ...layout.warnings,
      'PreviewRightAngleShear',
      'PreviewNormalized3DDepth',
      'Preview3DFaceOrder',
      zeroPlane ? 'PreviewZeroBarAxes' : 'Preview3DAxesOmitted',
    ],
    bar_3d: { ...geometry, camera, base_bars: layout.bars },
  };
}

export function projectRightAngleChartBarFaces(bars, direction, view, depthSeries = null) {
  const gap = view.gap_depth;
  // The reference plane is normalized, not a claim about source physical depth.
  const band = bars.reduce(
    (maximum, bar) =>
      Math.max(maximum, direction === 'col' ? bar.rectangle.width : bar.rectangle.height),
    0,
  );
  // A standard plot reserves one depth interval per source series. Even a
  // series of zeros keeps its interval. Other groupings share a single plane.
  const layers = depthSeries && new Map(depthSeries.map((node, i) => [node, i]));
  const count = depthSeries?.length ?? 1;
  const pitch = 1 + gap / 100;
  const extent = 1 + (count - 1) * pitch;
  const depth = ((band * (view.depth_percent / 100)) / pitch) * (extent / count);
  const height = view.height_percent / 100;
  const dx = depth * Math.sin((view.rotation_y * Math.PI) / 180);
  const dy = -depth * Math.sin((view.rotation_x * Math.PI) / 180);
  const project = (x, y, z) => ({
    x: (x + z * dx - Math.min(0, dx)) / (1 + Math.abs(dx)),
    y: (y * height + z * dy - Math.min(0, dy)) / (height + Math.abs(dy)),
  });
  const faces = [];
  for (const bar of bars) {
    const r = bar.rectangle;
    if (r.width === 0 || r.height === 0) continue;
    const start = layers ? layers.get(bar.series_node) * pitch : 0;
    const front = start / extent,
      back = (start + 1) / extent;
    const x0 = r.x,
      x1 = r.x + r.width,
      y0 = r.y,
      y1 = r.y + r.height;
    const add = (kind, vertices) =>
      faces.push({
        kind,
        series_node: bar.series_node,
        ordinal: bar.ordinal,
        index: bar.index,
        points: vertices.map(([x, y, z]) => project(x, y, z)),
        depth:
          vertices.reduce((sum, [x, y, z]) => sum + z - dx * x - dy * y * height, 0) /
          vertices.length,
      });
    add('front', [
      [x0, y0, front],
      [x1, y0, front],
      [x1, y1, front],
      [x0, y1, front],
    ]);
    if (dx !== 0) {
      const x = dx > 0 ? x1 : x0;
      add('side', [
        [x, y0, front],
        [x, y1, front],
        [x, y1, back],
        [x, y0, back],
      ]);
    }
    if (dy !== 0) {
      const y = dy < 0 ? y0 : y1;
      add('cap', [
        [x0, y, front],
        [x0, y, back],
        [x1, y, back],
        [x1, y, front],
      ]);
    }
  }
  faces.sort((a, b) => {
    if (layers && a.series_node !== b.series_node)
      return layers.get(b.series_node) - layers.get(a.series_node);
    return b.depth - a.depth;
  });
  return { faces, offset: { x: dx, y: dy }, depth, height };
}
