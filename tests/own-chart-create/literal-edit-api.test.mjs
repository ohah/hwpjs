import { chartBarLayout } from '../../web/preview/chart-bar-layout.mjs';
import test from 'node:test';
import { HWP5_CHART_LITERAL_COMBO_PROFILE } from '../../js/hwp5-chart-literal-profiles.mjs';
import assert from 'node:assert/strict';
import {
  createHwp5ChartLiteralEditApi,
  checkedHwp5LiteralEdits,
  captureHwp5LiteralEdits,
} from '../../js/hwp5-chart-literal-edit.mjs';
import { createHwp5ChartDataCommands } from '../../web/preview/hwp5-chart-data-command.mjs';
import {
  HWP5_CHART_LITERAL_BAR_PROFILE as BAR,
  HWP5_CHART_LITERAL_LINE_PROFILE as LINE,
  HWP5_CHART_LITERAL_HORIZONTAL_BAR_PROFILE as HORIZONTAL,
  HWP5_CHART_LITERAL_PIE_PROFILE as PIE,
  HWP5_CHART_LITERAL_DOUGHNUT_PROFILE as DOUGHNUT,
  HWP5_CHART_LITERAL_AREA_PROFILE as AREA,
  HWP5_CHART_LITERAL_SCATTER_PROFILE as SCATTER,
  HWP5_CHART_LITERAL_BUBBLE_PROFILE as BUBBLE,
  hwp5ChartLiteralKind,
  isHwp5CircularLiteralProfile,
} from '../../js/hwp5-chart-literal-profiles.mjs';
import { chartFamilyFieldNames } from '../../js/chart-family-display-settings.mjs';
import { model, context, camera } from '../hwpx/chart-family-model.mjs';
const edits = [{ value: { series: 0, category: 0, expected: '10', value: '73' } }];
function fixture({
  changed = true,
  staleAt = '',
  code = 1,
  cleanup = false,
  profile = BAR,
  version = 1,
  previewProfile = profile,
  kind = [BAR, LINE, HORIZONTAL, PIE, DOUGHNUT, AREA, SCATTER, BUBBLE].includes(profile)
    ? hwp5ChartLiteralKind(profile)
    : 'barChart',
  mutateData = () => {},
  seriesCount = 1,
  scatterStyle = 'marker',
  chartTitle,
  rightValueAxisBounds,
  previewTitle,
} = {}) {
  let epoch = 1,
    next,
    ptr = 0,
    commits = 0,
    painted = 0,
    encoded = 0,
    finalBody,
    finalImage;
  const buffers = new Map(),
    requests = [];
  const witness = () => ({
    profile,
    ticket: {
      document: { lo: 1, hi: 2 },
      generation: { lo: 3, hi: 4 },
      owner: { lo: 5, hi: 6 },
      epoch: { lo: epoch, hi: 8 },
    },
    viewEpoch: { lo: epoch, hi: 10 },
    historyRevision: 0,
    owners: [
      {
        section: 0,
        physical_id: 1,
        resource_sha256: Array(32).fill(5),
        owner: { control_node: 9 },
      },
    ],
    source_xml_sha256: Array(32).fill(2),
    pixel_width: 128,
    pixel_height: 96,
  });
  const scatterLiterals = {
    categories: [],
    series: [
      { name: 'A', x_values: ['10', '20'], values: ['2', '3'] },
      { name: 'B', x_values: ['10'], values: ['4'] },
    ],
  };
  const scatter = kind === 'scatterChart';
  const bubble = kind === 'bubbleChart';
  if (bubble) {
    scatterLiterals.series[0].bubble_sizes = ['5', '10'];
    scatterLiterals.series[1].bubble_sizes = ['0'];
    for (const row of scatterLiterals.series) row.stock_role = null;
  }
  const lease = () => ({
    schemaVersion: 1,
    scope: 'hwp5-chart-literal-edit-lease',
    executionAuthority: false,
    witness: witness(),
    ...(chartTitle === undefined ? {} : { chartTitle }),
    ...(rightValueAxisBounds === undefined ? {} : { rightValueAxisBounds }),
    literals:
      scatter || bubble
        ? scatterLiterals
        : {
            categories: ['a', 'b', 'c'],
            series: Array.from({ length: seriesCount }, () => ({
              name: 's',
              values: ['10', '20', '30'],
            })),
          },
    limits: {},
  });
  const data = model(
    scatter ? 'bubbleChart' : kind,
    scatter || bubble
      ? [[2, 3], [4]]
      : Array.from({ length: seriesCount }, (_, index) =>
          index === 0 ? [73, 20, 30] : profile === DOUGHNUT ? [10, 20, 30] : [10, -5, 30],
        ),
    isHwp5CircularLiteralProfile(profile) ? ['a', 'b', 'c'] : null,
  );
  delete data.pair;
  delete data.host;
  if (kind === 'barChart')
    data.plot_settings[0].direction = { node: 4, value: profile === HORIZONTAL ? 'bar' : 'col' };
  data.plot_settings[0].grouping = {
    node: 5,
    value: kind === 'barChart' ? 'clustered' : 'standard',
  };
  if (isHwp5CircularLiteralProfile(profile)) {
    data.axes = [];
    data.axis_links = [];
    Object.assign(data.plot_settings[0], {
      grouping: null,
      axis_references: [],
      vary_colors: { node: 31, value: true },
      first_slice_angle: { node: 32, value: 0 },
    });
  }
  if (bubble || kind === 'doughnutChart') {
    const settings = data.plot_settings[0];
    for (const key of chartFamilyFieldNames) settings[key] = null;
    settings.family_unparsed_children = false;
    if (bubble) {
      settings.grouping = null;
      settings.bubble_3d = { node: 820, value: false };
      settings.bubble_scale = { node: 821, value: 100 };
      settings.show_negative_bubbles = { node: 822, value: false };
      settings.size_represents = { node: 823, value: 'area' };
    } else {
      settings.hole_size = { node: 820, value: 50 };
    }
  }
  if (scatter) {
    data.plots[0].kind = 'scatterChart';
    data.plot_settings[0].grouping = null;
    data.plot_settings[0].scatter_style = { node: 4, value: scatterStyle };
    const bindings = data.bindings.filter(({ role }) => role !== 'bubble_size');
    data.points = bindings.map(({ point }) => data.points[point]);
    data.bindings = bindings.map((binding, point) => ({ ...binding, point }));
  }
  if (previewTitle !== undefined) {
    data.rich_text = [
      {
        owner_role: 'chart_title',
        plain_text_complete: true,
        owner_node: 9000,
        text_node: 9001,
        rich_node: 9002,
        paragraph_node: 9003,
        run_node: 9004,
        value_node: 9005,
        text: previewTitle,
      },
    ];
  }
  mutateData(data);
  const memory = {
    withBytes(bytes, fn) {
      const id = ++ptr;
      buffers.set(id, bytes.slice());
      const out = fn(id, bytes.length);
      if (cleanup && commits) throw Error('outer-free');
      buffers.delete(id);
      return out;
    },
    error: () => Error('NativeRefusal'),
  };
  const decode = (id) => JSON.parse(new TextDecoder().decode(buffers.get(id)));
  const wasm = {
    hwp5_edit_chart_literal_edit_profile_version() {
      return version;
    },
    hwp5_edit_chart_literal_edit_lease(section, control) {
      assert.equal(section, 0);
      assert.equal(control, 9);
      next = lease();
      return 1;
    },
    hwp5_edit_chart_literal_edit_preview(id, _len) {
      const r = decode(id);
      requests.push(r);
      next = {
        schemaVersion: 1,
        scope: 'hwp5-chart-literal-edit-preview',
        executionAuthority: false,
        changed,
        ...(previewProfile === null ? {} : { profile: previewProfile }),
        xml_sha256: Array(32).fill(7),
        pixel_width: 128,
        pixel_height: 96,
        data,
      };
      return 1;
    },
    hwp5_edit_chart_literal_edit_commit(id, len, image, size) {
      finalBody = decode(id);
      finalImage = size ? buffers.get(image) : null;
      commits++;
      epoch++;
      return code;
    },
  };
  const api = createHwp5ChartLiteralEditApi({
    wasm,
    memory,
    check() {},
    u32: (n) => n,
    output(action) {
      assert.equal(action(), 1);
      return { bytes: new TextEncoder().encode(JSON.stringify(next)) };
    },
  });
  const png = new Uint8Array(33);
  png.set([137, 80, 78, 71, 13, 10, 26, 10]);
  png.set(new TextEncoder().encode('IHDR'), 12);
  const dv = new DataView(png.buffer);
  dv.setUint32(8, 13);
  dv.setUint32(16, 128);
  dv.setUint32(20, 96);
  const canvases = [],
    drawing = context();
  class Canvas {
    constructor() {
      this.width = 0;
      this.height = 0;
      canvases.push(this);
    }
    getContext() {
      painted++;
      return drawing.ctx;
    }
    async convertToBlob() {
      encoded++;
      if (staleAt === 'blob') epoch++;
      return {
        type: 'image/png',
        size: 33,
        arrayBuffer: async () => {
          if (staleAt === 'array') epoch++;
          return png.buffer.slice(0);
        },
      };
    }
  }
  return {
    api,
    wasm,
    Canvas,
    canvases,
    drawing,
    requests,
    stats: () => ({ commits, painted, encoded, finalBody, finalImage }),
    stale() {
      epoch++;
    },
  };
}
const withCanvas = async (f, fn) => {
  const before = globalThis.OffscreenCanvas;
  globalThis.OffscreenCanvas = f.Canvas;
  try {
    await fn();
  } finally {
    globalThis.OffscreenCanvas = before;
  }
};
test('optional four exact signatures and version are independently required', () => {
  const f = fixture();
  assert.equal(f.api.supportsHwp5ChartLiteralEditAbi(), true);
  const cell = fixture({ version: 23, chartTitle: null });
  assert.equal(cell.api.supportsHwp5CellChartTitleAbi(), false);
  cell.wasm.hwp5_edit_cell_chart_title_version = () => 1;
  assert.equal(cell.api.supportsHwp5CellChartTitleAbi(), false);
  cell.wasm.hwp5_edit_cell_chart_data_version = () => 1;
  assert.equal(cell.api.supportsHwp5CellChartTitleAbi(), true);
  for (const unsupported of [
    undefined,
    () => 2,
    (_x) => 1,
    () => {
      throw Error('unavailable');
    },
  ]) {
    cell.wasm.hwp5_edit_cell_chart_title_version = unsupported;
    assert.equal(cell.api.supportsHwp5CellChartTitleAbi(), false);
    assert.equal(cell.api.supportsHwp5CellChartDataAbi(), true);
  }
  const size = fixture({ version: 31 });
  assert.equal(size.api.supportsHwp5CellChartSizeAbi(), false);
  size.wasm.hwp5_edit_cell_chart_size_version = () => 1;
  assert.equal(size.api.supportsHwp5CellChartSizeAbi(), false);
  size.wasm.hwp5_edit_cell_chart_data_version = () => 1;
  assert.equal(size.api.supportsHwp5CellChartSizeAbi(), true);
  for (const bad of [
    undefined,
    () => 2,
    (_x) => 1,
    () => {
      throw Error('unavailable');
    },
  ]) {
    size.wasm.hwp5_edit_cell_chart_size_version = bad;
    assert.equal(size.api.supportsHwp5CellChartSizeAbi(), false);
  }
  const structure = fixture({ version: 31 });
  assert.equal(structure.api.supportsHwp5CellChartStructureAbi(), false);
  structure.wasm.hwp5_edit_cell_chart_structure_version = () => 1;
  assert.equal(structure.api.supportsHwp5CellChartStructureAbi(), false);
  structure.wasm.hwp5_edit_cell_chart_data_version = () => 1;
  assert.equal(structure.api.supportsHwp5CellChartStructureAbi(), true);
  for (const bad of [
    undefined,
    () => 2,
    (_x) => 1,
    () => {
      throw Error('unavailable');
    },
  ]) {
    structure.wasm.hwp5_edit_cell_chart_structure_version = bad;
    assert.equal(structure.api.supportsHwp5CellChartStructureAbi(), false);
  }
  const axis = fixture({ version: 24 });
  assert.equal(axis.api.supportsHwp5CellChartRightAxisAbi(), false);
  axis.wasm.hwp5_edit_cell_chart_right_axis_version = () => 1;
  assert.equal(axis.api.supportsHwp5CellChartRightAxisAbi(), false);
  axis.wasm.hwp5_edit_cell_chart_data_version = () => 1;
  assert.equal(axis.api.supportsHwp5CellChartRightAxisAbi(), true);
  for (const bad of [
    undefined,
    () => 2,
    (_x) => 1,
    () => {
      throw Error('unavailable');
    },
  ]) {
    axis.wasm.hwp5_edit_cell_chart_right_axis_version = bad;
    assert.equal(axis.api.supportsHwp5CellChartRightAxisAbi(), false);
    assert.equal(axis.api.supportsHwp5CellChartDataAbi(), true);
  }
  const beforeAxis = fixture({ version: 23 });
  beforeAxis.wasm.hwp5_edit_cell_chart_data_version = () => 1;
  beforeAxis.wasm.hwp5_edit_cell_chart_right_axis_version = () => 1;
  assert.equal(beforeAxis.api.supportsHwp5CellChartRightAxisAbi(), false);
  const lineArea = fixture({ version: 31 });
  assert.equal(lineArea.api.supportsHwp5CellChartLineAreaAbi(), false);
  lineArea.wasm.hwp5_edit_cell_chart_line_area_version = () => 1;
  assert.equal(lineArea.api.supportsHwp5CellChartLineAreaAbi(), false);
  lineArea.wasm.hwp5_edit_cell_chart_data_version = () => 1;
  assert.equal(lineArea.api.supportsHwp5CellChartLineAreaAbi(), true);
  for (const unsupported of [
    undefined,
    () => 2,
    (_x) => 1,
    () => {
      throw Error('unavailable');
    },
  ]) {
    lineArea.wasm.hwp5_edit_cell_chart_line_area_version = unsupported;
    assert.equal(lineArea.api.supportsHwp5CellChartLineAreaAbi(), false);
  }
  const grouped = fixture({ version: 30 });
  assert.equal(grouped.api.supportsHwp5CellChartBarGroupingAbi(), false);
  grouped.wasm.hwp5_edit_cell_chart_bar_grouping_version = () => 1;
  assert.equal(grouped.api.supportsHwp5CellChartBarGroupingAbi(), false);
  grouped.wasm.hwp5_edit_cell_chart_data_version = () => 1;
  assert.equal(grouped.api.supportsHwp5CellChartBarGroupingAbi(), true);
  grouped.wasm.hwp5_edit_cell_chart_line_area_version = () => 1;
  assert.equal(grouped.api.supportsHwp5CellChartLineAreaAbi(), false);
  for (const unsupported of [
    undefined,
    () => 2,
    (_x) => 1,
    () => {
      throw Error('unavailable');
    },
  ]) {
    grouped.wasm.hwp5_edit_cell_chart_bar_grouping_version = unsupported;
    assert.equal(grouped.api.supportsHwp5CellChartBarGroupingAbi(), false);
  }
  const prior = fixture({ version: 29 });
  prior.wasm.hwp5_edit_cell_chart_data_version = () => 1;
  prior.wasm.hwp5_edit_cell_chart_bar_grouping_version = () => 1;
  assert.equal(prior.api.supportsHwp5CellChartBarGroupingAbi(), false);
  const bar = fixture({ version: 26 });
  assert.equal(bar.api.supportsHwp5CellChartDirectionAbi(), false);
  bar.wasm.hwp5_edit_cell_chart_direction_version = () => 1;
  assert.equal(bar.api.supportsHwp5CellChartDirectionAbi(), false);
  bar.wasm.hwp5_edit_cell_chart_data_version = () => 1;
  assert.equal(bar.api.supportsHwp5CellChartDirectionAbi(), true);
  for (const unsupported of [
    undefined,
    () => 2,
    (_x) => 1,
    () => {
      throw Error('unavailable');
    },
  ]) {
    bar.wasm.hwp5_edit_cell_chart_direction_version = unsupported;
    assert.equal(bar.api.supportsHwp5CellChartDirectionAbi(), false);
  }
  cell.wasm.hwp5_edit_cell_chart_direction_version = () => 1;
  assert.equal(cell.api.supportsHwp5CellChartDirectionAbi(), false);
  const old = fixture({ version: 22 });
  old.wasm.hwp5_edit_cell_chart_title_version = () => 1;
  old.wasm.hwp5_edit_cell_chart_data_version = () => 1;
  assert.equal(old.api.supportsHwp5CellChartTitleAbi(), false);
  delete f.wasm.hwp5_edit_chart_literal_edit_commit;
  assert.equal(f.api.supportsHwp5ChartLiteralEditAbi(), false);
  const g = fixture();
  g.wasm.hwp5_edit_chart_literal_edit_preview = () => 1;
  assert.equal(g.api.supportsHwp5ChartLiteralEditAbi(), false);
});
test('private capture rejects JSON clones, expired tickets, extra PNG and duplicate logical edits before mutation', async () => {
  const f = fixture(),
    c = f.api.captureHwp5ChartData(0, 9);
  await assert.rejects(f.api.editHwp5ChartData(structuredClone(c), edits), /Stale/);
  await assert.rejects(f.api.editHwp5ChartData(c, edits, new Uint8Array([1])), /Arguments/);
  assert.throws(() => checkedHwp5LiteralEdits([...edits, ...edits]), /Duplicate/);
  assert.throws(() => checkedHwp5LiteralEdits([{ ...edits[0], rendered: {} }]), /Invalid/);
  f.stale();
  await assert.rejects(f.api.editHwp5ChartData(c, edits), /Stale/);
  assert.equal(f.stats().commits, 0);
});
test('final shared painter is invoked once and only its PNG and new XML hash reach single commit', async () => {
  const f = fixture();
  await withCanvas(f, async () => {
    const c = f.api.captureHwp5ChartData(0, 9),
      r = await f.api.editHwp5ChartData(c, edits);
    assert.equal(r.application, 'applied');
    const v = f.stats();
    assert.equal(v.commits, 1);
    assert.equal(v.painted, 1);
    assert.equal(v.encoded, 1);
    assert.equal(v.finalImage.length, 33);
    assert.deepEqual(v.finalBody.rendered.source_xml_sha256, Array(32).fill(7));
    assert.deepEqual(f.requests[0].witness.ticket.owner, { lo: 5, hi: 6 });
    assert.equal(f.canvases[0].width, 0);
    await assert.rejects(f.api.editHwp5ChartData(c, edits), /Stale/);
  });
});
for (const phase of ['blob', 'array'])
  test('stale ' + phase + ' await prevents commit and releases raster', async () => {
    const f = fixture({ staleAt: phase });
    await withCanvas(f, async () => {
      await assert.rejects(
        f.api.editHwp5ChartData(f.api.captureHwp5ChartData(0, 9), edits),
        /Stale/,
      );
      assert.equal(f.stats().commits, 0);
      assert.equal(f.canvases[0].width, 0);
    });
  });
