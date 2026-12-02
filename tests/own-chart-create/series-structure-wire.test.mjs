import assert from 'node:assert/strict';
import test from 'node:test';
import { createHwp5ChartSeriesStructureApi } from '../../js/hwp5-chart-series-structure.mjs';
import { createHwp5ChartSeriesCommands } from '../../web/preview/hwp5-chart-series-command.mjs';
import { createHwp5ChartSeriesStructureEditor } from '../../packages/core/src/commands/hwp5-chart-series-structure.ts';
import { context, model } from '../hwpx/chart-family-model.mjs';
import {
  checkedHwp5ChartSeriesChange,
  checkedHwp5ChartSeriesDiscovery,
} from '../../js/hwp5-chart-series-wire.mjs';

const row = (seriesNode, index, canRemove) => ({
  seriesNode,
  index,
  order: index,
  name: '계열 ' + index,
  canRemove,
});
const discovery = () => ({
  schemaVersion: 1,
  categories: ['하나', '둘'],
  plots: [
    { plotNode: 2, kind: 'barChart', canAdd: true, series: [row(3, 0, true), row(4, 1, true)] },
    { plotNode: 6, kind: 'lineChart', canAdd: true, series: [row(7, 2, false)] },
  ],
});

test('HWP5 combination offers retain exact physical addresses and copy all fields', () => {
  const input = discovery();
  const result = checkedHwp5ChartSeriesDiscovery(input);
  assert.deepEqual(result, input);
  assert(Object.isFrozen(result.plots[0].series[0]));
  input.plots[0].series[0].seriesNode = 99;
  assert.equal(result.plots[0].series[0].seriesNode, 3);
});

test('HWP5 combination offers reject ambiguous, reordered and last-series addresses', () => {
  const mutations = [
    (item) => (item.plots[1].series[0].seriesNode = 3),
    (item) => (item.plots[0].series[1].order = 4),
    (item) => (item.plots[1].series[0].canRemove = true),
    (item) => item.plots.reverse(),
  ];
  for (const mutate of mutations) {
    const input = discovery();
    mutate(input);
    assert.throws(() => checkedHwp5ChartSeriesDiscovery(input), /InvalidHwp5ChartSeriesWire/u);
  }
});

test('HWP5 append preserves decimal strings and removal requires all physical fields', () => {
  const append = { kind: 'append', name: '막대😀', values: ['-7.25', '1.50'] };
  assert.deepEqual(checkedHwp5ChartSeriesChange(append), append);
  const remove = { kind: 'remove', seriesNode: 3, index: 0, order: 0 };
  assert.deepEqual(checkedHwp5ChartSeriesChange(remove), remove);
  assert.throws(() => checkedHwp5ChartSeriesChange({ ...append, values: [1, '2'] }));
  assert.throws(() => checkedHwp5ChartSeriesChange({ ...remove, seriesNode: -0 }));
  assert.throws(() => checkedHwp5ChartSeriesChange({ ...remove, values: ['1'] }));
});

const column = 'spec24_clustered_column_literals_v1';
const horizontal = 'spec24_clustered_horizontal_bar_literals_v1';
const line = 'spec24_standard_line_literals_v1';
const area = 'spec24_standard_area_literals_v1';
const singleton = (profile, kind, categories = ['하나', '둘']) => ({
  schemaVersion: 1,
  categories,
  plots: [{ plotNode: 2, kind, profile, canAdd: true, series: [row(3, 0, true), row(4, 1, true)] }],
});

test('singleton categorical plots require exact supported profile and category floors', () => {
  for (const [profile, kind, categories] of [
    [column, 'barChart', ['하나']],
    [horizontal, 'barChart', ['하나']],
    [line, 'lineChart'],
    [area, 'areaChart'],
  ]) {
    const fixture = singleton(profile, kind, categories);
    assert.deepEqual(checkedHwp5ChartSeriesDiscovery(fixture), fixture);
    assert(Object.isFrozen(checkedHwp5ChartSeriesDiscovery(fixture).plots[0]));
  }
  for (const fixture of [
    singleton(line, 'lineChart', ['하나']),
    singleton(area, 'areaChart', ['하나']),
    singleton(column, 'areaChart'),
    singleton(line, 'linechart'),
    singleton('unknown', 'barChart'),
  ])
    assert.throws(() => checkedHwp5ChartSeriesDiscovery(fixture), /InvalidHwp5ChartSeriesWire/);
  const combo = discovery();
  combo.plots[0].profile = column;
  assert.throws(() => checkedHwp5ChartSeriesDiscovery(combo));
});

