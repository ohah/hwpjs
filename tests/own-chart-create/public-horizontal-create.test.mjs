import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { crc32, deflateSync } from 'node:zlib';
import * as core from '../../packages/hwpjs/dist/index.js';
import * as runtime from '../../packages/hwpjs/dist/runtime.js';
import { supportsHwp5ChartCreateProfile } from '../../js/hwp5-chart-create-profiles.mjs';
import { createNewDocumentBytes } from '../../js/new-document.mjs';
import {
  currentHwp5ChartSelectionTarget,
  currentHwp5ChartDataTarget,
  currentHwp5ChartTarget,
} from '../../web/preview/hwp5-chart-resources.mjs';
import { hwp5CellChartOwner } from '../../web/preview/hwp5-chart-cell.mjs';
import { chartPreviewPrimitives } from '../../web/preview/chart-preview-primitives.mjs';

// Controlled encoder for the public SDK transport test. Browser tests use
// Chromium's native encoder to verify the actual image stored by the Worker.
function raster(width, height) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  function chunk(name, data) {
    const bytes = Buffer.alloc(12 + data.length);
    bytes.writeUInt32BE(data.length);
    bytes.write(name, 4);
    bytes.set(data, 8);
    bytes.writeUInt32BE(crc32(bytes.subarray(4, -4)), bytes.length - 4);
    return bytes;
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.alloc((width * 3 + 1) * height))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

async function verifyCreate({
  profile,
  values,
  series,
  categories = ['가', '나', '다'],
  kind,
  assertPreview,
  assertPaint,
  verifyEdit,
}) {
  const wasm = await readFile(new URL('../../packages/hwpjs/dist/hwpjs.wasm', import.meta.url));
  assert.match(process.env.HWPJS_TEST_WASM_EXPECTED_SHA256 ?? '', /^[a-f0-9]{64}$/);
  assert.equal(
    createHash('sha256').update(wasm).digest('hex'),
    process.env.HWPJS_TEST_WASM_EXPECTED_SHA256,
  );
  const initialCanvas = Object.getOwnPropertyDescriptor(globalThis, 'OffscreenCanvas');
  const filled = [],
    arcs = [],
    ellipses = [],
    polygons = [];
  let vertices = 0;
  class ControlledCanvas {
    getContext() {
      return new Proxy(
        {},
        {
          get(target, key) {
            if (Object.hasOwn(target, key)) return target[key];
            if (key === 'measureText') return (text) => ({ width: text.length * 6 });
            if (key === 'beginPath')
              return () => {
                vertices = 0;
              };
            if (key === 'lineTo')
              return () => {
                vertices += 1;
              };
            if (key === 'fill')
              return () => {
                if (vertices >= 2) polygons.push(vertices);
              };
            if (key === 'arc') return (...bounds) => arcs.push(bounds);
            if (key === 'ellipse') return (...bounds) => ellipses.push(bounds);
            if (key === 'fillRect') return (...bounds) => filled.push(bounds);
            return () => {};
          },
        },
      );
    }
    async convertToBlob({ type }) {
      return new Blob([raster(this.width, this.height)], { type });
    }
  }
  Object.defineProperty(globalThis, 'OffscreenCanvas', {
    configurable: true,
    writable: true,
    value: ControlledCanvas,
  });
  let editor;
  try {
    const module = await runtime.createWasmModuleLoader({
      fetch: async () => new Response(wasm),
    })();
    editor = core.createEditor({
      runtimeFactory: runtime.createReaderRuntimeFactory({ wasmModule: module }),
    });
    const input = await createNewDocumentBytes(module, 'hwp5');
    const load = (bytes) => editor.load(bytes, { format: 'hwp5', editable: true });
    const state = () => editor.getEditorState();
    const save = async (allowStaleLayout) => (await editor.save({ allowStaleLayout })).bytes;
    await load(input);
    const first = state().content.paragraphs[0];
    assert(supportsHwp5ChartCreateProfile(state().content.hwp5ChartCreateProfileVersion, profile));
    assert.equal(state().content.chartCreationAvailable, true);
    await editor.setSelection(
      core.createParagraphSelection(state(), {
        section: first.section,
        paragraph: first.paragraph,
        startUnit: first.text.length,
      }),
    );
    const payload = {
      target: state().selection,
      selectionVersion: state().stateVersion,
      options: {
        profile,
        width: 20000,
        height: 12000,
        preview: { width: 267, height: 160 },
        categories,
        series: series ?? [{ name: '값', values }],
      },
    };
    const response = await editor.readResource(
      core.hwp5ChartCreatePreviewMessage(payload, state()),
    );
    const preview = JSON.parse(new TextDecoder().decode(response.preview)).data;
    assert.equal(preview.plots[0].kind, kind);
    assertPreview(preview);
    assert.equal(filled.length, 0);
    assert.equal(arcs.length, 0);
    const outcome = await editor.dispatchCommand(core.CREATE_CHART_COMMAND, payload);
    assert.equal(outcome.status, 'committed-with-snapshot');
    assert.equal(state().nativeHistoryRevision, 1);
    assertPaint({ filled, arcs, ellipses, polygons });
    const edited = await save(true);
    await editor.undo();
    assert.deepEqual(await save(false), input);
    await editor.redo();
    assert.deepEqual(await save(true), edited);
    await load(edited);
    const [chart, other] = state().content.hwp5ChartTargets;
    assert.equal(other, undefined);
    const display = await editor.readResource({
      kind: 'hwp5-chart-display',
      section: chart.section,
      controlNode: chart.controlNode,
    });
    assert.deepEqual(JSON.parse(JSON.stringify(display.chart.data)), preview);
    assert.deepEqual(await save(false), edited);
    await verifyEdit?.({ editor, load, save });
  } finally {
    await editor?.dispose();
    if (initialCanvas) Object.defineProperty(globalThis, 'OffscreenCanvas', initialCanvas);
    else delete globalThis.OffscreenCanvas;
  }
}

test('public reader dispatch creates a horizontal HWP5 chart and reopens the same data', () =>
  verifyCreate({
    profile: 'spec24-registered-png-presentation-horizontal-bar-v1',
    values: [3, -2, 7],
    kind: 'barChart',
    assertPreview(preview) {
      assert.equal(preview.plot_settings[0].direction.value, 'bar');
      assert.equal(preview.plot_settings[0].grouping.value, 'clustered');
    },
    assertPaint({ filled, arcs }) {
      assert.equal(filled.length, 3);
      assert.equal(arcs.length, 0);
    },
  }));

test('public reader dispatch creates a 2D HWP5 pie chart and reopens the same data', () =>
  verifyCreate({
    profile: 'spec24-registered-png-presentation-pie-v1',
    values: [1, 2, 3],
    kind: 'pieChart',
    assertPreview(preview) {
      assert.deepEqual(preview.axes, []);
      assert.deepEqual(preview.axis_links, []);
      assert.equal(preview.plot_settings[0].first_slice_angle.value, 0);
      assert.equal(preview.plot_settings[0].vary_colors.value, true);
    },
    assertPaint({ arcs }) {
      assert.equal(arcs.length, 3);
      const fractions = arcs.map(([, , , start, end]) => (end - start) / (2 * Math.PI));
      assert.ok(fractions.every((actual, index) => Math.abs(actual - (index + 1) / 6) < 1e-12));
    },
  }));

test('public reader dispatch creates a 2D HWP5 doughnut and edits a saved gallery doughnut', () =>
  verifyCreate({
    profile: 'spec24-registered-png-presentation-doughnut-v1',
    values: [1, 2, 3],
    kind: 'doughnutChart',
    assertPreview(preview) {
      assert.deepEqual(preview.axes, []);
      assert.deepEqual(preview.axis_links, []);
      assert.equal(preview.plot_settings[0].hole_size.value, 50);
    },
    async verifyEdit({ editor, load, save }) {
      const sample = new Uint8Array(
        await readFile(
          new URL(
            '../../tools/pages-demo/fixtures/hwp5-chart-create-doughnut.hwp',
            import.meta.url,
          ),
        ),
      );
      await load(sample);
      const tool = core.createHwp5ChartDataEditor(editor);
      assert.equal(tool.presentation().enabled, true);
      const [target] = tool.targets();
      const capture = await tool.capture(target);
      assert.equal(capture.profile, 'spec24_standard_doughnut_literals_v1');
      assert.deepEqual(capture.literals.series[0].values, ['1', '2', '3']);
      const result = await tool.apply(capture, [
        { value: { series: 0, category: 0, expected: '1', value: '8' } },
        { category: { category: 1, expected: '분류 2', value: '새 범주' } },
      ]);
      assert.equal(result.status, 'committed-with-snapshot');
      const edited = await save(true);
      await editor.undo();
      assert.deepEqual(await save(false), sample);
      await editor.redo();
      assert.deepEqual(await save(true), edited);
      await load(edited);
      const reopened = await tool.capture(tool.targets()[0]);
      assert.equal(reopened.profile, 'spec24_standard_doughnut_literals_v1');
      assert.deepEqual(reopened.literals.series[0].values, ['8', '2', '3']);
      assert.deepEqual(reopened.literals.categories, ['분류 1', '새 범주', '분류 3']);
    },
    assertPaint({ arcs }) {
      assert.equal(arcs.length, 6);
      for (let i = 0; i < arcs.length; i += 2) {
        assert.equal(arcs[i + 1][2], arcs[i][2] / 2);
        assert.equal(arcs[i + 1][5], true);
      }
    },
  }));

test('public reader creates and edits a saved HWP5 area chart with two series', () =>
  verifyCreate({
    profile: 'spec24-registered-png-presentation-area-v1',
    kind: 'areaChart',
    series: [
      { name: '분기 A', values: [4, -3, 6] },
      { name: '분기 B', values: [1, 2, 3] },
    ],
    assertPreview(preview) {
      assert.equal(preview.plot_settings[0].grouping.value, 'standard');
      assert.equal(preview.axes.length, 2);
      assert.equal(preview.plots[0].series_nodes.length, 2);
    },
    async verifyEdit({ editor, load, save }) {
      const sample = new Uint8Array(
        await readFile(
          new URL('../../tools/pages-demo/fixtures/hwp5-chart-create-area.hwp', import.meta.url),
        ),
      );
      await load(sample);
      const api = core.createHwp5ChartDataEditor(editor);
      const capture = await api.capture(api.targets()[0]);
      assert.equal(capture.profile, 'spec24_standard_area_literals_v1');
      assert.deepEqual(
        capture.literals.series.map(({ values }) => values),
        [
          ['4', '-3', '6'],
          ['1', '2', '3'],
        ],
      );
      const result = await api.apply(capture, [
        { value: { series: 0, category: 1, expected: '-3', value: '-5' } },
        { value: { series: 1, category: 0, expected: '1', value: '8' } },
        { category: { category: 1, expected: '분류 2', value: '새 범주' } },
      ]);
      assert.equal(result.status, 'committed-with-snapshot');
      const edited = await save(true);
      await editor.undo();
      assert.deepEqual(await save(false), sample);
      await editor.redo();
      assert.deepEqual(await save(true), edited);
      await load(edited);
      const reopened = await api.capture(api.targets()[0]);
      assert.equal(reopened.profile, 'spec24_standard_area_literals_v1');
      assert.deepEqual(
        reopened.literals.series.map(({ values }) => values),
        [
          ['4', '-5', '6'],
          ['8', '2', '3'],
        ],
      );
      assert.deepEqual(reopened.literals.categories, ['분류 1', '새 범주', '분류 3']);
    },
    assertPaint({ arcs, polygons }) {
      assert.equal(arcs.length, 0);
      assert.equal(polygons.length, 6);
    },
  }));