test('Native identical edits no-op sends null raster and does not require a canvas', async () => {
  const f = fixture({ changed: false, code: 2 });
  const r = await f.api.editHwp5ChartData(f.api.captureHwp5ChartData(0, 9), edits);
  assert.equal(r.nativeCode, 2);
  assert.equal(f.stats().painted, 0);
  assert.equal(f.stats().finalBody.rendered, null);
  assert.equal(f.stats().finalImage, null);
});
test('observed applied result survives outer PNG cleanup failure without retry', async () => {
  const f = fixture({ cleanup: true });
  await withCanvas(f, async () => {
    const r = await f.api.editHwp5ChartData(f.api.captureHwp5ChartData(0, 9), edits);
    assert.equal(r.application, 'applied');
    assert.equal(r.refreshRequired, true);
    assert.match(r.cleanupError, /outer-free/);
    assert.equal(f.stats().commits, 1);
  });
});
test('worker keys are scoped to issuing editor and reject caller PNG payloads', async () => {
  const f = fixture({ changed: false, code: 2 });
  let current = f.api;
  const commands = createHwp5ChartDataCommands(
    () => current,
    () => true,
  );
  const m = { kind: 'hwp5-chart-data-capture', section: 0, controlNode: 9 },
    r = commands.capture(m);
  await assert.rejects(
    commands.apply({
      kind: 'hwp5-chart-data-apply',
      leaseKey: r.leaseKey,
      edits,
      png: new Uint8Array([1]),
    }),
    /Invalid/,
  );
  current = fixture().api;
  await assert.rejects(
    commands.apply({ kind: 'hwp5-chart-data-apply', leaseKey: r.leaseKey, edits }),
    /Stale/,
  );
  assert.equal(f.stats().commits, 0);
  current = f.api;
  await assert.rejects(
    commands.apply({ kind: 'hwp5-chart-data-apply', leaseKey: r.leaseKey, edits }),
    /Stale/,
  );
  const next = commands.capture(m);
  await commands.apply({ kind: 'hwp5-chart-data-apply', leaseKey: next.leaseKey, edits });
  assert.equal(f.stats().commits, 1);
  await assert.rejects(
    commands.apply({ kind: 'hwp5-chart-data-apply', leaseKey: r.leaseKey, edits }),
    /Stale/,
  );
});

