import assert from 'node:assert/strict';
import test from 'node:test';
import { createHwpxChartSeriesStructureApi } from '../../js/hwpx-chart-series-structure.mjs';
import { createHwpxChartSeriesStructureCommands } from '../../web/preview/hwpx-chart-series-structure-commands.mjs';
import { createHwpxChartSeriesStructureEditor } from '../../packages/core/src/commands/hwpx-chart-series-structure.ts';
import { surfaceOperation } from '../../packages/core/src/commands/surface-protocol.ts';

const observation = {
  schemaVersion: 1,
  leaseKey: '18446744073709551615',
  plotKind: 'lineChart',
  categories: ['가', '나', '다'],
  series: [
    { idx: 4, name: '기존' },
    { idx: 9, name: '둘' },
  ],
};
const target = { section: 2, wrapper: 18 };
const add = { add: { name: '추가😀', values: ['1.50', '-0', '2e1'] } };
const prefix = 'hwpx_edit_chart_series_structure_';

function native({
  code = 1,
  capture = observation,
  releaseCode = 1,
  trap,
  freeError = false,
  failAllocation = 0,
} = {}) {
  const calls = [];
  const allocated = new Map();
  let allocation = 0;
  const encoded = new TextEncoder().encode(JSON.stringify(capture));
  const decoder = new TextDecoder();
  const read = (ptr, len) => {
    assert.equal(allocated.get(ptr).length, len);
    return decoder.decode(allocated.get(ptr));
  };
  const wasm = {
    [prefix + 'version']: () => 1,
    [prefix + 'capture'](section, wrapper) {
      calls.push(['capture', section, wrapper]);
      return 1;
    },
    [prefix + 'apply'](key, keyLen, body, bodyLen) {
      assert.notEqual(key, body);
      calls.push(['apply', read(key, keyLen), JSON.parse(read(body, bodyLen))]);
      if (trap) throw Error('trap');
      return code;
    },
    [prefix + 'release'](ptr, len) {
      calls.push(['release', read(ptr, len)]);
      return releaseCode;
    },
    hwpx_edit_output_ptr: () => 80,
    hwpx_edit_output_len: () => encoded.length,
    hwpx_edit_output_free: () => calls.push(['free-output']),
  };
  const memory = {
    copy: () => encoded.slice(),
    error: () => Error('NativeDiagnostic'),
    withBytes(bytes, invoke) {
      const ptr = ++allocation;
      if (ptr === failAllocation) throw Error('OutOfMemory');
      allocated.set(ptr, bytes);
      let result;
      try {
        result = invoke(ptr, bytes.length);
      } finally {
        allocated.delete(ptr);
      }
      if (freeError) throw Error('free failure');
      return result;
    },
  };
  return {
    api: createHwpxChartSeriesStructureApi({ wasm, memory, check() {} }),
    wasm,
    calls,
    allocated,
  };
}

test('SDK v1 checks the full export set and transports separate key and exact add/remove bodies', () => {
  const { api, wasm, calls, allocated } = native();
  assert.equal(api.chartSeriesStructureVersion(), 1);
  assert.deepEqual(api.captureChartSeriesStructure(target), observation);
  assert.deepEqual(api.applyChartSeriesStructure(observation.leaseKey, add), {
    nativeCode: 1,
    application: 'applied',
    changed: true,
  });
  api.applyChartSeriesStructure(observation.leaseKey, { remove: 9 });
  assert.deepEqual(calls, [
    ['capture', 2, 18],
    ['free-output'],
    ['apply', observation.leaseKey, { schemaVersion: 1, ...add }],
    ['apply', observation.leaseKey, { schemaVersion: 1, remove: 9 }],
  ]);
  assert.equal(allocated.size, 0);
  delete wasm[prefix + 'release'];
  assert.equal(api.chartSeriesStructureVersion(), 0);
  assert.throws(() => api.captureChartSeriesStructure(target), /Unavailable/);
});