test('public reader creates and edits a saved HWP5 XY scatter', () =>
  verifyCreate({
    profile: 'spec24-registered-png-presentation-scatter-v1',
    kind: 'scatterChart',
    categories: [],
    series: [
      { name: '시리즈 A', x_values: [-3, 0, 4.25], values: [8, -2, 6] },
      { name: '시리즈 B', x_values: [1, 5], values: [-10, 3] },
    ],
    assertPreview(preview) {
      assert.equal(preview.plot_settings[0].scatter_style.value, 'marker');
      assert.equal(preview.axes.length, 2);
      assert.equal(preview.plots[0].series_nodes.length, 2);
    },
    async verifyEdit({ editor, load, save }) {
      const sample = new Uint8Array(
        await readFile(
          new URL('../../tools/pages-demo/fixtures/hwp5-chart-create-scatter.hwp', import.meta.url),
        ),
      );
      await load(sample);
      const api = core.createHwp5ChartDataEditor(editor);
      const capture = await api.capture(api.targets()[0]);
      assert.equal(capture.profile, 'spec24_marker_scatter_literals_v1');
      assert.deepEqual(capture.literals.categories, []);
      assert.deepEqual(
        capture.literals.series.map((row) => row.x_values),
        [
          ['-3', '0', '4.25'],
          ['1', '5', '6'],
        ],
      );
      const result = await api.apply(capture, [
        { coordinate: { axis: 'x', series: 0, point: 0, expected: '-3', value: '-4.25' } },
        { coordinate: { axis: 'y', series: 0, point: 0, expected: '8', value: '9' } },
        { coordinate: { axis: 'y', series: 1, point: 2, expected: '4', value: '5' } },
      ]);
      assert.equal(result.status, 'committed-with-snapshot', JSON.stringify(result));
      const edited = await save(true);
      await editor.undo();
      assert.deepEqual(await save(false), sample);
      await editor.redo();
      assert.deepEqual(await save(true), edited);
      await load(edited);
      const reopened = await api.capture(api.targets()[0]);
      assert.equal(reopened.profile, 'spec24_marker_scatter_literals_v1');
      assert.deepEqual(
        reopened.literals.series.map((row) => row.x_values),
        [
          ['-4.25', '0', '4.25'],
          ['1', '5', '6'],
        ],
      );
      assert.deepEqual(
        reopened.literals.series.map((row) => row.values),
        [
          ['9', '-2', '6'],
          ['-10', '3', '5'],
        ],
      );
    },
    assertPaint({ arcs, polygons }) {
      assert.equal(arcs.length, 5);
      assert.equal(polygons.length, 0);
    },
  }));

test('public reader creates and edits a saved HWP5 bubble chart', () =>
  verifyCreate({
    profile: 'spec24-registered-png-presentation-bubble-v1',
    kind: 'bubbleChart',
    categories: [],
    series: [
      { name: '시리즈 A', x_values: [-3, 0, 4.25], values: [8, -2, 6], bubble_sizes: [2, 10, 25] },
      { name: '시리즈 B', x_values: [1, 5], values: [-10, 3], bubble_sizes: [12.5, 16] },
    ],
    assertPreview(preview) {
      assert.equal(preview.axes.length, 2);
      assert.equal(preview.plots[0].series_nodes.length, 2);
      assert.equal(preview.plot_settings[0].bubble_scale.value, 100);
      assert.equal(preview.plot_settings[0].size_represents.value, 'area');
    },
    async verifyEdit({ editor, load, save }) {
      const sample = new Uint8Array(
        await readFile(
          new URL('../../tools/pages-demo/fixtures/hwp5-chart-create-bubble.hwp', import.meta.url),
        ),
      );
      await load(sample);
      const api = core.createHwp5ChartDataEditor(editor);
      const capture = await api.capture(api.targets()[0]);
      assert.equal(capture.profile, 'spec24_standard_bubble_literals_v1');
      assert.deepEqual(capture.literals.categories, []);
      assert.deepEqual(
        capture.literals.series.map((row) => row.bubble_sizes),
        [
          ['2', '10', '25'],
          ['12.5', '16', '20'],
        ],
      );
      const result = await api.apply(capture, [
        { coordinate: { axis: 'x', series: 0, point: 0, expected: '-3', value: '-4.25' } },
        { coordinate: { axis: 'size', series: 0, point: 0, expected: '2', value: '35.5' } },
        { coordinate: { axis: 'y', series: 1, point: 2, expected: '4', value: '5' } },
      ]);
      assert.equal(result.status, 'committed-with-snapshot', JSON.stringify(result));
      const edited = await save(true);
      await editor.undo();
      assert.deepEqual(await save(false), sample);
      await editor.redo();
      assert.deepEqual(await save(true), edited);
      await load(edited);
      const reopened = await api.capture(api.targets()[0]);
      assert.equal(reopened.profile, 'spec24_standard_bubble_literals_v1');
      assert.deepEqual(
        reopened.literals.series.map((row) => row.x_values),
        [
          ['-4.25', '0', '4.25'],
          ['1', '5', '6'],
        ],
      );
      assert.deepEqual(
        reopened.literals.series.map((row) => row.values),
        [
          ['8', '-2', '6'],
          ['-10', '3', '5'],
        ],
      );
      assert.deepEqual(
        reopened.literals.series.map((row) => row.bubble_sizes),
        [
          ['35.5', '10', '25'],
          ['12.5', '16', '20'],
        ],
      );
    },
    assertPaint({ arcs, polygons }) {
      assert.equal(arcs.length, 5);
      assert.equal(polygons.length, 0);
      const radii = arcs.map(([, , radius]) => radius);
      assert(radii[0] < radii[1]);
      assert(radii[1] < radii[2]);
      assert(radii[3] < radii[4]);
    },
  }));

for (const openPrice of [false, true]) {
  const type = openPrice ? 'ohlc' : 'hlc';
  test(`public reader creates, edits and reopens an HWP5 ${type} stock chart`, () =>
    verifyCreate({
      profile: `spec24-registered-png-presentation-stock-${type}-v1`,
      kind: 'stockChart',
      categories: ['월', '화'],
      series: [
        ...(openPrice ? [{ name: '시가', stock_role: 'open', values: [4, 7] }] : []),
        { name: '고가', stock_role: 'high', values: [9, 10] },
        { name: '저가', stock_role: 'low', values: [1, 2] },
        { name: '종가', stock_role: 'close', values: [6, 5] },
      ],
      assertPreview(preview) {
        const stock = chartPreviewPrimitives(preview);
        assert.equal(stock.state, 'ready');
        assert.equal(stock.lines.at(-1).marker.symbol, openPrice ? 'none' : 'dash');
        assert.equal(preview.plot_settings[0].stock.up_down_node !== null, openPrice);
        assert.equal(preview.plots[0].series_nodes.length, openPrice ? 4 : 3);
      },
      assertPaint({ arcs }) {
        assert.equal(arcs.length, 0);
      },
      async verifyEdit({ editor, load, save }) {
        const original = await save(false);
        const api = core.createHwp5ChartDataEditor(editor);
        const target = () => api.targets()[0];
        const capture = await api.capture(target());
        const profile = `spec24_stock_${type}_literals_v1`;
        assert.equal(capture.profile, profile);
        const close = capture.literals.series.length - 1;
        const rejected = await api.apply(capture, [
          { value: { series: close, category: 0, expected: '6', value: '9.0000000000000001' } },
        ]);
        assert.equal(rejected.status, 'rejected-unapplied');
        assert.deepEqual(await save(false), original);
        const result = await api.apply(await api.capture(target()), [
          { value: { series: close, category: 0, expected: '6', value: '8.5' } },
          { category: { category: 1, expected: '화', value: '수' } },
        ]);
        assert.equal(result.status, 'committed-with-snapshot');
        const edited = await save(true);
        await editor.undo();
        assert.deepEqual(await save(false), original);
        await editor.redo();
        assert.deepEqual(await save(true), edited);
        await load(edited);
        const reopened = await api.capture(target());
        assert.equal(reopened.profile, profile);
        assert.deepEqual(reopened.literals.categories, ['월', '수']);
        assert.deepEqual(reopened.literals.series[close].values, ['8.5', '5']);
        assert.deepEqual(
          reopened.literals.series.slice(0, close),
          capture.literals.series.slice(0, close),
        );
      },
    }));
}

for (const [suffix, style] of [
  ['line', 'line'],
  ['line-marker', 'lineMarker'],
  ['smooth', 'smooth'],
  ['smooth-marker', 'smoothMarker'],
]) {
  test(`public reader creates and edits an HWP5 ${style} scatter chart`, () =>
    verifyCreate({
      profile: `spec24-registered-png-presentation-scatter-${suffix}-v1`,
      kind: 'scatterChart',
      categories: [],
      series: [{ name: 'Signed XY', x_values: [4, -3, 0], values: [2, -1, 6] }],
      assertPreview(preview) {
        assert.equal(preview.plot_settings[0].scatter_style.value, style);
      },
      assertPaint({ arcs }) {
        assert.equal(arcs.length, style.endsWith('Marker') ? 3 : 0);
      },
      async verifyEdit({ editor, load, save }) {
        const original = await save(false);
        const api = core.createHwp5ChartDataEditor(editor);
        const target = () => api.targets()[0];
        const capture = await api.capture(target());
        const profile = `spec24_${suffix.replace('-', '_')}_scatter_literals_v1`;
        assert.equal(capture.profile, profile);
        const outcome = await api.apply(capture, [
          { coordinate: { axis: 'x', series: 0, point: 1, expected: '-3', value: '-4.25' } },
        ]);
        assert.equal(outcome.status, 'committed-with-snapshot');
        const edited = await save(true);
        await editor.undo();
        assert.deepEqual(await save(false), original);
        await editor.redo();
        assert.deepEqual(await save(true), edited);
        await load(edited);
        const reopened = await api.capture(target());
        assert.equal(reopened.profile, profile);
        assert.deepEqual(reopened.literals.series[0].x_values, ['4', '-4.25', '0']);
        assert.deepEqual(reopened.literals.series[0].values, capture.literals.series[0].values);
        const chart = target();
        const display = await editor.readResource({
          kind: 'hwp5-chart-display',
          section: chart.section,
          controlNode: chart.controlNode,
        });
        assert.equal(display.chart.data.plot_settings[0].scatter_style.value, style);
      },
    }));
}