test('standard line v2 owns typed profile through lease preview safe painter and one commit', async () => {
  const f = fixture({ profile: LINE, version: 2 });
  await withCanvas(f, async () => {
    const capture = f.api.captureHwp5ChartData(0, 9);
    const result = await f.api.editHwp5ChartData(capture, edits);
    assert.equal(result.application, 'applied');
    assert.equal(f.requests[0].witness.profile, LINE);
    assert.equal(f.stats().finalBody.witness.profile, LINE);
    assert.equal(f.stats().commits, 1);
    assert.equal(f.stats().painted, 1);
    assert.equal(f.stats().encoded, 1);
    assert.equal(f.canvases[0].width, 0);
    await assert.rejects(f.api.editHwp5ChartData(capture, edits), /Stale/);
    assert.equal(f.stats().commits, 1);
  });
});
test('capability v1 bar and v2 bar retain old signatures and missing old bar preview field', async () => {
  for (const version of [1, 2]) {
    const f = fixture({ version, previewProfile: null });
    await withCanvas(f, async () => {
      await f.api.editHwp5ChartData(f.api.captureHwp5ChartData(0, 9), edits);
      assert.equal(f.stats().commits, 1);
    });
  }
  assert.throws(
    () => fixture({ version: 1, profile: LINE }).api.captureHwp5ChartData(0, 9),
    /InvalidChartLiteralLease/,
  );
  assert.throws(
    () => fixture({ version: 2, profile: 'arbitrary' }).api.captureHwp5ChartData(0, 9),
    /UnsupportedChartLiteralEditProfile/,
  );
  assert.equal(fixture({ version: 0xffffffff }).api.supportsHwp5ChartLiteralEditAbi(), false);
});
for (const previewProfile of [BAR, null, 'arbitrary'])
  test(
    'line lease refuses mismatched or absent profile before raster ' + previewProfile,
    async () => {
      const f = fixture({ profile: LINE, version: 2, previewProfile });
      await withCanvas(f, async () => {
        await assert.rejects(
          f.api.editHwp5ChartData(f.api.captureHwp5ChartData(0, 9), edits),
          /InvalidChartLiteralPreview/,
        );
        assert.equal(f.stats().commits, 0);
        assert.equal(f.stats().painted, 0);
      });
    },
  );
for (const mutateData of [
  (d) => {
    d.plots[0].kind = 'barChart';
  },
  (d) => {
    d.plots.push(structuredClone(d.plots[0]));
  },
  (d) => {
    d.plot_settings[0].grouping.value = 'stacked';
  },
  (d) => {
    d.series_settings[0].smooth = { node: 333, value: true };
  },
])
  test(
    'line profile rejects a different plot mixed plots or arbitrary style ' + mutateData.toString(),
    async () => {
      const f = fixture({ profile: LINE, version: 2, mutateData });
      await withCanvas(f, async () => {
        await assert.rejects(f.api.editHwp5ChartData(f.api.captureHwp5ChartData(0, 9), edits));
        assert.equal(f.stats().commits, 0);
        assert.equal(f.stats().painted, 0);
      });
    },
  );
for (const staleAt of ['blob', 'array'])
  test(
    'line late ' + staleAt + ' rejects stale lease and releases surface without commit',
    async () => {
      const f = fixture({ profile: LINE, version: 2, staleAt });
      await withCanvas(f, async () => {
        await assert.rejects(
          f.api.editHwp5ChartData(f.api.captureHwp5ChartData(0, 9), edits),
          /Stale/,
        );
        assert.equal(f.stats().commits, 0);
        assert.equal(f.canvases[0].width, 0);
      });
    },
  );
test('line no-op preserves typed witness and uses no raster', async () => {
  const f = fixture({ profile: LINE, version: 2, changed: false, code: 2 });
  const result = await f.api.editHwp5ChartData(f.api.captureHwp5ChartData(0, 9), edits);
  assert.equal(result.nativeCode, 2);
  assert.equal(f.stats().painted, 0);
  assert.equal(f.stats().finalBody.rendered, null);
  assert.equal(f.stats().finalBody.witness.profile, LINE);
});

test('line stale capture before preview cannot allocate raster or reach commit', async () => {
  const f = fixture({ profile: LINE, version: 2 });
  const capture = f.api.captureHwp5ChartData(0, 9);
  f.stale();
  await assert.rejects(f.api.editHwp5ChartData(capture, edits), /Stale/);
  assert.equal(f.requests.length, 0);
  assert.equal(f.stats().commits, 0);
  assert.equal(f.stats().painted, 0);
});

test('horizontal v3 owns direction profile and one painter commit while v1 and v2 refuse', async () => {
  for (const version of [1, 2])
    assert.throws(
      () => fixture({ profile: HORIZONTAL, version }).api.captureHwp5ChartData(0, 9),
      /InvalidChartLiteralLease/,
    );
  const f = fixture({ profile: HORIZONTAL, version: 3 });
  await withCanvas(f, async () => {
    const capture = f.api.captureHwp5ChartData(0, 9);
    const result = await f.api.editHwp5ChartData(capture, edits);
    assert.equal(result.application, 'applied');
    assert.equal(f.stats().finalBody.witness.profile, HORIZONTAL);
    assert.equal(f.stats().commits, 1);
    assert.equal(f.stats().painted, 1);
    assert.equal(f.stats().encoded, 1);
    assert.equal(f.canvases[0].width, 0);
    await assert.rejects(f.api.editHwp5ChartData(capture, edits), /Stale/);
  });
});
for (const mutateData of [
  (d) => {
    d.plot_settings[0].direction.value = 'col';
  },
  (d) => {
    d.plot_settings[0].direction = null;
  },
  (d) => {
    d.plot_settings[0].grouping.value = 'stacked';
  },
  (d) => {
    d.plots[0].kind = 'bar3DChart';
  },
  (d) => {
    d.plots.push(structuredClone(d.plots[0]));
  },
])
  test(
    'horizontal profile refuses noncanonical direction or plot before canvas ' + mutateData,
    async () => {
      const f = fixture({ profile: HORIZONTAL, version: 3, mutateData });
      await withCanvas(f, async () => {
        await assert.rejects(f.api.editHwp5ChartData(f.api.captureHwp5ChartData(0, 9), edits));
        assert.equal(f.stats().commits, 0);
        assert.equal(f.stats().painted, 0);
      });
    },
  );
for (const previewProfile of [BAR, LINE, null])
  test('horizontal preview refuses profile substitution ' + previewProfile, async () => {
    const f = fixture({ profile: HORIZONTAL, version: 3, previewProfile });
    await withCanvas(f, async () => {
      await assert.rejects(
        f.api.editHwp5ChartData(f.api.captureHwp5ChartData(0, 9), edits),
        /InvalidChartLiteralPreview/,
      );
      assert.equal(f.stats().commits, 0);
      assert.equal(f.stats().painted, 0);
    });
  });
for (const staleAt of ['blob', 'array'])
  test('horizontal stale ' + staleAt + ' cannot commit', async () => {
    const f = fixture({ profile: HORIZONTAL, version: 3, staleAt });
    await withCanvas(f, async () => {
      await assert.rejects(
        f.api.editHwp5ChartData(f.api.captureHwp5ChartData(0, 9), edits),
        /Stale/,
      );
      assert.equal(f.stats().commits, 0);
      assert.equal(f.canvases[0].width, 0);
    });
  });
test('horizontal no-op retains profile without painter; v3 keeps column and line', async () => {
  const f = fixture({ profile: HORIZONTAL, version: 3, changed: false, code: 2 });
  const result = await f.api.editHwp5ChartData(f.api.captureHwp5ChartData(0, 9), edits);
  assert.equal(result.nativeCode, 2);
  assert.equal(f.stats().painted, 0);
  assert.equal(f.stats().finalBody.rendered, null);
  for (const profile of [BAR, LINE]) {
    const old = fixture({ profile, version: 3 });
    await withCanvas(old, async () => {
      await old.api.editHwp5ChartData(old.api.captureHwp5ChartData(0, 9), edits);
      assert.equal(old.stats().commits, 1);
    });
  }
});

test('horizontal bar layout uses independent value width and category height', () => {
  const d = model('barChart', [
    [30, -10, 0],
    [20, -20, 10],
  ]);
  d.plot_settings[0].grouping = { node: 5, value: 'clustered' };
  d.plot_settings[0].direction = { node: 4, value: 'col' };
  const column = chartBarLayout(d, d.plots[0].node);
  d.plot_settings[0].direction.value = 'bar';
  const horizontal = chartBarLayout(d, d.plots[0].node);
  assert.equal(horizontal.state, 'ready');
  assert.equal(horizontal.direction, 'bar');
  assert.equal(horizontal.bars.length, 6);
  for (let i = 0; i < horizontal.bars.length; ++i) {
    const h = horizontal.bars[i].rectangle,
      c = column.bars[i].rectangle;
    assert.ok(Math.abs(h.x - (1 - c.y - c.height)) < 1e-12);
    assert.ok(Math.abs(h.y - (1 - c.x - c.width)) < 1e-12);
    assert.equal(h.width, c.height);
    assert.equal(h.height, c.width);
  }
});

for (const version of [1, 2, 3])
  test('pie literal old capability refuses ' + version, () => {
    assert.throws(
      () => fixture({ profile: PIE, version }).api.captureHwp5ChartData(0, 9),
      /InvalidChartLiteralLease/,
    );
  });
test('pie v4 capture profile is observation and private painter commits once with schema one', async () => {
  const f = fixture({ profile: PIE, version: 4 });
  await withCanvas(f, async () => {
    const capture = f.api.captureHwp5ChartData(0, 9);
    assert.equal(capture.profile, PIE);
    await f.api.editHwp5ChartData(capture, edits);
    assert.equal(f.stats().commits, 1);
    assert.equal(f.stats().encoded, 1);
    assert.equal(f.stats().finalBody.schemaVersion, 1);
    assert.equal(f.stats().finalBody.witness.profile, PIE);
    await assert.rejects(f.api.editHwp5ChartData({ ...capture }, edits), /Stale/);
  });
});
for (const value of ['-1', '-1e-5000', '1e-5000', 'NaN', 'Infinity', '1e-320'])
  test('pie raw rejection retains capture before preview/painter/commit ' + value, async () => {
    const f = fixture({ profile: PIE, version: 4 });
    const capture = f.api.captureHwp5ChartData(0, 9);
    await assert.rejects(
      f.api.editHwp5ChartData(capture, [
        { value: { series: 0, category: 0, expected: '10', value } },
      ]),
    );
    assert.equal(f.requests.length, 0);
    assert.equal(f.stats().commits, 0);
    assert.equal(f.stats().painted, 0);
    assert.equal(f.api.isHwp5ChartDataCurrent(capture), true);
  });
