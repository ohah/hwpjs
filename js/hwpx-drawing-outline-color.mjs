import { ownObjectGeometryRecord as record } from './object-geometry-edit.mjs';
import { checkedHwpxDrawingDeletionTarget } from './hwpx-drawing-deletion.mjs';
import { checkedHwpxPictureDeletionLease } from './hwpx-picture-deletion.mjs';
import { applyNativeEdit } from './native-edit-outcome.mjs';

const unsigned = (n, max) => Number.isSafeInteger(n) && n >= 0 && n <= max && !Object.is(n, -0);
const rgb = (n) => unsigned(n, 0xffffff);
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });
const leaseOf = (schemaVersion, lease) =>
  checkedHwpxPictureDeletionLease({ schemaVersion, leaseKey: lease }).leaseKey;
const body = (input) => encoder.encode(JSON.stringify(input));

export function checkedHwpxDrawingOutlineColorCapture(input) {
  const value = record(input, [
    'schemaVersion',
    'lease',
    'section',
    'drawingNode',
    'historyRevision',
    'colorRgb',
  ]);
  const { schemaVersion, lease, section, drawingNode, historyRevision, colorRgb } = value;
  leaseOf(schemaVersion, lease);
  checkedHwpxDrawingDeletionTarget({ kind: 'drawing', section, drawingNode });
  if (!unsigned(historyRevision, 0xfffffffe) || !rgb(colorRgb))
    throw Error('InvalidHwpxDrawingOutlineColorCapture');
  return Object.freeze(value);
}
export function checkedHwpxDrawingOutlineColorChange(input, capture, fill = false) {
  const { expectedColorRgb, colorRgb } = record(input, ['expectedColorRgb', 'colorRgb']);
  if (!rgb(expectedColorRgb) || !rgb(colorRgb))
    throw Error(fill ? 'InvalidHwpxDrawingFillColor' : 'InvalidHwpxDrawingOutlineColor');
  if (expectedColorRgb !== capture.colorRgb)
    throw Error(fill ? 'StaleHwpxDrawingFillColorValue' : 'StaleHwpxDrawingOutlineColorValue');
  return Object.freeze({ expectedColorRgb, colorRgb });
}

function createDrawingOutlineColorApi({ wasm, memory, check }, format, fill = false) {
  const prefix = format + '_edit_';
  const scope = prefix + (fill ? 'drawing_fill_color_' : 'drawing_outline_color_');
  const label =
    (format === 'hwp5' ? 'Hwp5' : 'Hwpx') + (fill ? 'DrawingFillColor' : 'DrawingOutlineColor');
  const version = wasm[scope + 'version'],
    capture = wasm[scope + 'capture'],
    apply = wasm[scope + 'apply'],
    release = wasm[scope + 'release'];
  let active;
  function available() {
    check();
    return (
      [version, capture, apply, release].every((fn) => typeof fn === 'function') &&
      version.length === 0 &&
      capture.length === 2 &&
      apply.length === 2 &&
      release.length === 2 &&
      version() === 1
    );
  }
  function requireAbi() {
    if (!available()) throw Error(label + 'Unavailable');
  }
  const releaseKey = (lease) => memory.withBytes(body({ schemaVersion: 1, lease }), release) === 1;
  return {
    version: () => (available() ? 1 : 0),
    capture(input) {
      requireAbi();
      const { section, drawingNode } = checkedHwpxDrawingDeletionTarget(input);
      if (active) {
        const { lease } = active;
        active = undefined;
        releaseKey(lease);
      }
      let lease;
      try {
        try {
          if (capture(section, drawingNode) !== 1) throw memory.error();
          const len = wasm[prefix + 'output_len']();
          if (!Number.isSafeInteger(len) || len < 1 || len > 4096)
            throw Error('Invalid' + label + 'Capture');
          const raw = JSON.parse(decoder.decode(memory.copy(wasm[prefix + 'output_ptr'](), len)));
          lease = leaseOf(raw?.schemaVersion, raw?.lease);
          const observed = checkedHwpxDrawingOutlineColorCapture(raw);
          if (observed.section !== section || observed.drawingNode !== drawingNode)
            throw Error(label + 'BindingMismatch');
          active = observed;
        } finally {
          wasm[prefix + 'output_free']();
        }
      } catch (error) {
        active = undefined;
        if (lease !== undefined) {
          try {
            releaseKey(lease);
          } catch {
            /* Preserve capture error. */
          }
        }
        throw error;
      }
      return active;
    },
    apply(lease, input) {
      requireAbi();
      if (!active || active.lease !== lease) throw Error('Stale' + label + 'Capture');
      const change = checkedHwpxDrawingOutlineColorChange(input, active, fill);
      return applyNativeEdit(
        memory,
        body({ schemaVersion: 1, lease, ...change }),
        (ptr, len) => {
          active = undefined;
          return apply(ptr, len);
        },
        'Invalid' + label + 'Outcome',
      );
    },
    release(lease) {
      requireAbi();
      if (!active || active.lease !== lease) return false;
      active = undefined;
      return releaseKey(lease);
    },
  };
}

export function createHwpxDrawingOutlineColorApi(options) {
  const api = createDrawingOutlineColorApi(options, 'hwpx');
  return {
    hwpxDrawingOutlineColorVersion: api.version,
    captureHwpxDrawingOutlineColor: api.capture,
    applyHwpxDrawingOutlineColor: api.apply,
    releaseHwpxDrawingOutlineColor: api.release,
  };
}

export function createHwp5DrawingOutlineColorApi(options) {
  const api = createDrawingOutlineColorApi(options, 'hwp5');
  return {
    hwp5DrawingOutlineColorVersion: api.version,
    captureHwp5DrawingOutlineColor: api.capture,
    applyHwp5DrawingOutlineColor: api.apply,
    releaseHwp5DrawingOutlineColor: api.release,
  };
}

export function createHwpxDrawingFillColorApi(options) {
  const api = createDrawingOutlineColorApi(options, 'hwpx', true);
  return {
    hwpxDrawingFillColorVersion: api.version,
    captureHwpxDrawingFillColor: api.capture,
    applyHwpxDrawingFillColor: api.apply,
    releaseHwpxDrawingFillColor: api.release,
  };
}

export function createHwp5DrawingFillColorApi(options) {
  const api = createDrawingOutlineColorApi(options, 'hwp5', true);
  return {
    hwp5DrawingFillColorVersion: api.version,
    captureHwp5DrawingFillColor: api.capture,
    applyHwp5DrawingFillColor: api.apply,
    releaseHwp5DrawingFillColor: api.release,
  };
}
