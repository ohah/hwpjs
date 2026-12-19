import { ownObjectGeometryRecord as record } from './object-geometry-edit.mjs';
import { applyNativeEdit } from './native-edit-outcome.mjs';

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });
function goodKey(key) {
  return (
    typeof key === 'string' &&
    /^[1-9][0-9]{0,19}$/u.test(key) &&
    !/\s/u.test(key) &&
    (key.length < 20 || key <= '18446744073709551615')
  );
}
const pixel = (value) => Number.isInteger(value) && value >= 64 && value <= 2048;
const request = (key, fields = {}) => ({ schemaVersion: 1, leaseKey: key, ...fields });

export function createHwp5ChartStructureApi({
  wasm,
  memory,
  check,
  output,
  u32,
  canvasProvider,
  sourceEpoch,
  kind,
  captureFields,
  validateCapture,
  validateChange,
  render,
}) {
  const prefix = 'hwp5_edit_chart_' + kind + '_structure_';
  const feature = kind === 'point' ? 'Point' : 'Category';
  const unavailable = 'Hwp5Chart' + feature + 'StructureUnavailable';
  const stale = 'StaleChart' + feature + 'Capture';
  const invalid = () => {
    throw Error('InvalidHwp5Chart' + feature + 'Wire');
  };
  let active;
  let busy = false;
  function available() {
    check();
    return (
      Object.entries({ version: 0, capture: 2, preview: 2, commit: 4, release: 2 }).every(
        ([name, arity]) =>
          typeof wasm[prefix + name] === 'function' && wasm[prefix + name].length === arity,
      ) &&
      typeof sourceEpoch === 'function' &&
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
      return (
        active?.capture === capture &&
        active.revision === revision() &&
        available() &&
        active.epoch === sourceEpoch(active.section)
      );
    } catch {
      return false;
    }
  }
  return {
    version: () => (available() ? 1 : 0),
    capture(section, controlNode) {
      if (!available() || busy) throw Error(unavailable);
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
        const capture = validateCapture(view);
        active = {
          capture,
          key,
          section: address[0],
          epoch: sourceEpoch(address[0]),
          revision: revision(),
          size: { width: pixelWidth, height: pixelHeight },
        };
        return capture;
      } catch (error) {
        if (goodKey(key)) tryRelease(key);
        throw error;
      }
    },
    current: current,
    release(capture) {
      if (busy || active?.capture !== capture) return false;
      check();
      const { key } = active;
      active = undefined;
      return release(key);
    },
    async edit(capture, input) {
      if (busy || !current(capture)) throw Error(stale);
      const { key, size } = active;
      const change = validateChange(input, capture);
      const body = request(key, { change });
      busy = true;
      try {
        const wire = withJson(
          body,
          (ptr, len) => output(() => wasm[prefix + 'preview'](ptr, len)).bytes,
        );
        const raster = await render(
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
        if (!current(capture)) throw Error(stale);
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
                const code = wasm[prefix + 'commit'](bodyPtr, bodyLen, ptr, len);
                return kind === 'point' && code === 2 ? -1 : code;
              },
              'InvalidHwp5Chart' + feature + 'Result',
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