test('SDK refuses forged current data and releases a malformed capture using its exact key', () => {
  const fake = native({
    capture: {
      ...observation,
      series: [
        { idx: 9, name: 'A' },
        { idx: 9, name: 'B' },
      ],
    },
  });
  assert.throws(
    () => fake.api.captureChartSeriesStructure(target),
    /InvalidChartSeriesStructureWire/,
  );
  assert.deepEqual(fake.calls, [
    ['capture', 2, 18],
    ['free-output'],
    ['release', observation.leaseKey],
  ]);
  for (const edit of [
    { ...add, current: observation },
    { add: { ...add.add, categories: observation.categories } },
    { add: { name: 'A', values: [1] } },
    { add: { name: 'A', values: ['1\n'] } },
    { add: { name: 'A', values: ['1e999'] } },
    { remove: -1 },
    { remove: '9' },
    { remove: 4294967296 },
    { ...add, remove: 4 },
  ])
    assert.throws(() => fake.api.applyChartSeriesStructure(observation.leaseKey, edit));
  assert.equal(fake.calls.length, 3);
  assert.throws(
    () => native({ releaseCode: 0 }).api.releaseChartSeriesStructure(observation.leaseKey),
    /NativeDiagnostic/,
  );
});

test('SDK classifies 0, 3, unexpected status, traps and post-commit cleanup without retry', () => {
  for (const [options, expected, changed] of [
    [{ code: 0 }, 'unapplied', false],
    [{ code: 3 }, 'unknown', null],
    [{ code: 2 }, 'unknown', null],
    [{ trap: true }, 'unknown', null],
    [{ freeError: true }, 'applied', true],
  ]) {
    const { api, calls, allocated } = native(options);
    const result = api.applyChartSeriesStructure(observation.leaseKey, add);
    assert.equal(result.application, expected);
    assert.equal(result.changed, changed);
    assert.equal(calls.length, 1);
    assert.equal(allocated.size, 0);
    if (options.freeError) assert.equal(result.refreshRequired, true);
  }
  const fake = native({ failAllocation: 2 });
  assert.throws(() => fake.api.applyChartSeriesStructure(observation.leaseKey, add), /OutOfMemory/);
  assert.equal(fake.calls.length, 0);
  assert.equal(fake.allocated.size, 0);
});

function worker(capture = observation) {
  let revision = 5;
  let ready = true;
  const fake = native({ capture });
  let editor = { ...fake.api, historyRevision: () => revision };
  return {
    commands: createHwpxChartSeriesStructureCommands(
      () => editor,
      () => ready,
    ),
    calls: fake.calls,
    revise() {
      revision++;
    },
    replace() {
      editor = { ...editor };
    },
    disable() {
      ready = false;
    },
  };
}

test('Worker enforces own session and captured History revision, with one-shot apply and release', () => {
  const { commands, calls, revise, replace, disable } = worker();
  const { capture, captureRevision } = commands.capture(target);
  assert.equal(captureRevision, 5);
  revise();
  assert.throws(() => commands.apply(capture.leaseKey, add), /StaleChartSeriesCapture/);
  assert.ok(!calls.some(([kind]) => kind === 'apply'));
  commands.capture(target);
  replace();
  assert.throws(() => commands.apply(capture.leaseKey, add), /StaleChartSeriesCapture/);
  commands.capture(target);
  assert.equal(commands.apply(capture.leaseKey, { remove: 9 }).application, 'applied');
  assert.throws(() => commands.apply(capture.leaseKey, add), /StaleChartSeriesCapture/);
  commands.capture(target);
  commands.release(capture.leaseKey);
  assert.throws(() => commands.release(capture.leaseKey), /StaleChartSeriesCapture/);
  disable();
  assert.throws(() => commands.capture(target), /Unavailable/);
});