for (const style of ['standard', 'marker', 'filled']) {
  test(`public reader creates and edits HWP5 ${style} radar`, () => {
    const count = style === 'filled' ? 13 : 3;
    const categories = Array.from({ length: count }, (_, index) => `항목 ${index + 1}`);
    const values = Array.from({ length: count }, (_, index) => index + 2);
    return verifyCreate({
      profile: `spec24-registered-png-presentation-radar-${style}-v1`,
      kind: 'radarChart',
      categories,
      values,
      assertPreview(preview) {
        assert.equal(preview.plot_settings[0].radar_style.value, style);
      },
      assertPaint({ arcs, polygons }) {
        assert.equal(arcs.length, style === 'marker' ? count : 0);
        assert.equal(polygons.length, style === 'filled' ? 1 : 0);
      },
      async verifyEdit({ editor, load, save }) {
        const original = await save(false);
        const api = core.createHwp5ChartDataEditor(editor);
        const capture = await api.capture(api.targets()[0]);
        const profile = `spec24_${style}_radar_literals_v1`;
        assert.equal(capture.profile, profile);
        const result = await api.apply(capture, [
          { value: { series: 0, category: 0, expected: '2', value: '3.5' } },
          { category: { category: 1, expected: '항목 2', value: '바뀐 항목' } },
        ]);
        assert.equal(result.status, 'committed-with-snapshot');
        const edited = await save(true);
        await editor.undo();
        assert.deepEqual(await save(false), original);
        await editor.redo();
        assert.deepEqual(await save(true), edited);
        await load(edited);
        const reopened = await api.capture(api.targets()[0]);
        assert.equal(reopened.profile, profile);
        assert.deepEqual(reopened.literals.categories, [
          categories[0],
          '바뀐 항목',
          ...categories.slice(2),
        ]);
        assert.deepEqual(reopened.literals.series[0].values, [
          '3.5',
          ...values.slice(1).map(String),
        ]);
      },
    });
  });
}

for (const [variant, direction, values] of [
  ['column', 'col', [2, -3, 0]],
  ['bar', 'bar', [0, 0, 0]],
]) {
  test(`public reader creates and edits an HWP5 3D ${variant} chart`, () =>
    verifyCreate({
      profile: `spec24-registered-png-presentation-${variant}-3d-v1`,
      kind: 'bar3DChart',
      values,
      assertPreview(preview) {
        const settings = preview.plot_settings[0];
        assert.equal(settings.direction.value, direction);
        assert.equal(settings.grouping.value, 'clustered');
        assert.equal(settings.spatial.shape.value, 'box');
        assert.equal(settings.spatial.gap_depth.value, 150);
        assert.equal(preview.view_3d.right_angle_axes.value, true);
        assert.deepEqual(
          preview.axes.map(({ kind }) => kind),
          ['catAx', 'valAx', 'serAx'],
        );
      },
      assertPaint({ arcs, polygons }) {
        assert.equal(arcs.length, 0);
        assert.equal(
          polygons.length > 0,
          values.some((value) => value !== 0),
        );
      },
      async verifyEdit({ editor, load, save }) {
        const original = await save(false);
        const api = core.createHwp5ChartDataEditor(editor);
        const target = () => api.targets()[0];
        const profile = `spec24_clustered_${variant}_3d_literals_v1`;
        const capture = await api.capture(target());
        assert.equal(capture.profile, profile);
        const replacement = direction === 'col' ? [0, 0, 0] : [-2, 4, 0];
        const edits = values.flatMap((value, category) =>
          value === replacement[category]
            ? []
            : [
                {
                  value: {
                    series: 0,
                    category,
                    expected: String(value),
                    value: String(replacement[category]),
                  },
                },
              ],
        );
        const outcome = await api.apply(capture, edits);
        assert.equal(outcome.status, 'committed-with-snapshot');
        const updated = await save(true);
        await editor.undo();
        assert.deepEqual(await save(false), original);
        await editor.redo();
        assert.deepEqual(await save(true), updated);
        await load(updated);
        const reopened = await api.capture(target());
        assert.equal(reopened.profile, profile);
        assert.deepEqual(reopened.literals.series[0].values, replacement.map(String));
      },
    }));
}

test('public reader creates and edits an HWP5 3D pie chart', () =>
  verifyCreate({
    profile: 'spec24-registered-png-presentation-pie-3d-v1',
    kind: 'pie3DChart',
    values: [2, 0, 6],
    assertPreview(preview) {
      const camera = preview.view_3d;
      assert.deepEqual(
        [
          camera.rotation_x.value,
          camera.rotation_y.value,
          camera.perspective.value,
          camera.right_angle_axes.value,
        ],
        [30, 0, 30, false],
      );
      assert.equal(preview.plot_settings[0].first_slice_angle, null);
      assert.deepEqual(preview.axes, []);
    },
    assertPaint({ ellipses }) {
      assert(ellipses.length >= 2);
      assert(ellipses.every(([, , rx, ry]) => rx > ry && ry > 0));
    },
    async verifyEdit({ editor, load, save }) {
      const original = await save(false);
      const api = core.createHwp5ChartDataEditor(editor);
      const capture = await api.capture(api.targets()[0]);
      const profile = 'spec24_standard_pie_3d_literals_v1';
      assert.equal(capture.profile, profile);
      await assert.rejects(
        api.apply(capture, [
          { value: { series: 0, category: 0, expected: '2', value: '0' } },
          { value: { series: 0, category: 2, expected: '6', value: '0' } },
        ]),
        /EmptyPieMagnitude/,
      );
      assert.deepEqual(await save(false), original);
      const result = await api.apply(await api.capture(api.targets()[0]), [
        { value: { series: 0, category: 0, expected: '2', value: '3.5' } },
        { category: { category: 2, expected: '다', value: '새 범주' } },
      ]);
      assert.equal(result.status, 'committed-with-snapshot');
      const edited = await save(true);
      await editor.undo();
      assert.deepEqual(await save(false), original);
      await editor.redo();
      assert.deepEqual(await save(true), edited);
      await load(edited);
      const reopened = await api.capture(api.targets()[0]);
      assert.equal(reopened.profile, profile);
      assert.deepEqual(reopened.literals.categories, ['가', '나', '새 범주']);
      assert.deepEqual(reopened.literals.series[0].values, ['3.5', '0', '6']);
    },
  }));

for (const [variant, values, replacement] of [
  ['pie', [0, 1, 1], [0, 2.5, 1]],
  ['bar', [1, 0, 0], [1, 2.5, 0]],
]) {
  test(`public reader creates and edits an HWP5 ${variant}-of-pie chart`, () =>
    verifyCreate({
      profile: `spec24-registered-png-presentation-${variant}-of-pie-v1`,
      kind: 'ofPieChart',
      values,
      assertPreview(preview) {
        const settings = preview.plot_settings[0];
        assert.equal(settings.of_pie_type.value, variant);
        assert.equal(settings.split_type.value, 'auto');
        assert.equal(settings.first_slice_angle, null);
        assert.deepEqual(preview.axes, []);
        const primitives = chartPreviewPrimitives(preview);
        assert.equal(primitives.state, 'ready');
        assert.equal(primitives.of_pie.plot_type, variant);
        assert.deepEqual(primitives.of_pie.membership.combined.member_indices, [1, 2]);
        assert.equal(primitives.of_pie.groups.length, variant === 'pie' ? 2 : 1);
      },
      assertPaint({ arcs }) {
        assert(arcs.length > 0);
      },
      async verifyEdit({ editor, load, save }) {
        const original = await save(false);
        const api = core.createHwp5ChartDataEditor(editor);
        const target = () => api.targets()[0];
        const profile = `spec24_${variant}_of_pie_literals_v1`;
        const capture = await api.capture(target());
        assert.equal(capture.profile, profile);
        const result = await api.apply(capture, [
          { value: { series: 0, category: 1, expected: String(values[1]), value: '2.5' } },
          { category: { category: 2, expected: '다', value: '새 범주' } },
        ]);
        assert.equal(result.status, 'committed-with-snapshot');
        const edited = await save(true);
        await editor.undo();
        assert.deepEqual(await save(false), original);
        await editor.redo();
        assert.deepEqual(await save(true), edited);
        await load(edited);
        const reopened = await api.capture(target());
        assert.equal(reopened.profile, profile);
        assert.deepEqual(reopened.literals.categories, ['가', '나', '새 범주']);
        assert.deepEqual(reopened.literals.series[0].values, replacement.map(String));
        const chart = target();
        const display = await editor.readResource({
          kind: 'hwp5-chart-display',
          section: chart.section,
          controlNode: chart.controlNode,
        });
        const primitives = chartPreviewPrimitives(display.chart.data);
        assert.equal(primitives.state, 'ready');
        assert.equal(primitives.of_pie.plot_type, variant);
        if (variant === 'bar') assert(primitives.of_pie.bars[0].rectangle.height > 0);
      },
    }));
}

for (const [variant, kind, values] of [
  ['line', 'line3DChart', [0, 0, 0]],
  ['area', 'area3DChart', [2, -2, 0]],
]) {
  test(`public reader creates and edits an HWP5 3D ${variant} chart`, () =>
    verifyCreate({
      profile: `spec24-registered-png-presentation-${variant}-3d-v1`,
      kind,
      values,
      assertPreview(preview) {
        const settings = preview.plot_settings[0];
        assert.equal(settings.direction, null);
        assert.equal(settings.grouping.value, 'standard');
        assert.equal(settings.spatial.shape, null);
        assert.equal(settings.spatial.gap_depth.value, 150);
        assert.equal(preview.view_3d.right_angle_axes.value, true);
        assert.deepEqual(
          preview.axes.map(({ kind }) => kind),
          ['catAx', 'valAx', 'serAx'],
        );
        const { state, family_geometry } = chartPreviewPrimitives(preview);
        assert.equal(state, 'ready');
        if (variant === 'line') assert.equal(family_geometry.strokes.length, 2);
        else assert(family_geometry.polygons.length >= 2);
      },
      assertPaint({ arcs, polygons }) {
        assert.equal(arcs.length, 0);
        assert.equal(polygons.length > 0, variant === 'area');
      },
      async verifyEdit({ editor, load, save }) {
        const original = await save(false);
        const api = core.createHwp5ChartDataEditor(editor);
        const target = () => api.targets()[0];
        const profile = `spec24_standard_${variant}_3d_literals_v1`;
        const capture = await api.capture(target());
        assert.equal(capture.profile, profile);
        const replacement = variant === 'line' ? ['1.5', '0', '0'] : ['0', '0', '0'];
        const edits = values.flatMap((value, category) =>
          String(value) === replacement[category]
            ? []
            : [
                {
                  value: {
                    series: 0,
                    category,
                    expected: String(value),
                    value: replacement[category],
                  },
                },
              ],
        );
        edits.push({ category: { category: 1, expected: '나', value: '새 범주' } });
        const outcome = await api.apply(capture, edits);
        assert.equal(outcome.status, 'committed-with-snapshot');
        const updated = await save(true);
        await editor.undo();
        assert.deepEqual(await save(false), original);
        await editor.redo();
        assert.deepEqual(await save(true), updated);
        await load(updated);
        const reopened = await api.capture(target());
        assert.equal(reopened.profile, profile);
        assert.deepEqual(reopened.literals.categories, ['가', '새 범주', '다']);
        assert.deepEqual(reopened.literals.series[0].values, replacement);
      },
    }));
}

