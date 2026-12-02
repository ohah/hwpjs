import assert from 'node:assert/strict';
import test from 'node:test';
import { createHwp5ChartSeriesStructureApi } from '../../js/hwp5-chart-series-structure.mjs';
import { createHwp5ChartSeriesCommands } from '../../web/preview/hwp5-chart-series-command.mjs';
import { createHwp5ChartSeriesStructureEditor } from '../../packages/core/src/commands/hwp5-chart-series-structure.ts';
import { chartFamilyFieldNames } from '../../js/chart-family-display-settings.mjs';
import { camera, context, model, proposed } from '../hwpx/chart-family-model.mjs';
import {
  checkedHwp5ChartSeriesChange,
  checkedHwp5ChartSeriesDiscovery,
} from '../../js/hwp5-chart-series-wire.mjs';

import {
  HWP5_CHART_LITERAL_STACKED_COLUMN_PROFILE as stackedColumn,
  HWP5_CHART_LITERAL_STACKED_BAR_PROFILE as stackedBar,
  HWP5_CHART_LITERAL_PERCENT_STACKED_COLUMN_PROFILE as percentColumn,
  HWP5_CHART_LITERAL_PERCENT_STACKED_BAR_PROFILE as percentBar,
  HWP5_CHART_LITERAL_COLUMN_3D_PROFILE as column3d,
  HWP5_CHART_LITERAL_BAR_3D_PROFILE as bar3d,
  HWP5_CHART_LITERAL_LINE_3D_PROFILE as line3d,
  HWP5_CHART_LITERAL_AREA_3D_PROFILE as area3d,
  HWP5_CHART_LITERAL_RADAR_STANDARD_PROFILE as radarStandard,
  HWP5_CHART_LITERAL_RADAR_MARKER_PROFILE as radarMarker,
  HWP5_CHART_LITERAL_RADAR_FILLED_PROFILE as radarFilled,
  HWP5_CHART_LITERAL_SURFACE_PROFILE as surfaceFilled,
  HWP5_CHART_LITERAL_SURFACE_WIREFRAME_PROFILE as surfaceWire,
  HWP5_CHART_LITERAL_SURFACE_3D_PROFILE as surfaceFilled3d,
  HWP5_CHART_LITERAL_SURFACE_3D_WIREFRAME_PROFILE as surfaceWire3d,
} from '../../js/hwp5-chart-literal-profiles.mjs';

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

