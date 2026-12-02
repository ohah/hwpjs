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

for (const [suffix, kind] of [
  ['', 'barChart'],
  ['-horizontal-bar', 'barChart'],
  ['-line', 'lineChart'],
  ['-area', 'areaChart'],
  ['-stacked-column', 'barChart'],
  ['-stacked-bar', 'barChart'],
  ['-percent-stacked-column', 'barChart'],
  ['-percent-stacked-bar', 'barChart'],
  ['-3d-bar', 'bar3DChart'],
  ['-area-3d', 'area3DChart'],
  ['-radar', 'radarChart'],
  ['-surface-wireframe', 'surfaceChart'],
  ['-surface-3d', 'surface3DChart'],
  ['-scatter', 'scatterChart'],
  ['-scatter-curve', 'scatterChart'],
  ['-bubble', 'bubbleChart'],
]) {
  test(`public HWP5 SDK adds and removes a series in a single ${suffix || 'column'} plot`, async () => {
    const source = new Uint8Array(
      await readFile(
        new URL(
          `../../apps/docs/docs/public/editor/fixtures/hwp5-chart-create${suffix}.hwp`,
          import.meta.url,
        ),
      ),
    );
    const options = { chartLiteralCanvasProvider: provider };
    const editor = await createExperimentalHwp5Editor(module, source, options);
    function read(document) {
      const [chart] = document.hwp5ChartCandidates().candidates;
      const args = [chart.section, chart.owner.control_node];
      return {
        discovery: document.discoverHwp5ChartSeries(...args),
        literal: document.captureHwp5ChartData(...args),
      };
    }
    try {
      editor.enableHistoryV2();
      const { discovery, literal } = read(editor);
      assert.equal(discovery.plots.length, 1);
      const [plot] = discovery.plots;
      assert.equal(plot.kind, kind);
      assert.equal(plot.profile, literal.profile);
      const count = plot.series.length;
      const minimumSeries = kind === 'surfaceChart' || kind === 'surface3DChart' ? 2 : 1;
      assert.ok(count >= minimumSeries);
      for (const series of plot.series) assert.equal(series.canRemove, count > minimumSeries);
      const name = '새 계열 📊';
      const isCoordinate = kind === 'scatterChart' || kind === 'bubbleChart';
      const xValues = isCoordinate ? ['-2', '8'] : null;
      const bubbleSizes = kind === 'bubbleChart' ? ['2', '8'] : null;
      const values = isCoordinate
        ? ['11', '22']
        : literal.literals.categories.map((_, index) => String((index + 1) * 11));
      if (isCoordinate) {
        assert.deepEqual(discovery.categories, []);
        assert.ok(plot.maxAppendPoints >= values.length);
      }
      const change = xValues
        ? {
            kind: 'append_xy',
            name,
            x_values: xValues,
            values,
            ...(bubbleSizes ? { bubble_sizes: bubbleSizes } : {}),
          }
        : { kind: 'append', name, values };
      const capture = editor.captureHwp5ChartSeries(discovery, plot);
      const add = await editor.editHwp5ChartSeries(capture, change);
      assert.equal(add.application, 'applied', add.error);
      const added = editor.save({ allowStaleLayout: true }).bytes;
      const { discovery: grown } = read(editor);
      const [next] = grown.plots;
      assert.equal(next.series.length, count + 1);
      const { seriesNode, index, order, canRemove } = next.series[0];
      assert.equal(canRemove, true);
      const remove = await editor.editHwp5ChartSeries(editor.captureHwp5ChartSeries(grown, next), {
        kind: 'remove',
        seriesNode,
        index,
        order,
      });
      assert.equal(remove.application, 'applied', remove.error);
      const edited = editor.save({ allowStaleLayout: true }).bytes;
      for (const expected of [added, source]) {
        assert.equal(await editor.undo(), true);
        assert.deepEqual(editor.save({ allowStaleLayout: true }).bytes, expected);
      }
      for (const expected of [added, edited]) {
        assert.equal(await editor.redo(), true);
        assert.deepEqual(editor.save({ allowStaleLayout: true }).bytes, expected);
      }
      const reopened = await createExperimentalHwp5Editor(module, edited, options);
      try {
        reopened.enableHistoryV2();
        const { literal: final, discovery: reopenedDiscovery } = read(reopened);
        assert.equal(final.profile, literal.profile);
        for (const series of reopenedDiscovery.plots[0].series) {
          assert.equal(series.canRemove, count > minimumSeries);
        }
        assert.deepEqual(final.literals.categories, literal.literals.categories);
        assert.deepEqual(final.literals.series, [
          ...literal.literals.series.slice(1),
          {
            name,
            values,
            x_values: xValues,
            ...(kind === 'scatterChart' ? {} : { bubble_sizes: bubbleSizes }),
            ...(isCoordinate ? {} : { stock_role: null }),
          },
        ]);
        assert.deepEqual(reopened.save().bytes, edited);
      } finally {
        reopened.close();
      }
    } finally {
      editor.close();
    }
  });
}

