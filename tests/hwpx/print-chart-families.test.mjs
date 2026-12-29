import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { context, model, proposed } from './chart-family-model.mjs';
import { createReaderRuntime } from '../../web/preview/reader-runtime.mjs';
import { paintChartPreview } from '../../web/preview/chart-preview-paint.mjs';
import {
  chartPlotPrimitives,
  chartPreviewPrimitives,
} from '../../web/preview/chart-preview-primitives.mjs';
import { supportedPrintArea } from '../../web/preview/print-chart-area.mjs';
import { supportedPrintDoughnut } from '../../web/preview/print-chart-doughnut.mjs';
import { printChartPlot } from '../../web/preview/print-chart-title.mjs';
import { completeSeriesGrid } from '../../web/preview/print-chart-series.mjs';
import { printChartResourceSupported } from '../../web/preview/print-charts.mjs';

function chart(kind, rows) {
  const display = proposed(model(kind, rows));
  if (kind === 'doughnutChart')
    display.plot_settings[0].first_slice_angle = { node: 823, value: 0 };
  for (const [ordinal, row] of display.series_settings.entries()) {
    row.index = { value: 10 + ordinal };
    row.order = { value: ordinal };
  }
  return display;
}

const literal = '  구성 비율 😀 <&> _x0041_ ';
function titled(source, text = literal) {
  return {
    ...source,
    print_title_source: { owner_node: 7 },
    rich_text: [{ owner_role: 'chart_title', owner_node: 7, text, plain_text_complete: true }],
  };
}

for (const kind of ['doughnutChart', 'areaChart']) {
  test(kind + ' paints the checked full title once and refuses to squeeze it', () => {
    const source = titled(chart(kind, [[2, 0, 6]]));
    const p = chartPreviewPrimitives(source);
    const frame = { x: 20, y: 50, width: 288, height: 192, primitives: p };
    const { ctx, calls } = context();
    const reports = [];
    assert.equal(
      paintChartPreview(ctx, frame, 10, (report) => reports.push(report), {
        requireTitleFit: true,
      }),
      true,
    );
    assert.equal(reports[0].titlePainted, 1);
    // Centered on a line of 14 points that starts 12 pixels below the edge.
    const titles = calls.filter(([op, text]) => op === 'fillText' && text === literal);
    assert.deepEqual(
      titles.map(([, , x, y, room]) => [x, Math.round(y), room]),
      [[164, 65, 272]],
    );
    calls.length = 0;
    ctx.measureText = (s) => ({ width: s === literal ? 272.01 : 10 });
    assert.equal(paintChartPreview(ctx, frame, 10, undefined, { requireTitleFit: true }), false);
    assert.ok(!calls.some(([op]) => ['fill', 'fillText', 'stroke'].includes(op)));
  });

  test(kind + ' requires ordered complete source slots and retains the paint layer', () => {
    const source = titled(
      chart(kind, [
        [1, 0, 3],
        [0, 5, 2],
        [4, 2, 0],
      ]),
    );
    const p = chartPreviewPrimitives(source);
    const before = structuredClone(p);
    const { display, primitives } = printChartPlot(source, p);
    assert.deepEqual(primitives, chartPlotPrimitives(display));
    assert.deepEqual(p, before);
    const rows = p.area_rows ?? p.rings;
    assert.equal(completeSeriesGrid(source, rows), true);
    for (const alter of [
      (s) => s.series_settings.reverse(),
      (s) => (s.series_settings[1].order.value = 0),
      (s) => (s.series_settings[1].index.value = 10),
      (s) => (s.bindings[0].point = 1),
      (s) => (s.points[4].value = '11'),
      (s) => (s.points.at(-1).index = 7),
    ]) {
      const modified = structuredClone(source);
      alter(modified);
      assert.equal(completeSeriesGrid(modified, rows), false);
    }
    for (const alter of [
      (item) => (item.title.lines[0] = literal.trim()),
      (item) => item.title.owner_node++,
      (item) => (item.title = null),
      (item) => item.warnings.pop(),
      (item) => (item.look.series[0].fill = '#000000'),
      (item) => (item.look.legend = null),
    ]) {
      const fake = structuredClone(p);
      alter(fake);
      assert.equal(printChartPlot(source, fake), null);
    }
    assert.equal(printChartPlot({ ...source, print_title_source: undefined }, p), null);
    assert.equal(printChartPlot({ ...source, print_title_source: { owner_node: null } }, p), null);
    for (const text of [' ', 'a'.repeat(129), '줄\n바꿈', '\t']) {
      const bad = titled(source, text);
      assert.equal(printChartResourceSupported(bad), false);
    }
  });
}