test('pie all-zero full draft rejected before preview', async () => {
  const f = fixture({ profile: PIE, version: 4 });
  await assert.rejects(
    f.api.editHwp5ChartData(
      f.api.captureHwp5ChartData(0, 9),
      ['10', '20', '30'].map((expected, category) => ({
        value: { series: 0, category, expected, value: '0' },
      })),
    ),
    /EmptyPieMagnitude/,
  );
  assert.equal(f.requests.length, 0);
  assert.equal(f.stats().commits, 0);
});
for (const mutateData of [
  (d) => {
    d.plot_settings[0].first_slice_angle.value = 20;
  },
  (d) => {
    d.series_settings[0].explosion = { node: 99, value: 1 };
  },
  (d) => {
    d.axes.push({});
  },
  (d) => {
    d.points.find((p) => p.kind === 'numeric_literal').value = '-1';
  },
])
  test('pie noncanonical preview rejected before canvas ' + mutateData, async () => {
    const f = fixture({ profile: PIE, version: 4, mutateData });
    await withCanvas(f, async () => {
      await assert.rejects(f.api.editHwp5ChartData(f.api.captureHwp5ChartData(0, 9), edits));
      assert.equal(f.stats().commits, 0);
      assert.equal(f.stats().painted, 0);
    });
  });
test('v4 retains v3 bar line horizontal edits', async () => {
  for (const profile of [BAR, LINE, HORIZONTAL]) {
    const f = fixture({ profile, version: 4 });
    await withCanvas(f, async () => {
      await f.api.editHwp5ChartData(f.api.captureHwp5ChartData(0, 9), edits);
      assert.equal(f.stats().commits, 1);
    });
  }
});

for (const staleAt of ['blob', 'array'])
  test('pie stale painter boundary refuses ' + staleAt, async () => {
    const f = fixture({ profile: PIE, version: 4, staleAt });
    await withCanvas(f, async () => {
      await assert.rejects(
        f.api.editHwp5ChartData(f.api.captureHwp5ChartData(0, 9), edits),
        /Stale/,
      );
      assert.equal(f.stats().commits, 0);
      assert.equal(f.canvases[0].width, 0);
    });
  });
test('pie no-op does not encode or allocate canvas', async () => {
  const f = fixture({ profile: PIE, version: 4, changed: false, code: 2 });
  await f.api.editHwp5ChartData(f.api.captureHwp5ChartData(0, 9), edits);
  assert.equal(f.stats().painted, 0);
  assert.equal(f.stats().encoded, 0);
  assert.equal(f.stats().finalBody.rendered, null);
});

test('literal capability five adds doughnut and retains all previous profiles', () => {
  for (const profile of [BAR, LINE, HORIZONTAL, PIE, DOUGHNUT]) {
    const f = fixture({ profile, version: 5 });
    assert.equal(f.api.captureHwp5ChartData(0, 9).profile, profile);
  }
  for (const config of [{ version: 4 }, { version: 5, seriesCount: 2 }]) {
    const f = fixture({ profile: DOUGHNUT, ...config });
    assert.throws(() => f.api.captureHwp5ChartData(0, 9), /InvalidChartLiteralLease/);
  }
});

test('v32 validates changes against the addressed doughnut ring and all peers', async () => {
  const two = { seriesCount: 2, chartTitle: null, rightValueAxisBounds: null };
  for (const config of [
    { version: 31, profile: DOUGHNUT },
    { version: 32, profile: PIE },
  ]) {
    const f = fixture({ ...two, ...config });
    assert.throws(() => f.api.captureHwp5ChartData(0, 9), /InvalidChartLiteralLease/);
  }
  const f = fixture({ ...two, version: 32, profile: DOUGHNUT });
  const capture = f.api.captureHwp5ChartData(0, 9);
  assert.equal(capture.literals.series.length, 2);
  const zero = capture.literals.series[1].values.map((expected, category) => ({
    value: { series: 1, category, expected, value: '0' },
  }));
  await assert.rejects(f.api.editHwp5ChartData(capture, zero), /EmptyPieMagnitude/);
  await assert.rejects(
    f.api.editHwp5ChartData(capture, [{ value: { ...zero[0].value, series: 2 } }]),
    /InvalidChartPointIndex/,
  );
  assert.equal(f.stats().painted, 0);
  assert.equal(f.requests.length, 0);
  await withCanvas(f, async () => {
    const updated = await f.api.editHwp5ChartData(capture, [edits[0]]);
    assert.equal(updated.application, 'applied');
  });
  assert.equal(f.stats().commits, 1);
});

test('doughnut Worker submits category and value edits with one ring raster and consumes the key', async () => {
  const f = fixture({ profile: DOUGHNUT, version: 5 });
  const commands = createHwp5ChartDataCommands(
    () => f.api,
    () => true,
  );
  const capture = commands.capture({ kind: 'hwp5-chart-data-capture', section: 0, controlNode: 9 });
  assert.equal(capture.profile, DOUGHNUT);
  const message = {
    kind: 'hwp5-chart-data-apply',
    leaseKey: capture.leaseKey,
    edits: [{ category: { category: 0, expected: 'a', value: '새 범주' } }, ...edits],
  };
  await withCanvas(f, async () => {
    assert.equal((await commands.apply(message)).application, 'applied');
    const { commits, finalBody } = f.stats();
    assert.equal(commits, 1);
    assert.equal(finalBody.witness.profile, DOUGHNUT);
    assert.deepEqual(finalBody.edits, message.edits);
    assert.deepEqual(finalBody.rendered.source_xml_sha256, Array(32).fill(7));
    const arcs = f.drawing.calls.filter(([kind]) => kind === 'arc');
    assert.equal(arcs.length, 6);
    for (let i = 0; i < arcs.length; i += 2) assert.equal(arcs[i + 1][3], arcs[i][3] / 2);
    assert.equal(f.canvases[0].width, 0);
    await assert.rejects(commands.apply(message), /Stale/);
  });
});

test('doughnut refuses invalid amounts and noncanonical projections before raster or commit', async () => {
  const f = fixture({ profile: DOUGHNUT, version: 5 });
  const capture = f.api.captureHwp5ChartData(0, 9);
  for (const value of ['-1', '1e-5000', '1e-320']) {
    await assert.rejects(
      f.api.editHwp5ChartData(capture, [{ value: { ...edits[0].value, value } }]),
    );
  }
  await assert.rejects(
    f.api.editHwp5ChartData(
      capture,
      ['10', '20', '30'].map((expected, category) => ({
        value: { series: 0, category, expected, value: '0' },
      })),
    ),
    /EmptyPieMagnitude/,
  );
  assert.equal(f.requests.length, 0);
  assert.equal(f.stats().commits, 0);
  for (const settings of [
    { hole_size: { node: 820, value: 60 } },
    { first_slice_angle: { node: 32, value: 10 } },
  ]) {
    const wrong = fixture({
      profile: DOUGHNUT,
      version: 5,
      mutateData: (data) => Object.assign(data.plot_settings[0], settings),
    });
    await withCanvas(wrong, async () => {
      await assert.rejects(
        wrong.api.editHwp5ChartData(wrong.api.captureHwp5ChartData(0, 9), edits),
        /UnsupportedChartCreatePreviewKind/,
      );
      assert.equal(wrong.canvases.length, 0);
      assert.equal(wrong.stats().commits, 0);
    });
  }
});

test('area literal capability six preserves earlier profiles and commits category and second-series edits', async () => {
  assert.throws(
    () => fixture({ version: 5, profile: AREA }).api.captureHwp5ChartData(0, 9),
    /InvalidChartLiteralLease/,
  );
  for (const profile of [BAR, LINE, HORIZONTAL, PIE, DOUGHNUT])
    assert.equal(fixture({ version: 6, profile }).api.captureHwp5ChartData(0, 9).profile, profile);

  const f = fixture({ version: 6, profile: AREA, seriesCount: 2 });
  const commands = createHwp5ChartDataCommands(
    () => f.api,
    () => true,
  );
  const capture = commands.capture({ kind: 'hwp5-chart-data-capture', section: 0, controlNode: 9 });
  assert.equal(capture.profile, AREA);
  assert.equal(capture.literals.series.length, 2);
  const edits = [
    { category: { category: 1, expected: 'b', value: '새 범주' } },
    { value: { series: 1, category: 1, expected: '20', value: '-5' } },
  ];
  const message = { kind: 'hwp5-chart-data-apply', leaseKey: capture.leaseKey, edits };
  await withCanvas(f, async () => {
    assert.equal((await commands.apply(message)).application, 'applied');
    const { commits, encoded, finalBody } = f.stats();
    assert.equal(commits, 1);
    assert.equal(encoded, 1);
    assert.equal(finalBody.witness.profile, AREA);
    assert.deepEqual(finalBody.edits, edits);
    assert.equal(f.drawing.calls.filter(([name]) => name === 'fill').length, 6);
    assert.equal(f.canvases[0].width, 0);
    await assert.rejects(commands.apply(message), /Stale/);
  });
});

test('area literal Worker refuses profile, grouping and style substitutions before raster', async () => {
  for (const config of [
    { previewProfile: LINE },
    {
      mutateData: (data) => {
        data.plot_settings[0].grouping.value = 'stacked';
      },
    },
    {
      mutateData: (data) => {
        data.series_settings[0].smooth = { node: 333, value: true };
      },
    },
  ]) {
    const f = fixture({ version: 6, profile: AREA, ...config });
    await withCanvas(f, async () => {
      await assert.rejects(
        f.api.editHwp5ChartData(f.api.captureHwp5ChartData(0, 9), edits),
        /InvalidChartLiteralPreview|UnsupportedChartCreatePreviewKind|InvalidChartDisplay/,
      );
      assert.equal(f.canvases.length, 0);
      assert.equal(f.stats().commits, 0);
    });
  }
});

test('scatter capability seven transports independent X/Y addresses with uneven series and one raster', async () => {
  assert.throws(
    () => fixture({ profile: SCATTER, version: 6 }).api.captureHwp5ChartData(0, 9),
    /InvalidChartLiteralLease/,
  );
  for (const profile of [BAR, LINE, HORIZONTAL, PIE, DOUGHNUT, AREA])
    assert.equal(fixture({ profile, version: 7 }).api.captureHwp5ChartData(0, 9).profile, profile);
  const f = fixture({ profile: SCATTER, version: 7 });
  const worker = createHwp5ChartDataCommands(
    () => f.api,
    () => true,
  );
  const capture = worker.capture({ kind: 'hwp5-chart-data-capture', section: 0, controlNode: 9 });
  assert.deepEqual(
    capture.literals.series.map(({ x_values }) => x_values.length),
    [2, 1],
  );
  const commit = (edits) =>
    worker.apply({ kind: 'hwp5-chart-data-apply', leaseKey: capture.leaseKey, edits });
  const x = { axis: 'x', series: 1, point: 0, expected: '10', value: '-3.25' };
  const y = { axis: 'y', series: 1, point: 0, expected: '4', value: '+0.50' };
  for (const invalid of [
    edits,
    [{ category: { category: 0, expected: '', value: 'other' } }],
    [{ coordinate: { ...x, axis: 'z' } }],
    [{ coordinate: { ...x, point: 1 } }],
    [{ coordinate: { ...x, expected: '10.0' } }],
    [{ coordinate: { ...x, value: 'Infinity' } }],
    [{ coordinate: x }, { coordinate: x }],
  ])
    await assert.rejects(commit(invalid));
  assert.equal(f.requests.length, 0);
  assert.throws(
    () => checkedHwp5LiteralEdits([{ coordinate: x }], LINE),
    /InvalidChartLiteralEdits/,
  );
  await withCanvas(f, async () => {
    const changes = [{ coordinate: x }, { coordinate: y }];
    assert.equal((await commit(changes)).application, 'applied');
    assert.deepEqual(f.stats().finalBody.edits, changes);
    assert.equal(f.stats().commits, 1);
    // Two diamonds and one square. The chart is too small for a legend.
    assert.equal(f.drawing.calls.filter(([name]) => name === 'fill').length, 3);
    await assert.rejects(commit(changes), /Stale/);
  });
});

