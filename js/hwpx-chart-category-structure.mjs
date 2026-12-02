import { ownObjectGeometryRecord as record } from './object-geometry-edit.mjs';
import {
  checkedChartSeriesList as list,
  checkedChartSeriesText as text,
  checkedChartSeriesStructureTarget,
} from './hwpx-chart-series-structure.mjs';
import {
  checkedChartStructureLeaseKey,
  createHwpxChartStructuralEditApi,
} from './hwpx-chart-structural-edit-api.mjs';

const invalid = () => {
  throw Error('InvalidChartCategoryStructureWire');
};

function uint(value) {
  if (!Number.isInteger(value) || value < 0 || value > 0xffffffff || Object.is(value, -0))
    invalid();
  return value;
}

export function checkedChartCategoryCapture(input) {
  const capture = record(input, [
    'schemaVersion',
    'leaseKey',
    'categories',
    'series',
    'canAdd',
    'canRemove',
  ]);
  if (
    capture.schemaVersion !== 1 ||
    typeof capture.canAdd !== 'boolean' ||
    typeof capture.canRemove !== 'boolean'
  )
    invalid();
  const seen = new Set();
  const series = list(capture.series, 128, (inputRow) => {
    const { idx, name } = record(inputRow, ['idx', 'name']);
    if (seen.has(uint(idx))) invalid();
    seen.add(idx);
    return Object.freeze({ idx, name: text(name) });
  });
  return Object.freeze({
    schemaVersion: 1,
    leaseKey: checkedChartStructureLeaseKey(capture.leaseKey),
    categories: list(capture.categories, 4096, text),
    series,
    canAdd: capture.canAdd,
    canRemove: capture.canRemove,
  });
}

export function checkedChartCategoryChange(input, capture) {
  const change = record(input, ['add', 'remove'], []);
  if (Object.keys(change).length !== 1) invalid();
  if (Object.hasOwn(change, 'remove')) {
    const { ordinal, expectedLabel } = record(change.remove, ['ordinal', 'expectedLabel']);
    if (!capture.canRemove || uint(ordinal) >= capture.categories.length) invalid();
    if (text(expectedLabel) !== capture.categories[ordinal]) throw Error('StaleChartCategoryLabel');
    return Object.freeze({ remove: Object.freeze({ ordinal, expectedLabel }) });
  }
  if (!capture.canAdd) invalid();
  const { label, values } = record(change.add, ['label', 'values']);
  const remaining = new Set(capture.series.map(({ idx }) => idx));
  const checked = list(values, capture.series.length, (inputRow) => {
    const { idx, value } = record(inputRow, ['idx', 'value']);
    if (
      !remaining.delete(uint(idx)) ||
      typeof value !== 'string' ||
      value.length > 128 ||
      !/^[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?$/u.test(value) ||
      /\s/u.test(value) ||
      !Number.isFinite(Number(value))
    )
      invalid();
    return Object.freeze({ idx, value });
  });
  if (remaining.size !== 0) invalid();
  return Object.freeze({ add: Object.freeze({ label: text(label), values: checked }) });
}

export function createHwpxChartCategoryStructureApi(options) {
  const api = createHwpxChartStructuralEditApi(options, {
    prefix: 'hwpx_edit_chart_category_structure_',
    feature: 'CategoryStructure',
    captureArity: 2,
    target(input) {
      const { section, wrapper } = checkedChartSeriesStructureTarget(input);
      return [section, wrapper];
    },
    checkedCapture: checkedChartCategoryCapture,
    checkedChange: checkedChartCategoryChange,
    stale: 'StaleChartSeriesCapture',
  });
  return {
    chartCategoryStructureVersion: api.version,
    captureChartCategoryStructure: api.capture,
    applyChartCategoryStructure: api.apply,
    releaseChartCategoryStructure: api.release,
  };
}
