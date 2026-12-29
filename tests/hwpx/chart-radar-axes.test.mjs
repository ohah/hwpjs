import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import test from 'node:test';
import { createNewDocumentBytes } from '../../js/new-document.mjs';
import { openDocument } from '../../packages/cli/src/engine.ts';
import { createCanvasKitHwp5ChartCanvasProvider } from '../../packages/cli/src/hwp5-chart-canvaskit.ts';
import { chartPreviewTicks } from '../../web/preview/chart-preview-ticks.mjs';
import { chartPreviewPrimitives } from '../../web/preview/chart-preview-primitives.mjs';
import { paintChartPreview } from '../../web/preview/chart-preview-paint.mjs';
import { validChartFamily } from '../../web/preview/chart-family-paint.mjs';
import { context } from './chart-family-model.mjs';

const assets = new URL('../../skills/hwpjs/assets/hwpjs/', import.meta.url);
const wasm = () => readFile(new URL('hwpjs.wasm', assets));
const hwp5 = () =>
  readFile(new URL('../../tools/pages-demo/fixtures/hwp5-chart-create-radar.hwp', import.meta.url));
const hwpx = () =>
  readFile(new URL('../../fixtures/newcharts/chart-create-radarChart.hwpx', import.meta.url));
function hwp5Chart(sdk) {
  const { candidates } = sdk.hwp5ChartCandidates();
  assert.equal(candidates.length, 1);
  const { section, owner } = candidates[0];
  return sdk.hwp5ChartDisplay(section, owner.control_node);
}

function paint(primitives, width = 420, height = 360) {
  const canvas = context();
  assert.equal(
    paintChartPreview(canvas.ctx, { x: 70, y: 80, width, height, primitives }, 20),
    true,
  );
  assert.equal(canvas.depth(), 0);
  return canvas.calls;
}
const labels = (calls) => calls.filter(([name]) => name === 'fillText').map(([, text]) => text);

test('real HWP5 and HWPX radar observations paint numeric graduations, spokes and Unicode categories', async () => {
  const binary = await wasm();
  for (const [format, bytes, names, ticks] of [
    [
      'hwp5',
      await hwp5(),
      Array.from({ length: 13 }, (_, i) => `항목 ${i + 1}`),
      ['0', '5', '10', '15', '20'],
    ],
    ['hwpx', await hwpx(), ['한<&', '😀', '_x0041_'], ['0', '5', '10', '15', '20', '25']],
  ]) {
    const document = await openDocument({ bytes, wasm: binary });
    try {
      assert.equal(document.format, format);
      const { sdk } = document;
      const display =
        format === 'hwp5' ? hwp5Chart(sdk).data : sdk.chartDisplay(0, sdk.chartNodes(0)[0]);
      const before = structuredClone(display);
      const primitives = chartPreviewPrimitives(display);
      assert.equal(primitives.state, 'ready');
      const axes = primitives.family_geometry.radial_axes;
      assert.equal(axes.directions.length, format === 'hwp5' ? 13 : 3);
      assert.deepEqual(
        axes.ticks.map(({ text }) => text),
        ticks,
      );
      assert.equal(axes.directions[0].y, -1);
      const calls = paint(primitives);
      const top = (value) => calls.find(([op, text]) => op === 'fillText' && text === value)[3];
      // The highest tick and first category both sit on the vertical spoke.
      assert.ok(top(ticks.at(-1)) - top(names[0]) >= primitives.look.label.size);
      assert.equal(primitives.title.automatic, true);
      assert.equal(primitives.title.owner_node, display.appearance.auto_title);
      if (format === 'hwp5') assert.deepEqual(primitives.title.lines, ['측정값']);
      assert.equal(axes.gridlines, false);
      const gridPaths = [];
      let path = [];
      for (const call of calls) {
        if (call[0] === 'beginPath') path = [];
        else if (call[0] === 'stroke') gridPaths.push(path);
        else path.push(call);
        if (
          gridPaths.some(
            (p) => p.filter(([op]) => op === 'moveTo').length === axes.directions.length,
          )
        )
          break;
      }
      // Neither fixture requests rings. A filled polygon must not hide the spokes.
      const rings = (paths) => paths.filter((p) => p.at(-1)?.[0] === 'closePath');
      assert.equal(rings(gridPaths).length, 0);
      const spokes = gridPaths.at(-1);
      if (format === 'hwp5')
        assert.ok(calls.indexOf(spokes[0]) > calls.findIndex(([name]) => name === 'fill'));
      const requested = structuredClone(display);
      const axis = display.axes.find(({ kind }) => kind === 'valAx');
      requested.appearance.axes.find(({ node }) => node === axis.node).gridlines = true;
      const withGrid = chartPreviewPrimitives(requested);
      assert.equal(withGrid.family_geometry.radial_axes.gridlines, true);
      const paths = [];
      for (const call of paint(withGrid)) {
        if (call[0] === 'beginPath') path = [];
        else if (call[0] === 'stroke') paths.push(path);
        else path.push(call);
      }
      assert.equal(rings(paths).length, ticks.length - 1);
      for (const ring of rings(paths))
        assert.equal(ring.filter(([name]) => name === 'lineTo').length, axes.directions.length - 1);

      const starts = spokes.filter(([name]) => name === 'moveTo');
      assert.equal(starts.length, axes.directions.length);
      assert.ok(starts.every(([, x, y]) => x === starts[0][1] && y === starts[0][2]));
      assert.equal(spokes.filter(([name]) => name === 'lineTo').length, axes.directions.length);
      for (const text of [...names, ...ticks]) assert.ok(labels(calls).includes(text), text);
      for (const [, , x, y, width] of calls.filter(([name]) => name === 'fillText')) {
        assert.ok(x >= 70 && x <= 490 && y >= 60 && y <= 420);
        assert.ok(width === undefined || width > 0);
      }
      assert.deepEqual(display, before);
    } finally {
      document.close();
    }
  }
});