test('scatter literal Worker refuses non-marker preview before raster and commit', async () => {
  const f = fixture({ profile: SCATTER, version: 7, scatterStyle: 'lineMarker' });
  await withCanvas(f, async () => {
    await assert.rejects(
      f.api.editHwp5ChartData(f.api.captureHwp5ChartData(0, 9), [
        { coordinate: { axis: 'x', series: 0, point: 0, expected: '10', value: '11' } },
      ]),
      /UnsupportedChartCreatePreviewKind/,
    );
    assert.equal(f.canvases.length, 0);
    assert.equal(f.stats().commits, 0);
  });
});

test('bubble capability eight admits X/Y/size edits and retains scatter without size', async () => {
  assert.throws(
    () => fixture({ profile: BUBBLE, version: 7 }).api.captureHwp5ChartData(0, 9),
    /InvalidChartLiteralLease/,
  );
  const scatter = fixture({ profile: SCATTER, version: 8 });
  const scatterCapture = scatter.api.captureHwp5ChartData(0, 9);
  const size = { axis: 'size', series: 1, point: 0, expected: '0', value: '4.25' };
  await assert.rejects(
    scatter.api.editHwp5ChartData(scatterCapture, [{ coordinate: size }]),
    /InvalidChartLiteralEdits/,
  );
  const f = fixture({
    profile: BUBBLE,
    version: 8,
    mutateData(data) {
      const sizes = ['5', '10', '4.25'];
      const values = { x: '-2.25', y: '-6' };
      for (const binding of data.bindings) {
        if (binding.role === 'bubble_size') data.points[binding.point].value = sizes.shift();
        else if (binding.series_node === data.plots[0].series_nodes[1])
          data.points[binding.point].value = values[binding.role];
      }
    },
  });
  const worker = createHwp5ChartDataCommands(
    () => f.api,
    () => true,
  );
  const capture = worker.capture({ kind: 'hwp5-chart-data-capture', section: 0, controlNode: 9 });
  assert.equal(capture.profile, BUBBLE);
  assert.deepEqual(
    capture.literals.series.map((row) => row.bubble_sizes),
    [['5', '10'], ['0']],
  );
  assert.equal('stock_role' in capture.literals.series[0], false);
  const apply = (edits) =>
    worker.apply({ kind: 'hwp5-chart-data-apply', leaseKey: capture.leaseKey, edits });
  for (const substitution of [
    { point: 1 },
    { expected: '0.0' },
    { value: '-1e-5000' },
    { value: '1e999' },
  ])
    await assert.rejects(apply([{ coordinate: { ...size, ...substitution } }]));
  await assert.rejects(apply(edits), /InvalidChartLiteralEdits/);
  assert.equal(f.requests.length, 0);
  const changes = [
    { coordinate: { ...size, axis: 'x', expected: '10', value: '-2.25' } },
    { coordinate: { ...size, axis: 'y', expected: '4', value: '-6' } },
    { coordinate: size },
  ];
  await withCanvas(f, async () => {
    assert.equal((await apply(changes)).application, 'applied');
    assert.deepEqual(f.stats().finalBody.edits, changes);
    assert.equal(f.stats().finalBody.witness.profile, BUBBLE);
    assert.equal(f.stats().commits, 1);
    assert.equal(f.stats().encoded, 1);
    assert.equal(f.drawing.calls.filter(([name]) => name === 'arc').length, 3);
    await assert.rejects(apply(changes), /Stale/);
  });
});

test('bubble literal Worker refuses a noncanonical bubble projection before raster', async () => {
  const f = fixture({
    profile: BUBBLE,
    version: 8,
    mutateData: (data) => {
      data.plot_settings[0].show_negative_bubbles.value = true;
    },
  });
  await withCanvas(f, async () => {
    await assert.rejects(
      f.api.editHwp5ChartData(f.api.captureHwp5ChartData(0, 9), [
        { coordinate: { axis: 'size', series: 0, point: 0, expected: '5', value: '2' } },
      ]),
      /UnsupportedChartCreatePreviewKind/,
    );
    assert.equal(f.canvases.length, 0);
    assert.equal(f.stats().commits, 0);
  });
});

test('styled scatter leases use exact preview style and the same coordinate edit contract', async () => {
  const profile = 'spec24_smooth_marker_scatter_literals_v1';
  const options = { profile, kind: 'scatterChart', scatterStyle: 'smoothMarker' };
  assert.throws(
    () => fixture({ ...options, version: 9 }).api.captureHwp5ChartData(0, 9),
    /InvalidChartLiteralLease/,
  );
  const edit = [{ coordinate: { axis: 'x', series: 0, point: 1, expected: '20', value: '-4' } }];
  const wrong = fixture({ ...options, version: 10, scatterStyle: 'lineMarker' });
  await withCanvas(wrong, async () => {
    await assert.rejects(
      wrong.api.editHwp5ChartData(wrong.api.captureHwp5ChartData(0, 9), edit),
      /UnsupportedChartCreatePreviewKind/,
    );
    assert.equal(wrong.canvases.length, 0);
    assert.equal(wrong.stats().commits, 0);
  });
  const good = fixture({ ...options, version: 10 });
  await withCanvas(good, async () => {
    const capture = good.api.captureHwp5ChartData(0, 9);
    assert.equal(capture.profile, profile);
    assert.equal((await good.api.editHwp5ChartData(capture, edit)).application, 'applied');
    assert.equal(good.stats().finalBody.witness.profile, profile);
    assert.deepEqual(good.stats().finalBody.edits, edit);
  });
});

test('HWP5 series rename requires an advertised capability and one current label', async () => {
  const old = fixture({ version: 20 });
  const candidate = fixture({ version: 21, changed: false });
  const current = candidate.api.captureHwp5ChartData(0, 9);
  const expected = current.literals.series[0].name;
  const rename = (value) => ({ series_name: { series: 0, expected, value } });
  const edits = [rename('계열 <&> _x0020_')];
  const prior = old.api.captureHwp5ChartData(0, 9);
  assert.equal(prior.seriesRenameAvailable, undefined);
  await assert.rejects(old.api.editHwp5ChartData(prior, edits), /InvalidChartLiteralEdits/);
  assert.equal(current.seriesRenameAvailable, true);
  await assert.rejects(
    candidate.api.editHwp5ChartData(current, [
      rename('새 이름'),
      { category: { category: 0, expected: '1', value: '2' } },
    ]),
    /InvalidChartLiteralEdits/,
  );
  await assert.rejects(
    candidate.api.editHwp5ChartData(current, [
      { series_name: { series: 0, expected: 'stale', value: '' } },
    ]),
    /InvalidChartSeriesAddress/,
  );
  for (const value of ['\x00', '\uffff', '\ud800', '가'.repeat(1366)]) {
    await assert.rejects(
      candidate.api.editHwp5ChartData(current, [rename(value)]),
      /InvalidChart(?:SeriesName|LiteralEdits)|ChartLiteralEditValueLimit/,
    );
  }
  assert.deepEqual(checkedHwp5LiteralEdits([rename('')], BAR, current.literals, true), [
    rename(''),
  ]);
});

const titleEdit = (value, expected = ' A ') => ({ chart_title: { expected, value } });

test('title replacement is version-gated, nullable only in observations, and remains standalone', async () => {
  for (const [version, chartTitle] of [
    [21, ' A '],
    [22, null],
  ]) {
    const f = fixture({ version, chartTitle });
    const capture = f.api.captureHwp5ChartData(0, 9);
    assert.equal(Object.hasOwn(capture, 'chartTitle'), version === 22);
    assert.equal(capture.chartTitle, version === 22 ? null : undefined);
    await assert.rejects(
      f.api.editHwp5ChartData(capture, [titleEdit('B')]),
      /ChartTitleReplacementUnavailable/,
    );
    assert.equal(f.requests.length, 0);
  }
  const f = fixture({ version: 22, chartTitle: ' A ' });
  const capture = f.api.captureHwp5ChartData(0, 9);
  for (const value of ['', null, 'a\nb', '😀'.repeat(129)])
    await assert.rejects(
      f.api.editHwp5ChartData(capture, [titleEdit(value)]),
      /InvalidChartCreateTitle/,
    );
  await assert.rejects(
    f.api.editHwp5ChartData(capture, [titleEdit('B', 'A')]),
    /ChartTitleExpectedMismatch/,
  );
  await assert.rejects(
    f.api.editHwp5ChartData(capture, [titleEdit('B'), ...edits]),
    /InvalidChartLiteralEdits/,
  );
  assert.throws(() => captureHwp5LiteralEdits([titleEdit('B')]), /InvalidChartLiteralEdits/);
  assert.equal(f.requests.length, 0);
  assert.throws(
    () => fixture({ version: 22 }).api.captureHwp5ChartData(0, 9),
    /InvalidChartLiteralLease/,
  );
});

for (const profile of [BAR, PIE, SCATTER]) {
  test(`title-only ${profile} paints the new text with the exact XML hash and lease`, async () => {
    const value = ' B ';
    const f = fixture({ version: 22, profile, chartTitle: ' A ', previewTitle: value });
    const commands = createHwp5ChartDataCommands(
      () => f.api,
      () => true,
    );
    const capture = commands.capture({
      kind: 'hwp5-chart-data-capture',
      section: 0,
      controlNode: 9,
    });
    assert.equal(capture.chartTitle, ' A ');
    const changes = [titleEdit(value)];
    await withCanvas(f, async () => {
      const result = await commands.apply({
        kind: 'hwp5-chart-data-apply',
        leaseKey: capture.leaseKey,
        edits: changes,
      });
      assert.equal(result.application, 'applied');
    });
    assert.equal(f.stats().commits, 1);
    assert.deepEqual(f.requests[0].edits, changes);
    assert.deepEqual(f.stats().finalBody.edits, changes);
    assert.deepEqual(f.stats().finalBody.rendered.source_xml_sha256, Array(32).fill(7));
    assert.ok(f.drawing.calls.some(([name, text]) => name === 'fillText' && text === value));
    await assert.rejects(
      commands.apply({ kind: 'hwp5-chart-data-apply', leaseKey: capture.leaseKey, edits: changes }),
      /StaleChartLiteralCapture/,
    );
  });
}

