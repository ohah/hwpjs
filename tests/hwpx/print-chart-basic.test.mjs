import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { basicChart } from './print-chart-model.mjs';
import { paintChartPreview } from '../../web/preview/chart-preview-paint.mjs';
import { chartPreviewPrimitives } from '../../web/preview/chart-preview-primitives.mjs';
import { supportedPrintBasicChart } from '../../web/preview/print-chart-basic.mjs';
import { createHwpxEditor } from '../../js/hwpx-editor.mjs';
import { createExperimentalHwp5Editor } from '../../js/hwp5-editor.mjs';

const literal = ' 새 차트 😀 <&> _x0041_ ';
function titled(kind, text = literal) {
  const source = basicChart(kind, [[10, 20, 30]]);
  source.rich_text.push({
    owner_node: 20,
    owner_role: 'chart_title',
    text_node: 21,
    rich_node: 22,
    paragraph_node: 23,
    run_node: 24,
    value_node: 25,
    text,
    plain_text_complete: true,
  });
  source.print_title_source.owner_node = 20;
  return source;
}

for (const kind of ['barChart', 'lineChart', 'pieChart']) {
  test(kind + ' prints one intact title only on the corresponding source geometry', () => {
    const source = titled(kind);
    const projected = chartPreviewPrimitives(source);
    assert.deepEqual(projected.title.lines, [literal]);
    for (const h5 of [false, true]) {
      const ok = (p, s = source) => supportedPrintBasicChart(p, s, h5);
      assert.equal(ok(projected), true);
      const untitled = basicChart(kind, [[10, 20, 30]]);
      const plain = chartPreviewPrimitives(untitled);
      assert.equal(ok(plain, untitled), true);
      assert.equal(ok(plain), false);
      assert.equal(ok(projected, untitled), false);
      assert.equal(ok(plain, { ...untitled, print_title_source: undefined }), false);
      assert.equal(ok(plain, { ...untitled, print_title_source: { owner_node: 20 } }), false);
      assert.equal(ok(projected, { ...source, print_title_source: { owner_node: 19 } }), false);
      for (const text of ['', ' ', 'a'.repeat(129), 'a\tb', '줄\n바꿈', '줄\u2028바꿈', '\ud800']) {
        const invalid = titled(kind, text);
        assert.equal(ok(chartPreviewPrimitives(invalid), invalid), false);
      }
      const changed = structuredClone(projected);
      changed.title.lines[0] = literal.trim();
      assert.equal(ok(changed), false);
      const forged = structuredClone(projected);
      if (kind === 'barChart') forged.bars[0].rectangle.height /= 2;
      else if (kind === 'lineChart') forged.lines[0].paths[0][1].y /= 2;
      else forged.pie.slices[1].end_fraction -= 0.01;
      assert.equal(ok(forged), false);
    }
  });
}

test('clustered bars retain distinct series placement, signs and zero slots', () => {
  for (const direction of ['bar', 'col']) {
    const source = basicChart(
      'barChart',
      [
        [10, -2, 0],
        [0, 20, 30],
      ],
      direction,
    );
    const p = chartPreviewPrimitives(source);
    assert.equal(supportedPrintBasicChart(p, source, false), true);
    assert.equal(p.bars.length, 6);
    const axis = direction === 'bar' ? 'y' : 'x';
    assert.notEqual(p.bars[0].rectangle[axis], p.bars[3].rectangle[axis]);
    const noSpacing = structuredClone(source);
    noSpacing.plot_settings[0].overlap = null;
    assert.equal(
      supportedPrintBasicChart(chartPreviewPrimitives(noSpacing), noSpacing, false),
      false,
    );
    const zero = basicChart('barChart', [[0, 0, 0]], direction);
    for (const hwp5 of [true, false]) {
      const projected = chartPreviewPrimitives(zero);
      assert.equal(supportedPrintBasicChart(projected, zero, hwp5), true);
      assert.ok(
        projected.bars.every(
          (bar) => bar.rectangle[direction === 'bar' ? 'width' : 'height'] === 0,
        ),
      );
      const missing = basicChart(
        'barChart',
        [
          [0, null, 0],
          [0, 0, 0],
        ],
        direction,
      );
      assert.equal(supportedPrintBasicChart(chartPreviewPrimitives(missing), missing, hwp5), false);
      const tiny = basicChart('barChart', [[0, '1e-450', 0]], direction);
      assert.equal(supportedPrintBasicChart(chartPreviewPrimitives(tiny), tiny, hwp5), false);
    }
  }
});

