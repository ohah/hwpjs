import { ownObjectGeometryRecord as record } from './object-geometry-edit.mjs';
import { checkedHwpxDrawingDeletionTarget } from './hwpx-drawing-deletion.mjs';
import { checkedHwpxPictureDeletionLease } from './hwpx-picture-deletion.mjs';
import { applyNativeEdit } from './native-edit-outcome.mjs';

const fields = ['left', 'right', 'top', 'bottom'];
const uint = (n) => Number.isSafeInteger(n) && n >= 0 && n <= 0xffffffff && !Object.is(n, -0);
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

function checkedMargins(value) {
  const margins = record(value, fields);
  if (!fields.every((key) => uint(margins[key]))) throw Error('InvalidTextboxInnerInsets');
  return Object.freeze(margins);
}

export function checkedHwpxTextboxInnerInsetsCapture(input) {
  const { schemaVersion, leaseKey, margins, width, height } = record(input, [
    'schemaVersion',
    'leaseKey',
    'margins',
    'width',
    'height',
  ]);
  const lease = checkedHwpxPictureDeletionLease({ schemaVersion, leaseKey });
  if (!uint(width) || !uint(height) || !width || !height)
    throw Error('InvalidTextboxInnerInsetsFrame');
  return Object.freeze({ ...lease, margins: checkedMargins(margins), width, height });
}

export function checkedHwpxTextboxInnerInsetsChange(input, capture) {
  const body = record(input, ['expected', 'margins']);
  const expected = checkedMargins(body.expected),
    margins = checkedMargins(body.margins);
  if (!fields.every((key) => expected[key] === capture.margins[key]))
    throw Error('StaleTextboxInnerInsetsMargins');
  if (
    margins.left + margins.right >= capture.width ||
    margins.top + margins.bottom >= capture.height
  )
    throw Error('InvalidTextboxInnerInsetsFrame');
  return Object.freeze({ expected, margins });
}

export function createHwpxTextboxInnerInsetsApi({ wasm, memory, check }) {
  const {
    hwpx_edit_textbox_inner_insets_version: version,
    hwpx_edit_textbox_inner_insets_capture: capture,
    hwpx_edit_set_textbox_inner_insets: apply,
    hwpx_edit_textbox_inner_insets_release: release,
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
    if (!available()) throw Error('HwpxTextboxInnerInsetsUnavailable');
  }
  function releaseKey(leaseKey) {
    const body = checkedHwpxPictureDeletionLease({ schemaVersion: 1, leaseKey });
    return memory.withBytes(encoder.encode(JSON.stringify(body)), release) === 1;
  }
  return {
    hwpxTextboxInnerInsetsVersion: () => (available() ? 1 : 0),
    captureHwpxTextboxInnerInsets(input) {
      requireAbi();
      const target = checkedHwpxDrawingDeletionTarget(input);
      if (active) {
        const { leaseKey } = active;
        active = undefined;
        releaseKey(leaseKey);
      }
      let leaseKey;
      try {
        try {
          if (capture(target.section, target.drawingNode) !== 1) throw memory.error();
          const len = wasm.hwpx_edit_output_len();
          if (!Number.isSafeInteger(len) || len < 1 || len > 4096)
            throw Error('InvalidTextboxInnerInsetsCapture');
          const raw = JSON.parse(decoder.decode(memory.copy(wasm.hwpx_edit_output_ptr(), len)));
          ({ leaseKey } = checkedHwpxPictureDeletionLease({
            schemaVersion: raw?.schemaVersion,
            leaseKey: raw?.leaseKey,
          }));
          active = checkedHwpxTextboxInnerInsetsCapture(raw);
        } finally {
          wasm.hwpx_edit_output_free();
        }
      } catch (error) {
        active = undefined;
        if (leaseKey !== undefined) {
          try {
            releaseKey(leaseKey);
          } catch {
            /* Preserve capture error. */
          }
        }
        throw error;
      }
      return active;
    },
    applyHwpxTextboxInnerInsets(leaseKey, input) {
      requireAbi();
      if (active?.leaseKey !== leaseKey || !active)
        throw Error('StaleHwpxTextboxInnerInsetsCapture');
      const change = checkedHwpxTextboxInnerInsetsChange(input, active);
      return applyNativeEdit(
        memory,
        encoder.encode(JSON.stringify({ schemaVersion: 1, leaseKey, ...change })),
        (ptr, len) => {
          active = undefined;
          return apply(ptr, len);
        },
        'InvalidTextboxInnerInsetsOutcome',
      );
    },
    releaseHwpxTextboxInnerInsets(leaseKey) {
      requireAbi();
      if (!active || active.leaseKey !== leaseKey) return false;
      active = undefined;
      return releaseKey(leaseKey);
    },
  };
}