for (const [variant, kind, wireframe, witness] of [
  ['surface', 'surfaceChart', false, 'filled_surface'],
  ['surface-wireframe', 'surfaceChart', true, 'wireframe_surface'],
  ['surface-3d', 'surface3DChart', false, 'filled_surface_3d'],
  ['surface-3d-wireframe', 'surface3DChart', true, 'wireframe_surface_3d'],
]) {
  test(`public reader creates and edits HWP5 ${variant}`, () =>
    verifyCreate({
      profile: `spec24-registered-png-presentation-${variant}-v1`,
      kind,
      series: [
        { name: 'A', values: [-3, -1, 0] },
        { name: 'B', values: [1, 3, 5] },
      ],
      assertPreview(preview) {
        assert.equal(preview.plot_settings[0].wireframe.value, wireframe);
        assert.equal(preview.plot_settings[0].spatial, null);
        assert.equal(preview.view_3d !== null, kind === 'surface3DChart');
        assert.deepEqual(
          preview.axes.map(({ kind }) => kind),
          ['catAx', 'valAx', 'serAx'],
        );
        const geometry = chartPreviewPrimitives(preview);
        assert.equal(geometry.state, 'ready');
        assert.deepEqual(
          geometry.surface_cells.map((cell) => cell.samples.map((sample) => sample.value)),
          [
            [-3, -1, 3, 1],
            [-1, 0, 5, 3],
          ],
        );
        assert.deepEqual(
          geometry.surface_cells.map(({ color_index }) => color_index),
          [2, 3],
        );
        const strokes = geometry.family_geometry.strokes;
        if (variant === 'surface-wireframe') {
          assert.equal(strokes.length, 5);
          assert.deepEqual([...new Set(strokes.map(({ color_index }) => color_index))], [0, 1, 2]);
        } else {
          assert.equal(strokes.length, wireframe ? 8 : 0);
        }
      },
      assertPaint({ arcs, polygons }) {
        assert.equal(arcs.length, 0);
        assert.equal(polygons.length, wireframe ? 0 : 2);
      },
      async verifyEdit({ editor, load, save }) {
        const original = await save(false);
        const api = core.createHwp5ChartDataEditor(editor);
        const capture = await api.capture(api.targets()[0]);
        const profile = `spec24_${witness}_literals_v1`;
        assert.equal(capture.profile, profile);
        const result = await api.apply(capture, [
          { category: { category: 1, expected: '나', value: '새 범주' } },
          { value: { series: 1, category: 2, expected: '5', value: '7.25' } },
        ]);
        assert.equal(result.status, 'committed-with-snapshot');
        const updated = await save(true);
        await editor.undo();
        assert.deepEqual(await save(false), original);
        await editor.redo();
        assert.deepEqual(await save(true), updated);
        await load(updated);
        const reopened = await api.capture(api.targets()[0]);
        assert.equal(reopened.profile, profile);
        assert.deepEqual(reopened.literals.categories, ['가', '새 범주', '다']);
        assert.deepEqual(
          reopened.literals.series.map(({ values }) => values),
          [
            ['-3', '-1', '0'],
            ['1', '3', '7.25'],
          ],
        );
      },
    }));
}

for (const [variant, direction] of [
  ['column', 'col'],
  ['bar', 'bar'],
]) {
  test(`public reader creates and edits signed HWP5 stacked ${variant}`, () =>
    verifyCreate({
      profile: `spec24-registered-png-presentation-stacked-${variant}-v1`,
      kind: 'barChart',
      series: [
        { name: 'A', values: [3, -2, 0] },
        { name: 'B', values: [4, -5, 6] },
      ],
      assertPreview(preview) {
        assert.equal(preview.plot_settings[0].direction.value, direction);
        assert.equal(preview.plot_settings[0].grouping.value, 'stacked');
        const layout = chartPreviewPrimitives(preview);
        assert.equal(layout.state, 'ready');
        assert.deepEqual(
          layout.bars.map(({ start_value, end_value }) => [start_value, end_value]),
          [
            [0, 3],
            [0, -2],
            [0, 0],
            [3, 7],
            [-2, -7],
            [0, 6],
          ],
        );
      },
      assertPaint({ filled, arcs }) {
        assert.equal(filled.length, 6);
        assert.equal(filled.filter((rect) => rect[direction === 'bar' ? 2 : 3] === 0).length, 1);
        assert.equal(arcs.length, 0);
      },
      async verifyEdit({ editor, load, save }) {
        const profile = `spec24_stacked_${variant}_literals_v1`;
        const original = await save(false);
        const api = core.createHwp5ChartDataEditor(editor);
        const capture = await api.capture(api.targets()[0]);
        assert.equal(capture.profile, profile);
        const result = await api.apply(capture, [
          { value: { series: 1, category: 1, expected: '-5', value: '2' } },
        ]);
        assert.equal(result.status, 'committed-with-snapshot');
        const updated = await save(true);
        await editor.undo();
        assert.deepEqual(await save(false), original);
        await editor.redo();
        assert.deepEqual(await save(true), updated);
        await load(updated);
        const reopened = await api.capture(api.targets()[0]);
        assert.equal(reopened.profile, profile);
        assert.deepEqual(
          reopened.literals.series.map(({ values }) => values),
          [
            ['3', '-2', '0'],
            ['4', '2', '6'],
          ],
        );
      },
    }));
}

for (const [variant, direction] of [
  ['column', 'col'],
  ['bar', 'bar'],
]) {
  test(`public reader creates and edits HWP5 percent stacked ${variant}`, () =>
    verifyCreate({
      profile: `spec24-registered-png-presentation-percent-stacked-${variant}-v1`,
      kind: 'barChart',
      series: [
        { name: 'A', values: [3, -2, 0] },
        { name: 'B', values: [4, 5, 0] },
      ],
      assertPreview(preview) {
        assert.equal(preview.plot_settings[0].direction.value, direction);
        assert.equal(preview.plot_settings[0].grouping.value, 'percentStacked');
        const layout = chartPreviewPrimitives(preview);
        assert.equal(layout.state, 'ready');
        const expected = [
          [0, 3 / 7],
          [0, -2 / 7],
          [0, 0],
          [3 / 7, 1],
          [0, 5 / 7],
          [0, 0],
        ];
        assert.equal(layout.bars.length, expected.length);
        for (const [index, { start_value, end_value }] of layout.bars.entries()) {
          assert.ok(Math.abs(start_value - expected[index][0]) < 1e-12);
          assert.ok(Math.abs(end_value - expected[index][1]) < 1e-12);
        }
      },
      assertPaint({ filled, arcs }) {
        assert.equal(filled.length, 6);
        assert.equal(filled.filter((rect) => rect[direction === 'bar' ? 2 : 3] === 0).length, 2);
        assert.equal(arcs.length, 0);
      },
      async verifyEdit({ editor, load, save }) {
        const profile = `spec24_percent_stacked_${variant}_literals_v1`;
        const original = await save(false);
        const api = core.createHwp5ChartDataEditor(editor);
        const capture = await api.capture(api.targets()[0]);
        assert.equal(capture.profile, profile);
        assert.equal(capture.literals.series[1].values[1], '5');
        const result = await api.apply(capture, [
          { value: { series: 1, category: 1, expected: '5', value: '-5' } },
        ]);
        assert.equal(result.status, 'committed-with-snapshot');
        const updated = await save(true);
        await editor.undo();
        assert.deepEqual(await save(false), original);
        await editor.redo();
        assert.deepEqual(await save(true), updated);
        await load(updated);
        const reopened = await api.capture(api.targets()[0]);
        assert.equal(reopened.profile, profile);
        assert.deepEqual(
          reopened.literals.series.map(({ values }) => values),
          [
            ['3', '-2', '0'],
            ['4', '-5', '0'],
          ],
        );
      },
    }));
}

for (const [variant, kind, direction] of [
  ['column-3d', 'bar3DChart', 'col'],
  ['bar-3d', 'bar3DChart', 'bar'],
  ['line', 'lineChart'],
  ['area', 'areaChart'],
  ['line-3d', 'line3DChart'],
  ['area-3d', 'area3DChart'],
]) {
  for (const [prefix, grouping] of [
    ['stacked', 'stacked'],
    ['percent-stacked', 'percentStacked'],
  ]) {
    const suffix = `${prefix}-${variant}`;
    test(`public reader creates and edits an HWP5 ${suffix} chart`, () =>
      verifyCreate({
        profile: `spec24-registered-png-presentation-${suffix}-v1`,
        kind,
        series: [
          { name: 'A', values: [3, -2, 0] },
          { name: 'B', values: [4, -5, 6] },
        ],
        assertPreview(preview) {
          const settings = preview.plot_settings[0];
          assert.equal(settings.grouping.value, grouping);
          assert.equal(settings.direction?.value, direction);
          if (direction) assert.equal(settings.spatial.shape.value, 'box');
          if (variant.endsWith('-3d')) {
            assert.equal(settings.spatial.gap_depth.value, 150);
            assert.equal(preview.view_3d.right_angle_axes.value, true);
          }
          assert.equal(chartPreviewPrimitives(preview).state, 'ready');
        },
        assertPaint({ arcs, polygons }) {
          assert.equal(arcs.length, 0);
          assert.equal(polygons.length > 0, !variant.startsWith('line'));
        },
        async verifyEdit({ editor, load, save }) {
          const profile = `spec24_${suffix.replaceAll('-', '_')}_literals_v1`;
          const original = await save(false);
          const api = core.createHwp5ChartDataEditor(editor);
          const capture = await api.capture(api.targets()[0]);
          assert.equal(capture.profile, profile);
          const result = await api.apply(capture, [
            { value: { series: 1, category: 1, expected: '-5', value: '5' } },
          ]);
          assert.equal(result.status, 'committed-with-snapshot');
          const updated = await save(true);
          await editor.undo();
          assert.deepEqual(await save(false), original);
          await editor.redo();
          assert.deepEqual(await save(true), updated);
          await load(updated);
          const reopened = await api.capture(api.targets()[0]);
          assert.equal(reopened.profile, profile);
          assert.deepEqual(
            reopened.literals.series.map(({ values }) => values),
            [
              ['3', '-2', '0'],
              ['4', '5', '6'],
            ],
          );
        },
      }));
  }
}

