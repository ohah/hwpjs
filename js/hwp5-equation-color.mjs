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

const formatLabel = (format) => (format === 'hwp5' ? 'Hwp5' : 'Hwpx');
function checkedEquationColorCapture(input, format) {
  const fields = [
    'schemaVersion',
    'lease',
    'section',
    'equationNode',
    'historyRevision',
    'colorRgb',
  ];
  const hwp5 = format === 'hwp5';
  const value = record(input, hwp5 ? [...fields, 'layout'] : fields);
  const { schemaVersion, lease, section, equationNode, layout, historyRevision, colorRgb } = value;
  leaseOf(schemaVersion, lease);
  checkedHwpxEquationDeletionTarget({ kind: 'equation', section, equationNode });
  if (
    (hwp5 && layout !== 'version-only') ||
    !unsigned(historyRevision, 0xfffffffe) ||
    !rgb(colorRgb)
  )
    throw Error('Invalid' + formatLabel(format) + 'EquationColorCapture');
  return Object.freeze(value);
}
export const checkedHwp5EquationColorCapture = (input) =>
  checkedEquationColorCapture(input, 'hwp5');
export const checkedHwpxEquationColorCapture = (input) =>
  checkedEquationColorCapture(input, 'hwpx');

export function checkedHwp5EquationColorChange(input, capture, format = 'hwp5') {
  const { expectedColorRgb, colorRgb } = record(input, ['expectedColorRgb', 'colorRgb']);
  if (!rgb(expectedColorRgb) || !rgb(colorRgb))
    throw Error('Invalid' + formatLabel(format) + 'EquationColor');
  if (expectedColorRgb !== capture.colorRgb)
    throw Error('Stale' + formatLabel(format) + 'EquationColorValue');
  return Object.freeze({ expectedColorRgb, colorRgb });
}

function createEquationColorApi({ wasm, memory, check }, format) {
  const prefix = format + '_edit_';
  const eq = prefix + 'equation_color_';
  const label = formatLabel(format) + 'EquationColor';
  const hwp5 = format === 'hwp5';
  const version = wasm[eq + 'version'],
    capture = wasm[eq + 'capture'],
    apply = wasm[eq + 'apply'],
    release = wasm[eq + 'release'];
  let active;
  function available() {
    check();
    return (
      [version, capture, apply, release].every((fn) => typeof fn === 'function') &&
      version.length === 0 &&
      capture.length === (hwp5 ? 3 : 2) &&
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
      const { section, equationNode } = checkedHwpxEquationDeletionTarget(input);
      if (active) {
        const { lease } = active;
        active = undefined;
        releaseKey(lease);
      }
      let lease;
      try {
        try {
          if ((hwp5 ? capture(section, equationNode, 0) : capture(section, equationNode)) !== 1)
            throw memory.error();
          const len = wasm[prefix + 'output_len']();
          if (!Number.isSafeInteger(len) || len < 1 || len > 4096)
            throw Error('Invalid' + label + 'Capture');
          const raw = JSON.parse(decoder.decode(memory.copy(wasm[prefix + 'output_ptr'](), len)));
          lease = leaseOf(raw?.schemaVersion, raw?.lease);
          const observed = checkedEquationColorCapture(raw, format);
          if (observed.section !== section || observed.equationNode !== equationNode)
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
      const change = checkedHwp5EquationColorChange(input, active, format);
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

export function createHwp5EquationColorApi(options) {
  const api = createEquationColorApi(options, 'hwp5');
  return {
    hwp5EquationColorVersion: api.version,
    captureHwp5EquationColor: api.capture,
    applyHwp5EquationColor: api.apply,
    releaseHwp5EquationColor: api.release,
  };
}
export function createHwpxEquationColorApi(options) {
  const api = createEquationColorApi(options, 'hwpx');
  return {
    hwpxEquationColorVersion: api.version,
    captureHwpxEquationColor: api.capture,
    applyHwpxEquationColor: api.apply,
    releaseHwpxEquationColor: api.release,
  };
}
