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
  if (!Array.isArray(plots) || plots.length !== 2 || ownedCategories.length < 2) fail();
  const ownedPlots = list(plots, 2, (plot, position) => {
    const { plotNode, kind, canAdd, series } = record(plot, [
      'plotNode',
      'kind',
      'canAdd',
      'series',
    ]);
    uint(plotNode);
    if (
      nodes.has(plotNode) ||
      kind !== (position === 0 ? 'barChart' : 'lineChart') ||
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
        (series.length === 1 && canRemove)
      )
        fail();
      nodes.add(seriesNode);
      ordinal++;
      return Object.freeze({ seriesNode, index, order, name: text(name), canRemove });
    });
    return Object.freeze({ plotNode, kind, canAdd, series: rows });
  });
  if (ordinal > 64 || ordinal * ownedCategories.length > 16384) fail();
  return Object.freeze({ schemaVersion, categories: ownedCategories, plots: ownedPlots });
}
