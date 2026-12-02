import { ownObjectGeometryRecord as record } from './object-geometry-edit.mjs';
import { applyNativeEdit } from './native-edit-outcome.mjs';

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });
const invalid = () => {
  throw Error('InvalidHwpxPictureDeletionWire');
};
const prefix = 'hwpx_edit_picture_delete_';
function checkedLease(value) {
  if (
    typeof value !== 'string' ||
    !/^[1-9][0-9]{0,19}$/u.test(value) ||
    /\s/u.test(value) ||
    (value.length === 20 && value > '18446744073709551615')
  )
    invalid();
  return value;
}
export function checkedHwpxPictureDeletionTarget(input) {
  const { kind, section, pictureNode } = record(input, ['kind', 'section', 'pictureNode']);
  if (
    kind !== 'picture' ||
    ![section, pictureNode].every(
      (n) => Number.isInteger(n) && n >= 0 && n <= 0xffffffff && !Object.is(n, -0),
    )
  )
    invalid();
  return Object.freeze({ kind, section, pictureNode });
}
export function checkedHwpxPictureDeletionLease(input) {
  const { schemaVersion, leaseKey } = record(input, ['schemaVersion', 'leaseKey']);
  if (schemaVersion !== 1) invalid();
  return Object.freeze({ schemaVersion, leaseKey: checkedLease(leaseKey) });
}
const encode = (key) =>
  encoder.encode(JSON.stringify({ schemaVersion: 1, leaseKey: checkedLease(key) }));

export function createHwpxPictureDeletionApi({ wasm, memory, check }) {
  let key;
  function version() {
    check();
    return typeof wasm[prefix + 'version'] === 'function' &&
      wasm[prefix + 'version'].length === 0 &&
      typeof wasm[prefix + 'capture'] === 'function' &&
      wasm[prefix + 'capture'].length === 2 &&
      typeof wasm[prefix + 'release'] === 'function' &&
      wasm[prefix + 'release'].length === 2 &&
      typeof wasm.hwpx_edit_delete_picture === 'function' &&
      wasm.hwpx_edit_delete_picture.length === 2 &&
      wasm[prefix + 'version']() === 1
      ? 1
      : 0;
  }
  function requireAbi() {
    if (version() !== 1) throw Error('HwpxPictureDeletionUnavailable');
  }
  function release(leaseKey) {
    requireAbi();
    if (key !== leaseKey || key === undefined) return false;
    return memory.withBytes(encode(leaseKey), (ptr, len) => {
      key = undefined;
      return wasm[prefix + 'release'](ptr, len) === 1;
    });
  }
  return {
    hwpxPictureDeletionVersion: version,
    captureHwpxPictureDeletion(input) {
      requireAbi();
      const { section, pictureNode } = checkedHwpxPictureDeletionTarget(input);
      if (key !== undefined) release(key);
      let observedKey;
      try {
        let captured;
        try {
          if (wasm[prefix + 'capture'](section, pictureNode) !== 1) throw memory.error();
          const len = wasm.hwpx_edit_output_len();
          if (!Number.isInteger(len) || len < 1 || len > 4096) invalid();
          const raw = JSON.parse(decoder.decode(memory.copy(wasm.hwpx_edit_output_ptr(), len)));
          observedKey = checkedLease(raw?.leaseKey);
          captured = checkedHwpxPictureDeletionLease(raw);
        } finally {
          wasm.hwpx_edit_output_free();
        }
        key = captured.leaseKey;
        return captured;
      } catch (error) {
        if (observedKey !== undefined) {
          try {
            memory.withBytes(encode(observedKey), wasm[prefix + 'release']);
          } catch {
            // Keep the read failure.
          }
        }
        throw error;
      }
    },
    deleteHwpxPicture(leaseKey) {
      requireAbi();
      if (key === undefined || key !== leaseKey) throw Error('StaleHwpxPictureDeletionCapture');
      return applyNativeEdit(
        memory,
        encode(leaseKey),
        (ptr, len) => {
          key = undefined;
          const status = wasm.hwpx_edit_delete_picture(ptr, len);
          return status === 2 ? -1 : status;
        },
        'InvalidHwpxPictureDeletionOutcome',
      );
    },
    releaseHwpxPictureDeletion: release,
  };
}
