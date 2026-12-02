import { hwp5ChartSeriesSingletonKind } from './hwp5-chart-literal-profiles.mjs';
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
    ['kind', 'name', 'values', 'seriesNode', 'index', 'order'],
    ['kind'],
  );
  if (change.kind === 'append') {
    const { name, values } = record(change, ['kind', 'name', 'values']);
    const { add } = checkedChartSeriesStructureChange({ add: { name, values } });
    return Object.freeze({ kind: 'append', ...add });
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

export function checkedHwp5ChartSeriesDiscovery(input) {
  const { schemaVersion, categories, plots } = record(input, [
    'schemaVersion',
    'categories',
    'plots',
  ]);
  if (schemaVersion !== 1) fail();
  const nodes = new Set();
  let ordinal = 0;
  const ownedCategories = list(categories, 4096, text);
  if (!Array.isArray(plots) || plots.length < 1 || plots.length > 2) fail();
  const combination = plots.length === 2;
  const ownedPlots = list(plots, 2, (plot, position) => {
    const { plotNode, kind, canAdd, series, profile } = record(plot, [
      'plotNode',
      'kind',
      'canAdd',
      'series',
      ...(combination ? [] : ['profile']),
    ]);
    uint(plotNode);
    const minSeries = kind === 'surfaceChart' || kind === 'surface3DChart' ? 2 : 1;
    const minCategories =
      kind === 'radarChart'
        ? 3
        : !combination && (kind === 'barChart' || kind === 'bar3DChart')
          ? 1
          : 2;
    if (
      nodes.has(plotNode) ||
      (combination
        ? kind !== (position === 0 ? 'barChart' : 'lineChart')
        : hwp5ChartSeriesSingletonKind(profile) !== kind || kind === null) ||
      ownedCategories.length < minCategories ||
      !Array.isArray(series) ||
      series.length < minSeries ||
      typeof canAdd !== 'boolean'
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
    });
  });
  if (ordinal > 64 || ordinal * ownedCategories.length > 16384) fail();
  return Object.freeze({ schemaVersion, categories: ownedCategories, plots: ownedPlots });
}
