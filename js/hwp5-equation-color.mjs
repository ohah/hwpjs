import { ownObjectGeometryRecord as record } from './object-geometry-edit.mjs';
import { checkedHwpxEquationDeletionTarget } from './hwpx-equation-deletion.mjs';
import { checkedHwpxPictureDeletionLease } from './hwpx-picture-deletion.mjs';
import { applyNativeEdit } from './native-edit-outcome.mjs';

const unsigned = (n, max) => Number.isSafeInteger(n) && n >= 0 && n <= max && !Object.is(n, -0);
const rgb = (n) => unsigned(n, 0xffffff);
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });
const leaseOf = (schemaVersion, lease) =>
  checkedHwpxPictureDeletionLease({ schemaVersion, leaseKey: lease }).leaseKey;
const body = (input) => encoder.encode(JSON.stringify(input));

export function checkedHwp5EquationColorCapture(input) {
  const { schemaVersion, lease, section, equationNode, layout, historyRevision, colorRgb } = record(
    input,
    ['schemaVersion', 'lease', 'section', 'equationNode', 'layout', 'historyRevision', 'colorRgb'],
  );
  leaseOf(schemaVersion, lease);
  checkedHwpxEquationDeletionTarget({ kind: 'equation', section, equationNode });
  if (layout !== 'version-only' || !unsigned(historyRevision, 0xfffffffe) || !rgb(colorRgb))
    throw Error('InvalidHwp5EquationColorCapture');
  return Object.freeze({
    schemaVersion,
    lease,
    section,
    equationNode,
    layout,
    historyRevision,
    colorRgb,
  });
}

export function checkedHwp5EquationColorChange(input, capture) {
  const { expectedColorRgb, colorRgb } = record(input, ['expectedColorRgb', 'colorRgb']);
  if (!rgb(expectedColorRgb) || !rgb(colorRgb)) throw Error('InvalidHwp5EquationColor');
  if (expectedColorRgb !== capture.colorRgb) throw Error('StaleHwp5EquationColorValue');
  return Object.freeze({ expectedColorRgb, colorRgb });
}

export function createHwp5EquationColorApi({ wasm, memory, check }) {
  const {
    hwp5_edit_equation_color_version: version,
    hwp5_edit_equation_color_capture: capture,
    hwp5_edit_equation_color_apply: apply,
    hwp5_edit_equation_color_release: release,
  } = wasm;
  let active;
  function available() {
    check();
    return (
      [version, capture, apply, release].every((fn) => typeof fn === 'function') &&
      version.length === 0 &&
      capture.length === 3 &&
      apply.length === 2 &&
      release.length === 2 &&
      version() === 1
    );
  }
  function requireAbi() {
    if (!available()) throw Error('Hwp5EquationColorUnavailable');
  }
  const releaseKey = (lease) => memory.withBytes(body({ schemaVersion: 1, lease }), release) === 1;
  return {
    hwp5EquationColorVersion: () => (available() ? 1 : 0),
    captureHwp5EquationColor(input) {
      requireAbi();
      const { section, equationNode } = checkedHwpxEquationDeletionTarget(input);
      if (active) {
        const { lease } = active;
        active = undefined;
        releaseKey(lease);
      }
      let lease;
      try {
        try {
          if (capture(section, equationNode, 0) !== 1) throw memory.error();
          const len = wasm.hwp5_edit_output_len();
          if (!Number.isSafeInteger(len) || len < 1 || len > 4096)
            throw Error('InvalidHwp5EquationColorCapture');
          const raw = JSON.parse(decoder.decode(memory.copy(wasm.hwp5_edit_output_ptr(), len)));
          lease = leaseOf(raw?.schemaVersion, raw?.lease);
          const observed = checkedHwp5EquationColorCapture(raw);
          if (observed.section !== section || observed.equationNode !== equationNode)
            throw Error('Hwp5EquationColorBindingMismatch');
          active = observed;
        } finally {
          wasm.hwp5_edit_output_free();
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
    applyHwp5EquationColor(lease, input) {
      requireAbi();
      if (!active || active.lease !== lease) throw Error('StaleHwp5EquationColorCapture');
      const change = checkedHwp5EquationColorChange(input, active);
      return applyNativeEdit(
        memory,
        body({ schemaVersion: 1, lease, ...change }),
        (ptr, len) => {
          active = undefined;
          return apply(ptr, len);
        },
        'InvalidHwp5EquationColorOutcome',
      );
    },
    releaseHwp5EquationColor(lease) {
      requireAbi();
      if (!active || active.lease !== lease) return false;
      active = undefined;
      return releaseKey(lease);
    },
  };
}
