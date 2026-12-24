import { camera, model } from './chart-family-model.mjs';

export function basicChart(kind, rows = [[1, 0]], direction = 'col', categories = null) {
  const display = model(kind, rows, categories);
  const [settings] = display.plot_settings;
  if (kind === 'pieChart') {
    display.axes = [];
    display.axis_links = [];
    settings.axis_references = [];
    settings.first_slice_angle = { node: 5, value: 0 };
  } else if (kind === 'lineChart') {
    settings.grouping = { value: 'standard' };
    display.blank_policy = { node: 6, value: 'gap' };
  } else {
    Object.assign(settings, {
      direction: { value: direction },
      grouping: { value: 'clustered' },
      gap_width: { value: 150 },
      overlap: { value: 0 },
    });
  }
  for (const [ordinal, row] of display.series_settings.entries()) {
    row.index = { node: row.series_node + 10, value: ordinal };
    row.order = { node: row.series_node + 11, value: ordinal };
  }
  display.print_title_source = { owner_node: null };
  return display;
}

export function boxChart(
  direction,
  grouping,
  rows = [
    [3, -2, 0],
    [4, -5, 6],
  ],
  categories = null,
) {
  const display = camera(basicChart('bar3DChart', rows, direction, categories));
  display.view_3d.rotation_x.value = 15;
  display.view_3d.rotation_y.value = 20;
  const [settings] = display.plot_settings;
  settings.grouping.value = grouping;
  settings.overlap = null;
  settings.spatial = { shape: { node: 8, value: 'box' }, gap_depth: { node: 9, value: 150 } };
  settings.axis_references.push({ node: 802, value: 3 });
  display.axes.push({
    node: 920,
    area_node: 2,
    kind: 'serAx',
    id: { node: 921, value: 3 },
    position: { node: 922, value: 'b' },
    deleted: null,
  });
  display.axis_links.push({
    plot_node: 3,
    reference_node: 802,
    id: 3,
    target: { status: 'resolved', node: 920 },
  });
  for (const axis of display.axes) {
    axis.cross_axis = { node: axis.node + 3, value: axis.kind === 'valAx' ? 2 : 1 };
    axis.scaling = {
      node: axis.node + 4,
      orientation: { node: axis.node + 5, value: 'minMax' },
      minimum: null,
      maximum: null,
      log_base: null,
    };
  }
  if (direction === 'bar') {
    display.axes[0].position.value = 'b';
    display.axes[1].position.value = 'l';
  }
  return display;
}
