import { HWP5_CHART_LITERAL_COMBO_PROFILE } from './hwp5-chart-literal-profiles.mjs';
import { HWP5_CHART_SERIES_STRUCTURE_ABI } from './abi-schema.mjs';
import {
  checkedHwp5ChartSeriesChangeForCapture,
  checkedHwp5ChartSeriesDiscovery,
} from './hwp5-chart-series-wire.mjs';
import { ownObjectGeometryRecord as record } from './object-geometry-edit.mjs';
import { applyNativeEdit } from './native-edit-outcome.mjs';
import { renderHwp5ChartSeriesStructurePreview } from '../web/preview/hwp5-chart-create-preview.mjs';

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });
const prefix = 'hwp5_edit_chart_series_structure_';
const request = (key, fields = {}) => ({ schemaVersion: 1, leaseKey: key, ...fields });
const pixel = (value) => Number.isInteger(value) && value >= 64 && value <= 2048;

export function createHwp5ChartSeriesStructureApi({
  wasm,
  memory,
  check,
  output,
  u32,
  canvasProvider,
  sourceEpoch,
}) {
  const discoveries = new WeakMap();
  let sequence = 0;
  let active;
  let busy = false;

  const available = () => {
    check();
    return (
      Object.entries(HWP5_CHART_SERIES_STRUCTURE_ABI).every(
        ([name, shape]) =>
          typeof wasm[name] === 'function' && wasm[name].length === shape.params.length,
      ) &&
      typeof sourceEpoch === 'function' &&
      typeof wasm.hwp5_edit_history_revision === 'function' &&
      wasm[prefix + 'version']() === 1 &&
      (typeof canvasProvider?.createCanvas === 'function' ||
        typeof globalThis.OffscreenCanvas === 'function')
    );
  };
  const xySupported = () => {
    const version = wasm[prefix + 'xy_version'];
    return typeof version === 'function' && version.length === 0 && version() === 1;
  };
  const revision = () => wasm.hwp5_edit_history_revision() >>> 0;
  const withJson = (value, invoke) => {
    const bytes = encoder.encode(JSON.stringify(value));
    if (bytes.length > 4 * 1024 * 1024) throw Error('LimitExceeded');
    return memory.withBytes(bytes, invoke);
  };
  const decoded = (invoke) => JSON.parse(decoder.decode(output(invoke).bytes));
  function releaseKey(key) {
    return withJson(request(key), (ptr, len) => wasm[prefix + 'release'](ptr, len) === 1);
  }

  function tryReleaseKey(key) {
    try {
      releaseKey(key);
    } catch {
      // Cleanup cannot replace the result of the original operation.
    }
  }
  const leaseCurrent = (capture) => {
    try {
      return (
        active?.capture === capture &&
        active.revision === revision() &&
        available() &&
        active.epoch === sourceEpoch(active.section) &&
        (capture.plot.maxAppendPoints === undefined || xySupported())
      );
    } catch {
      return false;
    }
  };

  return {
    hwp5ChartSeriesStructureVersion: () => (available() ? 1 : 0),
    hwp5ChartSeriesStructureXYVersion: () => (available() && xySupported() ? 1 : 0),
    discoverHwp5ChartSeries(section, controlNode) {
      if (!available() || busy) throw Error('Hwp5ChartSeriesStructureUnavailable');
      const id = u32(section, 'section'),
        node = u32(controlNode, 'controlNode');
      const result = checkedHwp5ChartSeriesDiscovery(
        decoded(() => wasm[prefix + 'discover'](id, node)),
      );
      if (result.plots[0].maxAppendPoints !== undefined && !xySupported())
        throw Error('Hwp5ChartSeriesStructureXYUnavailable');
      discoveries.set(result, {
        section: id,
        controlNode: node,
        revision: revision(),
        epoch: sourceEpoch(id),
        sequence,
      });
      return result;
    },
    captureHwp5ChartSeries(discovery, plot) {
      const source = discoveries.get(discovery);
      if (
        !available() ||
        busy ||
        !source ||
        source.sequence !== sequence ||
        source.revision !== revision() ||
        source.epoch !== sourceEpoch(source.section) ||
        !discovery.plots.includes(plot) ||
        (plot.maxAppendPoints !== undefined && !xySupported())
      )
        throw Error('StaleChartSeriesDiscovery');
      active = undefined;
      const response = decoded(() =>
        wasm[prefix + 'capture'](source.section, source.controlNode, plot.plotNode),
      );
      const key = response?.leaseKey;
      const validKey =
        typeof key === 'string' &&
        /^[1-9][0-9]{0,19}$/u.test(key) &&
        !/\s/u.test(key) &&
        (key.length < 20 || key <= '18446744073709551615');
      try {
        const { schemaVersion, pixelWidth, pixelHeight } = record(response, [
          'schemaVersion',
          'leaseKey',
          'pixelWidth',
          'pixelHeight',
        ]);
        if (schemaVersion !== 1 || !validKey || !pixel(pixelWidth) || !pixel(pixelHeight))
          throw Error('InvalidHwp5ChartSeriesCapture');
        const capture = Object.freeze({ categories: discovery.categories, plot });
        active = {
          capture,
          expectedProfile:
            discovery.plots.length === 2 ? HWP5_CHART_LITERAL_COMBO_PROFILE : plot.profile,
          key,
          section: source.section,
          epoch: source.epoch,
          revision: source.revision,
          size: { width: pixelWidth, height: pixelHeight },
        };
        return capture;
      } catch (error) {
        if (validKey) tryReleaseKey(key);
        throw error;
      }
    },
    isHwp5ChartSeriesCurrent: leaseCurrent,
    releaseHwp5ChartSeries(capture) {
      if (busy || active?.capture !== capture) return false;
      check();
      const { key } = active;
      active = undefined;
      return releaseKey(key);
    },
    async editHwp5ChartSeries(capture, input) {
      if (busy || !leaseCurrent(capture)) throw Error('StaleChartSeriesCapture');
      const { key, size, expectedProfile } = active;
      const change = checkedHwp5ChartSeriesChangeForCapture(input, capture);
      const body = request(key, { change });
      busy = true;
      try {
        const wire = withJson(
          body,
          (ptr, len) => output(() => wasm[prefix + 'preview'](ptr, len)).bytes,
        );
        const raster = await renderHwp5ChartSeriesStructurePreview(
          wire,
          size,
          {
            current: () => leaseCurrent(capture),
            createCanvas: (width, height) =>
              canvasProvider
                ? canvasProvider.createCanvas(width, height)
                : new globalThis.OffscreenCanvas(width, height),
          },
          expectedProfile,
        );
        if (!leaseCurrent(capture)) throw Error('StaleChartSeriesCapture');
        const commit = encoder.encode(
          JSON.stringify({ ...body, candidateXmlSha256: raster.source_xml_sha256 }),
        );
        if (commit.length > 4 * 1024 * 1024) throw Error('LimitExceeded');
        active = undefined;
        sequence++;
        let outcome;
        try {
          return memory.withBytes(raster.bytes, (png, size) => {
            outcome = applyNativeEdit(
              memory,
              commit,
              (ptr, len) => wasm[prefix + 'commit'](ptr, len, png, size),
              'InvalidHwp5ChartSeriesResult',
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
          tryReleaseKey(key);
        }
      }
    },
  };
}