for (const grouping of ['standard', 'stacked', 'percentStacked']) {
  test('area print binds crossing bands and zero columns for ' + grouping, () => {
    const source = chart('areaChart', [
      [4, -3, 0],
      [-2, 6, 0],
      [-2, 1, 0],
    ]);
    source.plot_settings[0].grouping.value = grouping;
    const layer = chartPreviewPrimitives(source);
    assert.equal(supportedPrintArea(layer), true);
    const zero = chart('areaChart', [
      [0, '-0.0', '0E-8'],
      [0, 0, 0],
    ]);
    zero.plot_settings[0].grouping.value = grouping;
    const empty = chartPreviewPrimitives(zero);
    assert.equal(completeSeriesGrid(zero, empty.area_rows), true);
    assert.equal(supportedPrintArea(empty), true);
    assert.equal(empty.family_geometry.polygons.length, 4);
    assert.ok(
      empty.area_rows.every((row) => row.points.every((point) => point.y === point.base_y)),
    );
    for (const change of [
      (p) => (p.axes_hidden.value = true),
      (p) => (p.value_ticks[1].fraction = 0),
      (p) => (p.area_rows[0].points[1].generated = true),
      (p) => (p.family_geometry.polygons[0].points[0].y = 0.9),
      (p) => p.family_geometry.polygons.pop(),
    ]) {
      const forged = structuredClone(empty);
      change(forged);
      assert.equal(supportedPrintArea(forged), false);
    }
    // The projected number is 0 in both cases. Only its source can distinguish them.
    const underflow = structuredClone(zero);
    underflow.points[empty.area_rows[0].points[1].ordinal].value = '1e-450';
    assert.equal(completeSeriesGrid(underflow, empty.area_rows), false);
    const missing = chart('areaChart', [
      [0, null, 0],
      [0, 0, 0],
    ]);
    missing.plot_settings[0].grouping.value = grouping;
    assert.equal(completeSeriesGrid(missing, empty.area_rows), false);
    const last = layer.area_rows.at(-1).points;
    const start = { standard: [0, 0, 0], stacked: [2, 3, 0], percentStacked: [0.25, 0.3, 0] };
    const end = { standard: [-2, 1, 0], stacked: [0, 4, 0], percentStacked: [0, 0.4, 0] };
    assert.deepEqual(
      last.map((pt) => pt.start_value),
      start[grouping],
    );
    for (const [index, point] of last.entries())
      assert.ok(Math.abs(point.end_value - end[grouping][index]) <= Number.EPSILON);
    for (const field of ['base_y', 'y', 'start_value', 'end_value', 'normalized_value']) {
      const fake = structuredClone(layer);
      fake.area_rows[1].points[1][field] += 0.01;
      assert.equal(supportedPrintArea(fake), false);
    }
  });
}

test('doughnut orders three rings, retaining color positions across zero values', () => {
  const source = chart('doughnutChart', [
    [1, 0, 3],
    [0, 5, 2],
    [4, 2, 0],
  ]);
  const p = chartPreviewPrimitives(source);
  assert.equal(supportedPrintDoughnut(p), true);
  assert.deepEqual(
    p.family_geometry.sectors.map((s) => s.color_index),
    [0, 2, 1, 2, 0, 1],
  );
  assert.deepEqual(
    p.rings.map((r) => Math.round(r.outer_radius * 100)),
    [33, 42, 50],
  );
  const wrong = structuredClone(p);
  wrong.rings[1].inner_radius -= 0.001;
  assert.equal(supportedPrintDoughnut(wrong), false);
  const missing = structuredClone(p);
  missing.family_geometry.sectors.shift();
  assert.equal(supportedPrintDoughnut(missing), false);
});

const root = new URL('../../apps/docs/docs/public/editor/', import.meta.url);
test('ordinary reader replies retain their shape and only print requests carry the physical title proof', async () => {
  const wasmModule = await WebAssembly.compile(
    await readFile(process.env.HWPJS_TEST_WASM || new URL('hwpjs/hwpjs.wasm', root)),
  );
  for (const [name, node] of [
    ['hwp5-chart-create-area.hwp', null],
    ['chart-create-doughnutChart.hwpx', 12],
    ['chart-data-edit.hwpx', 17],
  ]) {
    const h5 = name.endsWith('.hwp');
    const reader = createReaderRuntime({ wasmModule });
    try {
      const bytes = await readFile(new URL('fixtures/' + name, root));
      const load = await reader.request({ kind: 'load', format: h5 ? 'hwp5' : 'hwpx', bytes });
      assert.equal(load.kind, 'load', load.error);
      if (h5) {
        assert.equal(load.content.hwp5ChartTargets.length, 1);
        assert.equal(load.content.hwp5ChartTargets[0].section, 0);
      }
      const target = h5
        ? {
            kind: 'hwp5-chart-display',
            section: 0,
            controlNode: load.content.hwp5ChartTargets[0].controlNode,
          }
        : { kind: 'chart-display', section: 0, wrapper: node };
      const read = async (extra) => {
        const { chart, error } = await reader.request({ ...target, ...extra });
        assert.equal(error, undefined);
        return h5 ? chart.data : chart;
      };
      const original = await read({});
      assert.ok(!Object.hasOwn(original, 'print_title_source'));
      const { print_title_source, ...body } = await read({ includePrintTitleSource: true });
      assert.deepEqual(print_title_source, {
        owner_node:
          original.rich_text.find((r) => r.owner_role === 'chart_title')?.owner_node ?? null,
      });
      assert.deepEqual(body, original);
      assert.deepEqual(await read({ includePrintTitleSource: 1 }), original);
    } finally {
      await reader.dispose();
    }
  }
});