function setup(profile, kind) {
  const data = model(kind);
  data.plot_settings[0].direction =
    kind === 'barChart' ? { node: 4, value: profile === horizontal ? 'bar' : 'col' } : null;
  data.plot_settings[0].grouping = {
    node: 5,
    value: kind === 'barChart' ? 'clustered' : 'standard',
  };
  const span = 192;
  const packet = {
    schemaVersion: 1,
    scope: 'hwp5-chart-series-structure-preview',
    executionAuthority: false,
    profile,
    xml_sha256: Array(32).fill(7),
    pixel_width: span,
    pixel_height: span,
    data,
  };
  const wire = singleton(profile, kind, ['A', 'B', 'C']);
  const encoded = new TextEncoder();
  const parse = (bytes) => JSON.parse(new TextDecoder().decode(bytes));
  const bytes = new Map();
  const calls = [];
  let outputValue,
    next = 1,
    canvases = 0,
    revision = 5;
  const expected = { schemaVersion: 1, leaseKey: '8' };
  const wasm = {
    hwp5_edit_history_revision: () => revision,
    hwp5_edit_chart_series_structure_version: () => 1,
    hwp5_edit_chart_series_structure_discover(section, node) {
      assert.deepEqual([section, node], [0, 9]);
      outputValue = wire;
      return 1;
    },
    hwp5_edit_chart_series_structure_capture(section, node, plot) {
      assert.deepEqual([section, node, plot], [0, 9, 2]);
      outputValue = { ...expected, pixelWidth: span, pixelHeight: span };
      return 1;
    },
    hwp5_edit_chart_series_structure_release(ptr, _len) {
      assert.deepEqual(parse(bytes.get(ptr)), expected);
      calls.push(['release']);
      return 1;
    },
    hwp5_edit_chart_series_structure_preview(ptr, _len) {
      calls.push(['preview', parse(bytes.get(ptr))]);
      outputValue = packet;
      return 1;
    },
    hwp5_edit_chart_series_structure_commit(ptr, _len, png, size) {
      assert.equal(size, bytes.get(png).length);
      calls.push(['commit', parse(bytes.get(ptr))]);
      revision++;
      return 1;
    },
  };
  const editor = createHwp5ChartSeriesStructureApi({
    wasm,
    memory: {
      withBytes(buffer, action) {
        const id = next++;
        bytes.set(id, buffer);
        try {
          return action(id, buffer.length);
        } finally {
          bytes.delete(id);
        }
      },
    },
    check() {},
    u32: (value) => value,
    output(action) {
      assert.equal(action(), 1);
      return { bytes: encoded.encode(JSON.stringify(outputValue)) };
    },
    canvasProvider: {
      createCanvas() {
        canvases++;
        const png = new Uint8Array(33);
        png.set([137, 80, 78, 71, 13, 10, 26, 10]);
        png.set(encoded.encode('IHDR'), 12);
        const header = new DataView(png.buffer);
        header.setUint32(8, 13);
        header.setUint32(16, span);
        header.setUint32(20, span);
        return {
          getContext: () => context().ctx,
          convertToBlob: async () => new Blob([png], { type: 'image/png' }),
        };
      },
    },
  });
  const worker = createHwp5ChartSeriesCommands(
    () => editor,
    () => true,
  );
  const before = worker.handle({ kind: 'hwp5-chart-series-discover', section: 0, controlNode: 9 });
  const capture = worker.handle({
    kind: 'hwp5-chart-series-capture',
    key: before.key,
    plotNode: 2,
  });
  return { worker, capture, packet, calls, canvases: () => canvases };
}

for (const [profile, kind, change] of [
  [column, 'barChart', { kind: 'append', name: '다음', values: ['1', '2', '3'] }],
  [horizontal, 'barChart', { kind: 'remove', seriesNode: 3, index: 0, order: 0 }],
  [line, 'lineChart', { kind: 'append', name: '다음', values: ['1', '2', '3'] }],
  [area, 'areaChart', { kind: 'remove', seriesNode: 3, index: 0, order: 0 }],
]) {
  test(`Worker singleton ${profile} binds retained preview profile into ${change.kind}`, async () => {
    const f = setup(profile, kind);
    const message = { kind: 'hwp5-chart-series-apply', key: f.capture.key, change };
    const result = await f.worker.apply(message);
    assert.equal(result.application, 'applied');
    const preview = { schemaVersion: 1, leaseKey: '8', change };
    assert.deepEqual(f.calls, [
      ['preview', preview],
      ['commit', { ...preview, candidateXmlSha256: Array(32).fill(7) }],
    ]);
    assert.equal(f.canvases(), 1);
    assert.throws(() => f.worker.apply(message), /StaleChartSeriesCapture/);
  });
}

test('same-family direction/profile substitution is refused before raster and commit', async () => {
  for (const mutate of [
    (packet) => {
      packet.profile = column;
    },
    (packet) => {
      packet.data.plot_settings[0].direction.value = 'col';
    },
  ]) {
    const f = setup(horizontal, 'barChart');
    mutate(f.packet);
    await assert.rejects(
      f.worker.apply({
        kind: 'hwp5-chart-series-apply',
        key: f.capture.key,
        change: { kind: 'remove', seriesNode: 3, index: 0, order: 0 },
      }),
      /InvalidChartCreatePreview|UnsupportedChartCreatePreviewKind/,
    );
    assert.equal(f.canvases(), 0);
    assert.deepEqual(
      f.calls.map(([kind]) => kind),
      ['preview', 'release'],
    );
  }
});

test('Core compares the singleton offer with the current literal-capture profile', async () => {
  const state = {
    status: 'ready',
    token: {},
    nativeHistoryStats: { protocolVersion: 2 },
    content: { format: 'hwp5', hwp5ChartSeriesStructureAvailable: true },
  };
  const editor = createHwp5ChartSeriesStructureEditor({
    getEditorState: () => state,
    readResource: async () => ({
      kind: 'hwp5-chart-series-discover',
      key: '1',
      discovery: singleton(horizontal, 'barChart'),
    }),
  });
  const owned = { state, target: { section: 0, controlNode: 9 }, profile: horizontal };
  assert.equal((await editor.discover(owned)).plots[0].profile, horizontal);
  await assert.rejects(
    editor.discover({ ...owned, profile: column }),
    /InvalidHwp5ChartSeriesReply/,
  );
});
