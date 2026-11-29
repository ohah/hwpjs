import { ownObjectGeometryRecord as record } from './object-geometry-edit.mjs';
import { applyNativeEdit } from './native-edit-outcome.mjs';

const prefix = 'hwpx_edit_chart_series_structure_';
const encoder = new TextEncoder();
const maxWire = 4 * 1024 * 1024;
const maxCapture = 32 * 1024 * 1024;
const invalid = () => {
  throw Error('InvalidChartSeriesStructureWire');
};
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
function uint(value) {
  if (!Number.isInteger(value) || value < 0 || value > 0xffffffff || Object.is(value, -0))
    invalid();
  return value;
}
function list(value, max, check) {
  if (!Array.isArray(value) || value.length === 0 || value.length > max) invalid();
  const descriptors = Object.getOwnPropertyDescriptors(value);
  if (Reflect.ownKeys(descriptors).length !== value.length + 1) invalid();
  return Object.freeze(
    Array.from({ length: value.length }, (_, i) => {
      const entry = descriptors[i];
      if (!entry || !('value' in entry)) invalid();
      return check(entry.value);
    }),
  );
}
function text(value) {
  if (
    typeof value !== 'string' ||
    value.length > 4096 ||
    // eslint-disable-next-line no-control-regex -- XML 1.0 excludes these characters.
    /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF\uD800-\uDFFF]/u.test(value) ||
    encoder.encode(value).length > 4096
  )
    invalid();
  return value;
}
function numeric(value) {
  if (
    typeof value !== 'string' ||
    value.length > 128 ||
    !/^[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?$/u.test(value) ||
    /\s/u.test(value) ||
    !Number.isFinite(Number(value))
  )
    invalid();
  return value;
}

export function checkedChartSeriesStructureTarget(input) {
  const { section, wrapper } = record(input, ['section', 'wrapper']);
  return Object.freeze({ section: uint(section), wrapper: uint(wrapper) });
}

export function checkedChartSeriesStructureChange(input) {
  const change = record(input, ['add', 'remove'], []);
  if (Object.keys(change).length !== 1) invalid();
  if (Object.hasOwn(change, 'remove')) return Object.freeze({ remove: uint(change.remove) });
  const { name, values } = record(change.add, ['name', 'values']);
  return Object.freeze({
    add: Object.freeze({ name: text(name), values: list(values, 4096, numeric) }),
  });
}

export function checkedChartSeriesStructureCapture(input) {
  const capture = record(input, ['schemaVersion', 'leaseKey', 'plotKind', 'categories', 'series']);
  if (
    capture.schemaVersion !== 1 ||
    !['barChart', 'lineChart', 'doughnutChart'].includes(capture.plotKind)
  )
    invalid();
  const seen = new Set();
  return Object.freeze({
    schemaVersion: 1,
    leaseKey: leaseKey(capture.leaseKey),
    plotKind: capture.plotKind,
    categories: list(capture.categories, 4096, text),
    series: list(capture.series, 64, (entry) => {
      const { idx, name } = record(entry, ['idx', 'name']);
      uint(idx);
      if (seen.has(idx)) invalid();
      seen.add(idx);
      return Object.freeze({ idx, name: text(name) });
    }),
  });
}

export function createHwpxChartSeriesStructureApi({ wasm, memory, check }) {
  const supported = () =>
    ['version', 'capture', 'apply', 'release'].every(
      (name) => typeof wasm[prefix + name] === 'function',
    ) && wasm[prefix + 'version']() === 1;
  function requireAbi() {
    check();
    if (!supported()) throw Error('ChartSeriesStructureUnavailable');
  }
  function release(key) {
    requireAbi();
    return memory.withBytes(encoder.encode(leaseKey(key)), (ptr, len) => {
      if (wasm[prefix + 'release'](ptr, len) !== 1) throw memory.error();
      return true;
    });
  }
  return {
    chartSeriesStructureVersion() {
      check();
      return supported() ? 1 : 0;
    },
    captureChartSeriesStructure(target) {
      requireAbi();
      const { section, wrapper } = checkedChartSeriesStructureTarget(target);
      let key;
      try {
        try {
          if (wasm[prefix + 'capture'](section, wrapper) !== 1) throw memory.error();
          const len = wasm.hwpx_edit_output_len();
          if (!Number.isInteger(len) || len <= 0 || len > maxCapture) invalid();
          const decoded = JSON.parse(
            new TextDecoder('utf-8', { fatal: true }).decode(
              memory.copy(wasm.hwpx_edit_output_ptr(), len),
            ),
          );
          key = leaseKey(decoded?.leaseKey);
          return checkedChartSeriesStructureCapture(decoded);
        } finally {
          wasm.hwpx_edit_output_free();
        }
      } catch (error) {
        if (key !== undefined) {
          try {
            release(key);
          } catch {
            /* Preserve the original observation error. */
          }
        }
        throw error;
      }
    },
    applyChartSeriesStructure(key, input) {
      requireAbi();
      const keyBytes = encoder.encode(leaseKey(key));
      const bytes = encoder.encode(
        JSON.stringify({ schemaVersion: 1, ...checkedChartSeriesStructureChange(input) }),
      );
      if (bytes.length > maxWire) invalid();
      let keyPtr, keyLen;
      // Both allocations live inside the existing Native completion classifier.
      // An allocation failure before the callback is safe to distinguish from a trap.
      return applyNativeEdit(
        {
          error: memory.error,
          withBytes(body, invoke) {
            return memory.withBytes(keyBytes, (ptr, len) => {
              keyPtr = ptr;
              keyLen = len;
              return memory.withBytes(body, invoke);
            });
          },
        },
        bytes,
        (ptr, len) => {
          const code = wasm[prefix + 'apply'](keyPtr, keyLen, ptr, len);
          return code === 2 ? -1 : code;
        },
        'InvalidChartSeriesStructureOutcome',
      );
    },
    releaseChartSeriesStructure: release,
  };
}