test('a stale or omitted title in the changed preview refuses raster and commit', async () => {
  for (const previewTitle of ['B', undefined]) {
    const f = fixture({ version: 22, chartTitle: ' A ', previewTitle });
    const capture = f.api.captureHwp5ChartData(0, 9);
    await withCanvas(f, async () =>
      assert.rejects(
        f.api.editHwp5ChartData(capture, [titleEdit(' B ')]),
        /ChartCreatePreviewTitleMismatch/,
      ),
    );
    assert.equal(f.stats().commits, 0);
    assert.deepEqual(f.canvases, []);
  }
});

for (const [expected, value] of [
  [null, '  가나다 _x0041_  '],
  [' A ', null],
]) {
  test(`v23 ${expected === null ? 'adds' : 'clears'} title with an exact preview and one receipt`, async () => {
    const f = fixture({
      version: 23,
      profile: expected === null ? BAR : PIE,
      chartTitle: expected,
      previewTitle: value === null ? undefined : value,
    });
    const commands = createHwp5ChartDataCommands(
      () => f.api,
      () => true,
    );
    const capture = commands.capture({
      kind: 'hwp5-chart-data-capture',
      section: 0,
      controlNode: 9,
    });
    assert.equal(capture.chartTitle, expected);
    assert.equal(capture.chartTitleCanChangePresence, true);
    const edits = [titleEdit(value, expected)];
    const message = { kind: 'hwp5-chart-data-apply', leaseKey: capture.leaseKey, edits };
    await withCanvas(f, async () => {
      assert.equal((await commands.apply(message)).application, 'applied');
    });
    assert.deepEqual(f.requests[0].edits, edits);
    assert.deepEqual(f.stats().finalBody.edits, edits);
    assert.deepEqual(f.stats().finalBody.rendered.source_xml_sha256, Array(32).fill(7));
    assert.equal(f.stats().commits, 1);
    assert.ok(
      f.drawing.calls.some(([method, line]) => method === 'fillText' && line === value) ===
        (value !== null),
    );
    await assert.rejects(commands.apply(message), /StaleChartLiteralCapture/);
  });
}

test('v23 cannot clear while a title remains in the preview, or accept missing null fields', async () => {
  const f = fixture({ version: 23, chartTitle: ' A ', previewTitle: ' A ' });
  const capture = f.api.captureHwp5ChartData(0, 9);
  assert.equal(capture.chartTitleCanChangePresence, true);
  for (const raw of [{ expected: ' A ' }, { value: null }, { expected: ' A ', value: undefined }])
    await assert.rejects(f.api.editHwp5ChartData(capture, [{ chart_title: raw }]), /Invalid/);
  assert.equal(f.requests.length, 0);
  await withCanvas(f, async () => {
    await assert.rejects(
      f.api.editHwp5ChartData(capture, [titleEdit(null)]),
      /ChartCreatePreviewTitleMismatch/,
    );
  });
  assert.deepEqual(f.canvases, []);
  assert.equal(f.stats().commits, 0);
});

test('presence operations require v23 and the exact observed value; unscoped CLI stays closed', async () => {
  const prior = fixture({ version: 22, chartTitle: null });
  const before = prior.api.captureHwp5ChartData(0, 9);
  assert.equal(Object.hasOwn(before, 'chartTitleCanChangePresence'), false);
  await assert.rejects(
    prior.api.editHwp5ChartData(before, [titleEdit('B', null)]),
    /InvalidChartCreateTitle/,
  );
  const f = fixture({ version: 23, chartTitle: null });
  const capture = f.api.captureHwp5ChartData(0, 9);
  await assert.rejects(
    f.api.editHwp5ChartData(capture, [titleEdit('B', 'old')]),
    /ChartTitleExpectedMismatch/,
  );
  await assert.rejects(
    f.api.editHwp5ChartData(capture, [titleEdit('B', null), ...edits]),
    /InvalidChartLiteralEdits/,
  );
  assert.throws(() => captureHwp5LiteralEdits([titleEdit('B', null)]), /InvalidChartLiteralEdits/);
  assert.equal(f.requests.length, 0);
  assert.throws(
    () => fixture({ version: 23 }).api.captureHwp5ChartData(0, 9),
    /InvalidChartLiteralLease/,
  );
  assert.equal(
    fixture({ version: 33, chartTitle: null }).api.supportsHwp5ChartLiteralEditAbi(),
    false,
  );
});

test('v24 right bounds retain exact strings, are standalone, and stay out of legacy CLI parsing', async () => {
  const rightValueAxisBounds = { min: '0.00', max: '30e0' };
  const change = {
    right_value_axis_bounds: { expected: rightValueAxisBounds, value: rightValueAxisBounds },
  };
  const profile = HWP5_CHART_LITERAL_COMBO_PROFILE;
  const options = {
    profile,
    version: 24,
    chartTitle: null,
    rightValueAxisBounds,
    changed: false,
    code: 2,
  };
  const f = fixture(options);
  const capture = f.api.captureHwp5ChartData(0, 9);
  assert.deepEqual(capture.rightValueAxisBounds, rightValueAxisBounds);
  assert.ok(Object.isFrozen(capture.rightValueAxisBounds));
  await assert.rejects(
    f.api.editHwp5ChartData(capture, [change, ...edits]),
    /InvalidChartLiteralEdits/,
  );
  await assert.rejects(
    f.api.editHwp5ChartData(capture, [
      {
        right_value_axis_bounds: {
          ...change.right_value_axis_bounds,
          expected: { min: '0', max: '30e0' },
        },
      },
    ]),
    /ChartRightValueAxisBoundsExpectedMismatch/,
  );
  for (const value of [
    { min: '1', max: '1.00000000000000001' },
    { min: '15', max: '10' },
    { min: '0', max: 'Infinity' },
  ]) {
    await assert.rejects(
      f.api.editHwp5ChartData(capture, [
        {
          right_value_axis_bounds: {
            ...change.right_value_axis_bounds,
            value,
          },
        },
      ]),
      /InvalidChartCombinationBounds/,
    );
  }
  assert.throws(() => captureHwp5LiteralEdits([change]), /InvalidChartLiteralEdits/);
  assert.equal(f.requests.length, 0);
  assert.equal((await f.api.editHwp5ChartData(capture, [change])).nativeCode, 2);
  assert.deepEqual(f.requests[0].edits, [change]);

  const old = fixture({ ...options, version: 23 });
  const oldCapture = old.api.captureHwp5ChartData(0, 9);
  assert.equal(Object.hasOwn(oldCapture, 'rightValueAxisBounds'), false);
  await assert.rejects(
    old.api.editHwp5ChartData(oldCapture, [change]),
    /UnsupportedChartRightValueAxisBounds/,
  );
  const unsupported = fixture({ ...options, rightValueAxisBounds: null });
  const unavailable = unsupported.api.captureHwp5ChartData(0, 9);
  assert.equal(unavailable.rightValueAxisBounds, null);
  await assert.rejects(
    unsupported.api.editHwp5ChartData(unavailable, [change]),
    /UnsupportedChartRightValueAxisBounds/,
  );
  assert.throws(
    () => fixture({ ...options, profile: BAR }).api.captureHwp5ChartData(0, 9),
    /InvalidChartLiteralLease/,
  );
});

test('v25 kind conversion binds the target profile but commits the original source witness', async () => {
  for (const [profile, previewProfile] of [
    [LINE, AREA],
    [AREA, LINE],
  ]) {
    const expected = hwp5ChartLiteralKind(profile);
    const value = hwp5ChartLiteralKind(previewProfile);
    const change = { chart_kind: { expected, value } };
    const options = { profile, version: 25, chartTitle: null, rightValueAxisBounds: null };
    const f = fixture({ ...options, previewProfile, kind: value });
    const capture = f.api.captureHwp5ChartData(0, 9);
    assert.equal(capture.chartKind, expected);
    assert.throws(() => captureHwp5LiteralEdits([change]), /InvalidChartLiteralEdits/);
    await assert.rejects(
      f.api.editHwp5ChartData(capture, [change, ...edits]),
      /InvalidChartLiteralEdits/,
    );
    await assert.rejects(
      f.api.editHwp5ChartData(capture, [{ chart_kind: { expected: value, value: expected } }]),
      /ChartKindExpectedMismatch/,
    );
    let result;
    await withCanvas(f, async () => {
      result = await f.api.editHwp5ChartData(capture, [change]);
    });
    assert.equal(result.nativeCode, 1);
    assert.equal(f.requests[0].witness.profile, profile);
    assert.deepEqual(f.requests[0].edits, [change]);
    assert.equal(f.stats().finalBody.witness.profile, profile);
    assert.deepEqual(f.stats().finalBody.rendered.source_xml_sha256, Array(32).fill(7));

    for (const spoof of [
      { previewProfile: profile, kind: value },
      { previewProfile, kind: expected },
      { previewProfile, kind: value, changed: false },
    ]) {
      const invalid = fixture({ ...options, ...spoof });
      await withCanvas(invalid, () =>
        assert.rejects(
          invalid.api.editHwp5ChartData(invalid.api.captureHwp5ChartData(0, 9), [change]),
          /InvalidChartLiteralPreview|UnsupportedChartCreatePreviewKind/,
        ),
      );
      assert.equal(invalid.stats().commits, 0);
    }
    const noop = fixture({ ...options, changed: false, code: 2 });
    const observed = noop.api.captureHwp5ChartData(0, 9);
    assert.equal(
      (await noop.api.editHwp5ChartData(observed, [{ chart_kind: { expected, value: expected } }]))
        .nativeCode,
      2,
    );
    const legacy = fixture({ ...options, version: 24 });
    const old = legacy.api.captureHwp5ChartData(0, 9);
    assert.equal(Object.hasOwn(old, 'chartKind'), false);
    await assert.rejects(legacy.api.editHwp5ChartData(old, [change]), /UnsupportedChartKindEdit/);
  }
});