function port(observed = observation) {
  const calls = [];
  let state;
  function set(patch = {}) {
    const token = {
      editorId: 'editor',
      documentId: 'doc',
      generation: 1,
      operationRevision: 2,
      viewRevision: 3,
      ...patch,
    };
    state = {
      ...token,
      token,
      status: 'ready',
      nativeHistoryRevision: 5,
      nativeHistoryStats: { protocolVersion: 2 },
      content: { format: 'hwpx', chartSeriesStructureVersion: 1 },
      ...patch,
    };
  }
  set();
  let duringCapture = () => {};
  const adapter = createHwpxChartSeriesStructureEditor({
    getEditorState: () => state,
    async readResource(message, options) {
      calls.push([message, options]);
      if (message.kind.endsWith('capture')) {
        duringCapture();
        return { kind: message.kind, capture: observed, captureRevision: 5, historyRevision: 5 };
      }
      return { kind: message.kind };
    },
    async requestExperimental(message, options) {
      calls.push([message, options]);
      return { status: 'committed-with-snapshot', state, changed: true };
    },
  });
  return {
    adapter,
    calls,
    set,
    duringCapture: (f) => {
      duringCapture = f;
    },
  };
}

test('UI port hides the lease, uses Core mutation scheduling, and releases only a current capture', async () => {
  const { adapter, calls } = port();
  assert.equal(surfaceOperation('hwpx-chart-series-structure-capture'), 'read');
  assert.equal(surfaceOperation('hwpx-chart-series-structure-release'), 'read');
  assert.equal(surfaceOperation('hwpx-chart-series-structure-apply'), 'mutation');
  const capture = await adapter.capture(target);
  assert.equal('leaseKey' in capture, false);
  assert.equal(adapter.current(capture), true);
  await assert.rejects(adapter.apply({ ...capture }, add), /StaleChartSeriesCapture/);
  assert.equal((await adapter.apply(capture, add)).status, 'committed-with-snapshot');
  assert.deepEqual(calls[1][0], {
    kind: 'hwpx-chart-series-structure-apply',
    leaseKey: observation.leaseKey,
    change: add,
  });
  assert.equal(calls[1][1].mutation, true);
  assert.equal(adapter.current(capture), false);
  const next = await adapter.capture(target);
  assert.equal(await adapter.release(next), true);
  assert.equal(await adapter.release(next), false);
});

test('UI port rejects a changed document or revision before apply or publishing capture', async () => {
  const p = port();
  const capture = await p.adapter.capture(target);
  p.set({ nativeHistoryRevision: 6 });
  await assert.rejects(p.adapter.apply(capture, add), /StaleChartSeriesCapture/);
  p.set();
  p.duringCapture(() => p.set({ documentId: 'changed' }));
  await assert.rejects(p.adapter.capture(target), /StaleChartSeriesCapture/);
  assert.ok(!p.calls.some(([message]) => message.kind.endsWith('apply')));
});

test('plot SDK requires the exact additive trio and releases mismatched capture output', () => {
  const chartSha256 = Array.from({ length: 32 }, (_, i) => i);
  const selection = { ...target, plotNode: 57, chartSha256 };
  const { api, wasm, calls, allocated } = native({ capture: { ...observation, plotNode: 57 } });
  const plot = 'hwpx_edit_chart_series_plot_';
  wasm[plot + 'version'] = () => 1;
  wasm[plot + 'capture'] = (section, wrapper, plotNode, ptr, len) => {
    assert.deepEqual([section, wrapper, plotNode, len], [2, 18, 57, 32]);
    assert.deepEqual([...allocated.get(ptr)], chartSha256);
    return 1;
  };
  assert.equal(api.chartSeriesPlotVersion(), 0);
  assert.throws(() => api.captureChartSeriesPlot(selection), /ChartSeriesPlotUnavailable/);
  assert.deepEqual(calls, []);
  wasm[plot + 'discover'] = () => 1;
  assert.equal(api.chartSeriesPlotVersion(), 1);
  assert.throws(() => api.captureChartSeriesPlot({ ...selection, chartSha256: [1] }));
  assert.deepEqual(calls, []);
  assert.deepEqual(api.captureChartSeriesPlot(selection), { ...observation, plotNode: 57 });
  wasm[plot + 'capture'] = () => 1;
  assert.throws(() => api.captureChartSeriesPlot({ ...selection, plotNode: 56 }));
  assert.deepEqual(calls, [['free-output'], ['free-output'], ['release', observation.leaseKey]]);
  assert.equal(allocated.size, 0);
});

