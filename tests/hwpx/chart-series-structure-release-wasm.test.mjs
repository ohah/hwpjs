import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { Worker } from 'node:worker_threads';
import { createHwpxEditor } from '../../js/hwpx-editor.mjs';
import { createEditor } from '../../packages/core/src/editor/create-editor.ts';
import { createWorkerEditorRuntime } from '../../packages/core/src/worker-runtime.ts';
import { createHwpxChartSeriesStructureEditor } from '../../packages/core/src/commands/hwpx-chart-series-structure.ts';

const wasmPath = process.env.HWPJS_SERIES_WASM;
const fixtures = process.env.HWPJS_SERIES_FIXTURES;
const expectedSha = process.env.HWPJS_SERIES_WASM_SHA256;
const enabled = Boolean(wasmPath && fixtures && expectedSha);
let compiled;
async function module() {
  compiled ??= readFile(wasmPath).then((bytes) => {
    assert.equal(createHash('sha256').update(bytes).digest('hex'), expectedSha);
    return WebAssembly.compile(bytes);
  });
  return compiled;
}
async function fixture(kind) {
  return Uint8Array.from(await readFile(join(fixtures, `chart-create-${kind}.hwpx`)));
}

function nodeWorker() {
  const entry = new URL('../../packages/core/src/worker.ts', import.meta.url);
  const bootstrap = `
    import { parentPort } from 'node:worker_threads';
    globalThis.postMessage = (message, transfer) => parentPort.postMessage(message, transfer);
    await import(${JSON.stringify(entry.href)});
    parentPort.on('message', (data) => globalThis.onmessage({ data }));
  `;
  const worker = new Worker(new URL(`data:text/javascript,${encodeURIComponent(bootstrap)}`));
  const listeners = new Map();
  return {
    postMessage: (value, transfer) => worker.postMessage(value, transfer),
    terminate: () => worker.terminate(),
    addEventListener(type, listener) {
      const wrapped = (value) => listener(type === 'message' ? { data: value } : value);
      listeners.set(listener, wrapped);
      worker.on(type, wrapped);
    },
    removeEventListener(type, listener) {
      const wrapped = listeners.get(listener);
      if (wrapped) worker.off(type, wrapped);
      listeners.delete(listener);
    },
  };
}

const add = { add: { name: 'SDK 계열😀', values: ['1.50', '-0', '2e1'] } };
const changeFor = (kind) => (kind === 'doughnutChart' ? { remove: 1 } : add);
function verifySeries(kind, before, after) {
  assert.equal(after.plotKind, kind);
  assert.deepEqual(after.categories, before.categories);
  assert.deepEqual(
    after.series,
    kind === 'doughnutChart'
      ? before.series.filter(({ idx }) => idx !== 1)
      : [
          ...before.series,
          { idx: Math.max(...before.series.map(({ idx }) => idx)) + 1, name: add.add.name },
        ],
  );
}
async function verifyReopen(wasmModule, bytes, kind, before) {
  const reopened = await createHwpxEditor(wasmModule);
  try {
    reopened.open(bytes);
    reopened.enableHistoryDefault();
    const wrapper = reopened.chartNodes(0)[0];
    const capture = reopened.captureChartSeriesStructure({ section: 0, wrapper });
    verifySeries(kind, before, capture);
    reopened.releaseChartSeriesStructure(capture.leaseKey);
    const rawValues = reopened
      .chartPoints(0, wrapper)
      .values.points.filter((point) => point.kind === 'numeric_literal')
      .map((point) => point.value);
    assert.deepEqual(
      rawValues,
      kind === 'doughnutChart' ? ['1.50', '2e1', '0'] : ['1.50', '2e1', '0', ...add.add.values],
    );
    assert.deepEqual(reopened.save(), bytes);
  } finally {
    reopened.close();
  }
}

for (const kind of ['barChart', 'lineChart', 'doughnutChart']) {
  test(
    `ReleaseSmall SDK ${kind} capture, apply, save, undo, redo and reopen`,
    { skip: !enabled },
    async () => {
      const wasmModule = await module();
      const editor = await createHwpxEditor(wasmModule);
      try {
        editor.open(await fixture(kind));
        editor.enableHistoryDefault();
        assert.equal(editor.chartSeriesStructureVersion(), 1);
        const target = { section: 0, wrapper: editor.chartNodes(0)[0] };
        const initial = editor.save();
        const observed = editor.captureChartSeriesStructure(target);
        assert.equal(editor.releaseChartSeriesStructure(observed.leaseKey), true);
        assert.equal(
          editor.applyChartSeriesStructure(observed.leaseKey, changeFor(kind)).nativeCode,
          0,
        );
        const capture = editor.captureChartSeriesStructure(target);
        assert.equal(
          editor.applyChartSeriesStructure(capture.leaseKey, changeFor(kind)).nativeCode,
          1,
        );
        const saved = editor.save();
        assert.equal(editor.undo(), true);
        assert.deepEqual(editor.save(), initial);
        assert.equal(editor.redo(), true);
        assert.deepEqual(editor.save(), saved);
        await verifyReopen(wasmModule, saved, kind, observed);
      } finally {
        editor.close();
      }
    },
  );

  test(
    `ReleaseSmall Core UI port through real Worker ${kind} save, undo, redo and reopen`,
    { skip: !enabled },
    async () => {
      const wasmModule = await module();
      const editor = createEditor({
        runtimeFactory: () => createWorkerEditorRuntime({ wasmModule, workerFactory: nodeWorker }),
      });
      try {
        const state = await editor.load(await fixture(kind), { format: 'hwpx', editable: true });
        assert.equal(state.content.chartSeriesStructureVersion, 1);
        const target = {
          section: state.content.chartTargets[0].section,
          wrapper: state.content.chartTargets[0].wrapper,
        };
        const port = createHwpxChartSeriesStructureEditor(editor);
        assert.equal(port.available(), true);
        const initial = (await editor.save()).bytes;
        const cancelled = await port.capture(target);
        assert.equal(await port.release(cancelled), true);
        await assert.rejects(port.apply(cancelled, changeFor(kind)), /StaleChartSeriesCapture/);
        const observed = await port.capture(target);
        assert.equal(Object.hasOwn(observed, 'leaseKey'), false);
        const result = await port.apply(observed, changeFor(kind));
        assert.equal(result.status, 'committed-with-snapshot', result.error);
        assert.equal(result.state.nativeHistoryRevision, state.nativeHistoryRevision + 1);
        const saved = (await editor.save()).bytes;
        assert.equal((await editor.undo()).status, 'committed-with-snapshot');
        assert.deepEqual((await editor.save()).bytes, initial);
        assert.equal((await editor.redo()).status, 'committed-with-snapshot');
        assert.deepEqual((await editor.save()).bytes, saved);
        await verifyReopen(wasmModule, saved, kind, observed);
      } finally {
        await editor.dispose();
      }
    },
  );
}
