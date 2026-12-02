import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  createEditor,
  createHwpxChartSeriesStructureEditor,
  SET_OBJECT_GEOMETRY_COMMAND,
} from '../../packages/core/dist/index.js';
import { createReaderRuntimeFactory } from '../../packages/core/dist/runtime.js';
import { createHwpxEditor } from '../../js/hwpx-editor.mjs';

async function pinned(path, expected) {
  assert(path && /^[a-f0-9]{64}$/u.test(expected ?? ''), 'ExplicitArtifactAndShaRequired');
  const bytes = await readFile(path);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), expected);
  return bytes;
}
const bytes = await pinned(process.env.HWPJS_TEST_WASM, process.env.HWPJS_TEST_WASM_SHA256);
assert.deepEqual(
  await readFile(new URL('../../packages/core/dist/hwpjs.wasm', import.meta.url)),
  bytes,
);
const wasmModule = await WebAssembly.compile(bytes);

for (const mode of ['SHARED', 'RIGHT']) {
  test(`Core/SDK ${mode} plot witness, series add and exact history/reopen`, async () => {
    const source = await pinned(
      process.env['HWPJS_TEST_' + mode],
      process.env['HWPJS_TEST_' + mode + '_SHA256'],
    );
    const editor = createEditor({ runtimeFactory: createReaderRuntimeFactory({ wasmModule }) });
    const sdk = await createHwpxEditor(wasmModule);
    try {
      await editor.load(source, { format: 'hwpx' });
      sdk.open(source);
      sdk.enableHistoryV2();
      const wrapper = sdk.chartNodes(0).find(
        (node) =>
          sdk
            .chartDisplay(0, node)
            .plots.map(({ kind }) => kind)
            .join(',') === 'barChart,lineChart',
      );
      assert(Number.isInteger(wrapper));
      const target = { section: 0, wrapper };
      assert.equal(sdk.chartSeriesPlotVersion(), 1);
      const beforeDisplay = sdk.chartDisplay(0, wrapper);
      const wire = sdk.discoverChartSeriesPlots(target);
      const line = wire.plots.find(({ kind }) => kind === 'lineChart');
      assert.equal(line.canAdd, true);
      const sdkCapture = sdk.captureChartSeriesPlot({
        ...target,
        plotNode: line.plotNode,
        chartSha256: wire.chartSha256,
      });
      assert.equal(sdkCapture.plotKind, 'lineChart');
      assert.equal(sdk.releaseChartSeriesStructure(sdkCapture.leaseKey), true);
      const port = createHwpxChartSeriesStructureEditor(editor);
      assert.equal(port.plotAvailable(), true);
      const original = (await editor.save()).bytes;
      const offer = await port.discoverPlots(target);
      const [barPlot, linePlot] = offer.plots;
      assert.equal(barPlot.canAdd, true);
      await assert.rejects(port.capturePlot(offer, { ...linePlot }), /StaleChartPlotSelection/);
      const bar = await port.capturePlot(offer, barPlot);
      assert.equal(bar.plotKind, 'barChart');
      assert.equal(await port.release(bar), true);
      const selected = await port.capturePlot(offer, linePlot);
      assert.deepEqual(selected.series, sdkCapture.series);
      const values = selected.categories.map(() => (mode === 'RIGHT' ? '1200' : '12'));
      const result = await port.apply(selected, { add: { name: 'Added line', values } });
      assert.equal(result.status, 'committed-with-snapshot', result.error);
      assert.equal(port.discoveryCurrent(offer), false);
      await assert.rejects(port.capturePlot(offer, linePlot), /StaleChartPlotSelection/);
      const edited = (await editor.save()).bytes;
      assert.notDeepEqual(edited, original);
      sdk.open(edited);
      sdk.enableHistoryV2();
      const after = sdk.discoverChartSeriesPlots(target);
      assert.notDeepEqual(after.chartSha256, wire.chartSha256);
      const fresh = sdk.captureChartSeriesPlot({
        ...target,
        plotNode: after.plots[1].plotNode,
        chartSha256: after.chartSha256,
      });
      assert.deepEqual(
        fresh.series.map(({ name }) => name),
        [...selected.series.map(({ name }) => name), 'Added line'],
      );
      const afterDisplay = sdk.chartDisplay(0, wrapper);
      const axisIds = (display) => display.axis_links.map(({ id }) => id);
      assert.deepEqual(axisIds(afterDisplay), axisIds(beforeDisplay));
      assert.deepEqual(axisIds(afterDisplay).toSorted(), [1, 1, 2, mode === 'RIGHT' ? 3 : 2]);
      assert.equal((await editor.undo()).status, 'committed-with-snapshot');
      assert.deepEqual((await editor.save()).bytes, original);
      assert.equal((await editor.redo()).status, 'committed-with-snapshot');
      assert.deepEqual((await editor.save()).bytes, edited);
    } finally {
      sdk.close();
      await editor.dispose();
    }
  });
}

