import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHwp5CurrentReferenceApi } from '../../js/hwp5-current-references.mjs';
import {
  HWP5_CHART_CREATE_PROFILE as profile,
  checkedHwp5ChartCreateOptions,
} from '../../js/hwp5-chart-create.mjs';
import { chartFamilyFieldNames } from '../../js/chart-family-display-settings.mjs';
import { camera, model, proposed, context } from '../hwpx/chart-family-model.mjs';
import {
  HWP5_HORIZONTAL_BAR_CHART_CREATE_PROFILE as horizontalProfile,
  HWP5_STACKED_COLUMN_CHART_CREATE_PROFILE as stackedProfile,
  HWP5_LINE_CHART_CREATE_PROFILE as lineProfile,
  HWP5_PIE_CHART_CREATE_PROFILE as pieProfile,
  HWP5_DOUGHNUT_CHART_CREATE_PROFILE as doughnutProfile,
  HWP5_AREA_CHART_CREATE_PROFILE as areaProfile,
  HWP5_SCATTER_CHART_CREATE_PROFILE as scatterProfile,
  HWP5_BUBBLE_CHART_CREATE_PROFILE as bubbleProfile,
} from '../../js/hwp5-chart-create-profiles.mjs';
const encoder = new TextEncoder(),
  decoder = new TextDecoder();
