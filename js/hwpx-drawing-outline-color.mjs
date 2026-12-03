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
export function checkedHwpxDrawingOutlineColorChange(input, capture) {
  const { expectedColorRgb, colorRgb } = record(input, ['expectedColorRgb', 'colorRgb']);
  if (!rgb(expectedColorRgb) || !rgb(colorRgb)) throw Error('InvalidHwpxDrawingOutlineColor');
  if (expectedColorRgb !== capture.colorRgb) throw Error('StaleHwpxDrawingOutlineColorValue');
  return Object.freeze({ expectedColorRgb, colorRgb });
}

export function createHwpxDrawingOutlineColorApi({ wasm, memory, check }) {
  const {
    hwpx_edit_drawing_outline_color_version: version,
    hwpx_edit_drawing_outline_color_capture: capture,
    hwpx_edit_drawing_outline_color_apply: apply,
    hwpx_edit_drawing_outline_color_release: release,
  } = wasm;
  const label = 'HwpxDrawingOutlineColor';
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
    hwpxDrawingOutlineColorVersion: () => (available() ? 1 : 0),
    captureHwpxDrawingOutlineColor(input) {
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
          const len = wasm.hwpx_edit_output_len();
          if (!Number.isSafeInteger(len) || len < 1 || len > 4096)
            throw Error('Invalid' + label + 'Capture');
          const raw = JSON.parse(decoder.decode(memory.copy(wasm.hwpx_edit_output_ptr(), len)));
          lease = leaseOf(raw?.schemaVersion, raw?.lease);
          const observed = checkedHwpxDrawingOutlineColorCapture(raw);
          if (observed.section !== section || observed.drawingNode !== drawingNode)
            throw Error(label + 'BindingMismatch');
          active = observed;
        } finally {
          wasm.hwpx_edit_output_free();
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
    applyHwpxDrawingOutlineColor(lease, input) {
      requireAbi();
      if (!active || active.lease !== lease) throw Error('Stale' + label + 'Capture');
      const change = checkedHwpxDrawingOutlineColorChange(input, active);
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
    releaseHwpxDrawingOutlineColor(lease) {
      requireAbi();
      if (!active || active.lease !== lease) return false;
      active = undefined;
      return releaseKey(lease);
    },
  };
}