test('v26 bar direction keeps source witness and exact paired dimension and grouping', async () => {
  for (const [first, second, grouping, spatial] of [
    [BAR, HORIZONTAL, 'clustered', false],
    ['spec24_stacked_column_literals_v1', 'spec24_stacked_bar_literals_v1', 'stacked', false],
    [
      'spec24_percent_stacked_column_literals_v1',
      'spec24_percent_stacked_bar_literals_v1',
      'percentStacked',
      false,
    ],
    [
      'spec24_clustered_column_3d_literals_v1',
      'spec24_clustered_bar_3d_literals_v1',
      'clustered',
      true,
    ],
  ])
    for (const expected of ['col', 'bar']) {
      const value = expected === 'col' ? 'bar' : 'col';
      const [profile, previewProfile] = expected === 'col' ? [first, second] : [second, first];
      const change = { bar_direction: { expected, value } };
      const common = {
        profile,
        previewProfile,
        version: 26,
        chartTitle: null,
        rightValueAxisBounds: null,
        kind: spatial ? 'bar3DChart' : 'barChart',
        seriesCount: 2,
      };
      const configure = (data, direction, group) => {
        const settings = data.plot_settings[0];
        settings.direction = { node: 4, value: direction };
        settings.grouping = { node: 5, value: group };
        if (spatial) {
          camera(data);
          data.view_3d.rotation_x.value = 15;
          data.view_3d.rotation_y.value = 20;
          settings.spatial = {
            gap_depth: { node: 6, value: 150 },
            shape: { node: 7, value: 'box' },
          };
        }
        assert.ok(data.points.some((point) => point.value === '-5'));
      };
      const f = fixture({ ...common, mutateData: (data) => configure(data, value, grouping) });
      const capture = f.api.captureHwp5ChartData(0, 9);
      assert.equal(capture.barDirection, expected);
      assert.throws(() => captureHwp5LiteralEdits([change]), /InvalidChartLiteralEdits/);
      await assert.rejects(
        f.api.editHwp5ChartData(capture, [change, ...edits]),
        /InvalidChartLiteralEdits/,
      );
      await assert.rejects(
        f.api.editHwp5ChartData(capture, [{ bar_direction: { value, expected: value } }]),
        /ChartBarDirectionExpectedMismatch/,
      );
      await withCanvas(f, async () => {
        assert.equal((await f.api.editHwp5ChartData(capture, [change])).nativeCode, 1);
      });
      assert.equal(f.stats().finalBody.witness.profile, profile);
      assert.deepEqual(f.stats().finalBody.rendered.source_xml_sha256, Array(32).fill(7));
      for (const [direction, group] of [
        [expected, grouping],
        [value, grouping === 'clustered' ? 'stacked' : 'clustered'],
      ]) {
        const invalid = fixture({
          ...common,
          mutateData: (data) => configure(data, direction, group),
        });
        await withCanvas(invalid, () =>
          assert.rejects(
            invalid.api.editHwp5ChartData(invalid.api.captureHwp5ChartData(0, 9), [change]),
            /UnsupportedChart/,
          ),
        );
        assert.equal(invalid.stats().commits, 0);
        assert.equal(invalid.canvases.length, 0);
      }
      const noOp = fixture({ ...common, previewProfile: profile, changed: false, code: 2 });
      assert.equal(
        (
          await noOp.api.editHwp5ChartData(noOp.api.captureHwp5ChartData(0, 9), [
            { bar_direction: { expected, value: expected } },
          ])
        ).nativeCode,
        2,
      );
      assert.equal(noOp.stats().finalImage, null);
      const old = fixture({ ...common, version: 25 });
      const oldCapture = old.api.captureHwp5ChartData(0, 9);
      assert.equal(Object.hasOwn(oldCapture, 'barDirection'), false);
      await assert.rejects(
        old.api.editHwp5ChartData(oldCapture, [change]),
        /UnsupportedChartBarDirectionEdit/,
      );
    }
  const line = fixture({
    profile: LINE,
    version: 26,
    chartTitle: null,
    rightValueAxisBounds: null,
  });
  const capture = line.api.captureHwp5ChartData(0, 9);
  assert.equal(capture.chartKind, 'lineChart');
  assert.equal(Object.hasOwn(capture, 'barDirection'), false);
});

test('v27 bar grouping preserves orientation and source witness across all 2D pairs', async () => {
  const profiles = {
    clustered: { col: BAR, bar: HORIZONTAL },
    stacked: { col: 'spec24_stacked_column_literals_v1', bar: 'spec24_stacked_bar_literals_v1' },
    percentStacked: {
      col: 'spec24_percent_stacked_column_literals_v1',
      bar: 'spec24_percent_stacked_bar_literals_v1',
    },
  };
  for (const direction of ['col', 'bar'])
    for (const expected of Object.keys(profiles)) {
      for (const value of Object.keys(profiles)) {
        const profile = profiles[expected][direction];
        const previewProfile = profiles[value][direction];
        const change = { bar_grouping: { expected, value } };
        const changed = expected !== value;
        const options = {
          profile,
          previewProfile,
          version: 27,
          chartTitle: null,
          rightValueAxisBounds: null,
          kind: 'barChart',
          seriesCount: 2,
          changed,
          code: changed ? 1 : 2,
        };
        const settings = (data, dir, group) => {
          data.plot_settings[0].direction = { node: 4, value: dir };
          data.plot_settings[0].grouping = { node: 5, value: group };
          assert.ok(data.points.some(({ value }) => value === '-5'));
        };
        const f = fixture({ ...options, mutateData: (data) => settings(data, direction, value) });
        const capture = f.api.captureHwp5ChartData(0, 9);
        assert.equal(capture.barGrouping, expected);
        assert.equal(capture.barDirection, direction);
        assert.throws(() => captureHwp5LiteralEdits([change]), /InvalidChartLiteralEdits/);
        await assert.rejects(
          f.api.editHwp5ChartData(capture, [change, ...edits]),
          /InvalidChartLiteralEdits/,
        );
        await assert.rejects(
          f.api.editHwp5ChartData(capture, [{ bar_grouping: { expected: 'standard', value } }]),
          /ChartBarGroupingExpectedMismatch/,
        );
        await withCanvas(f, async () => {
          assert.equal(
            (await f.api.editHwp5ChartData(capture, [change])).nativeCode,
            changed ? 1 : 2,
          );
        });
        assert.equal(f.stats().finalBody.witness.profile, profile);
        assert.equal(f.stats().painted, Number(changed));
        if (!changed) continue;
        for (const [wrongDir, wrongGroup] of [
          [direction === 'col' ? 'bar' : 'col', value],
          [direction, expected],
        ]) {
          const invalid = fixture({
            ...options,
            mutateData: (data) => settings(data, wrongDir, wrongGroup),
          });
          await withCanvas(invalid, () =>
            assert.rejects(
              invalid.api.editHwp5ChartData(invalid.api.captureHwp5ChartData(0, 9), [change]),
              /UnsupportedChart/,
            ),
          );
          assert.equal(invalid.stats().commits, 0);
          assert.equal(invalid.canvases.length, 0);
        }
      }
    }
  const common = { chartTitle: null, rightValueAxisBounds: null };
  const old = fixture({ ...common, profile: BAR, version: 26 });
  const capture = old.api.captureHwp5ChartData(0, 9);
  assert.equal(capture.barDirection, 'col');
  assert.equal(Object.hasOwn(capture, 'barGrouping'), false);
  await assert.rejects(
    old.api.editHwp5ChartData(capture, [
      { bar_grouping: { expected: 'clustered', value: 'stacked' } },
    ]),
    /UnsupportedChartBarGroupingEdit/,
  );
  const line = fixture({ ...common, profile: LINE, version: 27 }).api.captureHwp5ChartData(0, 9);
  assert.equal(line.chartKind, 'lineChart');
  const threeD = fixture({
    ...common,
    profile: 'spec24_clustered_column_3d_literals_v1',
    version: 27,
  }).api.captureHwp5ChartData(0, 9);
  assert.equal(threeD.barDirection, 'col');
  assert.equal(Object.hasOwn(threeD, 'barGrouping'), false);
});

test('v28 edits canonical 3D line and area without crossing dimensions', async () => {
  const line = 'spec24_standard_line_3d_literals_v1';
  const area = 'spec24_standard_area_3d_literals_v1';
  for (const [profile, previewProfile] of [
    [line, area],
    [area, line],
  ]) {
    const expected = hwp5ChartLiteralKind(profile);
    const value = hwp5ChartLiteralKind(previewProfile);
    const change = { chart_kind: { expected, value } };
    const opts = {
      profile,
      previewProfile,
      kind: value,
      version: 28,
      chartTitle: null,
      rightValueAxisBounds: null,
    };
    const configure = (data) => {
      camera(data);
      data.view_3d.rotation_x.value = 15;
      data.view_3d.rotation_y.value = 20;
      data.plot_settings[0].spatial = { gap_depth: { node: 6, value: 150 }, shape: null };
    };
    const f = fixture({ ...opts, mutateData: configure });
    const capture = f.api.captureHwp5ChartData(0, 9);
    assert.equal(capture.chartKind, expected);
    for (const invalid of ['lineChart', 'areaChart'])
      await assert.rejects(
        f.api.editHwp5ChartData(capture, [{ chart_kind: { expected, value: invalid } }]),
        /InvalidChartKindDimension/,
      );
    assert.equal(f.requests.length, 0);
    await withCanvas(f, async () =>
      assert.equal((await f.api.editHwp5ChartData(capture, [change])).nativeCode, 1),
    );
    assert.equal(f.stats().finalBody.witness.profile, profile);
    assert.deepEqual(f.stats().finalBody.rendered.source_xml_sha256, Array(32).fill(7));

    const malformed = fixture({
      ...opts,
      kind: value === 'line3DChart' ? 'lineChart' : 'areaChart',
    });
    await withCanvas(malformed, () =>
      assert.rejects(
        malformed.api.editHwp5ChartData(malformed.api.captureHwp5ChartData(0, 9), [change]),
        /UnsupportedChartCreatePreviewKind/,
      ),
    );
    assert.equal(malformed.canvases.length, 0);
    const spoof = fixture({ ...opts, previewProfile: profile, mutateData: configure });
    await assert.rejects(
      spoof.api.editHwp5ChartData(spoof.api.captureHwp5ChartData(0, 9), [change]),
      /InvalidChartLiteralPreview/,
    );

    const noop = fixture({ ...opts, previewProfile: profile, changed: false, code: 2 });
    assert.equal(
      (
        await noop.api.editHwp5ChartData(noop.api.captureHwp5ChartData(0, 9), [
          { chart_kind: { expected, value: expected } },
        ])
      ).nativeCode,
      2,
    );
    assert.equal(noop.stats().finalImage, null);
    for (const version of [25, 26, 27]) {
      const old = fixture({ ...opts, version });
      const legacy = old.api.captureHwp5ChartData(0, 9);
      assert.equal(Object.hasOwn(legacy, 'chartKind'), false);
      await assert.rejects(old.api.editHwp5ChartData(legacy, [change]), /UnsupportedChartKindEdit/);
    }
  }

  const f = fixture({ profile: LINE, version: 28, chartTitle: null, rightValueAxisBounds: null });
  const capture = f.api.captureHwp5ChartData(0, 9);
  assert.equal(capture.chartKind, 'lineChart');
  await assert.rejects(
    f.api.editHwp5ChartData(capture, [
      { chart_kind: { expected: 'lineChart', value: 'area3DChart' } },
    ]),
    /InvalidChartKindDimension/,
  );
});

