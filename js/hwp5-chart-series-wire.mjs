import { parseChartDecimal } from './chart-create-decimal.mjs';
import {
  hwp5ChartLiteralScatterStyle,
  hwp5ChartSeriesSingletonKind,
} from './hwp5-chart-literal-profiles.mjs';
import {
  checkedChartSeriesList as list,
  checkedChartSeriesStructureChange,
  checkedChartSeriesText as text,
} from './hwpx-chart-series-structure.mjs';
import { ownObjectGeometryRecord as record } from './object-geometry-edit.mjs';

const fail = () => {
  throw Error('InvalidHwp5ChartSeriesWire');
};
const uint = (value) => {
  if (!Number.isSafeInteger(value) || value < 0 || value > 0xffffffff || Object.is(value, -0))
    fail();
  return value;
};

export function checkedHwp5ChartSeriesChange(input) {
  const change = record(
    input,
    ['kind', 'name', 'values', 'seriesNode', 'index', 'order', 'x_values', 'bubble_sizes'],
    ['kind'],
  );
  if (change.kind === 'append') {
    const { name, values } = record(change, ['kind', 'name', 'values']);
    const { add } = checkedChartSeriesStructureChange({ add: { name, values } });
    return Object.freeze({ kind: 'append', ...add });
  }
  if (change.kind === 'append_xy') {
    const hasSizes = Object.hasOwn(change, 'bubble_sizes');
    const { name, values, x_values, bubble_sizes } = record(change, [
      'kind',
      'name',
      'values',
      'x_values',
      ...(hasSizes ? ['bubble_sizes'] : []),
    ]);
    const { add } = checkedChartSeriesStructureChange({ add: { name, values } });
    const x = checkedChartSeriesStructureChange({ add: { name, values: x_values } }).add.values;
    const sizes = hasSizes
      ? checkedChartSeriesStructureChange({ add: { name, values: bubble_sizes } }).add.values
      : undefined;
    if (
      x.length !== add.values.length ||
      (sizes &&
        (sizes.length !== x.length || sizes.some((size) => parseChartDecimal(size).negative)))
    )
      fail();
    return Object.freeze({
      kind: 'append_xy',
      ...add,
      x_values: x,
      ...(sizes ? { bubble_sizes: sizes } : {}),
    });
  }
  if (change.kind !== 'remove') fail();
  const { seriesNode, index, order } = record(change, ['kind', 'seriesNode', 'index', 'order']);
  return Object.freeze({
    kind: 'remove',
    seriesNode: uint(seriesNode),
    index: uint(index),
    order: uint(order),
  });
}

const xyKind = (kind) => kind === 'scatterChart' || kind === 'bubbleChart';
function xyMinPoints(profile) {
  const style = hwp5ChartLiteralScatterStyle(profile);
  return style === 'line' || style === 'smooth' ? 2 : 1;
}

export function checkedHwp5ChartSeriesChangeForCapture(input, capture) {
  const change = checkedHwp5ChartSeriesChange(input);
  const { plot, categories } = capture;
  if (change.kind === 'append_xy') {
    if (
      !xyKind(plot.kind) ||
      !plot.canAdd ||
      change.values.length < xyMinPoints(plot.profile) ||
      !Number.isSafeInteger(plot.maxAppendPoints) ||
      change.values.length > plot.maxAppendPoints ||
      Object.hasOwn(change, 'bubble_sizes') !== (plot.kind === 'bubbleChart')
    )
      throw Error('InvalidHwp5ChartSeriesChange');
  } else if (change.kind === 'append') {
    if (xyKind(plot.kind) || !plot.canAdd || change.values.length !== categories.length)
      throw Error('InvalidHwp5ChartSeriesChange');
  } else if (
    !plot.series.some(
      (row) =>
        row.canRemove &&
        row.seriesNode === change.seriesNode &&
        row.index === change.index &&
        row.order === change.order,
    )
  )
    throw Error('InvalidHwp5ChartSeriesChange');
  return change;
}

export function checkedHwp5ChartSeriesDiscovery(input) {
  const { schemaVersion, categories, plots } = record(input, [
    'schemaVersion',
    'categories',
    'plots',
  ]);
  if (schemaVersion !== 1) fail();
  const nodes = new Set();
  let ordinal = 0;
  const emptyCategories =
    Array.isArray(categories) &&
    categories.length === 0 &&
    Reflect.ownKeys(categories).length === 1;
  const ownedCategories = emptyCategories ? Object.freeze([]) : list(categories, 4096, text);
  if (!Array.isArray(plots) || plots.length < 1 || plots.length > 2) fail();
  const combination = plots.length === 2;
  const ownedPlots = list(plots, 2, (plot, position) => {
    const xy = !combination && xyKind(Object.getOwnPropertyDescriptor(plot ?? {}, 'kind')?.value);
    const { plotNode, kind, canAdd, series, profile, maxAppendPoints } = record(plot, [
      'plotNode',
      'kind',
      'canAdd',
      'series',
      ...(combination ? [] : ['profile']),
      ...(xy ? ['maxAppendPoints'] : []),
    ]);
    uint(plotNode);
    const minSeries = kind === 'surfaceChart' || kind === 'surface3DChart' ? 2 : 1;
    const minCategories =
      kind === 'radarChart'
        ? 3
        : !combination && (kind === 'barChart' || kind === 'bar3DChart' || kind === 'doughnutChart')
          ? 1
          : 2;
    if (
      nodes.has(plotNode) ||
      (combination
        ? kind !== (position === 0 ? 'barChart' : 'lineChart')
        : hwp5ChartSeriesSingletonKind(profile) !== kind || kind === null) ||
      (xy ? !emptyCategories : ownedCategories.length < minCategories) ||
      !Array.isArray(series) ||
      series.length < minSeries ||
      typeof canAdd !== 'boolean'
    )
      fail();
    if (
      xy &&
      (uint(maxAppendPoints) > 4096 ||
        (maxAppendPoints > 0 && maxAppendPoints < xyMinPoints(profile)) ||
        canAdd !== maxAppendPoints > 0 ||
        (series.length === 64 && canAdd))
    )
      fail();
    nodes.add(plotNode);
    const rows = list(series, 64, (row) => {
      const { seriesNode, index, order, name, canRemove } = record(row, [
        'seriesNode',
        'index',
        'order',
        'name',
        'canRemove',
      ]);
      uint(seriesNode);
      if (
        nodes.has(seriesNode) ||
        index !== ordinal ||
        order !== ordinal ||
        typeof canRemove !== 'boolean' ||
        (series.length === minSeries && canRemove)
      )
        fail();
      nodes.add(seriesNode);
      ordinal++;
      return Object.freeze({ seriesNode, index, order, name: text(name), canRemove });
    });
    return Object.freeze({
      plotNode,
      kind,
      canAdd,
      series: rows,
      ...(combination ? {} : { profile }),
      ...(xy ? { maxAppendPoints } : {}),
    });
  });
  if (ordinal > 64 || ordinal * ownedCategories.length > 16384) fail();
  return Object.freeze({ schemaVersion, categories: ownedCategories, plots: ownedPlots });
}
