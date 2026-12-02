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
import { applyNativeEdit } from './native-edit-outcome.mjs';
import { renderHwp5ChartCategoryStructurePreview } from '../web/preview/hwp5-chart-create-preview.mjs';

const prefix = 'hwp5_edit_chart_category_structure_';
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });
const invalid = () => {
  throw Error('InvalidHwp5ChartCategoryWire');
};
function uint(value) {
  if (!Number.isInteger(value) || value < 0 || value > 0xffffffff || Object.is(value, -0))
    invalid();
  return value;
}
function goodKey(key) {
  return (
    typeof key === 'string' &&
    /^[1-9][0-9]{0,19}$/u.test(key) &&
    !/\s/u.test(key) &&
    (key.length < 20 || key <= '18446744073709551615')
  );
}
const pixel = (value) => Number.isInteger(value) && value >= 64 && value <= 2048;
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

const request = (key, fields = {}) => ({ schemaVersion: 1, leaseKey: key, ...fields });

export function createHwp5ChartCategoryStructureApi({
  wasm,
  memory,
  check,
  output,
  u32,
  canvasProvider,
}) {
  let active;
  let busy = false;
  function available() {
    check();
    return (
      Object.entries({ version: 0, capture: 2, preview: 2, commit: 4, release: 2 }).every(
        ([name, arity]) =>
          typeof wasm[prefix + name] === 'function' && wasm[prefix + name].length === arity,
      ) &&
      typeof wasm.hwp5_edit_history_revision === 'function' &&
      wasm[prefix + 'version']() === 1 &&
      (typeof canvasProvider?.createCanvas === 'function' ||
        typeof globalThis.OffscreenCanvas === 'function')
    );
  }
  const revision = () => wasm.hwp5_edit_history_revision() >>> 0;
  function withJson(value, invoke) {
    const bytes = encoder.encode(JSON.stringify(value));
    if (bytes.length > 4 * 1024 * 1024) invalid();
    return memory.withBytes(bytes, invoke);
  }
  const release = (key) =>
    withJson(request(key), (ptr, len) => wasm[prefix + 'release'](ptr, len) === 1);
  function tryRelease(key) {
    try {
      release(key);
    } catch {
      /* Preserve the operation result. */
    }
  }
  function current(capture) {
    try {
      return active?.capture === capture && active.revision === revision() && available();
    } catch {
      return false;
    }
  }
  return {
    hwp5ChartCategoryStructureVersion: () => (available() ? 1 : 0),
    captureHwp5ChartCategories(section, controlNode) {
      if (!available() || busy) throw Error('Hwp5ChartCategoryStructureUnavailable');
      const address = [u32(section, 'section'), u32(controlNode, 'controlNode')];
      if (active) {
        const { key } = active;
        active = undefined;
        tryRelease(key);
      }
      const bytes = output(() => wasm[prefix + 'capture'](...address)).bytes;
      if (!(bytes instanceof Uint8Array) || bytes.length > 16 * 1024 * 1024) invalid();
      const parsed = JSON.parse(decoder.decode(bytes));
      const key = parsed?.leaseKey;
      try {
        const { schemaVersion, leaseKey, pixelWidth, pixelHeight, ...view } = record(parsed, [
          'schemaVersion',
          'leaseKey',
          'pixelWidth',
          'pixelHeight',
          ...captureFields,
        ]);
        if (schemaVersion !== 1 || !goodKey(leaseKey) || !pixel(pixelWidth) || !pixel(pixelHeight))
          invalid();
        const capture = checkedHwp5ChartCategoryCapture(view);
        active = {
          capture,
          key,
          revision: revision(),
          size: { width: pixelWidth, height: pixelHeight },
        };
        return capture;
      } catch (error) {
        if (goodKey(key)) tryRelease(key);
        throw error;
      }
    },
    isHwp5ChartCategoriesCurrent: current,
    releaseHwp5ChartCategories(capture) {
      if (busy || active?.capture !== capture) return false;
      check();
      const { key } = active;
      active = undefined;
      return release(key);
    },
    async editHwp5ChartCategories(capture, input) {
      if (busy || !current(capture)) throw Error('StaleChartCategoryCapture');
      const { key, size } = active;
      const change = checkedHwp5ChartCategoryChange(input, capture);
      const body = request(key, { change });
      busy = true;
      try {
        const wire = withJson(
          body,
          (ptr, len) => output(() => wasm[prefix + 'preview'](ptr, len)).bytes,
        );
        const raster = await renderHwp5ChartCategoryStructurePreview(
          wire,
          size,
          {
            current: () => current(capture),
            createCanvas: (width, height) =>
              canvasProvider
                ? canvasProvider.createCanvas(width, height)
                : new globalThis.OffscreenCanvas(width, height),
          },
          capture.profile,
        );
        if (!current(capture)) throw Error('StaleChartCategoryCapture');
        const commit = encoder.encode(
          JSON.stringify({ ...body, candidateXmlSha256: raster.source_xml_sha256 }),
        );
        if (commit.length > 4 * 1024 * 1024) invalid();
        let outcome;
        try {
          return memory.withBytes(raster.bytes, (ptr, len) => {
            outcome = applyNativeEdit(
              memory,
              commit,
              (bodyPtr, bodyLen) => {
                active = undefined;
                return wasm[prefix + 'commit'](bodyPtr, bodyLen, ptr, len);
              },
              'InvalidHwp5ChartCategoryResult',
            );
            return outcome;
          });
        } catch (error) {
          if (!outcome) throw error;
          return {
            ...outcome,
            cleanupError: error?.message || String(error),
            refreshRequired: true,
          };
        }
      } finally {
        busy = false;
        if (active?.capture === capture) {
          active = undefined;
          tryRelease(key);
        }
      }
    },
  };
}