test('positive radar graduations follow the Viewer print samples near a major unit', async () => {
  const document = await openDocument({ bytes: await hwpx(), wasm: await wasm() });
  try {
    const { sdk } = document;
    const display = sdk.chartDisplay(0, sdk.chartNodes(0)[0]);
    const values = display.points.filter(({ kind }) => kind === 'numeric_literal');
    assert.equal(values.length, 3);
    values[0].value = '2';
    values[1].value = '4';
    for (const [peak, unit, end] of [
      [6, 1, 7],
      [9, 2, 10],
      [10, 2, 12],
      [12, 2, 14],
      [13, 2, 14],
      [14, 5, 20],
      [15, 5, 20],
      [16, 5, 20],
      [18, 5, 20],
      [19, 5, 25],
      [20, 5, 25],
      [22, 5, 25],
      [23, 5, 25],
      [24, 5, 30],
      [25, 5, 30],
    ]) {
      values[2].value = String(peak);
      const { ticks } = chartPreviewPrimitives(display).family_geometry.radial_axes;
      assert.deepEqual(
        ticks.map(({ text }) => text),
        Array.from({ length: end / unit + 1 }, (_, i) => String(i * unit)),
      );
    }
    // Fixed bounds win even when the last point lies just below a tick.
    const axis = display.axes.find(({ kind }) => kind === 'valAx');
    values[2].value = '14';
    axis.scaling.maximum = { node: 10001, value: { kind: 'finite', value: 15 } };
    const fixed = chartPreviewPrimitives(display);
    assert.equal(fixed.family_geometry.radial_axes.ticks.at(-1).text, '15');
  } finally {
    document.close();
  }
});

test('radar axis visibility and orientation share the plotted coordinates', async () => {
  const document = await openDocument({ bytes: await hwpx(), wasm: await wasm() });
  try {
    const { sdk } = document;
    const display = sdk.chartDisplay(0, sdk.chartNodes(0)[0]);
    const category = display.axes.find(({ kind }) => kind === 'catAx');
    const value = display.axes.find(({ kind }) => kind === 'valAx');
    const normal = chartPreviewPrimitives(display);
    category.scaling = { ...category.scaling, orientation: { node: 10001, value: 'maxMin' } };
    value.scaling = { ...value.scaling, orientation: { node: 10002, value: 'maxMin' } };
    const reversed = chartPreviewPrimitives(display);
    assert.equal(reversed.state, 'ready');
    const axes = reversed.family_geometry.radial_axes;
    assert.ok(axes.directions[1].x < 0 && normal.family_geometry.radial_axes.directions[1].x > 0);
    assert.deepEqual(
      axes.ticks.map(({ fraction }) => Math.round(fraction * 1e9) / 1e9),
      [1, 0.8, 0.6, 0.4, 0.2, 0],
    );
    const point = reversed.radar_rows[0].points[1];
    const direction = axes.directions[1];
    assert.ok(Math.abs((point.x - 0.5) * direction.y - (point.y - 0.5) * direction.x) < 1e-12);
    value.major_tick_mark = { node: 10003, value: 'none' };
    assert.equal(
      chartPreviewPrimitives(display).family_geometry.radial_axes.tick_marks_visible,
      false,
    );
    category.deleted = { node: 10004, value: true };
    const valueOnly = chartPreviewPrimitives(display);
    assert.equal(valueOnly.family_geometry.radial_axes.category_visible, false);
    assert.ok(labels(paint(valueOnly)).includes('20'));
    assert.ok(!labels(paint(valueOnly)).includes('😀'));
    value.deleted = { node: 10005, value: true };
    const hidden = chartPreviewPrimitives(display);
    assert.deepEqual(hidden.family_geometry.radial_axes.ticks, []);
    assert.ok(!labels(paint(hidden)).includes('20'));
    assert.equal(
      validChartFamily({ ...hidden.family_geometry, radial_axes: { ...axes, directions: [null] } }),
      false,
    );
  } finally {
    document.close();
  }
});