const root = new URL('../../apps/docs/docs/public/editor/', import.meta.url);
test('chart SDK retains its default data shape and exposes title evidence only on request', async () => {
  const wasmModule = await WebAssembly.compile(
    await readFile(process.env.HWPJS_TEST_WASM || new URL('hwpjs/hwpjs.wasm', root)),
  );
  for (const [name, node, hasTitle] of [
    ['hwp5-chart-create.hwp', null, false],
    ['chart-create-barChart.hwpx', 12, false],
    ['chart-data-edit.hwpx', 17, true],
  ]) {
    const h5 = name.endsWith('.hwp');
    const original = new Uint8Array(await readFile(new URL('fixtures/' + name, root)));
    const editor = h5
      ? await createExperimentalHwp5Editor(wasmModule, original)
      : await createHwpxEditor(wasmModule);
    try {
      if (!h5) editor.open(original);
      const targets = h5 ? editor.hwp5ChartCandidates().candidates : null;
      if (h5) {
        assert.equal(targets.length, 1);
        assert.equal(targets[0].section, 0);
      }
      const read = (options) =>
        h5
          ? editor.hwp5ChartDisplay(targets[0].section, targets[0].owner.control_node, options).data
          : editor.chartDisplay(0, node, options);
      const base = read();
      assert.ok(!Object.hasOwn(base, 'print_title_source'));
      const data = read({ includePrintTitleSource: true });
      assert.equal(supportedPrintBasicChart(chartPreviewPrimitives(data), data, h5), true);
      const { print_title_source: proof, ...legacy } = data;
      assert.equal(proof.owner_node, hasTitle ? base.rich_text[0].owner_node : null);
      assert.deepEqual(legacy, base);
      assert.deepEqual(h5 ? editor.save().bytes : editor.save(), original);
    } finally {
      editor.close();
    }
  }
});

for (const grouping of ['standard', 'stacked', 'percentStacked']) {
  test(
    'line print keeps complete ordered source rows with signed and zero values ' + grouping,
    () => {
      const source = basicChart('lineChart', [
        [10, 20, 30],
        [30, -10, 0],
      ]);
      source.plot_settings[0].grouping.value = grouping;
      const layer = chartPreviewPrimitives(source);
      assert.equal(supportedPrintBasicChart(layer, source, false), true);
      assert.equal(supportedPrintBasicChart(layer, source, true), true);
      const path = layer.lines[1].paths[0];
      assert.deepEqual(
        path.map((pt) => pt.value),
        [30, -10, 0],
      );
      const ends =
        grouping === 'standard'
          ? [30, -10, 0]
          : grouping === 'stacked'
            ? [40, 10, 30]
            : [1, 1 / 3, 1];
      for (const [i, pt] of path.entries()) assert.ok(Math.abs(pt.end_value - ends[i]) < 1e-12);
      for (const modify of [
        (p) => p.lines.reverse(),
        (p) => p.lines.pop(),
        (p) => p.lines[1].paths[0].pop(),
        (p) => (p.lines[1].paths[0][1].ordinal = p.lines[0].paths[0][1].ordinal),
        (p) => (p.lines[1].paths[0][1].start_value += 1),
        (p) => (p.lines[1].paths[0][1].y = 0.8),
        (p) => p.legend.reverse(),
      ]) {
        const forged = structuredClone(layer);
        modify(forged);
        for (const h5 of [false, true])
          assert.equal(supportedPrintBasicChart(forged, source, h5), false);
      }
      for (const row of [[30, null, 0], [30, -10], [], [null, -10, 0]]) {
        const missing = basicChart('lineChart', [[10, 20, 30], row]);
        missing.plot_settings[0].grouping.value = grouping;
        assert.equal(
          supportedPrintBasicChart(chartPreviewPrimitives(missing), missing, false),
          false,
        );
      }
    },
  );
}

