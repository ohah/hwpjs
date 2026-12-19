import { chartSeriesInput } from '../web/preview/chart-plot-input.mjs';
import { parseChartDecimal } from './chart-create-decimal.mjs';
import { chartCircularIntervals } from '../web/preview/chart-circular-intervals.mjs';
import { createChartAbsoluteTotal } from '../web/preview/chart-absolute-total.mjs';
import { chartAutomaticOfPieTailStart } from '../web/preview/chart-of-pie-data.mjs';
import { chartOfPieIntervals } from '../web/preview/chart-of-pie-primitives.mjs';

function checkedCircularNumbers(values) {
  if (!Array.isArray(values) || values.length === 0) throw Error('EmptyPieMagnitude');
  return values.map((value) => {
    const text = String(value);
    const parsed = parseChartDecimal(text);
    const number = Number(text);
    if (parsed.negative || !Number.isFinite(number)) throw Error('InvalidChartNumericValue');
    if (parsed.digits.length !== 0 && number === 0) throw Error('UnrepresentablePieShare');
    return number;
  });
}

export function checkedHwp5PieValues(values) {
  const numbers = checkedCircularNumbers(values);
  const intervals = chartCircularIntervals(numbers, -Math.PI / 2);
  if (intervals.state !== 'ready') throw Error('UnrepresentablePieShare');
  if (intervals.empty) throw Error('EmptyPieMagnitude');
  return numbers;
}

export function checkedHwp5SplitPieValues(values) {
  const numbers = checkedCircularNumbers(values);
  if (numbers.length < 2) throw Error('InsufficientOfPiePoints');
  const total = createChartAbsoluteTotal(numbers);
  if (total.isZero) throw Error('EmptyPieMagnitude');
  const shares = numbers.map(total.share);
  if (numbers.some((number, index) => number > 0 && shares[index] === 0))
    throw Error('UnrepresentablePieShare');
  const middle = chartAutomaticOfPieTailStart(numbers.length);
  const secondary = numbers.slice(middle);
  const add = total.accumulator();
  let combined = 0;
  for (const value of secondary) combined = add(value);
  const primary = [...shares.slice(0, middle), combined];
  const { primaryIntervals, secondaryIntervals } = chartOfPieIntervals(
    primary,
    secondary,
    combined,
  );
  if (primaryIntervals.state !== 'ready' || secondaryIntervals.state !== 'ready')
    throw Error('UnrepresentablePieShare');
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
export function checkedHwp5PiePreviewData(data, kind = 'pieChart', ofPieType = null) {
  const plot = data.plots[0],
    settings = data.plot_settings[0];
  const threeDimensional = kind === 'pie3DChart';
  const split = kind === 'ofPieChart';
  if (!Array.isArray(data.point_settings) || !Array.isArray(data.series_settings))
    throw Error('UnsupportedChartCreatePreviewKind');
  if (
    data.plots.length !== 1 ||
    plot.kind !== kind ||
    !plot.series_nodes.length ||
    plot.series_nodes.length > (kind === 'doughnutChart' ? 64 : 1) ||
    new Set(plot.series_nodes).size !== plot.series_nodes.length ||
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
      'second_pie_size',
      'split_position',
      'custom_split_node',
      'stock',
    ].some((key) => settings[key] !== null) ||
    (split
      ? settings.of_pie_type?.value !== ofPieType ||
        settings.split_type?.value !== 'auto' ||
        // Older readers report null. A checked, fully decoded family reports false.
        (settings.family_unparsed_children !== null && settings.family_unparsed_children !== false)
      : settings.of_pie_type !== null || settings.split_type !== null) ||
    settings.family_unparsed_children === true ||
    (kind === 'doughnutChart' &&
      (settings.family_unparsed_children !== false || settings.hole_size?.value !== 50)) ||
    settings.vary_colors?.value !== true ||
    (threeDimensional || split
      ? settings.first_slice_angle !== null
      : settings.first_slice_angle?.value !== 0) ||
    data.point_settings.length !== 0 ||
    data.rich_text.length !== 0 ||
    data.series_settings.length !== plot.series_nodes.length ||
    data.series_settings.some((s, i) => s.series_node !== plot.series_nodes[i]) ||
    data.series_settings.some((s) => s.explosion !== null || s.marker !== null || s.smooth !== null)
  )
    throw Error('UnsupportedChartCreatePreviewKind');
  const input = chartSeriesInput(data, plot.node);
  if (input.state !== 'ready') throw Error('UnsupportedChartCreatePreviewKind');
  const categories = input.series[0].points;
  for (const { points } of input.series) {
    if (
      points.length !== categories.length ||
      points.some(
        (point, i) =>
          point.index !== i ||
          !point.value ||
          (input.series.length > 1 &&
            (!point.category || point.category.value !== categories[i].category?.value)),
      )
    )
      throw Error('UnsupportedChartCreatePreviewKind');
    const values = points.map((point) => point.value.value);
    if (split) checkedHwp5SplitPieValues(values);
    else checkedHwp5PieValues(values);
  }
  return data;
}