for (const axis of ['shared', 'dual']) {
  test(`public HWP5 SDK adds and removes a category across both ${axis}-axis plots`, async () => {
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
    const read = (document) => {
      const [chart] = document.hwp5ChartCandidates().candidates;
      return [chart.section, chart.owner.control_node];
    };
    try {
      editor.enableHistoryV2();
      assert.equal(editor.hwp5ChartCategoryStructureVersion(), 1);
      const target = read(editor);
      const prior = editor.captureHwp5ChartData(...target);
      const before = editor.captureHwp5ChartCategories(...target);
      assert.deepEqual(before.categories, prior.literals.categories);
      assert.equal(before.series.length, 2);
      assert.equal(before.minCategories, 2);
      const label = '새 범주 <&> 📊';
      const values = axis === 'dual' ? ['11', '1100'] : ['11', '22'];
      const change = {
        kind: 'append_category',
        label,
        values: before.series.map(({ seriesNode }, index) => ({
          seriesNode,
          value: values[index],
        })),
      };
      const appended = await editor.editHwp5ChartCategories(before, change);
      assert.equal(appended.application, 'applied', appended.error);
      const added = editor.save({ allowStaleLayout: true }).bytes;
      const grown = editor.captureHwp5ChartCategories(...target);
      assert.deepEqual(grown.categories, [...before.categories, label]);
      const removed = await editor.editHwp5ChartCategories(grown, {
        kind: 'remove_category',
        categoryIndex: 0,
        expectedLabel: before.categories[0],
      });
      assert.equal(removed.application, 'applied', removed.error);
      const edited = editor.save({ allowStaleLayout: true }).bytes;
      for (const expected of [added, source]) {
        assert.equal(await editor.undo(), true);
        assert.deepEqual(editor.save({ allowStaleLayout: true }).bytes, expected);
      }
      for (const expected of [added, edited]) {
        assert.equal(await editor.redo(), true);
        assert.deepEqual(editor.save({ allowStaleLayout: true }).bytes, expected);
      }
      const fresh = await createExperimentalHwp5Editor(module, edited, options);
      try {
        fresh.enableHistoryV2();
        const after = fresh.captureHwp5ChartData(...read(fresh));
        assert.equal(after.profile, prior.profile);
        assert.deepEqual(after.literals.categories, [...before.categories.slice(1), label]);
        assert.deepEqual(
          after.literals.series,
          prior.literals.series.map((series, index) => ({
            ...series,
            values: [...series.values.slice(1), values[index]],
          })),
        );
      } finally {
        fresh.close();
      }
    } finally {
      editor.close();
    }
  });
}