test('runtime refuses a captured plot after capability revocation and retires the lease', () => {
  let enabled = true;
  const calls = [];
  const editor = {
    historyRevision: () => 4,
    chartSeriesPlotVersion: () => Number(enabled),
    captureChartSeriesPlot: () => ({ ...observation, plotNode: 57 }),
    applyChartSeriesStructure: () => assert.fail('revoked plot must never reach Native apply'),
    releaseChartSeriesStructure: (key) => calls.push(key),
  };
  const commands = createHwpxChartSeriesStructureCommands(
    () => editor,
    () => true,
  );
  commands.capturePlot({ ...target, plotNode: 57, chartSha256: Array(32).fill(1) });
  enabled = false;
  assert.throws(() => commands.apply(observation.leaseKey, add), /ChartSeriesPlotUnavailable/);
  assert.deepEqual(calls, [observation.leaseKey]);
  assert.throws(() => commands.release(observation.leaseKey), /StaleChartSeriesCapture/);
});

test('area capture uses the same unscoped v1 SDK, Worker lease, and Core append/remove wire', async () => {
  const area = { ...observation, plotKind: 'areaChart' };
  const sdk = native({ capture: area });
  assert.deepEqual(sdk.api.captureChartSeriesStructure(target), area);
  const retained = worker(area);
  assert.equal(retained.commands.capture(target).capture.plotKind, 'areaChart');
  assert.equal(retained.commands.apply(area.leaseKey, add).application, 'applied');
  assert.throws(() => retained.commands.apply(area.leaseKey, add), /StaleChartSeriesCapture/);
  const remove = { remove: 9 };
  retained.commands.capture(target);
  assert.equal(retained.commands.apply(area.leaseKey, remove).application, 'applied');
  assert.deepEqual(
    retained.calls.filter(([kind]) => kind === 'apply'),
    [
      ['apply', area.leaseKey, { schemaVersion: 1, ...add }],
      ['apply', area.leaseKey, { schemaVersion: 1, ...remove }],
    ],
  );
  const { adapter, calls } = port(area);
  const capture = await adapter.capture(target);
  assert.equal(capture.plotKind, 'areaChart');
  assert.equal(Object.hasOwn(capture, 'leaseKey'), false);
  assert.equal((await adapter.apply(capture, remove)).status, 'committed-with-snapshot');
  assert.deepEqual(calls.at(-1)[0], {
    kind: 'hwpx-chart-series-structure-apply',
    leaseKey: area.leaseKey,
    change: remove,
  });
});

test('the combo plot APIs continue to reject area and 3D stays out of unscoped capture', () => {
  const digest = Array(32).fill(1);
  const plot = 'hwpx_edit_chart_series_plot_';
  const fake = native({ capture: { ...observation, plotKind: 'areaChart', plotNode: 57 } });
  fake.wasm[plot + 'version'] = () => 1;
  fake.wasm[plot + 'discover'] = () => 1;
  fake.wasm[plot + 'capture'] = () => 1;
  assert.throws(
    () => fake.api.captureChartSeriesPlot({ ...target, plotNode: 57, chartSha256: digest }),
    /InvalidChartSeriesStructureWire/,
  );
  assert.deepEqual(fake.calls, [['free-output'], ['release', observation.leaseKey]]);
  assert.throws(
    () =>
      native({
        capture: { ...observation, plotKind: 'area3DChart' },
      }).api.captureChartSeriesStructure(target),
    /InvalidChartSeriesStructureWire/,
  );
});