test('printing multiple line series refuses a shortened, squeezed or omitted legend before paint', () => {
  const source = basicChart('lineChart', [
    [10, 20, 30],
    [30, -10, 0],
  ]);
  const primitives = chartPreviewPrimitives(source);
  const frame = { x: 0, y: 0, width: 288, height: 192, primitives };
  const draw = (names, width) => {
    primitives.legend = names.map((text, i) => ({ series_node: i + 1, text }));
    const calls = [];
    const ctx = new Proxy(
      {
        measureText: (text) => ({ width: names.includes(text) ? width : 20 }),
        fillText: (text) => calls.push(text),
        stroke: () => calls.push('stroke'),
      },
      { get: (target, key) => target[key] ?? (() => {}) },
    );
    const ok = paintChartPreview(ctx, frame, 0, undefined, { requireLegendFit: true });
    return { ok, calls };
  };
  const ok = draw(['A', 'B'], 20);
  assert.ok(ok.ok && ok.calls.includes('A') && ok.calls.includes('B'));
  for (const [names, width] of [
    [['A', 'B'.repeat(129)], 10],
    [['A', 'B'], 500],
    [['A', 'B', 'C', 'D'], 178],
  ])
    assert.deepEqual(draw(names, width), { ok: false, calls: [] });
});

for (const kind of ['barChart', 'lineChart']) {
  test(kind + ' checks multi-series order separately from unique source identities', () => {
    const source = basicChart(kind, [
      [10, 20, 30],
      [30, -10, 0],
    ]);
    source.series_settings[0].index.value = 8;
    const ok = () => supportedPrintBasicChart(chartPreviewPrimitives(source), source, false);
    assert.equal(ok(), true);
    const [first, second] = source.series_settings;
    second.index.value = 8;
    assert.equal(ok(), false);
    second.index.value = 1;
    second.order.value = 0;
    assert.equal(ok(), false);
    first.order.value = 1;
    assert.equal(ok(), false);
    first.order.value = 0;
    second.order = null;
    assert.equal(ok(), false);
  });
}

test('line print checks source stroke visibility, crossed axes and each category cache', () => {
  const source = basicChart('lineChart', [
    [2, 3],
    [3, 4],
  ]);
  const [value, category] = source.axes;
  value.cross_axis = { node: 905, value: category.id.value };
  category.cross_axis = { node: 915, value: value.id.value };
  for (const node of source.plots[0].series_nodes) {
    for (const [index, label] of ['가', '나'].entries()) {
      source.bindings.push({
        point: source.points.length,
        series_node: node,
        plot_node: 3,
        role_node: node + 40,
        role: 'category',
      });
      source.points.push({
        cache_node: node + 41,
        point_node: node + 42 + index * 2,
        value_node: node + 43 + index * 2,
        index,
        kind: 'string_literal',
        level_node: null,
        value: label,
      });
    }
  }
  const expected = chartPreviewPrimitives(source);
  for (const h5 of [false, true])
    assert.equal(supportedPrintBasicChart(expected, source, h5), true);
  for (const change of [
    (d) => (d.series_settings[1].stroke = { node: 150, no_fill_node: 151 }),
    (d) => (d.axes[0].cross_axis.value = value.id.value),
    (d) => (d.axes[1].cross_axis.value = 999),
    (d) => {
      d.bindings.pop();
      d.points.pop();
    },
  ]) {
    const altered = structuredClone(source);
    change(altered);
    const layer = chartPreviewPrimitives(altered);
    assert.deepEqual(layer.lines, expected.lines);
    for (const h5 of [false, true])
      assert.equal(supportedPrintBasicChart(layer, altered, h5), false);
  }
});

test('HWPX one-series omitted overlap leaves both signed orientations and the zero slot intact', () => {
  for (const direction of ['col', 'bar']) {
    const source = basicChart('barChart', [[10, -2, 0]], direction);
    const settings = source.plot_settings[0];
    settings.overlap = null;
    const p = chartPreviewPrimitives(source);
    assert.equal(supportedPrintBasicChart(p, source, false), true);
    assert.equal(supportedPrintBasicChart(p, source, true), false);
    assert.equal(p.bars[2].rectangle[direction === 'bar' ? 'width' : 'height'], 0);
    for (const value of [-100, 0, 100]) {
      const other = structuredClone(source);
      other.plot_settings[0].overlap = { value };
      assert.deepEqual(chartPreviewPrimitives(other).bars, p.bars);
    }
    for (const fn of [
      (s) => (s.plot_settings[0].gap_width = null),
      (s) => (s.axes[0].cross_axis = { value: 99 }),
      (s) => (s.print_title_source.owner_node = 20),
    ]) {
      const bad = structuredClone(source);
      fn(bad);
      assert.equal(supportedPrintBasicChart(chartPreviewPrimitives(bad), bad, false), false);
    }
  }
});