test('HWP5 creation and literal edit paint radar labels into real PNGs accepted by Native', async () => {
  const binary = await wasm();
  const init = createRequire(import.meta.url)(fileURLToPath(new URL('chart-canvas.cjs', assets)));
  const provider = await createCanvasKitHwp5ChartCanvasProvider({
    initialize: () =>
      init({ locateFile: () => fileURLToPath(new URL('chart-canvas.wasm', assets)) }),
    loadFont: async () => gunzipSync(await readFile(new URL('chart-sans-kr.otf.gz', assets))),
  });
  const painted = [];
  let raster;
  const observedProvider = {
    createCanvas(width, height) {
      const canvas = provider.createCanvas(width, height);
      const ctx = canvas.getContext('2d');
      const encode = canvas.convertToBlob.bind(canvas);
      canvas.getContext = () =>
        new Proxy(ctx, {
          get(target, key) {
            if (key === 'fillText')
              return (...args) => {
                painted.push(args[0]);
                target.fillText(...args);
              };
            const value = Reflect.get(target, key);
            return typeof value === 'function' ? value.bind(target) : value;
          },
        });
      canvas.convertToBlob = async (options) => {
        const blob = await encode(options);
        raster = new Uint8Array(await blob.arrayBuffer());
        return blob;
      };
      return canvas;
    },
  };
  const fresh = await openDocument({
    bytes: await createNewDocumentBytes(binary, 'hwp5'),
    wasm: binary,
  });
  try {
    const { sdk } = fresh;
    sdk.enableHistoryV2();
    const reference = sdk.currentSourceReferences(0, { first: 0, count: 1 }).references[0];
    const created = await sdk.createChart(
      {
        reference,
        start: sdk.currentText(reference).length - 1,
        profile: 'spec24-registered-png-presentation-radar-filled-v1',
        width: 12000,
        height: 12000,
        preview: { width: 256, height: 256 },
        categories: ['방사 범주', '둘', '셋'],
        series: [{ name: '계열', values: [2, 4, 6] }],
      },
      observedProvider,
    );
    assert.equal(created.application, 'applied', created.error);
    assert.ok(painted.includes('방사 범주'));
    assert.ok(painted.includes('7'));
    assert.deepEqual(raster.subarray(0, 8), Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10));
    const saved = fresh.save({ allowStaleLayout: true });
    const restored = await openDocument({ bytes: saved.bytes, wasm: binary });
    try {
      assert.ok(hwp5Chart(restored.sdk).presentation_streams > 0);
    } finally {
      restored.close();
    }
  } finally {
    fresh.close();
  }
  painted.length = 0;
  raster = undefined;
  const document = await openDocument({
    bytes: await hwp5(),
    wasm: binary,
    chartLiteralCanvasProvider: observedProvider,
  });
  let result;
  try {
    const { sdk } = document;
    sdk.enableHistoryV2();
    const chart = hwp5Chart(sdk);
    const capture = sdk.captureHwp5ChartData(chart.section, chart.owner.control_node);
    assert.equal(capture.literals.categories[0], '항목 1');
    const outcome = await sdk.editHwp5ChartData(capture, [
      { category: { category: 0, expected: '항목 1', value: '방사축 새 범주' } },
    ]);
    assert.equal(outcome.application, 'applied', outcome.error);
    assert.equal(outcome.changed, true);
    assert.ok(painted.includes('방사축 새 범주'));
    assert.ok(painted.includes('20'));
    assert.deepEqual(raster.subarray(0, 8), Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10));
    result = document.save({ allowStaleLayout: true });
  } finally {
    document.close();
  }
  const reopened = await openDocument({ bytes: result.bytes, wasm: binary });
  try {
    const chart = hwp5Chart(reopened.sdk);
    assert.ok(chart.presentation_streams > 0);
    assert.equal(
      chartPreviewPrimitives(chart.data).family_geometry.radial_axes.directions[0].text,
      '방사축 새 범주',
    );
  } finally {
    reopened.close();
  }
});

test('finite extreme values stay finite in chart tick labels', () => {
  const extremes = [
    { value: -Number.MAX_VALUE, fraction: 0 },
    { value: 0, fraction: 0.5 },
    { value: Number.MAX_VALUE, fraction: 1 },
  ];
  assert.deepEqual(
    chartPreviewTicks(extremes).map(({ text }) => text),
    ['-1.798e+308', '0', '1.798e+308'],
  );
});