async function cellEditor(t) {
  const wasm = await readFile(new URL('../../packages/hwpjs/dist/hwpjs.wasm', import.meta.url));
  assert.equal(
    createHash('sha256').update(wasm).digest('hex'),
    process.env.HWPJS_TEST_WASM_EXPECTED_SHA256,
  );
  const prior = Object.getOwnPropertyDescriptor(globalThis, 'OffscreenCanvas');
  t.after(() => {
    if (prior) Object.defineProperty(globalThis, 'OffscreenCanvas', prior);
    else delete globalThis.OffscreenCanvas;
  });
  globalThis.OffscreenCanvas = class {
    getContext() {
      return new Proxy(
        {},
        {
          get: (ctx, k) =>
            ctx[k] ??
            (k === 'measureText'
              ? (text) => ({
                  width: text.length * 6,
                  actualBoundingBoxAscent: 7,
                  actualBoundingBoxDescent: 2,
                })
              : () => {}),
        },
      );
    }
    async convertToBlob({ type }) {
      return new Blob([raster(this.width, this.height)], { type });
    }
  };
  const wasmModule = await runtime.createWasmModuleLoader({
    fetch: async () => new Response(wasm),
  })();
  const editor = core.createEditor({
    runtimeFactory: runtime.createReaderRuntimeFactory({ wasmModule }),
  });
  t.after(() => editor.dispose());
  const state = () => editor.getEditorState();
  const load = (bytes) => editor.load(bytes, { format: 'hwp5', editable: true });
  const save = async () => (await editor.save({ allowStaleLayout: true })).bytes;
  const run = async (command, payload) => {
    const result = await editor.dispatchCommand(command, payload);
    assert.equal(result.status, 'committed-with-snapshot', result.error);
  };
  const options = {
    profile: 'spec24-registered-png-presentation-v1',
    width: 9000,
    height: 4800,
    preview: { width: 300, height: 160 },
    categories: ['One', 'Two', 'Three'],
    series: [{ name: 'Own', values: [10, 20, 30] }],
  };
  return { editor, state, load, save, run, options };
}

