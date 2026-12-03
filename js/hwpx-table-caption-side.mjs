import { ownObjectGeometryRecord as record } from './object-geometry-edit.mjs';
import { checkedHwpxPictureDeletionLease } from './hwpx-picture-deletion.mjs';
import { applyNativeEdit } from './native-edit-outcome.mjs';

const uint = (n, max = 0xffffffff) =>
  Number.isSafeInteger(n) && n >= 0 && n <= max && !Object.is(n, -0);
const sideOk = (side) => side === 'top' || side === 'bottom';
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
export function checkedHwpxTableCaptionSideCapture(input) {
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
    !sideOk(side)
  )
    throw Error('InvalidHwpxTableCaptionSideCapture');
  return Object.freeze(value);
}
export function checkedHwpxTableCaptionSideChange(input, capture) {
  const { expected, side } = record(input, ['expected', 'side']);
  if (!sideOk(expected) || !sideOk(side)) throw Error('InvalidHwpxTableCaptionSide');
  if (expected !== capture.side) throw Error('StaleHwpxTableCaptionSideValue');
  return Object.freeze({ expected, side });
}
export function createHwpxTableCaptionSideApi({ wasm, memory, check }) {
  const {
    hwpx_edit_table_caption_side_version: version,
    hwpx_edit_table_caption_side_capture: capture,
    hwpx_edit_table_caption_side_apply: apply,
    hwpx_edit_table_caption_side_release: release,
  } = wasm;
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
    if (!available()) throw Error('HwpxTableCaptionSideUnavailable');
  }
  const releaseKey = (lease) => memory.withBytes(body({ schemaVersion: 1, lease }), release) === 1;
  return {
    hwpxTableCaptionSideVersion: () => (available() ? 1 : 0),
    captureHwpxTableCaptionSide(input) {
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
          const len = wasm.hwpx_edit_output_len();
          if (!uint(len) || len === 0 || len > 4096)
            throw Error('InvalidHwpxTableCaptionSideCapture');
          const raw = JSON.parse(decoder.decode(memory.copy(wasm.hwpx_edit_output_ptr(), len)));
          lease = leaseOf(raw?.schemaVersion, raw?.lease);
          const observed = checkedHwpxTableCaptionSideCapture(raw);
          if (observed.section !== section || observed.tableNode !== tableNode)
            throw Error('HwpxTableCaptionSideBindingMismatch');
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
    applyHwpxTableCaptionSide(lease, input) {
      requireAbi();
      if (!active || active.lease !== lease) throw Error('StaleHwpxTableCaptionSideCapture');
      const change = checkedHwpxTableCaptionSideChange(input, active);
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
    releaseHwpxTableCaptionSide(lease) {
      requireAbi();
      if (!active || active.lease !== lease) return false;
      active = undefined;
      return releaseKey(lease);
    },
  };
}
