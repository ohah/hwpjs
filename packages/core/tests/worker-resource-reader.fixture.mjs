import { ownObservation } from '../src/state/owned.ts';
const reused = new Uint8Array([1, 2, 3, 4]);
const memory = new WebAssembly.Memory({ initial: 1 });
const shared = new Uint8Array(new SharedArrayBuffer(4));
new Uint8Array(memory.buffer, 8, 3).set([7, 8, 9]);
let current = [11, 22, 33],
  previous;
export function createWorkerReaderDataRuntime() {
  return {
    sharedContent() {
      return undefined;
    },
    async request(m) {
      if (m.kind === 'inspect')
        return {
          kind: m.kind,
          reusedLength: reused.byteLength,
          memoryLength: memory.buffer.byteLength,
          reused: Array.from(reused),
          memory: Array.from(new Uint8Array(memory.buffer, 8, 3)),
          previous: previous ? Array.from(previous.bytes) : null,
          transport: globalThis.transportStats,
        };
      if (m.kind === 'set-resource') {
        current = m.value;
        return { kind: m.kind };
      }
      if (m.kind === 'failure') throw Error('ControlledResourceFailure');
      if (m.delay) await new Promise((r) => setTimeout(r, m.delay));
      const bytes =
        m.source === 'wasm'
          ? new Uint8Array(memory.buffer, 8, 3)
          : m.source === 'reused'
            ? reused
            : m.source === 'shared'
              ? shared
              : m.source === 'subview'
                ? reused.subarray(1, 3)
                : new Uint8Array(current);
      const raw = {
        kind: m.replyKind ?? m.kind,
        section: 0,
        pictureNode: 3,
        bytes,
        ...(m.error ? { error: 'ResourceRejected' } : {}),
      };
      if (m.raw) return raw;
      previous = ownObservation(raw)();
      return previous;
    },
    dispose() {},
  };
}
