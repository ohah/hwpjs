import { parseChartDecimal } from './chart-create-decimal.mjs';
import { chartCircularIntervals } from '../web/preview/chart-circular-intervals.mjs';

// Pie and doughnut creation share the circular amount rules.
export function checkedHwp5PieValues(values) {
  if (!Array.isArray(values) || values.length === 0) throw Error('EmptyPieMagnitude');
  const numbers = values.map((value) => {
    const text = String(value);
    const parsed = parseChartDecimal(text);
    const number = Number(text);
    if (parsed.negative || !Number.isFinite(number)) throw Error('InvalidChartNumericValue');
    if (parsed.digits.length !== 0 && number === 0) throw Error('UnrepresentablePieShare');
    return number;
  });
  const intervals = chartCircularIntervals(numbers, -Math.PI / 2);
  if (intervals.state !== 'ready') throw Error('UnrepresentablePieShare');
  if (intervals.empty) throw Error('EmptyPieMagnitude');
  return numbers;
}

function validAuthoredPie3DCamera(view) {
  return (
    view?.rotation_x?.value === 30 &&
    view.rotation_y?.value === 0 &&
    view.height_percent?.value === 100 &&
    view.depth_percent?.value === 100 &&
    view.right_angle_axes?.value === false &&
    view.perspective?.value === 30 &&
    view.unparsed_children === false
  );
}

// Strict own authored H5 profiles only; Native canonical proof remains edit authority.
export function checkedHwp5PiePreviewData(data, kind = 'pieChart') {
  const plot = data.plots[0],
    settings = data.plot_settings[0];
  const threeDimensional = kind === 'pie3DChart';
  if (!Array.isArray(data.point_settings) || !Array.isArray(data.series_settings))
    throw Error('UnsupportedChartCreatePreviewKind');
  if (
    data.plots.length !== 1 ||
    plot.kind !== kind ||
    plot.series_nodes.length !== 1 ||
    data.axes.length !== 0 ||
    data.axis_links.length !== 0 ||
    settings.axis_references.length !== 0 ||
    (threeDimensional ? !validAuthoredPie3DCamera(data.view_3d) : data.view_3d !== null) ||
    [
      'direction',
      'grouping',
      'spatial',
      'gap_width',
      'overlap',
      'scatter_style',
      'of_pie_type',
      'second_pie_size',
      'split_type',
      'split_position',
      'custom_split_node',
      'stock',
    ].some((key) => settings[key] !== null) ||
    settings.family_unparsed_children === true ||
    (kind === 'doughnutChart' &&
      (settings.family_unparsed_children !== false || settings.hole_size?.value !== 50)) ||
    settings.vary_colors?.value !== true ||
    (threeDimensional
      ? settings.first_slice_angle !== null
      : settings.first_slice_angle?.value !== 0) ||
    data.point_settings.length !== 0 ||
    data.rich_text.length !== 0 ||
    data.series_settings.length !== 1 ||
    data.series_settings.some((s) => s.explosion !== null || s.marker !== null || s.smooth !== null)
  )
    throw Error('UnsupportedChartCreatePreviewKind');
  const points = data.bindings
    .filter((b) => b.role === 'value' && b.series_node === plot.series_nodes[0])
    .map((binding) => data.points[binding.point].value);
  checkedHwp5PieValues(points);
  return data;
}