test('HWP5 chart in a physical or pending cell binds to the same caret and preserves the default grid', async (t) => {
  const { editor, state, load, save, run, options } = await cellEditor(t);
  await editor.createDocument({ format: 'hwp5' });
  assert.equal(state().content.cellChartInsertionAvailable, true);
  const { resources } = core.getTableInsertAvailability(state(), state().selection);
  await run(core.INSERT_TABLE_COMMAND, {
    target: state().selection,
    options: { rows: 2, columns: 2, width: 36000, rowHeight: 5400, defaultGrid: true, resources },
  });
  const [{ identity }] = state().content.createdTables;
  const at = (column, unit) =>
    editor.getCreatedCellTextTarget(
      { section: 0, identity, row: 0, column },
      { startUnit: unit, endUnit: unit },
    );
  for (const column of [0, 1]) {
    const target = await at(column, 0);
    await run(core.SPLICE_TEXT_COMMAND, {
      target,
      text: '앞😀뒤',
      selectionVersion: state().stateVersion,
    });
  }
  const pending = await save();
  const target = await at(1, 3);
  const payload = { target, selectionVersion: state().stateVersion, options };
  assert.throws(
    () => editor.getHwp5ChartCreatePreviewMessage({ ...payload, target: { ...target } }),
    /ForeignCreatedCellTextTarget/,
  );
  const preview = await editor.readResource(editor.getHwp5ChartCreatePreviewMessage(payload));
  const data = JSON.parse(new TextDecoder().decode(preview.preview)).data;
  assert.equal(data.plots[0].kind, 'barChart');
  await run(core.CREATE_CHART_COMMAND, payload);
  const verify = async () => {
    const content = state().content;
    const [chart, other] = content.hwp5ChartTargets;
    assert.equal(other, undefined);
    assert.equal(chart.error_name, undefined);
    assert.equal(chart.anchorUnit, 3);
    const row = content.paragraphs[chart.paragraph];
    assert.equal(row.tableCell.column, 1);
    assert.equal(row.tableCell.row, 0);
    assert.equal(row.text, '앞😀\ufffc뒤');
    assert.equal(content.paragraphs[chart.paragraph - 1].text, '앞😀뒤');
    assert.equal(chart.physicalParagraphNode, row.tableCell.listNode + 1);
    assert.equal(hwp5CellChartOwner(content, row, chart), true);
    assert.equal(currentHwp5ChartTarget(content, chart), null);
    assert.equal(currentHwp5ChartSelectionTarget(content, chart), chart);
    assert.equal(currentHwp5ChartDataTarget(content, chart), chart);
    for (const changed of [
      { hwp5CellChartDataAvailable: undefined },
      { hwp5ChartLiteralEditAvailable: false },
      { readOnly: true },
      { hwp5ChartTargets: [chart, chart] },
      { currentParagraphFlows: [] },
    ])
      assert.equal(currentHwp5ChartDataTarget({ ...content, ...changed }, chart), null);
    for (const changed of [
      { cellChartDeletionAvailable: undefined },
      { chartObjectDeletionAvailable: false },
      { readOnly: true },
      { hwp5ChartTargets: [chart, chart] },
      { currentParagraphFlows: [] },
    ])
      assert.equal(currentHwp5ChartSelectionTarget({ ...content, ...changed }, chart), null);
    const otherCell = content.paragraphs[chart.paragraph - 1].tableCell;
    const flow = content.currentParagraphFlows.find(
      (r) => r.section === chart.section && r.paragraph === row.paragraph,
    );
    assert.equal(
      hwp5CellChartOwner(content, row, chart, { ...flow, list_node: otherCell.listNode }),
      false,
    );
    for (const changed of [
      { ...chart, anchorUnit: 2 },
      { ...chart, physicalParagraphNode: otherCell.listNode + 1 },
      { ...chart, oleNode: chart.oleNode + 1 },
      { ...chart, owner: { ...chart.owner, ole_layout: 'observed26' } },
      { ...chart, frame: { ...chart.frame, has_caption: true } },
      { ...chart, frame: { ...chart.frame, geometry: { ...chart.frame.geometry, height: 5401 } } },
    ])
      assert.equal(hwp5CellChartOwner(content, row, changed), false);

    const reply = await editor.readResource({
      kind: 'hwp5-chart-display',
      section: chart.section,
      controlNode: chart.controlNode,
    });
    assert.deepEqual(JSON.parse(JSON.stringify(reply.chart.data)), data);
  };
  await verify();
  const live = await save();
  await editor.undo();
  assert.deepEqual(await save(), pending);
  await editor.redo();
  assert.deepEqual(await save(), live);
  const update = async () => {
    const api = core.createHwp5ChartDataEditor(editor);
    const get = () => api.capture(api.targets()[0]);
    const capture = await get();
    assert.equal(capture.cellDataOnly, true);
    assert.equal(capture.cellTitleEditable, true);
    assert.equal(capture.barDirection, 'col');
    assert.equal(capture.chartTitle, null);
    assert.equal(capture.chartTitleCanChangePresence, true);
    assert.equal(capture.barGrouping, 'clustered');
    for (const key of ['chartKind', 'lineAreaGrouping', 'rightValueAxisBounds'])
      assert.equal(Object.hasOwn(capture, key), false);
    await assert.rejects(
      api.apply(capture, [{ chart_title: { expected: '오래된 제목', value: '제목' } }]),
      /ChartTitleExpectedMismatch/,
    );
    await assert.rejects(
      api.apply(capture, [{ bar_direction: { expected: 'bar', value: 'col' } }]),
      /ChartBarDirectionExpectedMismatch/,
    );
    await assert.rejects(
      api.apply(capture, [{ bar_grouping: { expected: 'stacked', value: 'clustered' } }]),
      /ChartBarGroupingExpectedMismatch/,
    );
    await assert.rejects(
      api.apply(capture, [
        { bar_grouping: { expected: 'clustered', value: 'stacked' } },
        { bar_direction: { expected: 'col', value: 'bar' } },
      ]),
      /InvalidChartLiteralEdits/,
    );
    assert.equal(api.current(capture), true);
    const edited = await api.apply(capture, [
      { value: { series: 0, category: 1, expected: '20', value: '45' } },
      { category: { category: 1, expected: 'Two', value: '둘<&' } },
    ]);
    assert.equal(edited.status, 'committed-with-snapshot', edited.error);
    assert.equal(api.current(capture), false);
    const next = await get();
    assert.deepEqual(next.literals.series[0].values, ['10', '45', '30']);
    assert.deepEqual(next.literals.categories, ['One', '둘<&', 'Three']);
    const renamed = await api.apply(next, [
      { series_name: { series: 0, expected: 'Own', value: '표😀' } },
    ]);
    assert.equal(renamed.status, 'committed-with-snapshot', renamed.error);
    const changed = await save();
    await editor.undo();
    await editor.undo();
    assert.deepEqual(await save(), live);
    await editor.redo();
    await editor.redo();
    assert.deepEqual(await save(), changed);
    await load(changed);
    const reopened = await get();
    assert.equal(reopened.literals.series[0].name, '표😀');
    assert.equal(reopened.literals.series[0].values[1], '45');
    assert.equal(reopened.literals.categories[1], '둘<&');
    assert.deepEqual(
      state()
        .content.paragraphs.filter((p) => p.tableCell?.row === 0)
        .map((p) => p.text),
      ['앞😀뒤', '앞😀\ufffc뒤'],
    );
    let prior = changed;
    for (const [expected, value] of [
      [null, '매출 <&>'],
      ['매출 <&>', '분기별 😀'],
      ['분기별 😀', null],
    ]) {
      const current = await get();
      assert.equal(current.chartTitle, expected);
      const edits = [{ chart_title: { expected, value } }];
      const result = await api.apply(current, edits);
      assert.equal(result.status, 'committed-with-snapshot', result.error);
      await assert.rejects(api.apply(current, edits), /StaleChartLiteralCapture/);
      const saved = await save();
      assert.equal((await get()).chartTitle, value);
      await editor.undo();
      assert.deepEqual(await save(), prior);
      await editor.redo();
      assert.deepEqual(await save(), saved);
      await load(saved);
      const restored = await get();
      assert.equal(restored.chartTitle, value);
      assert.equal(restored.cellTitleEditable, true);
      assert.deepEqual(restored.literals, reopened.literals);
      prior = saved;
      if (value === '분기별 😀') {
        for (const [barDirection, barGrouping] of [
          ['bar', 'clustered'],
          ['bar', 'stacked'],
          ['bar', 'percentStacked'],
          ['col', 'percentStacked'],
          ['col', 'stacked'],
          ['col', 'clustered'],
        ]) {
          const before = await get();
          const request =
            before.barDirection === barDirection
              ? [{ bar_grouping: { expected: before.barGrouping, value: barGrouping } }]
              : [{ bar_direction: { expected: before.barDirection, value: barDirection } }];
          const result = await api.apply(before, request);
          assert.equal(result.status, 'committed-with-snapshot', result.error);
          await assert.rejects(api.apply(before, request), /StaleChartLiteralCapture/);
          const rotated = await save();
          const currentBar = await get();
          assert.equal(currentBar.barDirection, barDirection);
          assert.equal(currentBar.barGrouping, barGrouping);
          await editor.undo();
          assert.deepEqual(await save(), prior);
          await editor.redo();
          assert.deepEqual(await save(), rotated);
          await load(rotated);
          const after = await get();
          assert.equal(after.barDirection, barDirection);
          assert.equal(after.barGrouping, barGrouping);
          assert.equal(after.chartTitle, value);
          assert.equal(after.cellDataOnly, true);
          assert.deepEqual(after.literals, reopened.literals);
          prior = rotated;
        }
      }
    }
    return changed;
  };
  const edited = await update();
  await load(live);
  assert.deepEqual(await update(), edited);
  await load(live);
  const remove = async () => {
    const [target] = core.listChartObjectDeletionTargets(state());
    assert.equal(target.kind, 'hwp5-chart');
    const token = state().token;
    const outcome = await core.deleteChartObject(editor, target, token);
    assert.equal(outcome.status, 'committed-with-snapshot', outcome.error);
    assert.deepEqual(core.listChartObjectDeletionTargets(state()), []);
    assert.deepEqual(
      state()
        .content.paragraphs.filter((p) => p.tableCell?.row === 0)
        .map((p) => p.text),
      ['앞😀뒤', '앞😀뒤'],
    );
    const removed = await save();
    await editor.undo();
    assert.deepEqual(await save(), live);
    await assert.rejects(core.deleteChartObject(editor, target, token), /StaleChartDeleteTarget/);
    await editor.redo();
    assert.deepEqual(await save(), removed);
    return removed;
  };
  const removed = await remove();
  await load(live);
  await verify();
  assert.deepEqual(await remove(), removed);
  await load(removed);
  assert.deepEqual(core.listChartObjectDeletionTargets(state()), []);
  assert.deepEqual(await save(), removed);
  async function createReopenedCellChart(chartOptions) {
    await load(pending);
    const row = state().content.paragraphs.find(
      (p) => p.tableCell?.row === 0 && p.tableCell.column === 1,
    );
    await editor.setSelection(
      core.createParagraphSelection(state(), {
        section: 0,
        paragraph: row.paragraph,
        startUnit: 3,
      }),
    );
    assert.equal(core.getInlineObjectInsertAvailability(state(), 'chart').enabled, true);
    await run(core.CREATE_CHART_COMMAND, {
      target: state().selection,
      selectionVersion: state().stateVersion,
      options: chartOptions,
    });
  }
  await createReopenedCellChart(options);
  await verify();
  assert.deepEqual(await save(), live);

  await createReopenedCellChart({
    ...options,
    profile: 'spec24-registered-png-presentation-column-3d-v1',
    series: [
      { name: 'A', values: [3, -2, 0] },
      { name: 'B', values: [4, 5, 0] },
    ],
  });
  const chart = core.createHwp5ChartDataEditor(editor);
  const sizeBaseline = await save();
  const sizeQuery = () =>
    editor.getObjectGeometry({
      kind: 'chart',
      section: 0,
      node: state().content.hwp5ChartTargets[0].componentNode,
    });
  assert.equal(state().content.hwp5CellChartSizeAvailable, true);
  const beforeSize = await sizeQuery();
  assert.equal(beforeSize.state, 'available');
  assert.equal(beforeSize.observation.editable.size, true);
  assert.equal(beforeSize.observation.editable.position, false);
  assert.equal(beforeSize.observation.editable.inlinePlacement, false);
  const assertLiveChart = async () => {
    const targets = chart.targets();
    assert.equal(targets.length, 1);
    const current = await chart.capture(targets[0]);
    assert.equal(current.cellDataOnly, true);
    assert.equal(current.cellStructureAvailable, true);
    assert.equal(current.literals.series[0].values[0], '3');
  };
  const tooWide = await editor.dispatchCommand(core.SET_OBJECT_GEOMETRY_COMMAND, {
    target: beforeSize.target,
    patch: { width: 18001 },
  });
  assert.equal(tooWide.status, 'rejected-unapplied');
  await assertLiveChart();
  assert.deepEqual(await save(), sizeBaseline);
  await run(core.SET_OBJECT_GEOMETRY_COMMAND, {
    target: (await sizeQuery()).target,
    patch: { width: 7200, height: 3600 },
  });
  await assertLiveChart();
  const smaller = await save();
  await assertLiveChart();
  await editor.undo();
  assert.deepEqual(await save(), sizeBaseline);
  await editor.redo();
  assert.deepEqual(await save(), smaller);
  await load(smaller);
  const sized = await sizeQuery();
  assert.equal(sized.state, 'available');
  assert.equal(sized.observation.frame.width, 7200);
  assert.equal(sized.observation.frame.height, 3600);
  assert.equal(sized.observation.frame.treatAsCharacter, true);
  const resizedData = await chart.capture(chart.targets()[0]);
  assert.equal(resizedData.cellDataOnly, true);
  assert.equal(resizedData.cellStructureAvailable, true);
  const [resizedTarget] = core.listChartObjectDeletionTargets(state());
  const detached = await core.deleteChartObject(editor, resizedTarget, state().token);
  assert.equal(detached.status, 'committed-with-snapshot', detached.error);
  await editor.undo();
  assert.deepEqual(await save(), smaller);
  await load(sizeBaseline);
  const captureBar = () => chart.capture(chart.targets()[0]);
  const signed = await captureBar();
  assert.equal(signed.profile, 'spec24_clustered_column_3d_literals_v1');
  assert.deepEqual(
    signed.literals.series.map((s) => s.values),
    [
      ['3', '-2', '0'],
      ['4', '5', '0'],
    ],
  );
  for (const [edit, profile] of [
    [
      { bar_grouping: { expected: 'clustered', value: 'stacked' } },
      'spec24_stacked_column_3d_literals_v1',
    ],
    [{ bar_direction: { expected: 'col', value: 'bar' } }, 'spec24_stacked_bar_3d_literals_v1'],
    [
      { bar_grouping: { expected: 'stacked', value: 'percentStacked' } },
      'spec24_percent_stacked_bar_3d_literals_v1',
    ],
  ]) {
    const changed = await chart.apply(await captureBar(), [edit]);
    assert.equal(changed.status, 'committed-with-snapshot', changed.error);
    await load(await save());
    const after = await captureBar();
    assert.equal(after.cellDataOnly, true);
    assert.equal(after.profile, profile);
    assert.deepEqual(after.literals, signed.literals);
  }
  const series = core.createHwp5ChartSeriesStructureEditor(editor);
  const categories = core.createHwp5ChartCategoryStructureEditor(editor);
  const points = core.createHwp5ChartPointStructureEditor(editor);
  const getCellChart = async () => {
    const capture = await chart.capture(chart.targets()[0]);
    assert.equal(capture.cellDataOnly, true);
    assert.equal(capture.cellStructureAvailable, true);
    assert.deepEqual(
      state()
        .content.paragraphs.filter((p) => p.tableCell?.row === 0)
        .map((p) => p.text),
      ['앞😀뒤', '앞😀\ufffc뒤'],
    );
    return capture;
  };
  // Saving refreshes the editor state. Record the baseline before binding an edit.
  let before = live;
  const applyStructure = async (port, owner, change) => {
    const result = await port.apply(owner, change);
    assert.equal(result.status, 'committed-with-snapshot', result.error);
    await assert.rejects(port.apply(owner, change), /StaleChart(Series|Category|Point)Capture/);
    const edited = await save();
    assert.notDeepEqual(edited, before);
    await editor.undo();
    assert.deepEqual(await save(), before);
    await editor.redo();
    assert.deepEqual(await save(), edited);
    before = edited;
    await load(edited);
    return getCellChart();
  };
  await load(live);
  const initialBar = await getCellChart();
  const discover = async (capture) => {
    const discovery = await series.discover(capture);
    assert.equal(discovery.plots.length, 1);
    return series.capturePlot(discovery, discovery.plots[0]);
  };
  const retired = await discover(initialBar);
  assert.equal(series.current(retired), true);
  assert.deepEqual(await save(), live);
  assert.equal(series.current(retired), false);
  const extraSeries = await applyStructure(series, await discover(await getCellChart()), {
    kind: 'append',
    name: '표😀',
    values: ['3', '-2', '0'],
  });
  assert.deepEqual(extraSeries.literals.series[1].values, ['3', '-2', '0']);
  const rows = await categories.capture(extraSeries);
  const extraRow = await applyStructure(categories, rows, {
    kind: 'append_category',
    label: '넷<&>',
    values: rows.series.map(({ seriesNode }, i) => ({ seriesNode, value: ['40', '-8'][i] })),
  });
  assert.deepEqual(extraRow.literals.categories, ['One', 'Two', 'Three', '넷<&>']);
  assert.deepEqual(
    extraRow.literals.series.map((s) => s.values.at(-1)),
    ['40', '-8'],
  );
  const minusRow = await applyStructure(categories, await categories.capture(extraRow), {
    kind: 'remove_category',
    categoryIndex: 3,
    expectedLabel: '넷<&>',
  });
  assert.deepEqual(minusRow.literals, extraSeries.literals);
  const currentPlot = await discover(minusRow);
  const { seriesNode, index, order } = currentPlot.plot.series[1];
  const original = await applyStructure(series, currentPlot, {
    kind: 'remove',
    seriesNode,
    index,
    order,
  });
  assert.deepEqual(original.literals, initialBar.literals);
  for (const bubble of [false, true]) {
    await createReopenedCellChart({
      ...options,
      profile: bubble
        ? 'spec24-registered-png-presentation-bubble-v1'
        : 'spec24-registered-png-presentation-scatter-v1',
      categories: [],
      series: [
        {
          name: 'A',
          x_values: [-3, 0, 4.25],
          values: [8, -2, 6],
          ...(bubble ? { bubble_sizes: [3, 0, 7] } : {}),
        },
      ],
    });
    before = await save();
    const initial = await getCellChart();
    const xy = await points.capture(initial);
    const point = { x: '-7.50', y: '11', ...(bubble ? { size: '4' } : {}) };
    const appended = await applyStructure(points, xy, {
      kind: 'append_point',
      seriesNode: xy.series[0].seriesNode,
      point,
    });
    const grown = await points.capture(appended);
    assert.deepEqual(grown.series[0].points, [...xy.series[0].points, point]);
    const reversed = await applyStructure(points, grown, {
      kind: 'remove_point',
      seriesNode: grown.series[0].seriesNode,
      pointIndex: 3,
      expected: point,
    });
    assert.deepEqual(reversed.literals, initial.literals);
  }
  for (const dual of [false, true]) {
    await createReopenedCellChart({
      ...options,
      profile: 'spec24-registered-png-presentation-column-line-combo-v1',
      combo: dual ? { secondary_axis: { minimum: 900, maximum: 1700 } } : {},
      series: [
        { name: 'Columns', family: 'column', value_axis: 'primary', values: [10, -2, 20] },
        {
          name: 'Line',
          family: 'line',
          value_axis: dual ? 'secondary' : 'primary',
          values: dual ? [1000, 1500, 1300] : [10, 40, 5],
        },
      ],
    });
    const captureAxis = () => chart.capture(chart.targets()[0]);
    const expected = { min: '900', max: '1700' },
      value = { min: '800', max: '1800' };
    const request = { right_value_axis_bounds: { expected, value } };
    const beforeBytes = await save();
    const first = await captureAxis();
    assert.equal(first.cellDataOnly, true);
    if (!dual) {
      assert.equal(Object.hasOwn(first, 'rightValueAxisBounds'), false);
      await assert.rejects(chart.apply(first, [request]), /UnsupportedChartRightValueAxisBounds/);
      assert.deepEqual(await save(), beforeBytes);
      continue;
    }
    assert.deepEqual(first.rightValueAxisBounds, expected);
    await assert.rejects(
      chart.apply(first, [{ right_value_axis_bounds: { expected: value, value: expected } }]),
      /ChartRightValueAxisBoundsExpectedMismatch/,
    );
    await assert.rejects(chart.apply(first, [request, request]), /InvalidChartLiteralEdits/);
    assert.equal(chart.current(first), true);
    const result = await chart.apply(first, [request]);
    assert.equal(result.status, 'committed-with-snapshot', result.error);
    await assert.rejects(chart.apply(first, [request]), /StaleChartLiteralCapture/);
    const bytes = await save();
    await editor.undo();
    assert.deepEqual(await save(), beforeBytes);
    await editor.redo();
    assert.deepEqual(await save(), bytes);
    await load(bytes);
    const after = await captureAxis();
    assert.deepEqual(after.rightValueAxisBounds, value);
    assert.deepEqual(after.literals, first.literals);
    assert.equal(after.cellDataOnly, true);
    assert.deepEqual(
      state()
        .content.paragraphs.filter((p) => p.tableCell?.row === 0)
        .map((p) => p.text),
      ['앞😀뒤', '앞😀\ufffc뒤'],
    );
  }
  for (const dimension of ['', '3D']) {
    const line = 'line' + dimension + 'Chart';
    const area = 'area' + dimension + 'Chart';
    await createReopenedCellChart({
      ...options,
      profile: dimension
        ? 'spec24-registered-png-presentation-line-3d-v1'
        : 'spec24-registered-png-presentation-line-v1',
      series: [
        { name: 'A', values: [3, -2, 0] },
        { name: 'B', values: [4, 5, 0] },
      ],
    });
    const getLineArea = () => chart.capture(chart.targets()[0]);
    const first = await getLineArea();
    assert.equal(first.chartKind, line);
    assert.equal(first.lineAreaGrouping, 'standard');
    assert.equal(first.barGrouping, undefined);
    assert.equal(first.barDirection, undefined);
    await assert.rejects(
      chart.apply(first, [
        { chart_kind: { expected: line, value: dimension ? 'areaChart' : 'area3DChart' } },
      ]),
      /InvalidChartKindDimension/,
    );
    await assert.rejects(
      chart.apply(first, [{ line_area_grouping: { expected: 'stacked', value: 'standard' } }]),
      /ChartLineAreaGroupingExpectedMismatch/,
    );
    await assert.rejects(
      chart.apply(first, [
        { line_area_grouping: { expected: 'standard', value: 'stacked' } },
        { chart_kind: { expected: line, value: area } },
      ]),
      /InvalidChartLiteralEdits/,
    );
    assert.equal(chart.current(first), true);
    for (const [kind, group] of [
      [line, 'stacked'],
      [area, 'stacked'],
      [area, 'percentStacked'],
      [line, 'percentStacked'],
      [line, 'standard'],
    ]) {
      const previous = await getLineArea();
      const changes =
        previous.chartKind !== kind
          ? [{ chart_kind: { expected: previous.chartKind, value: kind } }]
          : [{ line_area_grouping: { expected: previous.lineAreaGrouping, value: group } }];
      const result = await chart.apply(previous, changes);
      assert.equal(result.status, 'committed-with-snapshot', result.error);
      await assert.rejects(chart.apply(previous, changes), /StaleChartLiteralCapture/);
      const bytes = await save();
      await editor.undo();
      assert.equal((await getLineArea()).chartKind, previous.chartKind);
      assert.equal((await getLineArea()).lineAreaGrouping, previous.lineAreaGrouping);
      await editor.redo();
      assert.deepEqual(await save(), bytes);
      await load(bytes);
      const after = await getLineArea();
      assert.equal(after.chartKind, kind);
      assert.equal(after.lineAreaGrouping, group);
      assert.deepEqual(after.literals, first.literals);
      assert.equal(after.cellDataOnly, true);
    }
  }
});