for (const kind of ['scatter', 'scatter-curve', 'bubble']) {
  test(`public HWP5 SDK changes only the selected ${kind} series points`, async () => {
    const source = new Uint8Array(
      await readFile(
        new URL(
          `../../apps/docs/docs/public/editor/fixtures/hwp5-chart-create-${kind}.hwp`,
          import.meta.url,
        ),
      ),
    );
    const options = { chartLiteralCanvasProvider: provider };
    const editor = await createExperimentalHwp5Editor(module, source, options);
    const capture = (document) => {
      const [chart] = document.hwp5ChartCandidates().candidates;
      return document.captureHwp5ChartPoints(chart.section, chart.owner.control_node);
    };
    try {
      editor.enableHistoryV2();
      assert.equal(editor.hwp5ChartPointStructureVersion(), 1);
      const before = capture(editor);
      assert.equal(before.series.length, 2);
      const [selected, peer] = before.series;
      const point = { x: '-7.50', y: '11', ...(kind === 'bubble' ? { size: '4' } : {}) };
      const append = await editor.editHwp5ChartPoints(before, {
        kind: 'append_point',
        seriesNode: selected.seriesNode,
        point,
      });
      assert.equal(append.application, 'applied', append.error);
      const added = editor.save({ allowStaleLayout: true }).bytes;
      const grown = capture(editor);
      assert.deepEqual(grown.series[0].points, [...selected.points, point]);
      assert.deepEqual(grown.series[1].points, peer.points);
      const remove = await editor.editHwp5ChartPoints(grown, {
        kind: 'remove_point',
        seriesNode: grown.series[0].seriesNode,
        pointIndex: 1,
        expected: selected.points[1],
      });
      assert.equal(remove.application, 'applied', remove.error);
      const removed = editor.save({ allowStaleLayout: true }).bytes;
      for (const expected of [added, source]) {
        assert.equal(await editor.undo(), true);
        assert.deepEqual(editor.save({ allowStaleLayout: true }).bytes, expected);
      }
      for (const expected of [added, removed]) {
        assert.equal(await editor.redo(), true);
        assert.deepEqual(editor.save({ allowStaleLayout: true }).bytes, expected);
      }
      const fresh = await createExperimentalHwp5Editor(module, removed, options);
      try {
        fresh.enableHistoryV2();
        const after = capture(fresh);
        assert.equal(after.profile, before.profile);
        assert.deepEqual(after.series[0].points, [
          selected.points[0],
          ...selected.points.slice(2),
          point,
        ]);
        assert.deepEqual(after.series[1].points, peer.points);
      } finally {
        fresh.close();
      }
    } finally {
      editor.close();
    }
  });
}

test('public HWP5 SDK changes explicit right-axis bounds and preserves chart data and history', async () => {
  const readFixture = async (axis) =>
    Uint8Array.from(
      await readFile(
        new URL(
          `../../tools/pages-demo/fixtures/hwp5-editable-${axis}-axis-combo.hwp`,
          import.meta.url,
        ),
      ),
    );
  const source = await readFixture('dual');
  const options = { chartLiteralCanvasProvider: provider };
  const capture = (document) => {
    const [chart] = document.hwp5ChartCandidates().candidates;
    return document.captureHwp5ChartData(chart.section, chart.owner.control_node);
  };
  const editor = await createExperimentalHwp5Editor(module, source, options);
  try {
    editor.enableHistoryV2();
    const before = capture(editor);
    const expected = { min: '900', max: '1700' };
    const value = { min: '800', max: '1800' };
    assert.deepEqual(before.rightValueAxisBounds, expected);
    const result = await editor.editHwp5ChartData(before, [
      { right_value_axis_bounds: { expected, value } },
    ]);
    assert.equal(result.application, 'applied', result.error);
    const edited = editor.save({ allowStaleLayout: true }).bytes;
    assert.notDeepEqual(edited, source);
    assert.equal(await editor.undo(), true);
    assert.deepEqual(editor.save({ allowStaleLayout: true }).bytes, source);
    assert.equal(await editor.redo(), true);
    assert.deepEqual(editor.save({ allowStaleLayout: true }).bytes, edited);

    const reopened = await createExperimentalHwp5Editor(module, edited, options);
    try {
      reopened.enableHistoryV2();
      const after = capture(reopened);
      assert.deepEqual(after.rightValueAxisBounds, value);
      assert.deepEqual(after.literals, before.literals);
      assert.equal(after.chartTitle, before.chartTitle);
      assert.equal(after.profile, before.profile);
    } finally {
      reopened.close();
    }
  } finally {
    editor.close();
  }

  const shared = await createExperimentalHwp5Editor(module, await readFixture('shared'), options);
  try {
    shared.enableHistoryV2();
    assert.equal(capture(shared).rightValueAxisBounds, null);
  } finally {
    shared.close();
  }
});

