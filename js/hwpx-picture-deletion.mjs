import { ownObjectGeometryRecord as record } from './object-geometry-edit.mjs';
import { applyNativeEdit } from './native-edit-outcome.mjs';

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });
const invalid = () => {
  throw Error('InvalidHwpxPictureDeletionWire');
};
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

export function createStandaloneObjectDeletionApi(
  { wasm, memory, check },
  format,
  object,
  checkedTarget,
) {
  const base = format + '_edit_';
  const prefix = base + object + '_delete_';
  const label =
    (format === 'hwp5' ? 'Hwp5' : 'Hwpx') + (object === 'picture' ? 'Picture' : 'Drawing');
  const remove = wasm[base + 'delete_' + object];
  let key;
  function version() {
    check();
    return typeof wasm[prefix + 'version'] === 'function' &&
      wasm[prefix + 'version'].length === 0 &&
      typeof wasm[prefix + 'capture'] === 'function' &&
      wasm[prefix + 'capture'].length === 2 &&
      typeof wasm[prefix + 'release'] === 'function' &&
      wasm[prefix + 'release'].length === 2 &&
      typeof remove === 'function' &&
      remove.length === 2 &&
      wasm[prefix + 'version']() === 1
      ? 1
      : 0;
  }
  function requireAbi() {
    if (version() !== 1) throw Error(label + 'DeletionUnavailable');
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
    version,
    capture(input) {
      requireAbi();
      const target = checkedTarget(input);
      if (key !== undefined) release(key);
      let observedKey;
      try {
        let captured;
        try {
          if (wasm[prefix + 'capture'](target.section, target[object + 'Node']) !== 1)
            throw memory.error();
          const len = wasm[base + 'output_len']();
          if (!Number.isInteger(len) || len < 1 || len > 4096) invalid();
          const raw = JSON.parse(decoder.decode(memory.copy(wasm[base + 'output_ptr'](), len)));
          observedKey = checkedLease(raw?.leaseKey);
          captured = checkedHwpxPictureDeletionLease(raw);
        } finally {
          wasm[base + 'output_free']();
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
    apply(leaseKey) {
      requireAbi();
      if (key === undefined || key !== leaseKey) throw Error('Stale' + label + 'DeletionCapture');
      return applyNativeEdit(
        memory,
        encode(leaseKey),
        (ptr, len) => {
          key = undefined;
          const status = remove(ptr, len);
          return status === 2 ? -1 : status;
        },
        'Invalid' + label + 'DeletionOutcome',
      );
    },
    release,
  };
}

export function createHwpxPictureDeletionApi(options) {
  const api = createStandaloneObjectDeletionApi(
    options,
    'hwpx',
    'picture',
    checkedHwpxPictureDeletionTarget,
  );
  return {
    hwpxPictureDeletionVersion: api.version,
    captureHwpxPictureDeletion: api.capture,
    deleteHwpxPicture: api.apply,
    releaseHwpxPictureDeletion: api.release,
  };
}

export function createHwp5PictureDeletionApi(options) {
  const api = createStandaloneObjectDeletionApi(
    options,
    'hwp5',
    'picture',
    checkedHwpxPictureDeletionTarget,
  );
  return {
    hwp5PictureDeletionVersion: api.version,
    captureHwp5PictureDeletion: api.capture,
    deleteHwp5Picture: api.apply,
    releaseHwp5PictureDeletion: api.release,
  };
}