for (const [height, width] of [
  [1, 2],
  [2, 1],
  [2, 2],
]) {
  test(`HWP5 chart in a physical merged ${height}×${width} cell stays in its LIST`, async (t) => {
    const { editor, state, load, save, run, options } = await cellEditor(t);
    await editor.createDocument({ format: 'hwp5' });
    const { resources } = core.getTableInsertAvailability(state(), state().selection);
    await run(core.INSERT_TABLE_COMMAND, {
      target: state().selection,
      options: { rows: 2, columns: 2, width: 36000, rowHeight: 5400, resources, defaultGrid: true },
    });
    await load(await save());
    const surface = editor.acquireInputSurface({
      commitComposition: () => 'unchanged',
      cancelComposition() {},
    });
    const { section, tableNode, rows, columns, cells } = state().content.tables[0];
    const merge = surface.captureSourceTableCellMerge(
      {
        section,
        tableNode,
        rows,
        columns,
        cells: cells
          .filter((c) => c.row < height && c.column < width)
          .map(({ listNode, row, column, paragraphs }) => ({ listNode, row, column, paragraphs })),
      },
      () => true,
    );
    assert(merge);
    await run(core.MERGE_SOURCE_TABLE_CELLS_COMMAND, merge);
    const original = await save();
    const [cell] = state().content.tables[0].cells;
    const [paragraph] = cell.paragraphs;
    assert.deepEqual([cell.rowSpan, cell.columnSpan], [height, width]);
    assert.equal(state().content.mergedCellChartInsertionAvailable, true);
    await editor.setSelection(
      core.createParagraphSelection(state(), { section, paragraph, startUnit: 0, endUnit: 0 }),
    );
    const frame = { width: width === 2 ? 24000 : 12000, height: height === 2 ? 7200 : 3600 };
    const payload = (patch = {}) => {
      const box = { ...frame, ...patch };
      // Keep a valid PNG aspect even when testing an oversized frame.
      const preview = { width: 648, height: Math.round((648 * box.height) / box.width) };
      return {
        target: state().selection,
        selectionVersion: state().stateVersion,
        options: { ...options, ...box, preview },
      };
    };
    for (const over of [{ width: cell.width + 1 }, { height: cell.height + 1 }]) {
      const denied = await editor.dispatchCommand(core.CREATE_CHART_COMMAND, payload(over));
      assert.equal(denied.status, 'rejected-unapplied');
      assert.doesNotMatch(denied.error, /Stale/);
      assert.deepEqual(await save(), original);
    }
    await run(core.CREATE_CHART_COMMAND, payload());
    const inserted = await save();
    await editor.undo();
    assert.deepEqual(await save(), original);
    await editor.redo();
    assert.deepEqual(await save(), inserted);
    const verify = () => {
      const { content } = state();
      const [chart, other] = content.hwp5ChartTargets;
      assert.equal(other, undefined);
      assert.equal(chart.error_name, undefined);
      const row = content.paragraphs[paragraph];
      assert.equal(row.tableCell.listNode, cell.listNode);
      assert.equal(chart.physicalParagraphNode, cell.listNode + 1);
      assert.equal(currentHwp5ChartSelectionTarget(content, chart), chart);
      assert.equal(currentHwp5ChartDataTarget(content, chart), chart);
      const [table] = content.tables;
      for (const patch of [
        { width: cell.width - 1 },
        { rowSpan: height + 1 },
        { columnSpan: width + 1 },
      ]) {
        const forged = {
          ...content,
          tables: [{ ...table, cells: [{ ...table.cells[0], ...patch }, ...table.cells.slice(1)] }],
        };
        assert.equal(hwp5CellChartOwner(forged, row, chart), false);
      }
      return chart;
    };
    verify();
    await load(inserted);
    const chart = verify();
    const size = await editor.getObjectGeometry({
      kind: 'chart',
      section,
      node: chart.componentNode,
    });
    assert.equal(size.state, 'available', size.reason);
    assert.equal(size.observation.frame.width, frame.width);
    await run(core.SET_OBJECT_GEOMETRY_COMMAND, {
      target: size.target,
      patch: { width: frame.width - 100 },
    });
    const data = core.createHwp5ChartDataEditor(editor);
    const get = () => data.capture(data.targets()[0]);
    const result = await data.apply(await get(), [
      { value: { series: 0, category: 1, expected: '20', value: '45' } },
    ]);
    assert.equal(result.status, 'committed-with-snapshot', result.error);
    const edited = await save();
    await load(edited);
    verify();
    assert.equal((await get()).literals.series[0].values[1], '45');
    const [target] = core.listChartObjectDeletionTargets(state());
    const outcome = await core.deleteChartObject(editor, target, state().token);
    assert.equal(outcome.status, 'committed-with-snapshot', outcome.error);
    assert.equal(state().content.paragraphs[paragraph].text, '');
    assert.deepEqual(core.listChartObjectDeletionTargets(state()), []);
    await editor.undo();
    assert.deepEqual(await save(), edited);
  });
}