for (const [from, to] of [
  ['line', 'area'],
  ['area', 'line'],
]) {
  test(`public HWP5 SDK converts standard ${from} to ${to} with exact history`, async () => {
    const source = Uint8Array.from(
      await readFile(
        new URL(
          `../../apps/docs/docs/public/editor/fixtures/hwp5-chart-create-${from}.hwp`,
          import.meta.url,
        ),
      ),
    );
    const options = { chartLiteralCanvasProvider: provider };
    const capture = (document) => {
      const [chart] = document.hwp5ChartCandidates().candidates;
      return document.captureHwp5ChartData(chart.section, chart.owner.control_node);
    };
    const editor = await createExperimentalHwp5Editor(module, source, options);
    try {
      editor.enableHistoryV2();
      const before = capture(editor);
      assert.equal(before.profile, `spec24_standard_${from}_literals_v1`);
      const expected = `${from}Chart`;
      const value = `${to}Chart`;
      assert.equal(before.chartKind, expected);
      const converted = await editor.editHwp5ChartData(before, [
        { chart_kind: { expected, value } },
      ]);
      assert.equal(converted.application, 'applied', converted.error);
      const saved = editor.save({ allowStaleLayout: true }).bytes;
      assert.notDeepEqual(saved, source);
      assert.equal(await editor.undo(), true);
      assert.deepEqual(editor.save({ allowStaleLayout: true }).bytes, source);
      assert.equal(await editor.redo(), true);
      assert.deepEqual(editor.save({ allowStaleLayout: true }).bytes, saved);
      const reopened = await createExperimentalHwp5Editor(module, saved, options);
      try {
        reopened.enableHistoryV2();
        const after = capture(reopened);
        assert.equal(after.profile, `spec24_standard_${to}_literals_v1`);
        assert.deepEqual(after.literals, before.literals);
        assert.equal(after.chartTitle, before.chartTitle);
        const same = await reopened.editHwp5ChartData(after, [
          { chart_kind: { expected: value, value } },
        ]);
        assert.equal(same.nativeCode, 2, same.error);
        assert.deepEqual(reopened.save({ allowStaleLayout: true }).bytes, saved);
      } finally {
        reopened.close();
      }
    } finally {
      editor.close();
    }
  });
}

test('public HWP5 SDK converts standard 3D area and line with exact history', async () => {
  const source = Uint8Array.from(
    await readFile(
      new URL(
        '../../apps/docs/docs/public/editor/fixtures/hwp5-chart-create-area-3d.hwp',
        import.meta.url,
      ),
    ),
  );
  const options = { chartLiteralCanvasProvider: provider };
  const capture = (editor) => {
    const [chart] = editor.hwp5ChartCandidates().candidates;
    return editor.captureHwp5ChartData(chart.section, chart.owner.control_node);
  };
  let input = source;
  for (const [expected, value] of [
    ['area3DChart', 'line3DChart'],
    ['line3DChart', 'area3DChart'],
  ]) {
    const editor = await createExperimentalHwp5Editor(module, input, options);
    try {
      editor.enableHistoryV2();
      const before = capture(editor);
      assert.equal(before.chartKind, expected);
      const changed = await editor.editHwp5ChartData(before, [{ chart_kind: { expected, value } }]);
      assert.equal(changed.application, 'applied', changed.error);
      const saved = editor.save({ allowStaleLayout: true }).bytes;
      assert.notDeepEqual(saved, input);
      assert.equal(await editor.undo(), true);
      assert.deepEqual(editor.save({ allowStaleLayout: true }).bytes, input);
      assert.equal(await editor.redo(), true);
      assert.deepEqual(editor.save({ allowStaleLayout: true }).bytes, saved);
      const reopened = await createExperimentalHwp5Editor(module, saved, options);
      try {
        reopened.enableHistoryV2();
        const after = capture(reopened);
        assert.equal(after.chartKind, value);
        assert.deepEqual(after.literals, before.literals);
        assert.equal(after.chartTitle, before.chartTitle);
      } finally {
        reopened.close();
      }
      input = saved;
    } finally {
      editor.close();
    }
  }
});

