import { ownObjectGeometryRecord as record } from './object-geometry-edit.mjs';
import { checkedHwpxDrawingDeletionTarget } from './hwpx-drawing-deletion.mjs';
import { checkedHwpxPictureDeletionLease } from './hwpx-picture-deletion.mjs';
import { applyNativeEdit } from './native-edit-outcome.mjs';

const fields = ['left', 'right', 'top', 'bottom'];
const uint = (n) => Number.isSafeInteger(n) && n >= 0 && n <= 0xffffffff && !Object.is(n, -0);
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

function checkedMargins(value, format) {
  const margins = record(value, fields);
  if (!fields.every((key) => uint(margins[key]) && (format !== 'hwp5' || margins[key] <= 32767)))
    throw Error('InvalidTextboxInnerInsets');
  return Object.freeze(margins);
}

export function checkedHwpxTextboxInnerInsetsCapture(input, format = 'hwpx') {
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
  return Object.freeze({ ...lease, margins: checkedMargins(margins, format), width, height });
}

export function checkedHwpxTextboxInnerInsetsChange(input, capture, format = 'hwpx') {
  const body = record(input, ['expected', 'margins']);
  const expected = checkedMargins(body.expected, format),
    margins = checkedMargins(body.margins, format);
  if (!fields.every((key) => expected[key] === capture.margins[key]))
    throw Error('StaleTextboxInnerInsetsMargins');
  if (
    margins.left + margins.right >= capture.width ||
    margins.top + margins.bottom >= capture.height
  )
    throw Error('InvalidTextboxInnerInsetsFrame');
  return Object.freeze({ expected, margins });
}

function createTextboxInnerInsetsApi({ wasm, memory, check }, format) {
  const prefix = format + '_edit_';
  const label = (format === 'hwp5' ? 'Hwp5' : 'Hwpx') + 'TextboxInnerInsets';
  const version = wasm[prefix + 'textbox_inner_insets_version'],
    capture = wasm[prefix + 'textbox_inner_insets_capture'],
    apply = wasm[prefix + 'set_textbox_inner_insets'],
    release = wasm[prefix + 'textbox_inner_insets_release'];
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
  function releaseKey(leaseKey) {
    const body = checkedHwpxPictureDeletionLease({ schemaVersion: 1, leaseKey });
    return memory.withBytes(encoder.encode(JSON.stringify(body)), release) === 1;
  }
  return {
    version: () => (available() ? 1 : 0),
    capture(input) {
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
          const len = wasm[prefix + 'output_len']();
          if (!Number.isSafeInteger(len) || len < 1 || len > 4096)
            throw Error('InvalidTextboxInnerInsetsCapture');
          const raw = JSON.parse(decoder.decode(memory.copy(wasm[prefix + 'output_ptr'](), len)));
          ({ leaseKey } = checkedHwpxPictureDeletionLease({
            schemaVersion: raw?.schemaVersion,
            leaseKey: raw?.leaseKey,
          }));
          active = checkedHwpxTextboxInnerInsetsCapture(raw, format);
        } finally {
          wasm[prefix + 'output_free']();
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
    apply(leaseKey, input) {
      requireAbi();
      if (active?.leaseKey !== leaseKey || !active) throw Error('Stale' + label + 'Capture');
      const change = checkedHwpxTextboxInnerInsetsChange(input, active, format);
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
    release(leaseKey) {
      requireAbi();
      if (!active || active.leaseKey !== leaseKey) return false;
      active = undefined;
      return releaseKey(leaseKey);
    },
  };
}

export function createHwpxTextboxInnerInsetsApi(options) {
  const api = createTextboxInnerInsetsApi(options, 'hwpx');
  return {
    hwpxTextboxInnerInsetsVersion: api.version,
    captureHwpxTextboxInnerInsets: api.capture,
    applyHwpxTextboxInnerInsets: api.apply,
    releaseHwpxTextboxInnerInsets: api.release,
  };
}

export function createHwp5TextboxInnerInsetsApi(options) {
  const api = createTextboxInnerInsetsApi(options, 'hwp5');
  return {
    hwp5TextboxInnerInsetsVersion: api.version,
    captureHwp5TextboxInnerInsets: api.capture,
    applyHwp5TextboxInnerInsets: api.apply,
    releaseHwp5TextboxInnerInsets: api.release,
  };
}
