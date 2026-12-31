import { parentPort, workerData } from 'node:worker_threads';
import { registerHooks } from 'node:module';

// Resolve the entry's real imports, replacing only the controlled reader.
const entry = new URL('../src/worker.ts', import.meta.url);
const reader = new URL('./worker-resource-reader.fixture.mjs', import.meta.url);
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (
      context.parentURL === entry.href &&
      specifier === './internal/worker-reader-data-runtime.ts'
    )
      return { url: reader.href, shortCircuit: true };
    return next(specifier, context);
  },
});
globalThis.transportStats = [];
let failTransfer = workerData.failTransfer === true;
globalThis.postMessage = (value, transfer) => {
  const buffers = transfer ?? [];
  const before = buffers.map((b) => b.byteLength);
  if (failTransfer && buffers.length) {
    failTransfer = false;
    globalThis.transportStats.push({
      id: value.id,
      transfers: buffers.length,
      before,
      after: buffers.map((b) => b.byteLength),
      failed: true,
    });
    throw Error('ControlledPostTransferFailure');
  }
  parentPort.postMessage(value, transfer);
  globalThis.transportStats.push({
    id: value.id,
    kind: value.reply?.kind,
    transfers: buffers.length,
    before,
    after: buffers.map((b) => b.byteLength),
  });
};
try {
  await import(entry.href);
} finally {
  hooks.deregister();
}
parentPort.on('message', (data) => globalThis.onmessage({ data }));
parentPort.postMessage({ ready: true });