for (const [fixtureSuffix, expected, value, targetProfile] of [
  ['horizontal-bar', 'bar', 'col', 'clustered_column'],
  ['stacked-column', 'col', 'bar', 'stacked_bar'],
  ['percent-stacked-bar', 'bar', 'col', 'percent_stacked_column'],
  ['3d-bar', 'bar', 'col', 'clustered_column_3d'],
]) {
  test(`public HWP5 SDK changes ${fixtureSuffix} direction with exact history`, async () => {
    const source = Uint8Array.from(
      await readFile(
        new URL(
          `../../apps/docs/docs/public/editor/fixtures/hwp5-chart-create-${fixtureSuffix}.hwp`,
          import.meta.url,
        ),
      ),
    );
    const options = { chartLiteralCanvasProvider: provider };
    const capture = (document) => {
      const [chart] = document.hwp5ChartCandidates().candidates;
      return document.captureHwp5ChartData(chart.section, chart.owner.control_node);
    };
    const editor = await createExperimentalHwp5Editor(module, source, options);
    try {
      editor.enableHistoryV2();
      const before = capture(editor);
      assert.equal(before.barDirection, expected);
      const result = await editor.editHwp5ChartData(before, [
        { bar_direction: { expected, value } },
      ]);
      assert.equal(result.application, 'applied', result.error);
      const saved = editor.save({ allowStaleLayout: true }).bytes;
      assert.notDeepEqual(saved, source);
      assert.equal(await editor.undo(), true);
      assert.deepEqual(editor.save({ allowStaleLayout: true }).bytes, source);
      assert.equal(await editor.redo(), true);
      assert.deepEqual(editor.save({ allowStaleLayout: true }).bytes, saved);
      const reopened = await createExperimentalHwp5Editor(module, saved, options);
      try {
        reopened.enableHistoryV2();
        const after = capture(reopened);
        assert.equal(after.barDirection, value);
        assert.equal(after.profile, `spec24_${targetProfile}_literals_v1`);
        assert.deepEqual(after.literals, before.literals);
        assert.equal(after.chartTitle, before.chartTitle);
      } finally {
        reopened.close();
      }
    } finally {
      editor.close();
    }
  });
}

for (const [suffix, expected, value, targetProfile] of [
  ['horizontal-bar', 'clustered', 'stacked', 'stacked_bar'],
  ['stacked-column', 'stacked', 'percentStacked', 'percent_stacked_column'],
  ['percent-stacked-bar', 'percentStacked', 'clustered', 'clustered_horizontal_bar'],
]) {
  test(`public HWP5 SDK changes ${suffix} grouping with exact history`, async () => {
    const source = Uint8Array.from(
      await readFile(
        new URL(
          `../../apps/docs/docs/public/editor/fixtures/hwp5-chart-create-${suffix}.hwp`,
          import.meta.url,
        ),
      ),
    );
    const options = { chartLiteralCanvasProvider: provider };
    const capture = (document) => {
      const [chart] = document.hwp5ChartCandidates().candidates;
      return document.captureHwp5ChartData(chart.section, chart.owner.control_node);
    };
    const editor = await createExperimentalHwp5Editor(module, source, options);
    try {
      editor.enableHistoryV2();
      const before = capture(editor);
      assert.equal(before.barGrouping, expected);
      const result = await editor.editHwp5ChartData(before, [
        { bar_grouping: { expected, value } },
      ]);
      assert.equal(result.application, 'applied', result.error);
      const saved = editor.save({ allowStaleLayout: true }).bytes;
      assert.notDeepEqual(saved, source);
      assert.equal(await editor.undo(), true);
      assert.deepEqual(editor.save({ allowStaleLayout: true }).bytes, source);
      assert.equal(await editor.redo(), true);
      assert.deepEqual(editor.save({ allowStaleLayout: true }).bytes, saved);
      const reopened = await createExperimentalHwp5Editor(module, saved, options);
      try {
        reopened.enableHistoryV2();
        const after = capture(reopened);
        assert.equal(after.barGrouping, value);
        assert.equal(after.barDirection, before.barDirection);
        assert.equal(after.profile, `spec24_${targetProfile}_literals_v1`);
        assert.deepEqual(after.literals, before.literals);
        assert.equal(after.chartTitle, before.chartTitle);
      } finally {
        reopened.close();
      }
    } finally {
      editor.close();
    }
  });
}

