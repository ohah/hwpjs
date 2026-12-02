import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { Worker } from 'node:worker_threads';
import { chartPreviewPrimitives } from '../../web/preview/chart-preview-primitives.mjs';
import { createHwpxEditor } from '../../js/hwpx-editor.mjs';
import { createEditor } from '../../packages/core/src/editor/create-editor.ts';
import { createWorkerEditorRuntime } from '../../packages/core/src/worker-runtime.ts';
import { createHwpxChartCategoryStructureEditor } from '../../packages/core/src/commands/hwpx-chart-category-structure.ts';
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

for (const kind of ['barChart', 'lineChart', 'areaChart', 'doughnutChart']) {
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

for (const kind of ['scatterChart', 'bubbleChart']) {
  test(
    `ReleaseSmall HWPX XY ${kind} supports unequal series lengths through a real Worker`,
    { skip: !enabled },
    async () => {
      const wasmModule = await module();
      const editor = createEditor({
        runtimeFactory: () => createWorkerEditorRuntime({ wasmModule, workerFactory: nodeWorker }),
      });
      const reopened = await createHwpxEditor(wasmModule);
      const source = await fixture(kind);
      const points = [
        { x: '-7.50', y: '11', ...(kind === 'bubbleChart' ? { size: '4' } : {}) },
        { x: '8', y: '-2.2e1', ...(kind === 'bubbleChart' ? { size: '9' } : {}) },
      ];
      const name = 'XY 계열 📊';
      try {
        const state = await editor.load(source, { format: 'hwpx', editable: true });
        assert.equal(state.content.chartSeriesStructureVersion, 1);
        assert.equal(state.content.chartSeriesStructureXYVersion, 1);
        const [{ section, wrapper }] = state.content.chartTargets;
        const target = { section, wrapper };
        const port = createHwpxChartSeriesStructureEditor(editor);
        assert.equal(port.availableXY(), true);
        const before = await port.captureXY(target);
        assert.equal(before.plotKind, kind);
        assert.equal(before.scatterStyle, kind === 'scatterChart' ? 'none' : null);
        assert.equal(before.series[0].pointCount, 3);
        assert.equal(before.maxAdditionalPoints, 4096);
        assert.equal(Object.hasOwn(before, 'leaseKey'), false);
        const append = await port.apply(before, { add: { name, points } });
        assert.equal(append.status, 'committed-with-snapshot', append.error);
        const added = (await editor.save()).bytes;
        const next = await port.captureXY(target);
        assert.deepEqual(next.series, [
          ...before.series,
          { idx: 1, name, pointCount: points.length },
        ]);
        const remove = await port.apply(next, { remove: before.series[0].idx });
        assert.equal(remove.status, 'committed-with-snapshot', remove.error);
        const edited = (await editor.save()).bytes;
        for (const expected of [added, source]) {
          assert.equal((await editor.undo()).status, 'committed-with-snapshot');
          assert.deepEqual((await editor.save()).bytes, expected);
        }
        for (const expected of [added, edited]) {
          assert.equal((await editor.redo()).status, 'committed-with-snapshot');
          assert.deepEqual((await editor.save()).bytes, expected);
        }
        reopened.open(edited);
        reopened.enableHistoryDefault();
        const finalWrapper = reopened.chartNodes(0)[0];
        const final = reopened.captureChartSeriesStructureXY({ section: 0, wrapper: finalWrapper });
        assert.deepEqual(final.series, [{ idx: 1, name, pointCount: points.length }]);
        assert.equal(final.scatterStyle, before.scatterStyle);
        const caches = reopened
          .chartPoints(0, finalWrapper)
          .values.points.filter(({ kind }) => kind === 'numeric_literal')
          .map(({ value }) => value);
        assert.deepEqual(caches, [
          ...points.map(({ x }) => x),
          ...points.map(({ y }) => y),
          ...points.flatMap(({ size }) => (size === undefined ? [] : [size])),
        ]);
        assert.throws(
          () => reopened.applyChartSeriesStructure(final.leaseKey, { remove: final.series[0].idx }),
          /InvalidChartSeriesStructureWire/,
        );
        assert.deepEqual(reopened.save(), edited);
        assert.equal(reopened.undo(), false);
      } finally {
        await editor.dispose();
        reopened.close();
      }
    },
  );
}

test(
  'ReleaseSmall HWPX area removes an owned series after append and retains percent stacking',
  { skip: !enabled },
  async () => {
    const wasmModule = await module();
    const editor = await createHwpxEditor(wasmModule);
    try {
      editor.open(await fixture('areaChart'));
      editor.enableHistoryDefault();
      const target = { section: 0, wrapper: editor.chartNodes(0)[0] };
      const initial = editor.save();
      const before = editor.captureChartSeriesStructure(target);
      const [original] = before.series;
      assert.equal(editor.applyChartSeriesStructure(before.leaseKey, add).nativeCode, 1);
      const appended = editor.save();
      const grown = editor.captureChartSeriesStructure(target);
      verifySeries('areaChart', before, grown);
      assert.equal(
        editor.applyChartSeriesStructure(grown.leaseKey, { remove: original.idx }).nativeCode,
        1,
      );
      const edited = editor.save();
      assert.equal(editor.undo(), true);
      assert.deepEqual(editor.save(), appended);
      assert.equal(editor.undo(), true);
      assert.deepEqual(editor.save(), initial);
      assert.equal(editor.redo(), true);
      assert.deepEqual(editor.save(), appended);
      assert.equal(editor.redo(), true);
      assert.deepEqual(editor.save(), edited);

      editor.open(edited);
      editor.enableHistoryDefault();
      const wrapper = editor.chartNodes(0)[0];
      const reopened = editor.captureChartSeriesStructure({ section: 0, wrapper });
      assert.deepEqual(reopened.series, [{ idx: original.idx + 1, name: add.add.name }]);
      assert.deepEqual(reopened.categories, before.categories);
      editor.releaseChartSeriesStructure(reopened.leaseKey);
      const display = editor.chartDisplay(0, wrapper);
      assert.equal(display.plot_settings[0].grouping.value, 'percentStacked');
      assert.deepEqual(editor.save(), edited);
    } finally {
      editor.close();
    }
  },
);

for (const kind of [
  'radarChart',
  'surfaceChart',
  'surface3DChart',
  'bar3DChart',
  'line3DChart',
  'area3DChart',
]) {
  test(
    `ReleaseSmall HWPX categorical ${kind} retains authored series and exact history`,
    { skip: !enabled },
    async () => {
      const editor = await createHwpxEditor(await module());
      const source = await fixture(kind);
      try {
        editor.open(source);
        editor.enableHistoryDefault();
        const target = { section: 0, wrapper: editor.chartNodes(0)[0] };
        const before = editor.captureChartSeriesStructure(target);
        assert.equal(before.plotKind, kind);
        const values = before.categories.map((_, index) => String(index + 1));
        const name = '추가 계열 📊';
        const count = before.series.length;
        const nextIdx = Math.max(...before.series.map(({ idx }) => idx)) + 1;
        const append = editor.applyChartSeriesStructure(before.leaseKey, { add: { name, values } });
        assert.equal(append.nativeCode, 1, append.error);
        const added = editor.save();
        const grown = editor.captureChartSeriesStructure(target);
        assert.equal(grown.series.length, count + 1);
        const remove = editor.applyChartSeriesStructure(grown.leaseKey, {
          remove: before.series[0].idx,
        });
        assert.equal(remove.nativeCode, 1, remove.error);
        const edited = editor.save();
        for (const expected of [added, source]) {
          assert.equal(editor.undo(), true);
          assert.deepEqual(editor.save(), expected);
        }
        for (const expected of [added, edited]) {
          assert.equal(editor.redo(), true);
          assert.deepEqual(editor.save(), expected);
        }

        editor.open(edited);
        editor.enableHistoryDefault();
        const finalWrapper = editor.chartNodes(0)[0];
        const final = editor.captureChartSeriesStructure({ section: 0, wrapper: finalWrapper });
        assert.equal(final.plotKind, kind);
        assert.deepEqual(final.categories, before.categories);
        assert.deepEqual(final.series, [...before.series.slice(1), { idx: nextIdx, name }]);
        editor.releaseChartSeriesStructure(final.leaseKey);
        assert.deepEqual(editor.save(), edited);
      } finally {
        editor.close();
      }
    },
  );
}

for (const axis of ['shared', 'dual']) {
  test(
    `ReleaseSmall HWPX category ${axis} applies both plots through a real Worker`,
    { skip: !enabled },
    async () => {
      const wasmModule = await module();
      const editor = createEditor({
        runtimeFactory: () => createWorkerEditorRuntime({ wasmModule, workerFactory: nodeWorker }),
      });
      const reopened = await createHwpxEditor(wasmModule);
      const filename =
        axis === 'shared' ? 'hwpx-editable-chart-title.hwpx' : 'hwpx-editable-dual-axis-combo.hwpx';
      const source = Uint8Array.from(await readFile(join(fixtures, filename)));
      try {
        const state = await editor.load(source, { format: 'hwpx', editable: true });
        assert.equal(state.content.chartCategoryStructureVersion, 1);
        const [{ section, wrapper }] = state.content.chartTargets;
        const target = { section, wrapper };
        const port = createHwpxChartCategoryStructureEditor(editor);
        assert.equal(port.available(), true);
        const before = await port.capture(target);
        assert.equal(before.canAdd, true);
        assert.equal(before.canRemove, true);
        assert.equal(before.series.length, 2);
        assert.equal(Object.hasOwn(before, 'leaseKey'), false);
        const label = '새 범주 <&> 📊';
        const values = axis === 'dual' ? ['12.5', '1600'] : ['12.5', '30'];
        const append = await port.apply(before, {
          add: {
            label,
            values: before.series.map(({ idx }, index) => ({ idx, value: values[index] })),
          },
        });
        assert.equal(append.status, 'committed-with-snapshot', append.error);
        const added = (await editor.save()).bytes;
        const grown = await port.capture(target);
        assert.deepEqual(grown.categories, [...before.categories, label]);
        const remove = await port.apply(grown, {
          remove: { ordinal: 1, expectedLabel: before.categories[1] },
        });
        assert.equal(remove.status, 'committed-with-snapshot', remove.error);
        const edited = (await editor.save()).bytes;
        for (const expected of [added, source]) {
          assert.equal((await editor.undo()).status, 'committed-with-snapshot');
          assert.deepEqual((await editor.save()).bytes, expected);
        }
        for (const expected of [added, edited]) {
          assert.equal((await editor.redo()).status, 'committed-with-snapshot');
          assert.deepEqual((await editor.save()).bytes, expected);
        }
        reopened.open(edited);
        reopened.enableHistoryDefault();
        const finalWrapper = reopened.chartNodes(0)[0];
        const final = reopened.captureChartCategoryStructure({ section: 0, wrapper: finalWrapper });
        assert.deepEqual(final.categories, [
          before.categories[0],
          ...before.categories.slice(2),
          label,
        ]);
        assert.deepEqual(final.series, before.series);
        reopened.releaseChartCategoryStructure(final.leaseKey);
        assert.deepEqual(reopened.save(), edited);
      } finally {
        await editor.dispose();
        reopened.close();
      }
    },
  );
}

for (const kind of ['pieChart', 'pie3DChart', 'ofPieChart']) {
  test(
    `ReleaseSmall HWPX category ${kind} retains circular placement and exact history`,
    { skip: !enabled },
    async () => {
      const editor = await createHwpxEditor(await module());
      const source = await fixture(kind);
      try {
        editor.open(source);
        editor.enableHistoryDefault();
        const target = { section: 0, wrapper: editor.chartNodes(0)[0] };
        const before = editor.captureChartCategoryStructure(target);
        const [series] = before.series;
        assert.equal(before.series.length, 1);
        const label = '추가 조각 📊';
        const value = '6.25';
        const add = editor.applyChartCategoryStructure(before.leaseKey, {
          add: { label, values: [{ idx: series.idx, value }] },
        });
        assert.equal(add.nativeCode, 1, add.error);
        const added = editor.save();
        const grown = editor.captureChartCategoryStructure(target);
        assert.deepEqual(grown.categories, [...before.categories, label]);
        const remove = editor.applyChartCategoryStructure(grown.leaseKey, {
          remove: { ordinal: 1, expectedLabel: before.categories[1] },
        });
        assert.equal(remove.nativeCode, 1, remove.error);
        const edited = editor.save();
        for (const expected of [added, source]) {
          assert.equal(editor.undo(), true);
          assert.deepEqual(editor.save(), expected);
        }
        for (const expected of [added, edited]) {
          assert.equal(editor.redo(), true);
          assert.deepEqual(editor.save(), expected);
        }

        editor.open(edited);
        editor.enableHistoryDefault();
        const wrapper = editor.chartNodes(0)[0];
        const final = editor.captureChartCategoryStructure({ section: 0, wrapper });
        assert.deepEqual(final.categories, [
          before.categories[0],
          ...before.categories.slice(2),
          label,
        ]);
        assert.deepEqual(final.series, before.series);
        const display = editor.chartDisplay(0, wrapper);
        assert.equal(display.plots[0].kind, kind);
        const values = display.points
          .filter(({ kind: type }) => type === 'numeric_literal')
          .map((point) => point.value);
        assert.deepEqual(values, ['1.50', '0', value]);
        editor.releaseChartCategoryStructure(final.leaseKey);
        assert.deepEqual(editor.save(), edited);
      } finally {
        editor.close();
      }
    },
  );
}

test(
  'ReleaseSmall HWPX category stockChart validates each OHLC tuple and retains exact history',
  { skip: !enabled },
  async () => {
    const editor = await createHwpxEditor(await module());
    const source = await fixture('stockChart');
    try {
      editor.open(source);
      editor.enableHistoryDefault();
      const target = { section: 0, wrapper: editor.chartNodes(0)[0] };
      const before = editor.captureChartCategoryStructure(target);
      assert.equal(before.series.length, 4);
      const label = '2026-12-02';
      const tuple = ['5', '12', '3', '9'];
      const add = (capture, prices) =>
        editor.applyChartCategoryStructure(capture.leaseKey, {
          add: {
            label,
            values: capture.series.map(({ idx }, index) => ({ idx, value: prices[index] })),
          },
        });
      const rejected = add(before, ['5', '4', '3', '9']);
      assert.equal(rejected.nativeCode, 0);
      assert.match(rejected.error, /InvalidChartStockValues/);
      assert.deepEqual(editor.save(), source);
      assert.equal(editor.undo(), false);

      const append = add(editor.captureChartCategoryStructure(target), tuple);
      assert.equal(append.nativeCode, 1, append.error);
      const added = editor.save();
      const grown = editor.captureChartCategoryStructure(target);
      assert.deepEqual(grown.categories, [...before.categories, label]);
      const removal = editor.applyChartCategoryStructure(grown.leaseKey, {
        remove: { ordinal: 1, expectedLabel: before.categories[1] },
      });
      assert.equal(removal.nativeCode, 1, removal.error);
      const edited = editor.save();
      for (const expected of [added, source]) {
        assert.equal(editor.undo(), true);
        assert.deepEqual(editor.save(), expected);
      }
      for (const expected of [added, edited]) {
        assert.equal(editor.redo(), true);
        assert.deepEqual(editor.save(), expected);
      }

      editor.open(edited);
      editor.enableHistoryDefault();
      const wrapper = editor.chartNodes(0)[0];
      const final = editor.captureChartCategoryStructure({ section: 0, wrapper });
      assert.deepEqual(final.categories, [
        before.categories[0],
        ...before.categories.slice(2),
        label,
      ]);
      assert.deepEqual(final.series, before.series);
      const display = editor.chartDisplay(0, wrapper);
      assert.equal(display.plots[0].kind, 'stockChart');
      const values = display.points
        .filter(({ kind }) => kind === 'numeric_literal')
        .map((point) => point.value);
      assert.deepEqual(values, ['5', '7', '5', '9', '12', '12', '1', '3', '3', '6', '8', '9']);
      editor.releaseChartCategoryStructure(final.leaseKey);
      assert.deepEqual(editor.save(), edited);
    } finally {
      editor.close();
    }
  },
);

const comboFixtures = process.env.HWPJS_SERIES_COMBO_FIXTURES;
const comboEnabled = enabled && Boolean(comboFixtures);
const discoverKind = 'hwpx-chart-series-plot-discover';
const captureKind = 'hwpx-chart-series-plot-capture';
const releaseKind = 'hwpx-chart-series-structure-release';
const applyKind = 'hwpx-chart-series-structure-apply';
const comboAdd = { add: { name: 'Scoped 계열😀', values: ['7', '-3', '15'] } };

async function recordCombo(kind, operation, bytes) {
  const directory = process.env.HWPJS_SERIES_OUTPUT;
  if (directory) await writeFile(join(directory, `${kind}-${operation}.hwpx`), bytes);
}

function checkOffers(discovery, selectedKind) {
  assert.equal(discovery.schemaVersion, 1);
  assert.equal(discovery.chartSha256.length, 32);
  assert.deepEqual(
    discovery.plots.map(({ kind, canAdd, canRemove }) => [kind, canAdd, canRemove]),
    [
      ['barChart', true, true],
      ['lineChart', true, true],
    ],
  );
  return discovery.plots.find(({ kind }) => kind === selectedKind);
}

for (const kind of ['bar', 'line']) {
  test(
    `ReleaseSmall plot ABI adds to earlier plot with ${kind} terminal`,
    {
      skip: !comboEnabled,
    },
    async (t) => {
      const wasmModule = await module();
      const instantiate = WebAssembly.instantiate;
      let exports;
      const original = Uint8Array.from(
        await readFile(join(comboFixtures, `${kind}-original.hwpx`)),
      );
      const spy = t.mock.method(WebAssembly, 'instantiate', async (...args) => {
        const instance = await instantiate(...args);
        exports = instance.exports;
        return instance;
      });
      const editor = await createHwpxEditor(wasmModule);
      spy.mock.restore();
      try {
        editor.open(original);
        editor.enableHistoryDefault();
        assert.equal(editor.chartSeriesStructureVersion(), 1);
        assert.equal(editor.chartSeriesPlotVersion(), 1);
        const target = { section: 0, wrapper: editor.chartNodes(0)[0] };
        assert.throws(
          () => editor.captureChartSeriesStructure(target),
          /UnsupportedChartSeriesStructure/,
        );
        assert.equal(exports.hwpx_edit_output_len(), 0);
        assert.equal(
          exports.hwpx_edit_chart_series_plot_discover(target.section, target.wrapper),
          1,
        );
        assert.ok(exports.hwpx_edit_output_len() > 0);
        assert.equal(
          exports.hwpx_edit_chart_series_plot_capture(target.section, target.wrapper, 0, 0, 31),
          0,
        );
        assert.equal(exports.hwpx_edit_output_len(), 0, 'invalid capture frees a prior output');
        const discovery = editor.discoverChartSeriesPlots(target);
        assert.equal(exports.hwpx_edit_output_len(), 0);
        const chosen = checkOffers(discovery, kind === 'bar' ? 'lineChart' : 'barChart');
        const other = discovery.plots.find(({ plotNode }) => plotNode !== chosen.plotNode);
        const selection = {
          ...target,
          plotNode: chosen.plotNode,
          chartSha256: discovery.chartSha256,
        };
        const peer = editor.captureChartSeriesPlot({ ...selection, plotNode: other.plotNode });
        assert.equal(peer.plotKind, other.kind);
        assert.equal(editor.releaseChartSeriesStructure(peer.leaseKey), true);
        assert.equal(exports.hwpx_edit_output_len(), 0);
        assert.throws(
          () => editor.captureChartSeriesPlot({ ...selection, plotNode: 0 }),
          /InvalidChartPlotSelection/,
        );
        assert.deepEqual(editor.save(), original);

        const cancelled = editor.captureChartSeriesPlot(selection);
        assert.equal(exports.hwpx_edit_output_len(), 0);
        assert.equal(editor.releaseChartSeriesStructure(cancelled.leaseKey), true);
        assert.equal(editor.applyChartSeriesStructure(cancelled.leaseKey, comboAdd).nativeCode, 0);
        const replaced = editor.captureChartSeriesPlot(selection);
        const captured = editor.captureChartSeriesPlot(selection);
        assert.equal(editor.applyChartSeriesStructure(replaced.leaseKey, comboAdd).nativeCode, 0);
        assert.deepEqual(
          editor.discoverChartSeriesPlots(target),
          discovery,
          'discovery retained lease',
        );
        assert.equal(captured.plotNode, chosen.plotNode);
        assert.equal(captured.plotKind, chosen.kind);
        assert.equal(editor.applyChartSeriesStructure(captured.leaseKey, comboAdd).nativeCode, 1);
        assert.equal(exports.hwpx_edit_output_len(), 0);
        const saved = editor.save();
        await recordCombo(kind, 'add', saved);
        assert.equal(editor.applyChartSeriesStructure(captured.leaseKey, comboAdd).nativeCode, 0);
        assert.throws(() => editor.captureChartSeriesPlot(selection), /StaleChartPlotSelection/);
        assert.equal(exports.hwpx_edit_output_len(), 0);
        assert.deepEqual(editor.save(), saved);
        assert.equal(editor.undo(), true);
        assert.deepEqual(editor.save(), original);
        assert.equal(editor.redo(), true);
        assert.deepEqual(editor.save(), saved);
        const fresh = await createHwpxEditor(wasmModule);
        try {
          fresh.open(saved);
          fresh.enableHistoryDefault();
          const freshTarget = { section: 0, wrapper: fresh.chartNodes(0)[0] };
          const reopened = fresh.discoverChartSeriesPlots(freshTarget);
          const offer = checkOffers(reopened, chosen.kind);
          const after = fresh.captureChartSeriesPlot({
            ...freshTarget,
            plotNode: offer.plotNode,
            chartSha256: reopened.chartSha256,
          });
          assert.deepEqual(after.series, [...captured.series, { idx: 4, name: comboAdd.add.name }]);
          assert.equal(fresh.releaseChartSeriesStructure(after.leaseKey), true);
        } finally {
          fresh.close();
        }
      } finally {
        editor.close();
      }
    },
  );
}

for (const kind of ['bar', 'line']) {
  test(
    `ReleaseSmall real Worker removes from earlier plot with ${kind} terminal`,
    {
      skip: !comboEnabled,
    },
    async () => {
      const wasmModule = await module();
      const editor = createEditor({
        runtimeFactory: () => createWorkerEditorRuntime({ wasmModule, workerFactory: nodeWorker }),
      });
      try {
        const original = Uint8Array.from(
          await readFile(join(comboFixtures, `${kind}-original.hwpx`)),
        );
        const state = await editor.load(original, { format: 'hwpx', editable: true });
        assert.equal(state.content.chartSeriesStructureVersion, 1);
        assert.equal(state.content.chartSeriesPlotVersion, 1);
        const [{ section, wrapper }] = state.content.chartTargets;
        const target = { section, wrapper };
        const read = (kind, fields) =>
          editor.readResource(
            { kind, ...fields },
            {
              token: editor.getEditorState().token,
            },
          );
        const apply = (leaseKey, change) =>
          editor.requestExperimental(
            { kind: applyKind, leaseKey, change },
            {
              mutation: true,
              token: editor.getEditorState().token,
            },
          );
        const { discovery, error } = await read(discoverKind, { target });
        assert.equal(error, undefined);
        const chosen = checkOffers(discovery, kind === 'bar' ? 'lineChart' : 'barChart');
        const selected = {
          ...target,
          plotNode: chosen.plotNode,
          chartSha256: discovery.chartSha256,
        };
        const cancelled = await read(captureKind, { target: selected });
        assert.equal(cancelled.captureRevision, state.nativeHistoryRevision);
        assert.equal(
          (await read(releaseKind, { leaseKey: cancelled.capture.leaseKey })).error,
          undefined,
        );
        assert.equal(
          (await apply(cancelled.capture.leaseKey, comboAdd)).status,
          'rejected-unapplied',
        );
        const { capture } = await read(captureKind, { target: selected });
        const result = await apply(capture.leaseKey, { remove: capture.series[0].idx });
        assert.equal(result.status, 'committed-with-snapshot', result.error);
        assert.equal(result.state.nativeHistoryRevision, state.nativeHistoryRevision + 1);
        const saved = (await editor.save()).bytes;
        await recordCombo(kind, 'remove', saved);
        await assert.rejects(read(captureKind, { target: selected }), /StaleChartPlotSelection/);
        assert.deepEqual((await editor.save()).bytes, saved);
        assert.equal((await editor.undo()).status, 'committed-with-snapshot');
        assert.deepEqual((await editor.save()).bytes, original);
        assert.equal((await editor.redo()).status, 'committed-with-snapshot');
        assert.deepEqual((await editor.save()).bytes, saved);
        const opened = await editor.load(saved, { format: 'hwpx', editable: true });
        const [site] = opened.content.chartTargets;
        const freshTarget = { section: site.section, wrapper: site.wrapper };
        const after = await read(discoverKind, { target: freshTarget });
        const fresh = after.discovery.plots.find(({ kind }) => kind === chosen.kind);
        assert.equal(fresh.canRemove, false);
        const reopened = await read(captureKind, {
          target: {
            ...freshTarget,
            plotNode: fresh.plotNode,
            chartSha256: after.discovery.chartSha256,
          },
        });
        assert.deepEqual(reopened.capture.series, capture.series.slice(1));
        assert.equal(
          (await read(releaseKind, { leaseKey: reopened.capture.leaseKey })).error,
          undefined,
        );
      } finally {
        await editor.dispose();
      }
    },
  );
}

test(
  'published right-axis combo accepts earlier bar add and refuses last removal',
  {
    skip: !enabled,
  },
  async () => {
    const editor = await createHwpxEditor(await module());
    try {
      const original = Uint8Array.from(
        await readFile(join(fixtures, 'hwpx-editable-dual-axis-combo.hwpx')),
      );
      editor.open(original);
      editor.enableHistoryDefault();
      const target = { section: 0, wrapper: editor.chartNodes(0)[0] };
      const discovery = editor.discoverChartSeriesPlots(target);
      assert.deepEqual(
        discovery.plots.map(({ kind, canAdd, canRemove }) => [kind, canAdd, canRemove]),
        [
          ['barChart', true, false],
          ['lineChart', true, false],
        ],
      );
      for (const { plotNode } of discovery.plots) {
        const capture = editor.captureChartSeriesPlot({
          ...target,
          plotNode,
          chartSha256: discovery.chartSha256,
        });
        assert.equal(capture.series.length, 1);
        const refusal = editor.applyChartSeriesStructure(capture.leaseKey, {
          remove: capture.series[0].idx,
        });
        assert.equal(refusal.nativeCode, 0);
        assert.match(refusal.error, /LastChartSeries/);
        assert.deepEqual(editor.save(), original);
        assert.equal(editor.undo(), false);
      }
      const display = () =>
        chartPreviewPrimitives(editor.chartDisplay(target.section, target.wrapper));
      const initial = display();
      assert.equal(initial.state, 'ready');
      assert.ok(initial.right_value_axis);
      const bar = editor.captureChartSeriesPlot({
        ...target,
        plotNode: discovery.plots[0].plotNode,
        chartSha256: discovery.chartSha256,
      });
      assert.equal(editor.applyChartSeriesStructure(bar.leaseKey, comboAdd).nativeCode, 1);
      const saved = editor.save();
      await recordCombo('pages', 'add', saved);
      editor.open(saved);
      const rendered = display();
      assert.equal(rendered.state, 'ready');
      assert.equal(rendered.bars.length, initial.bars.length + bar.categories.length);
      // Physical node and point ordinals move when a series is inserted ahead of the line.
      const geometry = (lines) =>
        lines.map(({ paths, marker }) => ({
          marker,
          paths: paths.map((path) => path.map(({ ordinal: _ordinal, ...point }) => point)),
        }));
      assert.deepEqual(geometry(rendered.lines), geometry(initial.lines));
      assert.deepEqual(rendered.right_value_axis.ticks, initial.right_value_axis.ticks);
      assert.equal(
        rendered.right_value_axis.major_tick_mark.value,
        initial.right_value_axis.major_tick_mark.value,
      );
    } finally {
      editor.close();
    }
  },
);

for (const kind of ['scatterChart', 'bubbleChart']) {
  test(
    `ReleaseSmall HWPX individual XY points for ${kind} preserve values and exact history`,
    { skip: !enabled },
    async () => {
      const editor = await createHwpxEditor(await module());
      const source = await fixture(kind);
      try {
        editor.open(source);
        editor.enableHistoryDefault();
        assert.equal(editor.chartXYPointVersion(), 1);
        const target = { section: 0, wrapper: editor.chartNodes(0)[0] };
        const existing = editor.captureChartSeriesStructureXY(target);
        const [series] = existing.series;
        editor.releaseChartSeriesStructure(existing.leaseKey);
        const selected = { ...target, seriesIdx: series.idx };
        const before = editor.captureChartXYPoint(selected);
        assert.equal(before.plotKind, kind);
        assert.deepEqual(before.series, { idx: series.idx, name: series.name });
        assert.equal(before.points.length, 3);
        const point = { x: '-7.50', y: '11', ...(kind === 'bubbleChart' ? { size: '4' } : {}) };
        const append = editor.applyChartXYPoint(before.leaseKey, { add: point });
        assert.equal(append.nativeCode, 1, append.error);
        const added = editor.save();
        const grown = editor.captureChartXYPoint(selected);
        assert.deepEqual(grown.points, [...before.points, point]);
        const remove = editor.applyChartXYPoint(grown.leaseKey, {
          remove: { ordinal: 1, expected: before.points[1] },
        });
        assert.equal(remove.nativeCode, 1, remove.error);
        const removed = editor.save();
        for (const expected of [added, source]) {
          assert.equal(editor.undo(), true);
          assert.deepEqual(editor.save(), expected);
        }
        for (const expected of [added, removed]) {
          assert.equal(editor.redo(), true);
          assert.deepEqual(editor.save(), expected);
        }

        editor.open(removed);
        editor.enableHistoryDefault();
        const final = editor.captureChartXYPoint({ ...selected, wrapper: editor.chartNodes(0)[0] });
        assert.equal(final.scatterStyle, before.scatterStyle);
        assert.deepEqual(final.series, before.series);
        assert.deepEqual(final.points, [before.points[0], ...before.points.slice(2), point]);
        editor.releaseChartXYPoint(final.leaseKey);
        assert.deepEqual(editor.save(), removed);
      } finally {
        editor.close();
      }
    },
  );
}

test(
  'ReleaseSmall HWPX right-axis bounds preserve point data and exact history',
  { skip: !enabled },
  async () => {
    const source = Uint8Array.from(
      await readFile(join(fixtures, 'hwpx-editable-dual-axis-combo.hwpx')),
    );
    const editor = await createHwpxEditor(await module());
    try {
      editor.open(source);
      editor.enableHistoryDefault();
      assert.equal(editor.chartRightAxisBoundsVersion(), 1);
      const target = { section: 0, wrapper: editor.chartNodes(0)[0] };
      const points = editor.chartPoints(target.section, target.wrapper).values.points;
      const before = editor.captureChartRightAxisBounds(target);
      const expected = { minimum: '900', maximum: '1700' };
      const value = { minimum: '800', maximum: '1800' };
      assert.equal(before.minimum, expected.minimum);
      assert.equal(before.maximum, expected.maximum);
      const changed = editor.applyChartRightAxisBounds(before.leaseKey, { expected, value });
      assert.equal(changed.nativeCode, 1, changed.error);
      const after = editor.save();
      assert.notDeepEqual(after, source);
      assert.equal(editor.undo(), true);
      assert.deepEqual(editor.save(), source);
      assert.equal(editor.redo(), true);
      assert.deepEqual(editor.save(), after);

      editor.open(after);
      editor.enableHistoryDefault();
      const wrapper = editor.chartNodes(0)[0];
      const current = editor.captureChartRightAxisBounds({ section: 0, wrapper });
      assert.equal(current.minimum, value.minimum);
      assert.equal(current.maximum, value.maximum);
      editor.releaseChartRightAxisBounds(current.leaseKey);
      assert.deepEqual(editor.chartPoints(0, wrapper).values.points, points);
      assert.deepEqual(editor.save(), after);
    } finally {
      editor.close();
    }
  },
);

for (const [from, to, grouping, methodSuffix] of [
  ['lineChart', 'areaChart', 'stacked', ''],
  ['areaChart', 'lineChart', 'percentStacked', ''],
  ['line3DChart', 'area3DChart', 'standard', '3D'],
  ['area3DChart', 'line3DChart', 'standard', '3D'],
]) {
  test(
    `ReleaseSmall HWPX chart kind converts ${from} to ${to} and retains ${grouping}`,
    { skip: !enabled },
    async () => {
      const editor = await createHwpxEditor(await module());
      const source = await fixture(from);
      try {
        editor.open(source);
        editor.enableHistoryDefault();
        assert.equal(editor[`chartKind${methodSuffix}Version`](), 1);
        const target = { section: 0, wrapper: editor.chartNodes(0)[0] };
        const points = editor.chartPoints(target.section, target.wrapper).values.points;
        const before = editor[`captureChartKind${methodSuffix}`](target);
        assert.equal(before.kind, from);
        assert.equal(before.grouping, grouping);
        const changed = editor[`applyChartKind${methodSuffix}`](before.leaseKey, {
          expected: from,
          value: to,
        });
        assert.equal(changed.nativeCode, 1, changed.error);
        const saved = editor.save();
        assert.notDeepEqual(saved, source);
        assert.equal(editor.undo(), true);
        assert.deepEqual(editor.save(), source);
        assert.equal(editor.redo(), true);
        assert.deepEqual(editor.save(), saved);

        editor.open(saved);
        editor.enableHistoryDefault();
        const wrapper = editor.chartNodes(0)[0];
        const current = editor[`captureChartKind${methodSuffix}`]({ section: 0, wrapper });
        assert.equal(current.kind, to);
        assert.equal(current.grouping, grouping);
        assert.deepEqual(editor.chartPoints(0, wrapper).values.points, points);
        const same = editor[`applyChartKind${methodSuffix}`](current.leaseKey, {
          expected: to,
          value: to,
        });
        assert.equal(same.nativeCode, 2, same.error);
        assert.deepEqual(editor.save(), saved);
      } finally {
        editor.close();
      }
    },
  );
}

for (const [plotKind, grouping, expected, value, filename] of [
  ['barChart', 'percentStacked', 'bar', 'col'],
  ['bar3DChart', 'stacked', 'col', 'bar'],
  ['barChart', 'clustered', 'col', 'bar', 'chart-data-edit.hwpx'],
]) {
  test(
    `ReleaseSmall HWPX bar direction preserves ${plotKind} and ${grouping}`,
    { skip: !enabled },
    async () => {
      const editor = await createHwpxEditor(await module());
      const source = filename
        ? Uint8Array.from(await readFile(join(fixtures, filename)))
        : await fixture(plotKind);
      try {
        editor.open(source);
        editor.enableHistoryDefault();
        assert.equal(editor.chartBarDirectionVersion(), 1);
        const target = { section: 0, wrapper: editor.chartNodes(0)[0] };
        const points = editor.chartPoints(target.section, target.wrapper).values.points;
        const before = editor.captureChartBarDirection(target);
        assert.equal(before.direction, expected);
        assert.equal(before.grouping, grouping);
        assert.equal(before.plotKind, plotKind);
        const result = editor.applyChartBarDirection(before.leaseKey, { expected, value });
        assert.equal(result.nativeCode, 1, result.error);
        const saved = editor.save();
        assert.notDeepEqual(saved, source);
        assert.equal(editor.undo(), true);
        assert.deepEqual(editor.save(), source);
        assert.equal(editor.redo(), true);
        assert.deepEqual(editor.save(), saved);
        editor.open(saved);
        editor.enableHistoryDefault();
        const wrapper = editor.chartNodes(0)[0];
        const current = editor.captureChartBarDirection({ section: 0, wrapper });
        assert.equal(current.direction, value);
        assert.equal(current.grouping, grouping);
        assert.equal(current.plotKind, plotKind);
        assert.deepEqual(editor.chartPoints(0, wrapper).values.points, points);
        const noop = editor.applyChartBarDirection(current.leaseKey, { expected: value, value });
        assert.equal(noop.nativeCode, 2, noop.error);
        assert.deepEqual(editor.save(), saved);
        const reverse = editor.captureChartBarDirection({ section: 0, wrapper });
        const restored = editor.applyChartBarDirection(reverse.leaseKey, {
          expected: value,
          value: expected,
        });
        assert.equal(restored.nativeCode, 1, restored.error);
        const roundTrip = editor.captureChartBarDirection({ section: 0, wrapper });
        assert.equal(roundTrip.direction, expected);
        assert.equal(roundTrip.grouping, grouping);
        assert.equal(roundTrip.plotKind, plotKind);
        editor.releaseChartBarDirection(roundTrip.leaseKey);
        assert.deepEqual(editor.chartPoints(0, wrapper).values.points, points);
      } finally {
        editor.close();
      }
    },
  );
}

for (const [plotKind, direction, expected, value, filename] of [
  ['barChart', 'bar', 'percentStacked', 'clustered'],
  ['bar3DChart', 'col', 'stacked', 'percentStacked'],
  ['barChart', 'col', 'clustered', 'stacked', 'chart-data-edit.hwpx'],
]) {
  test(
    `ReleaseSmall HWPX bar grouping changes ${plotKind} from ${expected} to ${value}`,
    { skip: !enabled },
    async () => {
      const editor = await createHwpxEditor(await module());
      const source = filename
        ? Uint8Array.from(await readFile(join(fixtures, filename)))
        : await fixture(plotKind);
      try {
        editor.open(source);
        editor.enableHistoryDefault();
        assert.equal(editor.chartBarGroupingVersion(), 1);
        const target = { section: 0, wrapper: editor.chartNodes(0)[0] };
        const points = editor.chartPoints(target.section, target.wrapper).values.points;
        const before = editor.captureChartBarGrouping(target);
        assert.equal(before.direction, direction);
        assert.equal(before.grouping, expected);
        assert.equal(before.plotKind, plotKind);
        const result = editor.applyChartBarGrouping(before.leaseKey, { expected, value });
        assert.equal(result.nativeCode, 1, result.error);
        const saved = editor.save();
        assert.notDeepEqual(saved, source);
        assert.equal(editor.undo(), true);
        assert.deepEqual(editor.save(), source);
        assert.equal(editor.redo(), true);
        assert.deepEqual(editor.save(), saved);
        editor.open(saved);
        editor.enableHistoryDefault();
        const wrapper = editor.chartNodes(0)[0];
        const current = editor.captureChartBarGrouping({ section: 0, wrapper });
        assert.equal(current.direction, direction);
        assert.equal(current.grouping, value);
        assert.equal(current.plotKind, plotKind);
        assert.deepEqual(editor.chartPoints(0, wrapper).values.points, points);
        const noop = editor.applyChartBarGrouping(current.leaseKey, { expected: value, value });
        assert.equal(noop.nativeCode, 2, noop.error);
        assert.deepEqual(editor.save(), saved);
      } finally {
        editor.close();
      }
    },
  );
}

for (const [plotKind, expected, value] of [
  ['lineChart', 'stacked', 'standard'],
  ['areaChart', 'percentStacked', 'stacked'],
  ['line3DChart', 'standard', 'percentStacked'],
  ['area3DChart', 'standard', 'stacked'],
]) {
  test(
    `ReleaseSmall HWPX line area grouping changes ${plotKind} from ${expected} to ${value}`,
    { skip: !enabled },
    async () => {
      const editor = await createHwpxEditor(await module());
      const source = await fixture(plotKind);
      try {
        editor.open(source);
        editor.enableHistoryDefault();
        assert.equal(editor.chartLineAreaGroupingVersion(), 1);
        const target = { section: 0, wrapper: editor.chartNodes(0)[0] };
        const points = editor.chartPoints(target.section, target.wrapper).values.points;
        const before = editor.captureChartLineAreaGrouping(target);
        assert.equal(before.grouping, expected);
        assert.equal(before.plotKind, plotKind);
        const result = editor.applyChartLineAreaGrouping(before.leaseKey, { expected, value });
        assert.equal(result.nativeCode, 1, result.error);
        const saved = editor.save();
        assert.notDeepEqual(saved, source);
        assert.equal(editor.undo(), true);
        assert.deepEqual(editor.save(), source);
        assert.equal(editor.redo(), true);
        assert.deepEqual(editor.save(), saved);
        editor.open(saved);
        editor.enableHistoryDefault();
        const wrapper = editor.chartNodes(0)[0];
        const current = editor.captureChartLineAreaGrouping({ section: 0, wrapper });
        assert.equal(current.grouping, value);
        assert.equal(current.plotKind, plotKind);
        assert.deepEqual(editor.chartPoints(0, wrapper).values.points, points);
        const noop = editor.applyChartLineAreaGrouping(current.leaseKey, {
          expected: value,
          value,
        });
        assert.equal(noop.nativeCode, 2, noop.error);
        assert.deepEqual(editor.save(), saved);
      } finally {
        editor.close();
      }
    },
  );
}
