import { model } from './chart-family-model.mjs';

export function basicChart(kind, rows = [[1, 0]], direction = 'col') {
  const display = model(kind, rows);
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
  display.print_title_source = { owner_node: null };
  return display;
}
