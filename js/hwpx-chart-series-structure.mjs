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
      return check(entry.value, i);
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

export { list as checkedChartSeriesList, text as checkedChartSeriesText };

export function checkedChartSeriesStructureChange(input) {
  const change = record(input, ['add', 'remove'], []);
  if (Object.keys(change).length !== 1) invalid();
  if (Object.hasOwn(change, 'remove')) return Object.freeze({ remove: uint(change.remove) });
  const { name, values } = record(change.add, ['name', 'values']);
  return Object.freeze({
    add: Object.freeze({ name: text(name), values: list(values, 4096, numeric) }),
  });
}

function checkedCapture(input, plotScoped) {
  const capture = record(input, [
    'schemaVersion',
    'leaseKey',
    'plotKind',
    'categories',
    'series',
    ...(plotScoped ? ['plotNode'] : []),
  ]);
  if (
    capture.schemaVersion !== 1 ||
    !(
      plotScoped
        ? ['barChart', 'lineChart']
        : ['barChart', 'lineChart', 'areaChart', 'doughnutChart']
    ).includes(capture.plotKind)
  )
    invalid();
  const seen = new Set();
  return Object.freeze({
    schemaVersion: 1,
    leaseKey: leaseKey(capture.leaseKey),
    plotKind: capture.plotKind,
    ...(plotScoped ? { plotNode: uint(capture.plotNode) } : {}),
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

export const checkedChartSeriesStructureCapture = (input) => checkedCapture(input, false);
export const checkedChartSeriesPlotCapture = (input) => checkedCapture(input, true);
function digest(value) {
  const bytes = list(value, 32, uint);
  if (bytes.length !== 32 || bytes.some((byte) => byte > 255)) invalid();
  return bytes;
}
export function checkedChartSeriesPlotTarget(input) {
  const { section, wrapper, plotNode, chartSha256 } = record(input, [
    'section',
    'wrapper',
    'plotNode',
    'chartSha256',
  ]);
  return Object.freeze({
    section: uint(section),
    wrapper: uint(wrapper),
    plotNode: uint(plotNode),
    chartSha256: digest(chartSha256),
  });
}
export function checkedChartSeriesPlotDiscovery(input) {
  const { schemaVersion, chartSha256, plots } = record(input, [
    'schemaVersion',
    'chartSha256',
    'plots',
  ]);
  if (schemaVersion !== 1) invalid();
  const offers = list(plots, 2, (item) => {
    const row = record(item, ['plotNode', 'kind', 'canAdd', 'canRemove']);
    uint(row.plotNode);
    if (
      !['barChart', 'lineChart'].includes(row.kind) ||
      typeof row.canAdd !== 'boolean' ||
      typeof row.canRemove !== 'boolean'
    )
      invalid();
    return Object.freeze(row);
  });
  if (
    offers.length !== 2 ||
    offers[0].kind !== 'barChart' ||
    offers[1].kind !== 'lineChart' ||
    offers[0].plotNode === offers[1].plotNode
  )
    invalid();
  return Object.freeze({ schemaVersion, chartSha256: digest(chartSha256), plots: offers });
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
  const plotPrefix = 'hwpx_edit_chart_series_plot_';
  function plotSupported() {
    try {
      return (
        supported() &&
        ['version', 'discover', 'capture'].every(
          (name) => typeof wasm[plotPrefix + name] === 'function',
        ) &&
        wasm[plotPrefix + 'version']() === 1
      );
    } catch {
      return false;
    }
  }
  function output(invoke, decode) {
    try {
      if (invoke() !== 1) throw memory.error();
      const len = wasm.hwpx_edit_output_len();
      if (!Number.isInteger(len) || len <= 0 || len > maxCapture) invalid();
      const parsed = JSON.parse(
        new TextDecoder('utf-8', { fatal: true }).decode(
          memory.copy(wasm.hwpx_edit_output_ptr(), len),
        ),
      );
      return decode(parsed);
    } finally {
      wasm.hwpx_edit_output_free();
    }
  }
  function capture(invoke, validate) {
    let key;
    try {
      return output(invoke, (decoded) => {
        key = leaseKey(decoded?.leaseKey);
        return validate(decoded);
      });
    } catch (error) {
      if (key !== undefined) {
        try {
          release(key);
        } catch {
          /* Preserve the observation error. */
        }
      }
      throw error;
    }
  }
  function requirePlotAbi() {
    check();
    if (!plotSupported()) throw Error('ChartSeriesPlotUnavailable');
  }
  return {
    chartSeriesStructureVersion() {
      check();
      return supported() ? 1 : 0;
    },
    chartSeriesPlotVersion() {
      check();
      return plotSupported() ? 1 : 0;
    },
    discoverChartSeriesPlots(input) {
      requirePlotAbi();
      const { section, wrapper } = checkedChartSeriesStructureTarget(input);
      return output(
        () => wasm[plotPrefix + 'discover'](section, wrapper),
        checkedChartSeriesPlotDiscovery,
      );
    },
    captureChartSeriesPlot(input) {
      requirePlotAbi();
      const { section, wrapper, plotNode, chartSha256 } = checkedChartSeriesPlotTarget(input);
      return capture(
        () =>
          memory.withBytes(Uint8Array.from(chartSha256), (ptr, len) =>
            wasm[plotPrefix + 'capture'](section, wrapper, plotNode, ptr, len),
          ),
        (decoded) => {
          const result = checkedChartSeriesPlotCapture(decoded);
          if (result.plotNode !== plotNode) invalid();
          return result;
        },
      );
    },
    captureChartSeriesStructure(target) {
      requireAbi();
      const { section, wrapper } = checkedChartSeriesStructureTarget(target);
      return capture(
        () => wasm[prefix + 'capture'](section, wrapper),
        checkedChartSeriesStructureCapture,
      );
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
