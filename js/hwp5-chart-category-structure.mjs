import {
  checkedChartSeriesList as list,
  checkedChartSeriesText as text,
  checkedChartSeriesStructureChange,
} from './hwpx-chart-series-structure.mjs';
import {
  hwp5ChartLiteralKind,
  isHwp5CoordinateLiteralProfile,
} from './hwp5-chart-literal-profiles.mjs';
import { ownObjectGeometryRecord as record } from './object-geometry-edit.mjs';
import { createHwp5ChartStructureApi } from './hwp5-chart-structure-api.mjs';
import { renderHwp5ChartCategoryStructurePreview } from '../web/preview/hwp5-chart-create-preview.mjs';

const invalid = () => {
  throw Error('InvalidHwp5ChartCategoryWire');
};
function uint(value) {
  if (!Number.isInteger(value) || value < 0 || value > 0xffffffff || Object.is(value, -0))
    invalid();
  return value;
}
const captureFields = ['profile', 'categories', 'series', 'minCategories', 'maxCategories'];

export function checkedHwp5ChartCategoryCapture(input) {
  const { profile, categories, series, minCategories, maxCategories } = record(
    input,
    captureFields,
  );
  if (typeof profile !== 'string' || isHwp5CoordinateLiteralProfile(profile)) invalid();
  const kind = hwp5ChartLiteralKind(profile);
  const labels = list(categories, 4096, text);
  const nodes = new Set();
  const plots = new Set();
  const rows = list(series, 64, (entry) => {
    const { seriesNode, plotNode, name } = record(entry, ['seriesNode', 'plotNode', 'name']);
    if (nodes.has(uint(seriesNode))) invalid();
    nodes.add(seriesNode);
    plots.add(uint(plotNode));
    return Object.freeze({ seriesNode, plotNode, name: text(name) });
  });
  if (
    uint(minCategories) < 1 ||
    labels.length < minCategories ||
    labels.length > uint(maxCategories) ||
    maxCategories > 4096 ||
    labels.length * rows.length > 16384 ||
    plots.size !== (kind === 'comboChart' ? 2 : 1) ||
    [...plots].some((node) => nodes.has(node))
  )
    invalid();
  return Object.freeze({ profile, categories: labels, series: rows, minCategories, maxCategories });
}

export function checkedHwp5ChartCategoryChange(input, capture) {
  const { kind } = record(
    input,
    ['kind', 'label', 'values', 'categoryIndex', 'expectedLabel'],
    ['kind'],
  );
  if (kind === 'remove_category') {
    const { categoryIndex, expectedLabel } = record(input, [
      'kind',
      'categoryIndex',
      'expectedLabel',
    ]);
    if (
      capture.categories.length <= capture.minCategories ||
      capture.categories[uint(categoryIndex)] !== text(expectedLabel)
    )
      invalid();
    return Object.freeze({ kind, categoryIndex, expectedLabel });
  }
  if (kind !== 'append_category' || capture.categories.length >= capture.maxCategories) invalid();
  const { label, values } = record(input, ['kind', 'label', 'values']);
  const entries = list(values, 64, (entry, index) => {
    const { seriesNode, value } = record(entry, ['seriesNode', 'value']);
    if (uint(seriesNode) !== capture.series[index]?.seriesNode) invalid();
    return { seriesNode, value };
  });
  if (entries.length !== capture.series.length) invalid();
  const lexical = checkedChartSeriesStructureChange({
    add: { name: text(label), values: entries.map((entry) => entry.value) },
  }).add;
  return Object.freeze({
    kind,
    label: lexical.name,
    values: Object.freeze(
      entries.map(({ seriesNode }, index) =>
        Object.freeze({ seriesNode, value: lexical.values[index] }),
      ),
    ),
  });
}

export function createHwp5ChartCategoryStructureApi(options) {
  const api = createHwp5ChartStructureApi({
    ...options,
    kind: 'category',
    captureFields,
    validateCapture: checkedHwp5ChartCategoryCapture,
    validateChange: checkedHwp5ChartCategoryChange,
    render: renderHwp5ChartCategoryStructurePreview,
  });
  return {
    hwp5ChartCategoryStructureVersion: api.version,
    captureHwp5ChartCategories: api.capture,
    isHwp5ChartCategoriesCurrent: api.current,
    editHwp5ChartCategories: api.edit,
    releaseHwp5ChartCategories: api.release,
  };
}
