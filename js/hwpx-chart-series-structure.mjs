import { parseChartDecimal } from './chart-create-decimal.mjs';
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

export function checkedChartSeriesXYCapture(input) {
  const {
    schemaVersion,
    leaseKey: key,
    plotKind,
    scatterStyle,
    series,
    maxAdditionalPoints,
  } = record(input, [
    'schemaVersion',
    'leaseKey',
    'plotKind',
    'scatterStyle',
    'series',
    'maxAdditionalPoints',
  ]);
  const bubble = plotKind === 'bubbleChart';
  const stride = bubble ? 3 : 2;
  if (
    schemaVersion !== 1 ||
    (bubble
      ? scatterStyle !== null
      : plotKind !== 'scatterChart' ||
        !['none', 'marker', 'line', 'lineMarker', 'smooth', 'smoothMarker'].includes(scatterStyle))
  )
    invalid();
  let used = 0;
  const seen = new Set();
  const rows = list(series, 64, (entry) => {
    const { idx, name, pointCount } = record(entry, ['idx', 'name', 'pointCount']);
    if (seen.has(uint(idx)) || uint(pointCount) < 1 || pointCount > 4096) invalid();
    seen.add(idx);
    used += pointCount * stride;
    return Object.freeze({ idx, name: text(name), pointCount });
  });
  const limit =
    rows.length === 64 || seen.has(0xffffffff)
      ? 0
      : Math.min(4096, Math.floor((16384 - used) / stride));
  if (used > 16384 || uint(maxAdditionalPoints) > limit) invalid();
  return Object.freeze({
    schemaVersion,
    leaseKey: leaseKey(key),
    plotKind,
    scatterStyle,
    series: rows,
    maxAdditionalPoints,
  });
}

export function checkedChartSeriesXYChange(input, capture) {
  const change = record(input, ['add', 'remove'], []);
  if (Object.keys(change).length !== 1) invalid();
  if (Object.hasOwn(change, 'remove')) {
    const remove = uint(change.remove);
    if (capture.series.length < 2 || !capture.series.some((row) => row.idx === remove)) invalid();
    return Object.freeze({ remove });
  }
  const { name, points } = record(change.add, ['name', 'points']);
  const bubble = capture.plotKind === 'bubbleChart';
  return Object.freeze({
    add: Object.freeze({
      name: text(name),
      points: list(points, capture.maxAdditionalPoints, (inputPoint) => {
        const point = record(inputPoint, bubble ? ['x', 'y', 'size'] : ['x', 'y']);
        const x = numeric(point.x);
        const y = numeric(point.y);
        if (!bubble) return Object.freeze({ x, y });
        const size = numeric(point.size);
        if (parseChartDecimal(size).negative) invalid();
        return Object.freeze({ x, y, size });
      }),
    }),
  });
}

const extendedCategoryMinimum = Object.freeze({
  radarChart: 1,
  surfaceChart: 2,
  surface3DChart: 2,
  bar3DChart: 1,
  line3DChart: 1,
  area3DChart: 1,
});
const isExtendedCategorical = (kind) =>
  typeof kind === 'string' && Object.hasOwn(extendedCategoryMinimum, kind);
const minSeries = (kind) => (kind === 'surfaceChart' || kind === 'surface3DChart' ? 2 : 1);

export function checkedChartSeriesStructureChangeForCapture(input, capture) {
  const change = checkedChartSeriesStructureChange(input);
  if (
    isExtendedCategorical(capture.plotKind) &&
    ('add' in change
      ? change.add.values.length !== capture.categories.length
      : capture.series.length <= minSeries(capture.plotKind) ||
        !capture.series.some((row) => row.idx === change.remove))
  )
    invalid();
  return change;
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
    !(plotScoped
      ? ['barChart', 'lineChart'].includes(capture.plotKind)
      : ['barChart', 'lineChart', 'areaChart', 'doughnutChart'].includes(capture.plotKind) ||
        isExtendedCategorical(capture.plotKind))
  )
    invalid();
  const categories = list(capture.categories, 4096, text);
  const seen = new Set();
  const series = list(capture.series, 64, (entry) => {
    const { idx, name } = record(entry, ['idx', 'name']);
    uint(idx);
    if (seen.has(idx)) invalid();
    seen.add(idx);
    return Object.freeze({ idx, name: text(name) });
  });
  if (
    isExtendedCategorical(capture.plotKind) &&
    (categories.length < extendedCategoryMinimum[capture.plotKind] ||
      series.length < minSeries(capture.plotKind))
  )
    invalid();
  return Object.freeze({
    schemaVersion: 1,
    leaseKey: leaseKey(capture.leaseKey),
    plotKind: capture.plotKind,
    ...(plotScoped ? { plotNode: uint(capture.plotNode) } : {}),
    categories,
    series,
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
      if (boundCapture?.leaseKey === key) boundCapture = undefined;
      return true;
    });
  }
  let boundCapture;
  function xySupported() {
    try {
      return (
        supported() &&
        typeof wasm[prefix + 'xy_version'] === 'function' &&
        wasm[prefix + 'xy_version'].length === 0 &&
        typeof wasm[prefix + 'xy_capture'] === 'function' &&
        wasm[prefix + 'xy_capture'].length === 2 &&
        wasm[prefix + 'xy_version']() === 1
      );
    } catch {
      return false;
    }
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
    chartSeriesStructureXYVersion() {
      check();
      return xySupported() ? 1 : 0;
    },
    captureChartSeriesStructureXY(input) {
      check();
      if (!xySupported()) throw Error('ChartSeriesStructureXYUnavailable');
      const { section, wrapper } = checkedChartSeriesStructureTarget(input);
      boundCapture = undefined;
      boundCapture = capture(
        () => wasm[prefix + 'xy_capture'](section, wrapper),
        checkedChartSeriesXYCapture,
      );
      return boundCapture;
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
      boundCapture = undefined;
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
      boundCapture = undefined;
      const result = capture(
        () => wasm[prefix + 'capture'](section, wrapper),
        checkedChartSeriesStructureCapture,
      );
      if (isExtendedCategorical(result.plotKind)) boundCapture = result;
      return result;
    },
    applyChartSeriesStructure(key, input) {
      requireAbi();
      const keyBytes = encoder.encode(leaseKey(key));
      const current = boundCapture?.leaseKey === key ? boundCapture : undefined;
      const xy = current && 'maxAdditionalPoints' in current;
      if (xy && !xySupported()) throw Error('ChartSeriesStructureXYUnavailable');
      const change = xy
        ? checkedChartSeriesXYChange(input, current)
        : current
          ? checkedChartSeriesStructureChangeForCapture(input, current)
          : checkedChartSeriesStructureChange(input);
      const bytes = encoder.encode(JSON.stringify({ schemaVersion: 1, ...change }));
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
          if (current) boundCapture = undefined;
          const code = wasm[prefix + 'apply'](keyPtr, keyLen, ptr, len);
          return code === 2 ? -1 : code;
        },
        'InvalidChartSeriesStructureOutcome',
      );
    },
    releaseChartSeriesStructure: release,
  };
}