test('v29 line/area grouping binds exact family, dimension and requested grouping', async () => {
  for (const [kind, family] of [
    ['lineChart', 'line'],
    ['areaChart', 'area'],
    ['line3DChart', 'line_3d'],
    ['area3DChart', 'area_3d'],
  ]) {
    const profiles = {
      standard: 'spec24_standard_' + family + '_literals_v1',
      stacked: 'spec24_stacked_' + family + '_literals_v1',
      percentStacked: 'spec24_percent_stacked_' + family + '_literals_v1',
    };
    for (const expected of Object.keys(profiles))
      for (const value of Object.keys(profiles)) {
        const changed = expected !== value;
        const change = { line_area_grouping: { expected, value } };
        const opts = {
          profile: profiles[expected],
          previewProfile: profiles[value],
          kind,
          version: 29,
          chartTitle: null,
          rightValueAxisBounds: null,
          changed,
          code: changed ? 1 : 2,
          seriesCount: 2,
        };
        const configure = (data, grouping) => {
          data.plot_settings[0].grouping.value = grouping;
          if (kind.includes('3D')) {
            camera(data);
            data.view_3d.rotation_x.value = 15;
            data.view_3d.rotation_y.value = 20;
            data.plot_settings[0].spatial = { gap_depth: { node: 6, value: 150 }, shape: null };
          }
        };
        const f = fixture({ ...opts, mutateData: (data) => configure(data, value) });
        const capture = f.api.captureHwp5ChartData(0, 9);
        assert.equal(capture.lineAreaGrouping, expected);
        assert.equal(capture.chartKind, expected === 'standard' ? kind : undefined);
        await withCanvas(f, async () =>
          assert.equal(
            (await f.api.editHwp5ChartData(capture, [change])).nativeCode,
            changed ? 1 : 2,
          ),
        );
        assert.equal(f.stats().finalBody.witness.profile, profiles[expected]);
        assert.equal(f.stats().painted, Number(changed));
        if (!changed) continue;
        const bad = fixture({ ...opts, mutateData: (data) => configure(data, expected) });
        await withCanvas(bad, () =>
          assert.rejects(
            bad.api.editHwp5ChartData(bad.api.captureHwp5ChartData(0, 9), [change]),
            /UnsupportedChart/,
          ),
        );
        assert.equal(bad.canvases.length, 0);
      }
  }
  const legacy = fixture({
    profile: LINE,
    version: 28,
    chartTitle: null,
    rightValueAxisBounds: null,
  });
  const capture = legacy.api.captureHwp5ChartData(0, 9);
  assert.equal(capture.chartKind, 'lineChart');
  assert.equal(Object.hasOwn(capture, 'lineAreaGrouping'), false);
  const change = { line_area_grouping: { expected: 'standard', value: 'stacked' } };
  await assert.rejects(
    legacy.api.editHwp5ChartData(capture, [change]),
    /UnsupportedChartLineAreaGroupingEdit/,
  );
  assert.throws(() => captureHwp5LiteralEdits([change]), /InvalidChartLiteralEdits/);
  const impossible = fixture({
    profile: 'spec24_stacked_line_literals_v1',
    version: 28,
    chartTitle: null,
    rightValueAxisBounds: null,
  });
  assert.throws(() => impossible.api.captureHwp5ChartData(0, 9), /InvalidChartLiteralLease/);
});

test('v30 retains 3D dimension and the untouched bar grouping or orientation', async () => {
  const profiles = {
    clustered: {
      col: 'spec24_clustered_column_3d_literals_v1',
      bar: 'spec24_clustered_bar_3d_literals_v1',
    },
    stacked: {
      col: 'spec24_stacked_column_3d_literals_v1',
      bar: 'spec24_stacked_bar_3d_literals_v1',
    },
    percentStacked: {
      col: 'spec24_percent_stacked_column_3d_literals_v1',
      bar: 'spec24_percent_stacked_bar_3d_literals_v1',
    },
  };
  const options = {
    version: 30,
    chartTitle: null,
    rightValueAxisBounds: null,
    kind: 'bar3DChart',
    seriesCount: 2,
  };
  function configured(data, direction, grouping) {
    const settings = data.plot_settings[0];
    settings.direction = { node: 4, value: direction };
    settings.grouping = { node: 5, value: grouping };
    settings.spatial = { gap_depth: { node: 6, value: 150 }, shape: { node: 7, value: 'box' } };
    camera(data);
    data.view_3d.rotation_x.value = 15;
    data.view_3d.rotation_y.value = 20;
    assert.ok(data.points.some(({ value }) => value === '-5'));
  }
  for (const [grouping, choices] of Object.entries(profiles))
    for (const [direction, profile] of Object.entries(choices)) {
      const opposite = direction === 'col' ? 'bar' : 'col';
      const cases = Object.keys(profiles).map((group) => ({
        change: { bar_grouping: { expected: grouping, value: group } },
        nextGroup: group,
        nextDirection: direction,
        previewProfile: profiles[group][direction],
      }));
      cases.push({
        change: { bar_direction: { expected: direction, value: opposite } },
        nextGroup: grouping,
        nextDirection: opposite,
        previewProfile: choices[opposite],
      });
      for (const { change, nextGroup, nextDirection, previewProfile } of cases) {
        const changed = previewProfile !== profile;
        const opts = { ...options, profile, previewProfile, changed, code: changed ? 1 : 2 };
        const f = fixture({
          ...opts,
          mutateData: (data) => configured(data, nextDirection, nextGroup),
        });
        const capture = f.api.captureHwp5ChartData(0, 9);
        assert.equal(capture.barGrouping, grouping);
        assert.equal(capture.barDirection, direction);
        await withCanvas(f, async () =>
          assert.equal(
            (await f.api.editHwp5ChartData(capture, [change])).nativeCode,
            changed ? 1 : 2,
          ),
        );
        assert.equal(f.stats().finalBody.witness.profile, profile);
        assert.equal(f.stats().painted, Number(changed));
        if (!changed) continue;
        const bad = fixture({
          ...opts,
          mutateData: (data) =>
            configured(data, nextDirection === 'col' ? 'bar' : 'col', nextGroup),
        });
        await withCanvas(bad, () =>
          assert.rejects(
            bad.api.editHwp5ChartData(bad.api.captureHwp5ChartData(0, 9), [change]),
            /UnsupportedChartCreatePreviewKind/,
          ),
        );
        assert.equal(bad.canvases.length, 0);
      }
    }
  const legacy = fixture({
    ...options,
    profile: profiles.clustered.col,
    version: 29,
  }).api.captureHwp5ChartData(0, 9);
  assert.equal(legacy.barDirection, 'col');
  assert.equal(Object.hasOwn(legacy, 'barGrouping'), false);
  assert.throws(
    () =>
      fixture({ ...options, profile: profiles.stacked.bar, version: 29 }).api.captureHwp5ChartData(
        0,
        9,
      ),
    /InvalidChartLiteralLease/,
  );
});

test('v31 converts grouped line/area without changing grouping or dimension', async () => {
  for (const [grouping, prefix] of [
    ['stacked', 'stacked'],
    ['percentStacked', 'percent_stacked'],
  ])
    for (const spatial of [false, true])
      for (const source of ['line', 'area']) {
        const target = source === 'line' ? 'area' : 'line';
        const suffix = spatial ? '_3d' : '';
        const profile = 'spec24_' + prefix + '_' + source + suffix + '_literals_v1';
        const previewProfile = 'spec24_' + prefix + '_' + target + suffix + '_literals_v1';
        const expected = hwp5ChartLiteralKind(profile);
        const value = hwp5ChartLiteralKind(previewProfile);
        const change = { chart_kind: { expected, value } };
        const opts = {
          profile,
          previewProfile,
          kind: value,
          version: 31,
          chartTitle: null,
          rightValueAxisBounds: null,
          seriesCount: 2,
        };
        const configure = (data, group) => {
          data.plot_settings[0].grouping.value = group;
          if (spatial) {
            camera(data);
            data.view_3d.rotation_x.value = 15;
            data.view_3d.rotation_y.value = 20;
            data.plot_settings[0].spatial = { gap_depth: { node: 6, value: 150 }, shape: null };
          }
        };
        const f = fixture({ ...opts, mutateData: (data) => configure(data, grouping) });
        const capture = f.api.captureHwp5ChartData(0, 9);
        assert.equal(capture.chartKind, expected);
        assert.equal(capture.lineAreaGrouping, grouping);
        await assert.rejects(
          f.api.editHwp5ChartData(capture, [
            { chart_kind: { expected, value: spatial ? 'lineChart' : 'line3DChart' } },
          ]),
          /InvalidChartKindDimension/,
        );
        await withCanvas(f, async () =>
          assert.equal((await f.api.editHwp5ChartData(capture, [change])).nativeCode, 1),
        );
        assert.equal(f.stats().finalBody.witness.profile, profile);
        assert.deepEqual(f.stats().finalBody.rendered.source_xml_sha256, Array(32).fill(7));
        const bad = fixture({ ...opts, mutateData: (data) => configure(data, 'standard') });
        await withCanvas(bad, () =>
          assert.rejects(
            bad.api.editHwp5ChartData(bad.api.captureHwp5ChartData(0, 9), [change]),
            /UnsupportedChart/,
          ),
        );
        assert.equal(bad.canvases.length, 0);
        const wrongProfile = fixture({
          ...opts,
          previewProfile: 'spec24_standard_' + target + suffix + '_literals_v1',
        });
        await assert.rejects(
          wrongProfile.api.editHwp5ChartData(wrongProfile.api.captureHwp5ChartData(0, 9), [change]),
          /InvalidChartLiteralPreview/,
        );
        const noop = fixture({ ...opts, previewProfile: profile, changed: false, code: 2 });
        assert.equal(
          (
            await noop.api.editHwp5ChartData(noop.api.captureHwp5ChartData(0, 9), [
              { chart_kind: { expected, value: expected } },
            ])
          ).nativeCode,
          2,
        );
        assert.equal(noop.stats().finalImage, null);
        for (const version of [29, 30]) {
          const old = fixture({ ...opts, version });
          const observed = old.api.captureHwp5ChartData(0, 9);
          assert.equal(observed.lineAreaGrouping, grouping);
          assert.equal(Object.hasOwn(observed, 'chartKind'), false);
          await assert.rejects(
            old.api.editHwp5ChartData(observed, [change]),
            /UnsupportedChartKindEdit/,
          );
        }
      }
});