for (const [suffix, kind, targetGrouping] of [
  ['line', 'lineChart', 'stacked'],
  ['area-3d', 'area3DChart', 'percentStacked'],
]) {
  test(`public HWP5 SDK changes ${kind} grouping and keeps structure editable`, async () => {
    const source = Uint8Array.from(
      await readFile(
        new URL(
          `../../apps/docs/docs/public/editor/fixtures/hwp5-chart-create-${suffix}.hwp`,
          import.meta.url,
        ),
      ),
    );
    const options = { chartLiteralCanvasProvider: provider };
    const save = (editor) => editor.save({ allowStaleLayout: true }).bytes;
    const target = (editor) => {
      const [chart] = editor.hwp5ChartCandidates().candidates;
      return [chart.section, chart.owner.control_node];
    };
    const editor = await createExperimentalHwp5Editor(module, source, options);
    try {
      editor.enableHistoryV2();
      const before = editor.captureHwp5ChartData(...target(editor));
      assert.equal(before.lineAreaGrouping, 'standard');
      const grouped = await editor.editHwp5ChartData(before, [
        { line_area_grouping: { expected: 'standard', value: targetGrouping } },
      ]);
      assert.equal(grouped.application, 'applied', grouped.error);
      const saved = save(editor);
      assert.notDeepEqual(saved, source);
      assert.equal(await editor.undo(), true);
      assert.deepEqual(save(editor), source);
      assert.equal(await editor.redo(), true);
      assert.deepEqual(save(editor), saved);

      const reopened = await createExperimentalHwp5Editor(module, saved, options);
      try {
        reopened.enableHistoryV2();
        const args = target(reopened);
        const current = reopened.captureHwp5ChartData(...args);
        assert.equal(current.lineAreaGrouping, targetGrouping);
        assert.deepEqual(current.literals, before.literals);
        assert.equal(current.chartTitle, before.chartTitle);
        const discovery = reopened.discoverHwp5ChartSeries(...args);
        const [plot] = discovery.plots;
        assert.equal(plot.kind, kind);
        const addedSeries = await reopened.editHwp5ChartSeries(
          reopened.captureHwp5ChartSeries(discovery, plot),
          { kind: 'append', name: '추가 계열', values: discovery.categories.map(() => '2.50') },
        );
        assert.equal(addedSeries.application, 'applied', addedSeries.error);
        const categories = reopened.captureHwp5ChartCategories(...target(reopened));
        assert.equal(categories.series.length, plot.series.length + 1);
        const addedCategory = await reopened.editHwp5ChartCategories(categories, {
          kind: 'append_category',
          label: '추가 범주',
          values: categories.series.map(({ seriesNode }) => ({ seriesNode, value: '-1' })),
        });
        assert.equal(addedCategory.application, 'applied', addedCategory.error);
        const final = reopened.captureHwp5ChartData(...target(reopened));
        assert.equal(final.lineAreaGrouping, targetGrouping);
        assert.equal(final.literals.categories.at(-1), '추가 범주');
        const grown = reopened.discoverHwp5ChartSeries(...target(reopened));
        const [updatedPlot] = grown.plots;
        const { name, seriesNode, index, order } = updatedPlot.series.at(-1);
        assert.equal(name, '추가 계열');
        const removedSeries = await reopened.editHwp5ChartSeries(
          reopened.captureHwp5ChartSeries(grown, updatedPlot),
          { kind: 'remove', seriesNode, index, order },
        );
        assert.equal(removedSeries.application, 'applied', removedSeries.error);
        const updated = reopened.captureHwp5ChartCategories(...target(reopened));
        const removedCategory = await reopened.editHwp5ChartCategories(updated, {
          kind: 'remove_category',
          categoryIndex: updated.categories.length - 1,
          expectedLabel: '추가 범주',
        });
        assert.equal(removedCategory.application, 'applied', removedCategory.error);
        const restored = reopened.captureHwp5ChartData(...target(reopened));
        assert.equal(restored.lineAreaGrouping, targetGrouping);
        assert.deepEqual(restored.literals, before.literals);
      } finally {
        reopened.close();
      }
    } finally {
      editor.close();
    }
  });
}