const png = new Uint8Array(
  readFileSync(
    new URL('../../src/hwp5/chart/test_fixtures/create-transport-bars-64.png', import.meta.url),
  ),
);
const options = () => ({
  profile,
  width: 12000,
  height: 12000,
  categories: ['One', 'Two', 'Three'],
  series: [{ name: 'Own', values: [10, 20, 30] }],
  preview: { width: 64, height: 64 },
});
function harness({
  version = 1,
  authoringProfile = profile,
  previewKind = 'barChart',
  direction = 'col',
  grouping = ['barChart', 'bar3DChart'].includes(previewKind) ? 'clustered' : 'standard',
  cameraRotation = previewKind === 'pie3DChart' ? 30 : 15,
  series = options().series,
  scatterStyle = 'marker',
  ofPieType = 'pie',
  ofPieSplit = 'auto',
  title,
  titleVersion,
  previewTitle = title,
  pixels = 64,
} = {}) {
  let next = 64,
    closed = false,
    epoch = '1',
    diagnostic = 'NativeRefused',
    calls = 0,
    allocations = 0,
    applyCode = 1,
    cleanup = false,
    cleanupOnce = false;
  const mockPng = png.slice();
  // The stand-in encoder reports the raster dimensions. Native decoding is outside this test.
  const header = new DataView(mockPng.buffer);
  header.setUint32(16, pixels);
  header.setUint32(20, pixels);
  const allocated = new Map();
  let outputBytes;
  const release = (ptr) => {
    allocated.delete(ptr);
    if (cleanup && cleanupOnce) {
      cleanupOnce = false;
      throw Error('CleanupFault');
    }
  };
  const mem = {
    withBytes(bytes, action) {
      allocations++;
      const ptr = next;
      next += bytes.length + 16;
      allocated.set(ptr, bytes.slice());
      try {
        return action(ptr, bytes.length);
      } finally {
        release(ptr);
      }
    },
    error: () => Error(diagnostic),
  };
  const parse = (ptr) => JSON.parse(decoder.decode(allocated.get(ptr)));
  const currentRef = { epoch, kind: 'original', section: 0, id: '0', row: 0, column: 0 };
  const scatter = previewKind === 'scatterChart';
  const bubble = previewKind === 'bubbleChart';
  const display = model(
    scatter ? 'bubbleChart' : previewKind,
    series.map((row) => row.values),
    previewKind === 'doughnutChart' ? options().categories : null,
  );
  if (scatter) {
    const bindings = display.bindings.filter(({ role }) => role !== 'bubble_size');
    display.plots[0].kind = 'scatterChart';
    display.plot_settings[0].scatter_style = { node: 4, value: scatterStyle };
    display.points = bindings.map(({ point }) => display.points[point]);
    display.bindings = bindings.map((binding, point) => ({ ...binding, point }));
  }
  if (scatter || bubble) {
    for (const binding of display.bindings) {
      const point = display.points[binding.point];
      const row = series[display.plots[0].series_nodes.indexOf(binding.series_node)];
      if (binding.role === 'x') point.value = String(row.x_values[point.index]);
      if (binding.role === 'bubble_size') point.value = String(row.bubble_sizes[point.index]);
    }
  }
  delete display.host;
  delete display.pair;
  if (['barChart', 'bar3DChart'].includes(previewKind))
    display.plot_settings[0].direction = { node: 4, value: direction };
  display.plot_settings[0].grouping = {
    node: 5,
    value: grouping,
  };
  if (scatter || bubble) display.plot_settings[0].grouping = null;
  if (['bar3DChart', 'line3DChart', 'area3DChart'].includes(previewKind)) {
    camera(display);
    display.view_3d.rotation_x.value = cameraRotation;
    display.view_3d.rotation_y.value = 20;
    display.plot_settings[0].spatial = {
      gap_depth: { node: 6, value: 150 },
      shape: previewKind === 'bar3DChart' ? { node: 7, value: 'box' } : null,
    };
  }
  if (bubble || previewKind === 'doughnutChart') {
    Object.assign(
      display.plot_settings[0],
      Object.fromEntries(chartFamilyFieldNames.map((name) => [name, null])),
    );
    proposed(display);
  }
  if (['pieChart', 'pie3DChart', 'doughnutChart', 'ofPieChart'].includes(previewKind)) {
    display.axes = [];
    display.axis_links = [];
    display.plot_settings[0].axis_references = [];
    display.plot_settings[0].grouping = null;
    display.plot_settings[0].vary_colors = { node: 4, value: true };
    display.plot_settings[0].first_slice_angle = ['pie3DChart', 'ofPieChart'].includes(previewKind)
      ? null
      : { node: 5, value: 0 };
    if (previewKind === 'ofPieChart') {
      Object.assign(
        display.plot_settings[0],
        Object.fromEntries(chartFamilyFieldNames.map((name) => [name, null])),
      );
      display.plot_settings[0].of_pie_type = { node: 6, value: ofPieType };
      display.plot_settings[0].split_type = { node: 7, value: ofPieSplit };
    }
    if (previewKind === 'pie3DChart') {
      camera(display);
      display.view_3d.rotation_x.value = cameraRotation;
      display.view_3d.rotation_y.value = 0;
      display.view_3d.right_angle_axes.value = false;
      display.view_3d.perspective = { node: 956, value: 30 };
    }
  }
  if (previewTitle !== undefined) {
    display.rich_text = [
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
  const categories = scatter || bubble ? [] : options().categories;
  const wireData = {
    categories,
    series: series.map(({ name, values, x_values, bubble_sizes }) => ({
      name,
      values: values.map(String),
      ...(x_values ? { x_values: x_values.map(String) } : {}),
      ...(bubble_sizes ? { bubble_sizes: bubble_sizes.map(String) } : {}),
    })),
  };
  const wasm = {
    hwp5_edit_current_references(_section, _first, _count) {
      outputBytes = encoder.encode(
        JSON.stringify({ version: 1, total: 1, first: 0, references: [{ ...currentRef, epoch }] }),
      );
      return 1;
    },
    hwp5_edit_copy_current_text(ptr, _size) {
      if (parse(ptr).epoch !== epoch) {
        diagnostic = 'StaleCurrentReference';
        return 0;
      }
      outputBytes = new Uint8Array([13, 0]);
      return 1;
    },
    hwp5_edit_splice_current() {
      return 1;
    },
    hwp5_edit_chart_create_profile_version() {
      return version;
    },
    ...(titleVersion === undefined ? {} : { hwp5_edit_chart_create_title_version: titleVersion }),
    hwp5_edit_chart_create_preview(rp, rs, p, _n) {
      assert.equal(parse(rp).epoch, epoch);
      assert.equal(parse(p).profile, authoringProfile);
      assert.deepEqual(parse(p).data, wireData);
      assert.equal(Object.hasOwn(parse(p), 'title'), title !== undefined);
      assert.equal(parse(p).title, title);
      outputBytes = encoder.encode(
        JSON.stringify({
          schemaVersion: 1,
          scope: 'hwp5-chart-create-preview',
          executionAuthority: false,
          xml_sha256: Array(32).fill(7),
          data: display,
        }),
      );
      return 1;
    },
    hwp5_edit_create_chart_current(rp, rs, p, n, ip, _ins) {
      calls++;
      assert.equal(parse(rp).epoch, epoch);
      const request = parse(p);
      assert.equal(request.profile, authoringProfile);
      assert.deepEqual(request.expected_text_utf16le, [13, 0]);
      assert.deepEqual(request.data, wireData);
      assert.equal(Object.hasOwn(request, 'title'), title !== undefined);
      assert.equal(request.title, title);
      assert.deepEqual(request.source_xml_sha256, Array(32).fill(7));
      assert.deepEqual(allocated.get(ip), mockPng);
      cleanupOnce = true;
      return applyCode;
    },
  };
  const output = (action) => {
    if (action() !== 1) throw mem.error();
    return { bytes: outputBytes.slice() };
  };
  const api = createHwp5CurrentReferenceApi({
    wasm,
    memory: mem,
    check: () => {
      if (closed) throw Error('EditorClosed');
    },
    output,
    success: (n) => assert.equal(n, 1),
    u32: (n) => {
      assert.ok(Number.isInteger(n) && n >= 0);
      return n;
    },
    referenceScope: 'test',
  });
  const reference = api.currentReferences(0).references[0];
  const record = context();
  let canvases = 0;
  const renderer = {
    createCanvas() {
      canvases++;
      return {
        getContext: () => record.ctx,
        convertToBlob: async () => new Blob([mockPng], { type: 'image/png' }),
      };
    },
    current: () => true,
  };
  return {
    api,
    wasm,
    reference,
    request: () => ({
      reference,
      start: 0,
      ...options(),
      preview: { width: pixels, height: pixels },
      profile: authoringProfile,
      categories,
      series,
    }),
    renderer,
    record,
    display,
    allocated,
    calls: () => calls,
    allocations: () => allocations,
    canvases: () => canvases,
    bump: () => {
      epoch = String(BigInt(epoch) + 1n);
    },
    close: () => {
      closed = true;
    },
    code: (n) => {
      applyCode = n;
    },
    cleanup: () => {
      cleanup = true;
    },
    currentRef,
  };
}
test('scoped current creation calls actual shared painter and one atomic Native transport, then frees all buffers', async () => {
  const h = harness();
  const out = await h.api.createChart(h.request(), h.renderer);
  assert.equal(out.application, 'applied');
  assert.equal(out.nativeCode, 1);
  assert.equal(h.calls(), 1);
  assert.ok(h.record.calls.filter(([n]) => n === 'fillRect').length >= 3);
  assert.ok(out.chartPreviewWarnings.includes('SourceStylesNotApplied'));
  assert.equal(h.allocated.size, 0);
});
test('readonly preview returns Native values without canvas or create entry', () => {
  const h = harness();
  const wire = h.api.chartCreatePreview(h.request());
  assert.equal(JSON.parse(decoder.decode(wire)).executionAuthority, false);
  assert.equal(h.calls(), 0);
  assert.equal(h.canvases(), 0);
  assert.equal(h.allocated.size, 0);
});
test('older ABI, wrong arity and wrong profile never advertise or execute creation', async () => {
  for (const mutate of [
    (h) => {
      delete h.wasm.hwp5_edit_create_chart_current;
    },
    (h) => {
      h.wasm.hwp5_edit_create_chart_current = () => 1;
    },
    (h) => {
      h.wasm.hwp5_edit_chart_create_profile_version = () => 0xffffffff;
    },
  ]) {
    const h = harness();
    mutate(h);
    assert.equal(h.api.supportsChartCreationAbi(), false);
    await assert.rejects(
      h.api.createChart(h.request(), h.renderer),
      /InlineObjectInsertionUnavailable/,
    );
    assert.equal(h.calls(), 0);
  }
});
test('a reference from another editor is refused before Native preview or paint', async () => {
  const h = harness(),
    other = harness();
  await assert.rejects(
    h.api.createChart({ ...h.request(), reference: other.reference }, h.renderer),
    /InvalidCurrentReferenceScope/,
  );
  assert.equal(h.canvases(), 0);
  assert.equal(h.calls(), 0);
});
test('created-cell owner cannot become a body caret creation', async () => {
  const h = harness();
  h.currentRef.kind = 'cell';
  h.currentRef.id = '5';
  const ref = h.api.currentReferences(0).references[0];
  await assert.rejects(
    h.api.createChart({ ...h.request(), reference: ref }, h.renderer),
    /UnsupportedChartInsertOwner/,
  );
  assert.equal(h.calls(), 0);
});
test('epoch change while encoding discards PNG and never enters Native mutation', async () => {
  const h = harness();
  h.renderer.createCanvas = () => ({
    getContext: () => h.record.ctx,
    convertToBlob: async () => {
      h.bump();
      return new Blob([png], { type: 'image/png' });
    },
  });
  await assert.rejects(h.api.createChart(h.request(), h.renderer), /StaleChartCreatePreview/);
  assert.equal(h.calls(), 0);
  assert.equal(h.allocated.size, 0);
});
test('closed editor and host capture invalidation during raster encoding both refuse without mutation', async () => {
  for (const invalidate of [
    (h) => h.close(),
    (h) => {
      h.renderer.current = () => false;
    },
  ]) {
    const h = harness();
    h.renderer.createCanvas = () => ({
      getContext: () => h.record.ctx,
      convertToBlob: async () => {
        invalidate(h);
        return new Blob([png], { type: 'image/png' });
      },
    });
    await assert.rejects(h.api.createChart(h.request(), h.renderer), /StaleChartCreatePreview/);
    assert.equal(h.calls(), 0);
  }
});
test('poison and Native refusal outcomes remain distinct, without retry', async () => {
  for (const [code, application] of [
    [0, 'unapplied'],
    [3, 'unknown'],
  ]) {
    const h = harness();
    h.code(code);
    const out = await h.api.createChart(h.request(), h.renderer);
    assert.equal(out.application, application);
    assert.equal(out.nativeCode, code);
    assert.equal(h.calls(), 1);
  }
});
test('cleanup failure after primitive success keeps applied outcome and cannot retry', async () => {
  const h = harness();
  h.cleanup();
  const out = await h.api.createChart(h.request(), h.renderer);
  assert.equal(out.application, 'applied');
  assert.equal(out.cleanupError, 'CleanupFault');
  assert.equal(h.calls(), 1);
  assert.equal(h.allocated.size, 0);
});
test('profile, aspect, accessor and extra raster payload admission are strict and owned', () => {
  assert.throws(
    () => checkedHwp5ChartCreateOptions({ ...options(), profile: 'auto' }),
    /UnsupportedChartCreateProfile/,
  );
  assert.throws(
    () => checkedHwp5ChartCreateOptions({ ...options(), preview: { width: 128, height: 64 } }),
    /InvalidHwp5ChartPreviewAspect/,
  );
  assert.throws(
    () => checkedHwp5ChartCreateOptions({ ...options(), png }),
    /InvalidInlineObjectRequest/,
  );
  const o = options();
  Object.defineProperty(o, 'series', {
    get() {
      throw Error('AccessorInvoked');
    },
    enumerable: true,
  });
  assert.throws(() => checkedHwp5ChartCreateOptions(o), /InvalidInlineObjectRequest/);
  const initial = options(),
    owned = checkedHwp5ChartCreateOptions(initial);
  initial.series[0].values[0] = 999;
  assert.equal(owned.series[0].values[0], 10);
  assert.ok(Object.isFrozen(owned.series[0].values));
});

test('normal document sizes use nearest-pixel preview without changing document geometry', () => {
  const base = { ...options(), width: 20001, height: 12000, preview: { width: 270, height: 162 } };
  const out = checkedHwp5ChartCreateOptions(base);
  assert.equal(out.width, 20001);
  assert.equal(out.height, 12000);
  assert.deepEqual(out.preview, { width: 270, height: 162 });
  assert.throws(
    () => checkedHwp5ChartCreateOptions({ ...base, preview: { width: 270, height: 163 } }),
    /InvalidHwp5ChartPreviewAspect/,
  );
  const tall = checkedHwp5ChartCreateOptions({
    ...base,
    width: 12000,
    height: 20001,
    preview: { width: 162, height: 270 },
  });
  assert.equal(tall.width, 12000);
  assert.equal(tall.height, 20001);
});

test('line creation on profile v2 uses the same kind and XML digest for painting and commit', async () => {
  const h = harness({ version: 2, authoringProfile: lineProfile, previewKind: 'lineChart' });
  assert.equal(h.api.chartCreateProfileVersion(), 2);
  const out = await h.api.createChart(h.request(), h.renderer);
  assert.equal(out.application, 'applied');
  assert.equal(h.calls(), 1);
  assert.equal(h.canvases(), 1);
  assert.ok(h.record.calls.some(([name]) => name === 'lineTo'));
  assert.equal(h.allocated.size, 0);
});
test('old engines and mismatched Native plot output cannot persist a line request', async () => {
  for (const [version, pattern] of [
    [1, /UnsupportedChartCreateProfile/],
    [2, /UnsupportedChartCreatePreviewKind/],
  ]) {
    const h = harness({ version, authoringProfile: lineProfile });
    await assert.rejects(h.api.createChart(h.request(), h.renderer), pattern);
    assert.equal(h.calls(), 0);
    assert.equal(h.canvases(), 0);
    assert.equal(h.allocated.size, 0);
  }
});

test('line input uses the typed cache budget without narrowing the legacy bar budget', () => {
  const series = [{ name: 'First' }, { name: 'Second' }, { name: 'Third' }];
  const input = (categories) => ({
    ...options(),
    categories: Array.from({ length: categories }, (_, i) => String(i)),
    series: series.map(({ name }) => ({ name, values: Array(categories).fill(1) })),
  });
  assert.equal(
    checkedHwp5ChartCreateOptions({ ...input(2730), profile: lineProfile }).categories.length,
    2730,
  );
  assert.throws(
    () => checkedHwp5ChartCreateOptions({ ...input(2731), profile: lineProfile }),
    /ChartPointLimitExceeded/,
  );
  assert.equal(checkedHwp5ChartCreateOptions(input(2731)).categories.length, 2731);
});

test('new horizontal profile paints and commits only the matching native chart', async () => {
  for (const version of [3, 4, 5]) {
    const good = harness({ version, authoringProfile: horizontalProfile, direction: 'bar' });
    assert.equal(good.api.chartCreateProfileVersion(), version);
    assert.equal(
      (await good.api.createChart(good.request(), good.renderer)).application,
      'applied',
    );
    assert.equal(good.calls(), 1);
    assert.equal(good.canvases(), 1);
    assert.equal(good.allocated.size, 0);
  }
  for (const [version, direction, reason] of [
    [1, 'bar', /UnsupportedChartCreateProfile/],
    [2, 'bar', /UnsupportedChartCreateProfile/],
    [3, 'col', /UnsupportedChartCreatePreviewDirection/],
    [0xffffffff, 'bar', /InlineObjectInsertionUnavailable/],
  ]) {
    const wrong = harness({ version, authoringProfile: horizontalProfile, direction });
    await assert.rejects(wrong.api.createChart(wrong.request(), wrong.renderer), reason);
    assert.equal(wrong.calls(), 0);
    assert.equal(wrong.canvases(), 0);
    assert.equal(wrong.allocated.size, 0);
  }
});

test('pie capability4 facade uses shared painter and retains existing atomic PNG transport ownership', async () => {
  const h = harness({ version: 4, authoringProfile: pieProfile, previewKind: 'pieChart' });
  const result = await h.api.createChart(h.request(), h.renderer);
  assert.equal(result.application, 'applied');
  assert.equal(h.calls(), 1);
  assert.equal(h.canvases(), 1);
  assert(h.record.calls.some((call) => call[0] === 'arc'));
  assert.equal(h.allocated.size, 0);
  for (const version of [1, 2, 3]) {
    const old = harness({ version, authoringProfile: pieProfile, previewKind: 'pieChart' });
    await assert.rejects(
      old.api.createChart(old.request(), old.renderer),
      /UnsupportedChartCreateProfile/,
    );
    assert.equal(old.calls(), 0);
    assert.equal(old.canvases(), 0);
    assert.equal(old.allocated.size, 0);
  }
});

test('doughnut requires capability 5 and paints three sectors with a 50% hole', async () => {
  const settings = { authoringProfile: doughnutProfile, previewKind: 'doughnutChart' };
  const old = harness({ ...settings, version: 4 });
  await assert.rejects(
    old.api.createChart(old.request(), old.renderer),
    /UnsupportedChartCreateProfile/,
  );
  assert.equal(old.canvases(), 0);
  assert.equal(old.calls(), 0);

  const h = harness({ ...settings, version: 5 });
  assert.equal((await h.api.createChart(h.request(), h.renderer)).application, 'applied');
  assert.equal(h.calls(), 1);
  assert.equal(h.allocated.size, 0);
  const arcs = h.record.calls.filter(([name]) => name === 'arc');
  assert.equal(arcs.length, 6);
  for (let i = 0; i < arcs.length; i += 2) {
    assert.equal(arcs[i + 1][3], arcs[i][3] / 2);
    assert.equal(arcs[i + 1][6], true);
  }
});

test('doughnut creation rejects nondefault Native circular projection before painting', async () => {
  for (const update of [
    { first_slice_angle: null },
    { first_slice_angle: { node: 5, value: 15 } },
    { hole_size: null },
    { hole_size: { node: 820, value: 51 } },
    { family_unparsed_children: true },
  ]) {
    const h = harness({
      version: 5,
      authoringProfile: doughnutProfile,
      previewKind: 'doughnutChart',
    });
    Object.assign(h.display.plot_settings[0], update);
    await assert.rejects(
      h.api.createChart(h.request(), h.renderer),
      /UnsupportedChartCreatePreviewKind/,
    );
    assert.equal(h.canvases(), 0);
    assert.equal(h.calls(), 0);
    assert.equal(h.allocated.size, 0);
  }
});

test('HWP5 doughnut admits multiple complete rings at version 20 only', async () => {
  const series = [...options().series, { name: 'Other', values: [0, 5, 5] }];
  const settings = { authoringProfile: doughnutProfile, previewKind: 'doughnutChart', series };
  const old = harness({ ...settings, version: 19 });
  await assert.rejects(
    old.api.createChart(old.request(), old.renderer),
    /UnsupportedChartCreateProfile/,
  );
  assert.equal(old.canvases(), 0);
  const h = harness({ ...settings, version: 20 });
  assert.equal((await h.api.createChart(h.request(), h.renderer)).application, 'applied');
  const arcs = h.record.calls.filter(([name]) => name === 'arc');
  assert.equal(arcs.length, 10);
  assert.equal(new Set(arcs.map((arc) => arc[3])).size, 3);
  assert.equal(h.calls(), 1);
  assert.equal(h.allocated.size, 0);
});

test('HWP5 doughnut uses pie amount admission independently on every ring', () => {
  const input = { ...options(), profile: doughnutProfile };
  assert.deepEqual(checkedHwp5ChartCreateOptions(input), input);
  const multiple = { ...input, series: [...input.series, ...input.series] };
  assert.deepEqual(checkedHwp5ChartCreateOptions(multiple), multiple);
  assert.throws(
    () => checkedHwp5ChartCreateOptions({ ...multiple, profile: pieProfile }),
    /InvalidChartCreateShape/,
  );
  for (const values of [
    [0, 0, 0],
    [1, -1, 1],
    [1, Number.MIN_VALUE, 1],
  ]) {
    const series = [{ name: 'Series', values }];
    const pie = () => checkedHwp5ChartCreateOptions({ ...input, profile: pieProfile, series });
    const doughnut = () =>
      checkedHwp5ChartCreateOptions({ ...input, series: [...input.series, ...series] });
    assert.throws(pie, (error) => {
      assert.throws(doughnut, { message: error.message });
      return true;
    });
  }
  assert.throws(() => checkedHwp5ChartCreateOptions({ ...input, holeSize: 50 }));
});

test('capability six creates standard 2D area through the shared painter with multiple series', async () => {
  const config = {
    authoringProfile: areaProfile,
    previewKind: 'areaChart',
    series: [...options().series, { name: 'Second', values: [-3, -2, -1] }],
  };
  for (const [version, grouping, error] of [
    [5, 'standard', /UnsupportedChartCreateProfile/],
    [6, 'stacked', /UnsupportedChartCreatePreviewKind/],
  ]) {
    const refused = harness({ ...config, version, grouping });
    await assert.rejects(refused.api.createChart(refused.request(), refused.renderer), error);
    assert.equal(refused.canvases(), 0);
    assert.equal(refused.calls(), 0);
  }
  const h = harness({ ...config, version: 6 });
  assert.equal((await h.api.createChart(h.request(), h.renderer)).application, 'applied');
  assert.equal(h.canvases(), 1);
  assert.equal(h.calls(), 1);
  assert.equal(h.allocated.size, 0);
  assert.equal(h.record.calls.filter(([name]) => name === 'fill').length, 4);
});

test('HWP5 area requires at least two categories and accepts signed series amounts', () => {
  const input = {
    ...options(),
    profile: areaProfile,
    categories: ['A', 'B'],
    series: [{ name: 'Signed', values: [-3, 5] }],
  };
  assert.deepEqual(checkedHwp5ChartCreateOptions(input), input);
  assert.throws(
    () =>
      checkedHwp5ChartCreateOptions({
        ...input,
        categories: ['A'],
        series: [{ name: 'Signed', values: [-3] }],
      }),
    /InvalidChartAreaCategoryCount/,
  );
});

test('HWP5 scatter preserves explicit signed X/Y across both Native requests and paints markers', async () => {
  const options = {
    authoringProfile: scatterProfile,
    previewKind: 'scatterChart',
    series: [
      { name: 'First', x_values: [-2.5, 8], values: [0.125, -4] },
      { name: 'Second', x_values: [1.2], values: [3] },
    ],
  };
  for (const [version, scatterStyle, error] of [
    [6, 'marker', /UnsupportedChartCreateProfile/],
    [7, 'lineMarker', /UnsupportedChartCreatePreviewKind/],
  ]) {
    const bad = harness({ ...options, version, scatterStyle });
    await assert.rejects(bad.api.createChart(bad.request(), bad.renderer), error);
    assert.equal(bad.canvases(), 0);
    assert.equal(bad.calls(), 0);
  }
  const good = harness({ ...options, version: 7 });
  assert.equal((await good.api.createChart(good.request(), good.renderer)).application, 'applied');
  // One marker for each point. The chart is too small for a legend.
  assert.equal(good.record.calls.filter(([name]) => name === 'fill').length, 3);
  assert.equal(good.calls(), 1);
  assert.equal(good.allocated.size, 0);
});

test('HWP5 scatter options require aligned explicit X/Y without categories or other scatter styles', () => {
  const input = {
    ...options(),
    profile: scatterProfile,
    categories: [],
    series: [{ name: 'S', x_values: [0, 3.5], values: [-1, 2] }],
  };
  const result = checkedHwp5ChartCreateOptions(input);
  assert.deepEqual(result, input);
  assert(Object.isFrozen(result.series[0].x_values));
  for (const patch of [
    { categories: ['A', 'B'] },
    { series: [{ name: 'S', values: [1, 2] }] },
    { series: [{ name: 'S', x_values: [1], values: [1, 2] }] },
    { series: [{ name: 'S', x_values: [Infinity, 2], values: [1, 2] }] },
    { chart: { kind: 'scatterChart', scatter_style: 'line' } },
    { profile },
  ])
    assert.throws(() => checkedHwp5ChartCreateOptions({ ...input, ...patch }));
});

test('HWP5 bubble capability eight transports variable-length XYZ series and paints 2D area-scaled bubbles', async () => {
  const config = {
    authoringProfile: bubbleProfile,
    previewKind: 'bubbleChart',
    series: [
      { name: 'First', x_values: [-2.5, 8], values: [0.125, -4], bubble_sizes: [1, 4] },
      { name: 'Second', x_values: [1.2], values: [3], bubble_sizes: [0] },
    ],
  };
  const old = harness({ ...config, version: 7 });
  await assert.rejects(
    old.api.createChart(old.request(), old.renderer),
    /UnsupportedChartCreateProfile/,
  );
  assert.equal(old.canvases(), 0);
  assert.equal(old.calls(), 0);
  const good = harness({ ...config, version: 8 });
  assert.equal((await good.api.createChart(good.request(), good.renderer)).application, 'applied');
  const arcs = good.record.calls.filter(([name]) => name === 'arc');
  assert.equal(arcs.length, 2);
  assert.equal(arcs[0][3] * 2, arcs[1][3]);
  assert.equal(good.calls(), 1);
  assert.equal(good.allocated.size, 0);

  for (const [key, value] of [
    ['bubble_3d', true],
    ['bubble_scale', 50],
    ['show_negative_bubbles', true],
    ['size_represents', 'w'],
  ]) {
    const refused = harness({ ...config, version: 8 });
    refused.display.plot_settings[0][key].value = value;
    await assert.rejects(
      refused.api.createChart(refused.request(), refused.renderer),
      /UnsupportedChartCreatePreviewKind/,
    );
    assert.equal(refused.canvases(), 0);
    assert.equal(refused.calls(), 0);
  }
  const incomplete = harness({ ...config, version: 8 });
  const bindings = incomplete.display.bindings.filter(
    ({ role, point }) => role !== 'bubble_size' || incomplete.display.points[point].index !== 1,
  );
  incomplete.display.points = bindings.map(({ point }) => incomplete.display.points[point]);
  incomplete.display.bindings = bindings.map((binding, point) => ({ ...binding, point }));
  await assert.rejects(
    incomplete.api.createChart(incomplete.request(), incomplete.renderer),
    /UnsupportedChartCreatePreviewKind/,
  );
  assert.equal(incomplete.canvases(), 0);
  assert.equal(incomplete.calls(), 0);
});

test('HWP5 bubble uses shared triple admission and numeric point limits', () => {
  const row = { name: 'S', x_values: [0, 3.5], values: [-1, 2], bubble_sizes: [0, 8] };
  const input = { ...options(), profile: bubbleProfile, categories: [], series: [row] };
  const result = checkedHwp5ChartCreateOptions(input);
  assert.deepEqual(result, input);
  assert(Object.isFrozen(result.series[0].bubble_sizes));
  for (const patch of [
    { categories: ['A', 'B'] },
    { series: [{ ...row, x_values: [1] }] },
    { series: [{ ...row, bubble_sizes: [1] }] },
    { series: [{ ...row, bubble_sizes: [-1, 2] }] },
    { series: [{ ...row, bubble_sizes: [1, Infinity] }] },
    { profile: scatterProfile },
  ])
    assert.throws(() => checkedHwp5ChartCreateOptions({ ...input, ...patch }));
  const numbers = Array(3000).fill(1);
  assert.throws(
    () =>
      checkedHwp5ChartCreateOptions({
        ...input,
        series: Array(2).fill({
          name: 'S',
          x_values: numbers,
          values: numbers,
          bubble_sizes: numbers,
        }),
      }),
    /ChartPointLimitExceeded/,
  );
});

test('HWP5 styled scatter profiles require exact Native style and preserve the original marker profile', async () => {
  for (const [suffix, scatterStyle] of [
    ['line', 'line'],
    ['line-marker', 'lineMarker'],
    ['smooth', 'smooth'],
    ['smooth-marker', 'smoothMarker'],
  ]) {
    const options = {
      authoringProfile: `spec24-registered-png-presentation-scatter-${suffix}-v1`,
      previewKind: 'scatterChart',
      series: [{ name: 'S', x_values: [-2.5, 8, 1.25], values: [0.125, -4, 3] }],
    };
    for (const [version, style, error] of [
      [9, scatterStyle, /UnsupportedChartCreateProfile/],
      [10, 'marker', /UnsupportedChartCreatePreviewKind/],
    ]) {
      const bad = harness({ ...options, version, scatterStyle: style });
      await assert.rejects(bad.api.createChart(bad.request(), bad.renderer), error);
      assert.equal(bad.canvases(), 0);
      assert.equal(bad.calls(), 0);
    }
    const good = harness({ ...options, version: 10, scatterStyle });
    assert.equal(
      (await good.api.createChart(good.request(), good.renderer)).application,
      'applied',
    );
    const calls = good.record.calls.map(([name]) => name);
    assert.equal(
      calls.filter((name) => name === 'closePath').length,
      scatterStyle.endsWith('Marker') ? 3 : 0,
    );
    assert.equal(calls.includes('bezierCurveTo'), scatterStyle.startsWith('smooth'));
    assert.equal(good.calls(), 1);
  }
});

test('3D column and bar profiles bind exact direction and camera before drawing', async () => {
  for (const [variant, direction] of [
    ['column', 'col'],
    ['bar', 'bar'],
  ]) {
    const options = {
      authoringProfile: `spec24-registered-png-presentation-${variant}-3d-v1`,
      previewKind: 'bar3DChart',
      direction,
      version: 12,
    };
    for (const [patch, error] of [
      [{ version: 11 }, /UnsupportedChartCreateProfile/],
      [{ direction: direction === 'bar' ? 'col' : 'bar' }, /UnsupportedChartCreatePreviewKind/],
      [{ cameraRotation: 20 }, /UnsupportedChartCreatePreviewKind/],
    ]) {
      const invalid = harness({ ...options, ...patch });
      await assert.rejects(invalid.api.createChart(invalid.request(), invalid.renderer), error);
      assert.equal(invalid.canvases(), 0);
      assert.equal(invalid.calls(), 0);
    }
    const good = harness(options);
    assert.equal(
      (await good.api.createChart(good.request(), good.renderer)).application,
      'applied',
    );
    assert(good.record.calls.some(([name]) => name === 'fill'));
  }
});

test('3D pie requires an exact axis-free preview and canonical camera before raster', async () => {
  const options = {
    authoringProfile: 'spec24-registered-png-presentation-pie-3d-v1',
    previewKind: 'pie3DChart',
    version: 13,
  };
  for (const [patch, error] of [
    [{ version: 12 }, /UnsupportedChartCreateProfile/],
    [{ cameraRotation: 20 }, /UnsupportedChartCreatePreviewKind/],
    [{ series: [{ name: 'S', values: [0, 0, 0] }] }, /EmptyPieMagnitude/],
    [{ series: [{ name: 'S', values: [-1, 0, 4] }] }, /InvalidChartNumber/],
  ]) {
    const invalid = harness({ ...options, ...patch });
    await assert.rejects(invalid.api.createChart(invalid.request(), invalid.renderer), error);
    assert.equal(invalid.canvases(), 0);
    assert.equal(invalid.calls(), 0);
  }
  const good = harness(options);
  assert.equal((await good.api.createChart(good.request(), good.renderer)).application, 'applied');
  assert(good.record.calls.some(([name]) => name === 'ellipse'));
});

test('split pie authoring validates aggregate and secondary intervals independently', () => {
  for (const variant of ['pie', 'bar']) {
    const profile = `spec24-registered-png-presentation-${variant}-of-pie-v1`;
    const request = (values) => ({
      ...options(),
      profile,
      categories: values.map((_, index) => String(index)),
      series: [{ name: 'S', values }],
    });
    for (const values of [
      [1, 0, 0],
      [0, 1, 1],
      [1, 2],
      [Number.MAX_VALUE, Number.MAX_VALUE, 0],
    ]) {
      assert.deepEqual(checkedHwp5ChartCreateOptions(request(values)).series[0].values, values);
    }
    assert.throws(() => checkedHwp5ChartCreateOptions(request([1])), /InsufficientOfPiePoints/);
    assert.throws(() => checkedHwp5ChartCreateOptions(request([0, 0])), /EmptyPieMagnitude/);
    assert.throws(
      () => checkedHwp5ChartCreateOptions(request([1, 1e-300, 1])),
      /UnrepresentablePieShare/,
    );
  }
});

test('split charts require the requested secondary type and automatic split before drawing', async () => {
  const rectangles = [];
  for (const ofPieType of ['pie', 'bar']) {
    const options = {
      authoringProfile: `spec24-registered-png-presentation-${ofPieType}-of-pie-v1`,
      previewKind: 'ofPieChart',
      ofPieType,
      version: 14,
    };
    for (const [patch, diagnostic] of [
      [{ version: 13 }, /UnsupportedChartCreateProfile/],
      [{ ofPieType: ofPieType === 'pie' ? 'bar' : 'pie' }, /UnsupportedChartCreatePreviewKind/],
      [{ ofPieSplit: 'pos' }, /UnsupportedChartCreatePreviewKind/],
    ]) {
      const invalid = harness({ ...options, ...patch });
      await assert.rejects(
        invalid.api.createChart(invalid.request(), invalid.renderer),
        diagnostic,
      );
      assert.equal(invalid.canvases(), 0);
      assert.equal(invalid.calls(), 0);
    }
    const good = harness(options);
    assert.equal(
      (await good.api.createChart(good.request(), good.renderer)).application,
      'applied',
    );
    assert(good.record.calls.some(([name]) => name === 'arc'));
    rectangles.push(good.record.calls.filter(([name]) => name === 'fillRect').length);
  }
  assert.equal(rectangles[1] - rectangles[0], 2);
});

test('3D line and area reject changed camera or grouping before painting', async () => {
  for (const [variant, previewKind] of [
    ['line', 'line3DChart'],
    ['area', 'area3DChart'],
  ]) {
    const options = {
      authoringProfile: `spec24-registered-png-presentation-${variant}-3d-v1`,
      previewKind,
      version: 15,
      series: [{ name: 'S', values: [2, -2, 0] }],
    };
    for (const patch of [{ cameraRotation: 20 }, { grouping: 'stacked' }]) {
      const bad = harness({ ...options, ...patch });
      await assert.rejects(
        bad.api.createChart(bad.request(), bad.renderer),
        /UnsupportedChartCreatePreviewKind/,
      );
      assert.equal(bad.canvases(), 0);
      assert.equal(bad.calls(), 0);
    }
    const good = harness(options);
    assert.equal(
      (await good.api.createChart(good.request(), good.renderer)).application,
      'applied',
    );
    assert(good.record.calls.some(([name]) => name === 'lineTo'));
  }
});

test('old title ABI rejects preview and create before reference or Native buffer allocation', async () => {
  for (const titleVersion of [undefined, () => 2, (_unexpected) => 1]) {
    const h = harness({ titleVersion });
    const initial = h.allocations();
    assert.equal(h.api.chartCreateTitleVersion(), 0);
    const request = { ...h.request(), title: ' A ' };
    assert.throws(() => h.api.chartCreatePreview(request), /ChartCreateTitleUnavailable/);
    await assert.rejects(h.api.createChart(request, h.renderer), /ChartCreateTitleUnavailable/);
    assert.equal(h.allocations(), initial);
    assert.equal(h.canvases(), 0);
    assert.equal(h.calls(), 0);
    assert.equal((await h.api.createChart(h.request(), h.renderer)).application, 'applied');
  }
});

for (const [authoringProfile, previewKind, grouping] of [
  [profile, 'barChart', 'clustered'],
  [pieProfile, 'pieChart', 'standard'],
  [stackedProfile, 'barChart', 'stacked'],
]) {
  test(`authored ${previewKind} ${grouping} uses exact title in preview and commits the painted XML hash`, async () => {
    const title = ' A ';
    const h = harness({
      title,
      titleVersion: () => 1,
      authoringProfile,
      previewKind,
      grouping,
      version: 19,
      pixels: 192,
    });
    assert.equal(h.api.chartCreateTitleVersion(), 1);
    const out = await h.api.createChart({ ...h.request(), title }, h.renderer);
    assert.equal(out.application, 'applied');
    assert.ok(h.record.calls.some(([method, label]) => method === 'fillText' && label === title));
    assert.equal(h.calls(), 1);
    assert.equal(h.allocated.size, 0);
  });
}

test('mismatched Native title is refused ahead of PNG drawing and current mutation', async () => {
  const title = '  A ';
  for (const previewTitle of ['A', '  _x0041_ ']) {
    const h = harness({ title, previewTitle, titleVersion: () => 1 });
    await assert.rejects(
      h.api.createChart({ ...h.request(), title }, h.renderer),
      /ChartCreatePreviewTitleMismatch/,
    );
    assert.equal(h.canvases(), 0);
    assert.equal(h.calls(), 0);
    assert.equal(h.allocated.size, 0);
  }
});

test('grouped linear and 3D box authoring binds all twelve profiles before raster and commit', async () => {
  for (const [type, previewKind, direction] of [
    ['column-3d', 'bar3DChart', 'col'],
    ['bar-3d', 'bar3DChart', 'bar'],
    ['line', 'lineChart'],
    ['area', 'areaChart'],
    ['line-3d', 'line3DChart'],
    ['area-3d', 'area3DChart'],
  ])
    for (const [prefix, grouping] of [
      ['stacked', 'stacked'],
      ['percent-stacked', 'percentStacked'],
    ]) {
      const config = {
        version: 21,
        previewKind,
        direction,
        grouping,
        authoringProfile: `spec24-registered-png-presentation-${prefix}-${type}-v1`,
        series: [
          { name: 'First', values: [3, -2, 0] },
          { name: 'Second', values: [4, -5, 6] },
        ],
      };
      for (const [override, reason] of [
        [{ version: 20 }, /UnsupportedChartCreateProfile/],
        [
          { grouping: grouping === 'stacked' ? 'percentStacked' : 'stacked' },
          /UnsupportedChartCreatePreviewKind/,
        ],
        ...(direction
          ? [
              [
                { direction: direction === 'bar' ? 'col' : 'bar' },
                /UnsupportedChartCreatePreviewKind/,
              ],
            ]
          : []),
        ...(type.endsWith('3d')
          ? [[{ cameraRotation: 25 }, /UnsupportedChartCreatePreviewKind/]]
          : []),
      ]) {
        const h = harness({ ...config, ...override });
        await assert.rejects(h.api.createChart(h.request(), h.renderer), reason);
        assert.equal(h.canvases(), 0);
        assert.equal(h.calls(), 0);
        assert.equal(h.allocated.size, 0);
      }
      const h = harness(config);
      assert.equal(
        (await h.api.createChart(h.request(), h.renderer)).application,
        'applied',
        config.authoringProfile,
      );
      assert.equal(h.canvases(), 1);
      assert.equal(h.calls(), 1);
      assert.equal(h.allocated.size, 0);
    }
});
