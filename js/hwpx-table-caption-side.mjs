import { ownObjectGeometryRecord as record } from './object-geometry-edit.mjs';
import { checkedHwpxPictureDeletionLease } from './hwpx-picture-deletion.mjs';
import { applyNativeEdit } from './native-edit-outcome.mjs';

const uint = (n, max = 0xffffffff) =>
  Number.isSafeInteger(n) && n >= 0 && n <= max && !Object.is(n, -0);
const sideOk = (side, lateral) =>
  lateral ? side === 'left' || side === 'right' : side === 'top' || side === 'bottom';
const decoder = new TextDecoder('utf-8', { fatal: true });
const encoder = new TextEncoder();
const body = (input) => encoder.encode(JSON.stringify(input));
const leaseOf = (schemaVersion, lease) =>
  checkedHwpxPictureDeletionLease({ schemaVersion, leaseKey: lease }).leaseKey;
export function checkedHwpxTableCaptionSideTarget(input) {
  const { kind, section, tableNode } = record(input, ['kind', 'section', 'tableNode']);
  if (kind !== 'table' || !uint(section) || !uint(tableNode))
    throw Error('InvalidHwpxTableCaptionSideTarget');
  return Object.freeze({ kind, section, tableNode });
}
function checkedTableCaptionCapture(input, lateral) {
  const value = record(input, [
    'schemaVersion',
    'lease',
    'section',
    'tableNode',
    'captionNode',
    'historyRevision',
    'side',
  ]);
  const { schemaVersion, lease, section, tableNode, captionNode, historyRevision, side } = value;
  leaseOf(schemaVersion, lease);
  if (
    !uint(section) ||
    !uint(tableNode) ||
    !uint(captionNode) ||
    !uint(historyRevision, 0xfffffffe) ||
    !sideOk(side, lateral)
  )
    throw Error('InvalidHwpxTableCaptionSideCapture');
  return Object.freeze(value);
}
function checkedTableCaptionChange(input, capture, lateral) {
  const { expected, side } = record(input, ['expected', 'side']);
  if (!sideOk(expected, lateral) || !sideOk(side, lateral))
    throw Error('InvalidHwpxTableCaptionSide');
  if (expected !== capture.side) throw Error('StaleHwpxTableCaptionSideValue');
  return Object.freeze({ expected, side });
}
export const checkedHwpxTableCaptionSideCapture = (input) =>
  checkedTableCaptionCapture(input, false);
export const checkedHwpxTableCaptionLateralCapture = (input) =>
  checkedTableCaptionCapture(input, true);
export const checkedHwpxTableCaptionSideChange = (input, capture) =>
  checkedTableCaptionChange(input, capture, false);
export const checkedHwpxTableCaptionLateralChange = (input, capture) =>
  checkedTableCaptionChange(input, capture, true);
function createTableCaptionSideApi({ wasm, memory, check }, format, lateral = false) {
  const prefix = format + '_edit_';
  const label =
    (format === 'hwp5' ? 'Hwp5' : 'Hwpx') + (lateral ? 'TableCaptionLateral' : 'TableCaptionSide');
  const scope = prefix + (lateral ? 'table_caption_lateral_' : 'table_caption_side_');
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
      const { section, tableNode } = checkedHwpxTableCaptionSideTarget(input);
      if (active) {
        const { lease } = active;
        active = undefined;
        releaseKey(lease);
      }
      let lease;
      try {
        try {
          if (capture(section, tableNode) !== 1) throw memory.error();
          const len = wasm[prefix + 'output_len']();
          if (!uint(len) || len === 0 || len > 4096)
            throw Error('InvalidHwpxTableCaptionSideCapture');
          const raw = JSON.parse(decoder.decode(memory.copy(wasm[prefix + 'output_ptr'](), len)));
          lease = leaseOf(raw?.schemaVersion, raw?.lease);
          const observed = checkedTableCaptionCapture(raw, lateral);
          if (observed.section !== section || observed.tableNode !== tableNode)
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
      const change = checkedTableCaptionChange(input, active, lateral);
      return applyNativeEdit(
        memory,
        body({ schemaVersion: 1, lease, ...change }),
        (ptr, len) => {
          active = undefined;
          return apply(ptr, len);
        },
        'InvalidHwpxTableCaptionSideOutcome',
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

export function createHwpxTableCaptionSideApi(options) {
  const api = createTableCaptionSideApi(options, 'hwpx');
  return {
    hwpxTableCaptionSideVersion: api.version,
    captureHwpxTableCaptionSide: api.capture,
    applyHwpxTableCaptionSide: api.apply,
    releaseHwpxTableCaptionSide: api.release,
  };
}

export function createHwp5TableCaptionSideApi(options) {
  const api = createTableCaptionSideApi(options, 'hwp5');
  return {
    hwp5TableCaptionSideVersion: api.version,
    captureHwp5TableCaptionSide: api.capture,
    applyHwp5TableCaptionSide: api.apply,
    releaseHwp5TableCaptionSide: api.release,
  };
}

export function createHwpxTableCaptionLateralApi(options) {
  const api = createTableCaptionSideApi(options, 'hwpx', true);
  return {
    hwpxTableCaptionLateralVersion: api.version,
    captureHwpxTableCaptionLateral: api.capture,
    applyHwpxTableCaptionLateral: api.apply,
    releaseHwpxTableCaptionLateral: api.release,
  };
}

export function createHwp5TableCaptionLateralApi(options) {
  const api = createTableCaptionSideApi(options, 'hwp5', true);
  return {
    hwp5TableCaptionLateralVersion: api.version,
    captureHwp5TableCaptionLateral: api.capture,
    applyHwp5TableCaptionLateral: api.apply,
    releaseHwp5TableCaptionLateral: api.release,
  };
}