test('public HWP5 SDK edits 3D bar grouping and direction with exact history', async () => {
  const source = Uint8Array.from(
    await readFile(
      new URL(
        '../../apps/docs/docs/public/editor/fixtures/hwp5-chart-create-3d-bar.hwp',
        import.meta.url,
      ),
    ),
  );
  const options = { chartLiteralCanvasProvider: provider };
  const capture = (editor) => {
    const [chart] = editor.hwp5ChartCandidates().candidates;
    return editor.captureHwp5ChartData(chart.section, chart.owner.control_node);
  };
  const save = (editor) => editor.save({ allowStaleLayout: true }).bytes;
  const steps = [
    [{ bar_grouping: { expected: 'clustered', value: 'stacked' } }, 'stacked', 'bar'],
    [{ bar_direction: { expected: 'bar', value: 'col' } }, 'stacked', 'col'],
    [{ bar_grouping: { expected: 'stacked', value: 'percentStacked' } }, 'percentStacked', 'col'],
    [{ bar_direction: { expected: 'col', value: 'bar' } }, 'percentStacked', 'bar'],
  ];
  const editor = await createExperimentalHwp5Editor(module, source, options);
  try {
    editor.enableHistoryV2();
    const before = capture(editor);
    assert.equal(before.barGrouping, 'clustered');
    assert.equal(before.barDirection, 'bar');
    const saved = [source];
    for (const [edit, grouping, direction] of steps) {
      const result = await editor.editHwp5ChartData(capture(editor), [edit]);
      assert.equal(result.application, 'applied', result.error);
      const after = capture(editor);
      assert.equal(after.barGrouping, grouping);
      assert.equal(after.barDirection, direction);
      assert.deepEqual(after.literals, before.literals);
      assert.equal(after.chartTitle, before.chartTitle);
      const bytes = save(editor);
      assert.notDeepEqual(bytes, saved.at(-1));
      saved.push(bytes);
    }
    for (const bytes of saved.slice(0, -1).reverse()) {
      assert.equal(await editor.undo(), true);
      assert.deepEqual(save(editor), bytes);
    }
    for (const bytes of saved.slice(1)) {
      assert.equal(await editor.redo(), true);
      assert.deepEqual(save(editor), bytes);
    }

    const reopened = await createExperimentalHwp5Editor(module, saved.at(-1), options);
    try {
      reopened.enableHistoryV2();
      const after = capture(reopened);
      assert.equal(after.barGrouping, 'percentStacked');
      assert.equal(after.barDirection, 'bar');
      assert.deepEqual(after.literals, before.literals);
      assert.equal(after.chartTitle, before.chartTitle);
    } finally {
      reopened.close();
    }
  } finally {
    editor.close();
  }
});

for (const [suffix, from, to, grouping] of [
  ['line', 'lineChart', 'areaChart', 'stacked'],
  ['area-3d', 'area3DChart', 'line3DChart', 'percentStacked'],
]) {
  test(`public HWP5 SDK switches grouped ${from} to ${to} with exact history`, async () => {
    const source = Uint8Array.from(
      await readFile(
        new URL(
          `../../apps/docs/docs/public/editor/fixtures/hwp5-chart-create-${suffix}.hwp`,
          import.meta.url,
        ),
      ),
    );
    const options = { chartLiteralCanvasProvider: provider };
    const save = (editor) => editor.save({ allowStaleLayout: true }).bytes;
    const capture = (editor) => {
      const [chart] = editor.hwp5ChartCandidates().candidates;
      return editor.captureHwp5ChartData(chart.section, chart.owner.control_node);
    };
    const editor = await createExperimentalHwp5Editor(module, source, options);
    try {
      editor.enableHistoryV2();
      const grouped = await editor.editHwp5ChartData(capture(editor), [
        { line_area_grouping: { expected: 'standard', value: grouping } },
      ]);
      assert.equal(grouped.application, 'applied', grouped.error);
      const before = capture(editor);
      assert.equal(before.chartKind, from);
      assert.equal(before.lineAreaGrouping, grouping);
      const input = save(editor);
      const converted = await editor.editHwp5ChartData(before, [
        { chart_kind: { expected: from, value: to } },
      ]);
      assert.equal(converted.application, 'applied', converted.error);
      const output = save(editor);
      assert.notDeepEqual(output, input);
      assert.equal(await editor.undo(), true);
      assert.deepEqual(save(editor), input);
      assert.equal(await editor.redo(), true);
      assert.deepEqual(save(editor), output);

      const reopened = await createExperimentalHwp5Editor(module, output, options);
      try {
        reopened.enableHistoryV2();
        const after = capture(reopened);
        assert.equal(after.chartKind, to);
        assert.equal(after.lineAreaGrouping, grouping);
        assert.deepEqual(after.literals, before.literals);
        assert.equal(after.chartTitle, before.chartTitle);
        const noop = await reopened.editHwp5ChartData(after, [
          { chart_kind: { expected: to, value: to } },
        ]);
        assert.equal(noop.nativeCode, 2, noop.error);
        assert.deepEqual(save(reopened), output);
      } finally {
        reopened.close();
      }
    } finally {
      editor.close();
    }
  });
}