function setup(
  profile,
  kind,
  {
    direction = profile === horizontal ? 'bar' : 'col',
    grouping,
    radarStyle,
    wireframe,
    seriesCount = 2,
  } = {},
) {
  const data = model(
    kind,
    Array.from({ length: seriesCount }, (_, i) => [2 + i, 3, 4]),
  );
  const surface = kind === 'surfaceChart' || kind === 'surface3DChart';
  const bar = kind === 'barChart' || kind === 'bar3DChart';
  data.plot_settings[0].direction = bar ? { node: 4, value: direction } : null;
  data.plot_settings[0].grouping = { node: 5, value: grouping ?? (bar ? 'clustered' : 'standard') };
  if (['bar3DChart', 'line3DChart', 'area3DChart'].includes(kind)) {
    camera(data);
    data.view_3d.rotation_x.value = 15;
    data.view_3d.rotation_y.value = 20;
    data.plot_settings[0].spatial = {
      gap_depth: { node: 6, value: 150 },
      shape: bar ? { node: 7, value: 'box' } : null,
    };
  }
  if (surface || kind === 'radarChart') {
    for (const key of chartFamilyFieldNames) data.plot_settings[0][key] = null;
    proposed(data);
    const settings = data.plot_settings[0];
    settings.grouping = null;
    if (surface) settings.wireframe.value = wireframe;
    else settings.radar_style.value = radarStyle;
    if (kind === 'surface3DChart') {
      camera(data);
      data.view_3d.rotation_x.value = 15;
      data.view_3d.rotation_y.value = 20;
    }
  }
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
  wire.plots[0].series = Array.from({ length: seriesCount }, (_, index) =>
    row(3 + index, index, seriesCount > (surface ? 2 : 1)),
  );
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

const extraProfiles = [
  [stackedColumn, 'barChart', { direction: 'col', grouping: 'stacked' }],
  [stackedBar, 'barChart', { direction: 'bar', grouping: 'stacked' }],
  [percentColumn, 'barChart', { direction: 'col', grouping: 'percentStacked' }],
  [percentBar, 'barChart', { direction: 'bar', grouping: 'percentStacked' }],
  [column3d, 'bar3DChart', { direction: 'col' }],
  [bar3d, 'bar3DChart', { direction: 'bar' }],
  [line3d, 'line3DChart', {}],
  [area3d, 'area3DChart', {}],
];
for (const [profile, kind, appearance] of extraProfiles) {
  test(`extended series offer ${profile} accepts authored preview and sends exact hash`, async () => {
    for (const change of [
      { kind: 'append', name: '추가', values: ['1', '2', '3'] },
      { kind: 'remove', seriesNode: 3, index: 0, order: 0 },
    ]) {
      const f = setup(profile, kind, appearance);
      assert.equal(
        (
          await f.worker.apply({
            kind: 'hwp5-chart-series-apply',
            key: f.capture.key,
            change,
          })
        ).application,
        'applied',
      );
      assert.equal(f.canvases(), 1);
      assert.deepEqual(f.calls[1], [
        'commit',
        {
          schemaVersion: 1,
          leaseKey: '8',
          change,
          candidateXmlSha256: Array(32).fill(7),
        },
      ]);
    }
  });
}

test('extended series refuses profile, grouping, direction, depth and camera substitutions', async () => {
  for (const [profile, kind, appearance, mutate] of [
    [
      stackedColumn,
      'barChart',
      { grouping: 'stacked' },
      (packet) => {
        packet.data.plot_settings[0].grouping.value = 'percentStacked';
      },
    ],
    [
      percentBar,
      'barChart',
      { direction: 'bar', grouping: 'percentStacked' },
      (packet) => {
        packet.data.plot_settings[0].direction.value = 'col';
      },
    ],
    [
      bar3d,
      'bar3DChart',
      { direction: 'bar' },
      (packet) => {
        packet.profile = column3d;
      },
    ],
    [
      column3d,
      'bar3DChart',
      {},
      (packet) => {
        packet.data.plot_settings[0].spatial.gap_depth.value = 149;
      },
    ],
    [
      line3d,
      'line3DChart',
      {},
      (packet) => {
        packet.data.view_3d.rotation_x.value = 14;
      },
    ],
    [
      area3d,
      'area3DChart',
      {},
      (packet) => {
        packet.data.view_3d.right_angle_axes.value = false;
      },
    ],
  ]) {
    const f = setup(profile, kind, appearance);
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

test('extended discovery keeps exact 3D kind, valid category floors and combo unchanged', () => {
  assert.deepEqual(
    checkedHwp5ChartSeriesDiscovery(singleton(bar3d, 'bar3DChart', ['A'])),
    singleton(bar3d, 'bar3DChart', ['A']),
  );
  for (const source of [
    singleton(line3d, 'line3DChart', ['A']),
    singleton(area3d, 'area3DChart', ['A']),
    singleton(column3d, 'barChart'),
    singleton(area3d, 'area3dChart'),
  ])
    assert.throws(() => checkedHwp5ChartSeriesDiscovery(source), /InvalidHwp5ChartSeriesWire/);
  assert.deepEqual(checkedHwp5ChartSeriesDiscovery(discovery()), discovery());
});

const radarSurfaceProfiles = [
  [radarStandard, 'radarChart', { radarStyle: 'standard' }],
  [radarMarker, 'radarChart', { radarStyle: 'marker' }],
  [radarFilled, 'radarChart', { radarStyle: 'filled' }],
  [surfaceFilled, 'surfaceChart', { wireframe: false }],
  [surfaceWire, 'surfaceChart', { wireframe: true }],
  [surfaceFilled3d, 'surface3DChart', { wireframe: false }],
  [surfaceWire3d, 'surface3DChart', { wireframe: true }],
];

for (const [profile, kind, appearance] of radarSurfaceProfiles) {
  test(`radar/surface series ${profile} renders a witnessed preview for append and remove`, async () => {
    for (const change of [
      { kind: 'append', name: '추가', values: ['1', '2', '3'] },
      { kind: 'remove', seriesNode: 3, index: 0, order: 0 },
    ]) {
      const f = setup(profile, kind, { ...appearance, seriesCount: 3 });
      assert.equal(
        (
          await f.worker.apply({
            kind: 'hwp5-chart-series-apply',
            key: f.capture.key,
            change,
          })
        ).application,
        'applied',
      );
      assert.equal(f.canvases(), 1);
      assert.deepEqual(f.calls[1], [
        'commit',
        {
          schemaVersion: 1,
          leaseKey: '8',
          change,
          candidateXmlSha256: Array(32).fill(7),
        },
      ]);
    }
  });
}

test('discovery requires three radar categories and protects minimum radar/surface series', async () => {
  assert.throws(
    () => checkedHwp5ChartSeriesDiscovery(singleton(radarFilled, 'radarChart', ['A', 'B'])),
    /InvalidHwp5ChartSeriesWire/,
  );
  const radar = singleton(radarFilled, 'radarChart', ['A', 'B', 'C']);
  radar.plots[0].series = [row(3, 0, false)];
  assert.deepEqual(checkedHwp5ChartSeriesDiscovery(radar), radar);
  const surface = singleton(surfaceFilled, 'surfaceChart', ['A', 'B']);
  surface.plots[0].series = [row(3, 0, false)];
  assert.throws(() => checkedHwp5ChartSeriesDiscovery(surface), /InvalidHwp5ChartSeriesWire/);
  surface.plots[0].series.push(row(4, 1, true));
  assert.throws(() => checkedHwp5ChartSeriesDiscovery(surface), /InvalidHwp5ChartSeriesWire/);
  surface.plots[0].series[1].canRemove = false;
  assert.deepEqual(checkedHwp5ChartSeriesDiscovery(surface), surface);
  const f = setup(surfaceFilled, 'surfaceChart', { wireframe: false });
  await assert.rejects(
    f.worker.apply({
      kind: 'hwp5-chart-series-apply',
      key: f.capture.key,
      change: { kind: 'remove', seriesNode: 3, index: 0, order: 0 },
    }),
    /InvalidHwp5ChartSeriesChange/,
  );
  assert.equal(f.canvases(), 0);
  assert.ok(!f.calls.some(([kind]) => kind === 'preview' || kind === 'commit'));
});

test('radar/surface refuses injected style, wireframe, profile and camera before raster', async () => {
  for (const [profile, kind, appearance, mutate] of [
    [
      radarFilled,
      'radarChart',
      { radarStyle: 'filled' },
      (packet) => {
        packet.data.plot_settings[0].radar_style.value = 'marker';
      },
    ],
    [
      surfaceWire,
      'surfaceChart',
      { wireframe: true },
      (packet) => {
        packet.data.plot_settings[0].wireframe.value = false;
      },
    ],
    [
      surfaceFilled3d,
      'surface3DChart',
      { wireframe: false },
      (packet) => {
        packet.profile = surfaceWire3d;
      },
    ],
    [
      surfaceWire3d,
      'surface3DChart',
      { wireframe: true },
      (packet) => {
        packet.data.view_3d.rotation_y.value = 19;
      },
    ],
  ]) {
    const f = setup(profile, kind, { ...appearance, seriesCount: 3 });
    mutate(f.packet);
    await assert.rejects(
      f.worker.apply({
        kind: 'hwp5-chart-series-apply',
        key: f.capture.key,
        change: { kind: 'remove', seriesNode: 3, index: 0, order: 0 },
      }),
      /InvalidChartCreatePreview|UnsupportedChartCreatePreviewKind/,
    );
    assert.deepEqual(
      f.calls.map(([kind]) => kind),
      ['preview', 'release'],
    );
    assert.equal(f.canvases(), 0);
  }
});
