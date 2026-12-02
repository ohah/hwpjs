import { ownObjectGeometryRecord as record } from './object-geometry-edit.mjs';
import {
  checkedChartSeriesList as list,
  checkedChartSeriesText as text,
  checkedChartSeriesStructureTarget,
} from './hwpx-chart-series-structure.mjs';
import { applyNativeEdit } from './native-edit-outcome.mjs';

const prefix = 'hwpx_edit_chart_category_structure_';
const encoder = new TextEncoder();
const invalid = () => {
  throw Error('InvalidChartCategoryStructureWire');
};

function uint(value) {
  if (!Number.isInteger(value) || value < 0 || value > 0xffffffff || Object.is(value, -0))
    invalid();
  return value;
}

function leaseKey(value) {
  if (
    typeof value !== 'string' ||
    !/^[1-9][0-9]{0,19}$/u.test(value) ||
    /\s/u.test(value) ||
    (value.length === 20 && value > '18446744073709551615')
  )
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
    leaseKey: leaseKey(capture.leaseKey),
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

export function createHwpxChartCategoryStructureApi({ wasm, memory, check }) {
  let active;
  function supported() {
    try {
      return (
        Object.entries({ version: 0, capture: 2, apply: 4, release: 2 }).every(
          ([name, arity]) =>
            typeof wasm[prefix + name] === 'function' && wasm[prefix + name].length === arity,
        ) && wasm[prefix + 'version']() === 1
      );
    } catch {
      return false;
    }
  }
  function requireAbi() {
    check();
    if (!supported()) throw Error('ChartCategoryStructureUnavailable');
  }
  function release(key) {
    requireAbi();
    return memory.withBytes(encoder.encode(leaseKey(key)), (ptr, len) => {
      if (active?.leaseKey === key) active = undefined;
      if (wasm[prefix + 'release'](ptr, len) !== 1) throw memory.error();
      return true;
    });
  }
  return {
    chartCategoryStructureVersion() {
      check();
      return supported() ? 1 : 0;
    },
    captureChartCategoryStructure(target) {
      requireAbi();
      const { section, wrapper } = checkedChartSeriesStructureTarget(target);
      if (active) {
        try {
          release(active.leaseKey);
        } catch {
          // Native may have retired the previous lease.
        }
      }
      active = undefined;
      let key;
      try {
        try {
          if (wasm[prefix + 'capture'](section, wrapper) !== 1) throw memory.error();
          const len = wasm.hwpx_edit_output_len();
          if (!Number.isInteger(len) || len <= 0 || len > 32 * 1024 * 1024) invalid();
          const decoded = JSON.parse(
            new TextDecoder('utf-8', { fatal: true }).decode(
              memory.copy(wasm.hwpx_edit_output_ptr(), len),
            ),
          );
          key = leaseKey(decoded?.leaseKey);
          active = checkedChartCategoryCapture(decoded);
        } finally {
          wasm.hwpx_edit_output_free();
        }
      } catch (error) {
        active = undefined;
        if (key !== undefined) {
          try {
            release(key);
          } catch {
            // Keep the capture error.
          }
        }
        throw error;
      }
      return active;
    },
    applyChartCategoryStructure(key, input) {
      requireAbi();
      if (!active || active.leaseKey !== key) throw Error('StaleChartSeriesCapture');
      const change = checkedChartCategoryChange(input, active);
      const body = encoder.encode(JSON.stringify({ schemaVersion: 1, ...change }));
      let keyPtr;
      let keyLen;
      return applyNativeEdit(
        {
          error: memory.error,
          withBytes(bytes, invoke) {
            return memory.withBytes(encoder.encode(key), (ptr, len) => {
              keyPtr = ptr;
              keyLen = len;
              return memory.withBytes(bytes, invoke);
            });
          },
        },
        body,
        (ptr, len) => {
          active = undefined;
          const code = wasm[prefix + 'apply'](keyPtr, keyLen, ptr, len);
          return code === 2 ? -1 : code;
        },
        'InvalidChartCategoryStructureOutcome',
      );
    },
    releaseChartCategoryStructure: release,
  };
}