test('HWP5 chart in a physical cell coexists with charts and equations in other LISTs', async (t) => {
  const { editor, state, load, save, run, options } = await cellEditor(t);
  const input = await readFile(
    new URL('../../apps/docs/docs/public/editor/fixtures/hwp5-table-merge.hwp', import.meta.url),
  );
  await load(new Uint8Array(input));
  const chart = { ...options, width: 9000, height: 2400, preview: { width: 300, height: 80 } };
  const equation = {
    script: 'x over y',
    width: 6000,
    height: 2000,
    baseLine: 85,
    baseUnit: 1000,
    version: 'Equation Version 60',
    font: 'HYhwpEQ',
    colorRgb: 0,
    lineMode: false,
  };
  const at = async (paragraph, value) => {
    await editor.setSelection(
      core.createParagraphSelection(state(), { section: 0, paragraph, startUnit: 0, endUnit: 0 }),
    );
    return { target: state().selection, selectionVersion: state().stateVersion, options: value };
  };
  await run(core.CREATE_CHART_COMMAND, await at(6, chart));
  const [old] = state().content.hwp5ChartTargets;
  const size = await editor.getObjectGeometry({
    kind: 'chart',
    section: 0,
    node: old.componentNode,
  });
  assert.equal(size.state, 'available', size.reason);
  await run(core.SET_OBJECT_GEOMETRY_COMMAND, { target: size.target, patch: { width: 7800 } });
  await run(core.INSERT_EQUATION_COMMAND, await at(3, equation));
  const pair = await save();
  await load(pair);
  await run(core.CREATE_CHART_COMMAND, await at(1, chart));
  const triple = await save();
  const verify = () => {
    const { content } = state();
    const charts = content.hwp5ChartTargets;
    assert.deepEqual(
      charts.map((item) => item.paragraph),
      [1, 6],
    );
    assert.notEqual(charts[0].owner.ordinal, charts[1].owner.ordinal);
    assert.equal(charts[1].owner.ordinal, old.owner.ordinal);
    assert.equal(currentHwp5ChartSelectionTarget(content, old), null);
    for (const target of charts) {
      const row = content.paragraphs[target.paragraph];
      assert.equal(target.physicalParagraphNode, row.tableCell.listNode + 1);
      assert.equal(currentHwp5ChartSelectionTarget(content, target), target);
      assert.equal(currentHwp5ChartDataTarget(content, target), target);
    }
    const row = content.paragraphs[3];
    assert.equal(row.cellPrintEquations[0].listNode, row.tableCell.listNode);
  };
  verify();
  await editor.undo();
  assert.deepEqual(await save(), pair);
  await editor.redo();
  assert.deepEqual(await save(), triple);
  await load(triple);
  verify();
  for (const [paragraph, command, args] of [
    [3, core.CREATE_CHART_COMMAND, chart],
    [6, core.INSERT_EQUATION_COMMAND, equation],
    [1, core.CREATE_CHART_COMMAND, chart],
  ]) {
    const payload = await at(paragraph, args);
    const denied = await editor.dispatchCommand(command, payload);
    assert.equal(denied.status, 'rejected-unapplied');
    assert.equal(state().selection.paragraph, paragraph);
    assert.equal(state().selection.startUnit, 0);
    assert.ok(state().stateVersion > payload.selectionVersion);
    assert.equal(core.createHwp5ChartDataEditor(editor).targets().length, 2);
    assert.deepEqual(await save(), triple);
  }
  const data = core.createHwp5ChartDataEditor(editor);
  const read = (index) => data.capture(data.targets()[index]);
  const edit = await data.apply(await read(0), [
    { value: { series: 0, category: 1, expected: '20', value: '45' } },
  ]);
  assert.equal(edit.status, 'committed-with-snapshot', edit.error);
  const edited = await save();
  await load(edited);
  verify();
  assert.equal((await read(0)).literals.series[0].values[1], '45');
  assert.equal((await read(1)).literals.series[0].values[1], '20');
  const targets = core.listChartObjectDeletionTargets(state());
  assert.equal(targets.length, 2);
  const deleted = await core.deleteChartObject(editor, targets[0], state().token);
  assert.equal(deleted.status, 'committed-with-snapshot', deleted.error);
  const single = await save();
  await editor.undo();
  assert.deepEqual(await save(), edited);
  await load(single);
  const { content } = state();
  assert.equal(content.hwp5ChartTargets.length, 1);
  assert.equal(content.hwp5ChartTargets[0].paragraph, 6);
  assert.equal((await read(0)).literals.series[0].values[1], '20');
  const [last] = content.hwp5ChartTargets;
  const current = await editor.getObjectGeometry({
    kind: 'chart',
    section: 0,
    node: last.componentNode,
  });
  assert.equal(current.observation.frame.width, 7800);
  const [eq] = content.paragraphs[3].equations;
  const target = await editor.captureHwp5EquationDeletion(
    { kind: 'equation', section: 0, equationNode: eq.node },
    state().token,
    () => true,
  );
  const removed = await editor.applyHwp5EquationDeletion(target);
  assert.equal(removed.status, 'committed-with-snapshot', removed.error);
  assert.equal((await read(0)).literals.series[0].values[1], '20');
  await editor.undo();
  assert.deepEqual(await save(), single);
});

test('HWP5 chart in a physical cell keeps a nearby raster and equation across edits', async (t) => {
  const { editor, state, load, save, run, options } = await cellEditor(t);
  const input = await readFile(
    new URL('../../apps/docs/docs/public/editor/fixtures/hwp5-table-merge.hwp', import.meta.url),
  );
  const image = {
    imageBytes: new Uint8Array(
      await readFile(
        new URL('../../src/testing/fixtures/image-source-crop/own-quadrants.png', import.meta.url),
      ),
    ),
    width: 4800,
    height: 2400,
  };
  const chart = { ...options, width: 9000, height: 2400, preview: { width: 300, height: 80 } };
  const equation = {
    script: 'x over y',
    width: 6000,
    height: 2000,
    baseLine: 85,
    baseUnit: 1000,
    version: 'Equation Version 60',
    font: 'HYhwpEQ',
    colorRgb: 0,
    lineMode: false,
  };
  const at = async (paragraph, value) => {
    await editor.setSelection(
      core.createParagraphSelection(state(), { section: 0, paragraph, startUnit: 0, endUnit: 0 }),
    );
    return { target: state().selection, selectionVersion: state().stateVersion, options: value };
  };
  for (const first of [1, 6]) {
    await load(new Uint8Array(input));
    const order = [
      [1, core.INSERT_IMAGE_COMMAND, image],
      [3, core.INSERT_EQUATION_COMMAND, equation],
      [6, core.CREATE_CHART_COMMAND, chart],
    ];
    if (first === 6) order.reverse();
    const data = core.createHwp5ChartDataEditor(editor);
    for (const [cell, command, value] of order) {
      await run(command, await at(cell, value));
      assert.equal(data.targets().length, state().content.hwp5ChartTargets.length);
    }
    const triple = await save();
    await editor.undo();
    await editor.redo();
    assert.deepEqual(await save(), triple);
    await load(triple);
    assert.deepEqual(await save(), triple);
    const verify = () => {
      const { content } = state();
      assert.equal(content.hwp5Pictures.length, 1);
      assert.equal(content.paragraphs[1].text, '\ufffc첫 행');
      const row = content.paragraphs[3];
      assert.equal(row.cellPrintEquations[0].listNode, row.tableCell.listNode);
      assert.equal(row.equations.length, 1);
    };
    verify();
    for (const [cell, command, value] of [
      [6, core.INSERT_IMAGE_COMMAND, image],
      [1, core.CREATE_CHART_COMMAND, chart],
      [1, core.INSERT_EQUATION_COMMAND, { ...equation, width: 7201 }],
      [3, core.INSERT_IMAGE_COMMAND, { ...image, width: 6001 }],
    ]) {
      const result = await editor.dispatchCommand(command, await at(cell, value));
      assert.equal(result.status, 'rejected-unapplied');
      assert.deepEqual(await save(), triple);
      assert.equal(data.targets().length, 1);
    }
    const edit = await data.apply(await data.capture(data.targets()[0]), [
      { value: { series: 0, category: 1, expected: '20', value: '45' } },
    ]);
    assert.equal(edit.status, 'committed-with-snapshot', edit.error);
    const edited = await save();
    await load(edited);
    const info = await data.capture(data.targets()[0]);
    assert.equal(info.literals.series[0].values[1], '45');
    verify();
    const [target] = core.listChartObjectDeletionTargets(state());
    const deletion = await core.deleteChartObject(editor, target, state().token);
    assert.equal(deletion.status, 'committed-with-snapshot', deletion.error);
    assert.equal(state().content.hwp5ChartTargets.length, 0);
    verify();
    await editor.undo();
    assert.deepEqual(await save(), edited);
  }
});

test('HWP5 chart in a physical cell shares its actual line with a picture and an equation', async (t) => {
  const { editor, state, load, save, run, options } = await cellEditor(t);
  const input = await readFile(
    new URL('../../apps/docs/docs/public/editor/fixtures/hwp5-table-merge.hwp', import.meta.url),
  );
  await load(new Uint8Array(input));
  const at = async (startUnit, value) => {
    await editor.setSelection(
      core.createParagraphSelection(state(), {
        section: 0,
        paragraph: 1,
        startUnit,
        endUnit: startUnit,
      }),
    );
    return { target: state().selection, selectionVersion: state().stateVersion, options: value };
  };
  const img = new Uint8Array(
    await readFile(
      new URL('../../src/testing/fixtures/image-source-crop/own-quadrants.png', import.meta.url),
    ),
  );
  await run(
    core.CREATE_CHART_COMMAND,
    await at(0, { ...options, width: 6000, height: 2400, preview: { width: 300, height: 120 } }),
  );
  await run(core.INSERT_IMAGE_COMMAND, await at(0, { imageBytes: img, width: 3000, height: 1500 }));
  const before = await save();
  const formula = {
    script: 'x',
    width: 3000,
    height: 1500,
    baseLine: 85,
    baseUnit: 1000,
    version: 'Equation Version 60',
    font: 'HYhwpEQ',
    colorRgb: 0,
    lineMode: false,
  };
  const previous = await at(1, { ...formula, width: 3001 });
  const tooWide = await editor.dispatchCommand(core.INSERT_EQUATION_COMMAND, previous);
  assert.equal(tooWide.status, 'rejected-unapplied');
  assert.equal(state().selection.startUnit, 1);
  assert.ok(state().stateVersion > previous.selectionVersion);
  assert.deepEqual(await save(), before);
  const stale = await editor.dispatchCommand(core.INSERT_EQUATION_COMMAND, {
    ...previous,
    options: formula,
  });
  assert.equal(stale.status, 'rejected-unapplied');
  assert.deepEqual(await save(), before);
  await run(core.INSERT_EQUATION_COMMAND, {
    target: state().selection,
    selectionVersion: state().stateVersion,
    options: formula,
  });
  const saved = await save();
  await editor.undo();
  assert.deepEqual(await save(), before);
  await editor.redo();
  assert.deepEqual(await save(), saved);
  await load(saved);
  const verify = () => {
    const c = state().content;
    const [pic] = c.pictures;
    const [eq] = c.paragraphs[1].cellPrintEquations;
    const [chart] = c.hwp5ChartTargets;
    assert.equal(chart.error_name, undefined);
    assert.deepEqual(
      [pic.anchorUnit, eq.unit, chart.anchorUnit, chart.owner.current_unit],
      [0, 1, 2, 16],
    );
    assert.deepEqual([eq.node - pic.recordNode, chart.controlNode - eq.node], [2, 1]);
    assert.equal(core.listChartObjectDeletionTargets(state()).length, 1);
  };
  verify();
  const data = core.createHwp5ChartDataEditor(editor);
  const update = await data.apply(await data.capture(data.targets()[0]), [
    { value: { series: 0, category: 1, expected: '20', value: '45' } },
  ]);
  assert.equal(update.status, 'committed-with-snapshot', update.error);
  const edited = await save();
  await load(edited);
  verify();
  assert.equal((await data.capture(data.targets()[0])).literals.series[0].values[1], '45');
  for (const which of ['picture', 'chart', 'equation']) {
    const { content, token } = state();
    const result =
      which === 'picture'
        ? await editor.applyHwp5PictureDeletion(
            await editor.captureHwp5PictureDeletion(
              { kind: 'picture', section: 0, pictureNode: content.pictures[0].recordNode },
              token,
              () => true,
            ),
          )
        : which === 'chart'
          ? await core.deleteChartObject(
              editor,
              core.listChartObjectDeletionTargets(state())[0],
              token,
            )
          : await editor.applyHwp5EquationDeletion(
              await editor.captureHwp5EquationDeletion(
                {
                  kind: 'equation',
                  section: 0,
                  equationNode: content.paragraphs[1].equations[0].node,
                },
                token,
                () => true,
              ),
            );
    assert.equal(result.status, 'committed-with-snapshot', result.error);
    const c = state().content;
    assert.equal(c.pictures?.length ?? 0, Number(which !== 'picture'));
    assert.equal(c.hwp5ChartTargets?.length ?? 0, Number(which !== 'chart'));
    assert.equal(c.paragraphs[1].equations.length, Number(which !== 'equation'));
    await editor.undo();
    assert.deepEqual(await save(), edited);
    verify();
  }
});
