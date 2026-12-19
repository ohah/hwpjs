import { applyNativeEdit } from './native-edit-outcome.mjs';

const encoder = new TextEncoder();
export function checkedChartStructureLeaseKey(value) {
  if (
    typeof value !== 'string' ||
    !/^[1-9][0-9]{0,19}$/u.test(value) ||
    /\s/u.test(value) ||
    (value.length === 20 && value > '18446744073709551615')
  )
    throw Error('InvalidChartCategoryStructureWire');
  return value;
}

export function createHwpxChartStructuralEditApi(
  { wasm, memory, check },
  {
    prefix,
    feature,
    captureArity,
    optionalCaptureV2 = false,
    target,
    checkedCapture,
    checkedChange,
    stale,
    supportsNoop = false,
  },
) {
  const invalid = () => {
    throw Error('InvalidChart' + feature + 'Wire');
  };
  let active;
  function supported() {
    try {
      return (
        Object.entries({ version: 0, capture: captureArity, apply: 4, release: 2 }).every(
          ([name, arity]) =>
            typeof wasm[prefix + name] === 'function' && wasm[prefix + name].length === arity,
        ) && wasm[prefix + 'version']() === 1
      );
    } catch {
      return false;
    }
  }
  function requireAbi() {
    check();
    if (!supported()) throw Error('Chart' + feature + 'Unavailable');
  }
  function release(key) {
    requireAbi();
    return memory.withBytes(encoder.encode(checkedChartStructureLeaseKey(key)), (ptr, len) => {
      if (active?.leaseKey === key) active = undefined;
      if (wasm[prefix + 'release'](ptr, len) !== 1) throw memory.error();
      return true;
    });
  }
  return {
    version() {
      check();
      return supported() ? 1 : 0;
    },
    capture(input) {
      requireAbi();
      const address = target(input);
      if (active) {
        try {
          release(active.leaseKey);
        } catch {
          // Native may have retired the previous lease.
        }
      }
      active = undefined;
      let key;
      try {
        try {
          // Only opt-in bar edits can receive an expanded capture. Both
          // versions use the same one-shot lease, apply and release functions.
          const extended =
            optionalCaptureV2 &&
            typeof wasm[prefix + 'capture_v2'] === 'function' &&
            wasm[prefix + 'capture_v2'].length === captureArity;
          const captureName = extended ? 'capture_v2' : 'capture';
          if (wasm[prefix + captureName](...address) !== 1) throw memory.error();
          const len = wasm.hwpx_edit_output_len();
          if (!Number.isInteger(len) || len <= 0 || len > 32 * 1024 * 1024) invalid();
          const decoded = JSON.parse(
            new TextDecoder('utf-8', { fatal: true }).decode(
              memory.copy(wasm.hwpx_edit_output_ptr(), len),
            ),
          );
          key = checkedChartStructureLeaseKey(decoded?.leaseKey);
          if (optionalCaptureV2 && !extended && decoded.schemaVersion !== 1) invalid();
          active = checkedCapture(decoded, address);
        } finally {
          wasm.hwpx_edit_output_free();
        }
      } catch (error) {
        active = undefined;
        if (key !== undefined) {
          try {
            release(key);
          } catch {
            // Keep the capture error.
          }
        }
        throw error;
      }
      return active;
    },
    apply(key, input) {
      requireAbi();
      if (!active || active.leaseKey !== key) throw Error(stale);
      const change = checkedChange(input, active);
      const body = encoder.encode(JSON.stringify({ schemaVersion: 1, ...change }));
      let keyPtr;
      let keyLen;
      return applyNativeEdit(
        {
          error: memory.error,
          withBytes(bytes, invoke) {
            return memory.withBytes(encoder.encode(key), (ptr, len) => {
              keyPtr = ptr;
              keyLen = len;
              return memory.withBytes(bytes, invoke);
            });
          },
        },
        body,
        (ptr, len) => {
          active = undefined;
          const code = wasm[prefix + 'apply'](keyPtr, keyLen, ptr, len);
          return code === 2 && !supportsNoop ? -1 : code;
        },
        'InvalidChart' + feature + 'Outcome',
      );
    },
    release,
  };
}
