import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { createExperimentalHwp5Editor } from '../../js/hwp5-editor.mjs';
import { createCanvasKitHwp5ChartCanvasProvider } from '../../packages/cli/src/hwp5-chart-canvaskit.ts';

assert(process.env.HWPJS_TEST_WASM, 'ExplicitNativeInputsRequired');
const module = await WebAssembly.compile(await readFile(process.env.HWPJS_TEST_WASM));
const vendor = new URL('../../packages/cli/vendor/chart-canvas/', import.meta.url);
const initialize = createRequire(import.meta.url)(
  fileURLToPath(new URL('chart-canvas.cjs', vendor)),
);
const provider = await createCanvasKitHwp5ChartCanvasProvider({
  initialize: () =>
    initialize({ locateFile: () => fileURLToPath(new URL('chart-canvas.wasm', vendor)) }),
  loadFont: async () => gunzipSync(await readFile(new URL('chart-sans-kr.otf.gz', vendor))),
});

for (const axis of ['shared', 'dual']) {
  for (const kind of ['barChart', 'lineChart']) {
    test(`public HWP5 SDK changes ${kind} series in the ${axis}-axis gallery example`, async () => {
      const source = new Uint8Array(
        await readFile(
          new URL(
            `../../tools/pages-demo/fixtures/hwp5-editable-${axis}-axis-combo.hwp`,
            import.meta.url,
          ),
        ),
      );
      const options = { chartLiteralCanvasProvider: provider };
      const editor = await createExperimentalHwp5Editor(module, source, options);
      const discover = (document) => {
        const [chart] = document.hwp5ChartCandidates().candidates;
        return document.discoverHwp5ChartSeries(chart.section, chart.owner.control_node);
      };
      try {
        editor.enableHistoryV2();
        assert.equal(editor.hwp5ChartSeriesStructureVersion(), 1);
        const before = discover(editor);
        const target = before.plots.find((plot) => plot.kind === kind);
        const peer = before.plots.find((plot) => plot.kind !== kind);
        const capture = editor.captureHwp5ChartSeries(before, target);
        const values =
          axis === 'dual' && kind === 'lineChart' ? ['1100', '1200', '1300'] : ['11', '22', '33'];
        const append = { kind: 'append', name: 'SDK series', values };
        const applied = await editor.editHwp5ChartSeries(capture, append);
        assert.equal(applied.application, 'applied');
        assert.equal(editor.isHwp5ChartSeriesCurrent(capture), false);
        await assert.rejects(
          editor.editHwp5ChartSeries(capture, append),
          /StaleChartSeriesCapture/,
        );
        const added = editor.save({ allowStaleLayout: true }).bytes;
        const after = discover(editor);
        const grown = after.plots.find((plot) => plot.kind === kind);
        assert.equal(grown.series.length, target.series.length + 1);
        const [{ seriesNode, index, order }] = grown.series;
        const removal = editor.captureHwp5ChartSeries(after, grown);
        const removed = await editor.editHwp5ChartSeries(removal, {
          kind: 'remove',
          seriesNode,
          index,
          order,
        });
        assert.equal(removed.application, 'applied');
        const edited = editor.save({ allowStaleLayout: true }).bytes;
        await editor.undo();
        assert.deepEqual(editor.save({ allowStaleLayout: true }).bytes, added);
        await editor.undo();
        assert.deepEqual(editor.save().bytes, source);
        await editor.redo();
        assert.deepEqual(editor.save({ allowStaleLayout: true }).bytes, added);
        await editor.redo();
        assert.deepEqual(editor.save({ allowStaleLayout: true }).bytes, edited);
        const reopened = await createExperimentalHwp5Editor(module, edited, options);
        try {
          reopened.enableHistoryV2();
          const final = discover(reopened);
          assert.deepEqual(final.categories, before.categories);
          assert.deepEqual(
            final.plots.find((plot) => plot.kind === kind).series.map((row) => row.name),
            [...target.series.slice(1).map((row) => row.name), append.name],
          );
          assert.deepEqual(
            final.plots.find((plot) => plot.kind !== kind).series.map((row) => row.name),
            peer.series.map((row) => row.name),
          );
          const [chart] = reopened.hwp5ChartCandidates().candidates;
          const display = reopened.hwp5ChartDisplay(chart.section, chart.owner.control_node);
          const plotted = display.data.plots.find((plot) => plot.kind === kind);
          assert.ok(plotted);
          const literals = reopened.captureHwp5ChartData(
            chart.section,
            chart.owner.control_node,
          ).literals;
          assert.deepEqual(literals.series.find((row) => row.name === append.name)?.values, values);
          assert.deepEqual(reopened.save().bytes, edited);
        } finally {
          reopened.close();
        }
      } finally {
        editor.close();
      }
    });
  }
}

for (const axis of ['shared', 'dual']) {
  test(`public HWP5 SDK renames a series in the ${axis}-axis gallery example`, async () => {
    const source = new Uint8Array(
      await readFile(
        new URL(
          `../../tools/pages-demo/fixtures/hwp5-editable-${axis}-axis-combo.hwp`,
          import.meta.url,
        ),
      ),
    );
    const options = { chartLiteralCanvasProvider: provider };
    const editor = await createExperimentalHwp5Editor(module, source, options);
    const capture = (document) => {
      const [chart] = document.hwp5ChartCandidates().candidates;
      return document.captureHwp5ChartData(chart.section, chart.owner.control_node);
    };
    try {
      editor.enableHistoryV2();
      const before = capture(editor);
      assert.equal(before.seriesRenameAvailable, true);
      const [columns, line] = before.literals.series;
      const unchanged = await editor.editHwp5ChartData(before, [
        { series_name: { series: 1, expected: line.name, value: line.name } },
      ]);
      assert.equal(unchanged.changed, false);
      assert.equal(unchanged.nativeCode, 2);
      assert.deepEqual(editor.save().bytes, source);
      const value = '보조 <축> & _x0020_ 📊';
      const rename = [{ series_name: { series: 1, expected: line.name, value } }];
      const active = capture(editor);
      const result = await editor.editHwp5ChartData(active, rename);
      assert.equal(result.application, 'applied');
      const edited = editor.save({ allowStaleLayout: true }).bytes;
      assert.notDeepEqual(edited, source);
      await assert.rejects(editor.editHwp5ChartData(active, rename), /StaleChartLiteralCapture/);
      await editor.undo();
      assert.deepEqual(editor.save().bytes, source);
      await editor.redo();
      assert.deepEqual(editor.save({ allowStaleLayout: true }).bytes, edited);
      const reopened = await createExperimentalHwp5Editor(module, edited, options);
      try {
        reopened.enableHistoryV2();
        const after = capture(reopened);
        assert.equal(after.profile, before.profile);
        assert.deepEqual(after.literals.categories, before.literals.categories);
        assert.deepEqual(after.literals.series, [columns, { ...line, name: value }]);
        assert.deepEqual(reopened.save().bytes, edited);
      } finally {
        reopened.close();
      }
    } finally {
      editor.close();
    }
  });
}