test('public right-axis combo resizes and edits the earlier bar plot in separate history steps', async () => {
  const source = await pinned(process.env.HWPJS_TEST_RIGHT, process.env.HWPJS_TEST_RIGHT_SHA256);
  const editor = createEditor({ runtimeFactory: createReaderRuntimeFactory({ wasmModule }) });
  const save = async () => (await editor.save()).bytes;
  const port = createHwpxChartSeriesStructureEditor(editor);
  try {
    await editor.load(source, { format: 'hwpx' });
    const original = await save();
    const [chart] = editor.getEditorState().content.chartTargets;
    const geometry = { kind: 'chart', section: chart.section, node: chart.wrapper };
    const site = { section: chart.section, wrapper: chart.wrapper };
    const before = await editor.getObjectGeometry(geometry);
    assert.equal(before.state, 'available', before.reason);
    assert.equal(before.observation.editable.size, true);
    const { width, height } = before.observation.frame;
    const resized = await editor.dispatchCommand(SET_OBJECT_GEOMETRY_COMMAND, {
      target: before.target,
      patch: { width: width + 1500, height: height + 750 },
    });
    assert.equal(resized.status, 'committed-with-snapshot', resized.error);
    const resizedBytes = await save();
    const discovery = await port.discoverPlots(site);
    const [bar, line] = discovery.plots;
    assert.equal(bar.kind, 'barChart');
    assert.equal(line.kind, 'lineChart');
    const initial = await port.capturePlot(discovery, bar);
    const added = await port.apply(initial, {
      add: { name: '새 막대', values: initial.categories.map(() => '12') },
    });
    assert.equal(added.status, 'committed-with-snapshot', added.error);
    const addedBytes = await save();
    const updated = await port.discoverPlots(site);
    const barWithAddition = await port.capturePlot(updated, updated.plots[0]);
    assert.equal(barWithAddition.series.length, 2);
    const removed = await port.apply(barWithAddition, { remove: barWithAddition.series[0].idx });
    assert.equal(removed.status, 'committed-with-snapshot', removed.error);
    const edited = await save();
    assert.equal((await editor.undo()).status, 'committed-with-snapshot');
    assert.deepEqual(await save(), addedBytes);
    assert.equal((await editor.undo()).status, 'committed-with-snapshot');
    assert.deepEqual(await save(), resizedBytes);
    assert.equal((await editor.undo()).status, 'committed-with-snapshot');
    assert.deepEqual(await save(), original);
    assert.equal((await editor.redo()).status, 'committed-with-snapshot');
    assert.deepEqual(await save(), resizedBytes);
    assert.equal((await editor.redo()).status, 'committed-with-snapshot');
    assert.deepEqual(await save(), addedBytes);
    assert.equal((await editor.redo()).status, 'committed-with-snapshot');
    assert.deepEqual(await save(), edited);
    await editor.load(edited, { format: 'hwpx' });
    const reopened = await editor.getObjectGeometry(geometry);
    assert.equal(reopened.state, 'available', reopened.reason);
    assert.equal(reopened.observation.frame.width, width + 1500);
    assert.equal(reopened.observation.frame.height, height + 750);
    const next = await port.discoverPlots(site);
    const current = await port.capturePlot(next, next.plots[0]);
    assert.deepEqual(
      current.series.map(({ name }) => name),
      ['새 막대'],
    );
    assert.equal(await port.release(current), true);
    assert.deepEqual(await save(), edited);
  } finally {
    await editor.dispose();
  }
});
