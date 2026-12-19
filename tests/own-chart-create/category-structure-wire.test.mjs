import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkedHwp5ChartCategoryCapture,
  checkedHwp5ChartCategoryChange,
  createHwp5ChartCategoryStructureApi,
} from '../../js/hwp5-chart-category-structure.mjs';
import { createHwp5ChartCategoryCommands } from '../../web/preview/hwp5-chart-category-command.mjs';
import { createHwp5ChartCategoryStructureEditor } from '../../packages/core/src/commands/hwp5-chart-category-structure.ts';
import { surfaceOperation } from '../../packages/core/src/commands/surface-protocol.ts';
import { context, model, camera } from '../hwpx/chart-family-model.mjs';

const prefix = 'hwp5_edit_chart_category_structure_';
const target = { section: 1, controlNode: 9 };
const capture = {
  profile: 'spec24_clustered_column_literals_v1',
  categories: ['첫째', '둘째', '셋째'],
  series: [
    { seriesNode: 3, plotNode: 2, name: '하나' },
    { seriesNode: 4, plotNode: 2, name: '둘' },
  ],
  minCategories: 1,
  maxCategories: 4,
};
const append = {
  kind: 'append_category',
  label: '추가 &😀',
  values: [
    { seriesNode: 3, value: '1.50' },
    { seriesNode: 4, value: '-0' },
  ],
};
const remove = { kind: 'remove_category', categoryIndex: 1, expectedLabel: '둘째' };

function setup({
  version = 1,
  failAllocation,
  observed = capture,
  kind = 'barChart',
  grouping = 'clustered',
} = {}) {
  const data = model(kind, [
    [2, 3, 4],
    [1, 2, 1],
  ]);
  if (kind === 'barChart') data.plot_settings[0].direction = { node: 4, value: 'col' };
  data.plot_settings[0].grouping = { node: 5, value: grouping };
  if (kind === 'bar3DChart') {
    data.plot_settings[0].direction = { node: 4, value: 'bar' };
    data.plot_settings[0].spatial = {
      gap_depth: { node: 6, value: 150 },
      shape: { node: 7, value: 'box' },
    };
    camera(data);
    data.view_3d.rotation_x.value = 15;
    data.view_3d.rotation_y.value = 20;
  }

  const hash = Array(32).fill(9);
  const pixels = 192;
  const packet = {
    schemaVersion: 1,
    scope: 'hwp5-chart-category-structure-preview',
    executionAuthority: false,
    changed: true,
    profile: observed.profile,
    pixel_width: pixels,
    pixel_height: pixels,
    xml_sha256: hash,
    data,
  };
  let next = 0,
    current,
    rev = 5,
    canvas = 0,
    alloc = 0;
  const calls = [],
    buffers = new Map();
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  const read = (id) => JSON.parse(dec.decode(buffers.get(id)));
  const wasm = {
    hwp5_edit_history_revision: () => rev,
    [prefix + 'version']: () => version,
    [prefix + 'capture'](section, node) {
      assert.deepEqual([section, node], [1, 9]);
      current = {
        schemaVersion: 1,
        leaseKey: '8',
        ...observed,
        pixelWidth: pixels,
        pixelHeight: pixels,
      };
      return 1;
    },
    [prefix + 'preview'](ptr, length) {
      calls.push(['preview', read(ptr)]);
      assert.equal(length, buffers.get(ptr).length);
      current = packet;
      return 1;
    },
    [prefix + 'commit'](ptr, length, png, size) {
      assert.equal(length, buffers.get(ptr).length);
      assert.equal(size, buffers.get(png).length);
      calls.push(['commit', read(ptr)]);
      rev++;
      return 1;
    },
    [prefix + 'release'](ptr, length) {
      assert.equal(length, buffers.get(ptr).length);
      calls.push(['release', read(ptr)]);
      return 1;
    },
  };
  let epoch = 9007199254740992n;
  const editor = {
    historyRevision: () => rev,
    ...createHwp5ChartCategoryStructureApi({
      wasm,
      memory: {
        withBytes(bytes, invoke) {
          if (++alloc === failAllocation) throw Error('OutOfMemory');
          const id = ++next;
          buffers.set(id, bytes);
          try {
            return invoke(id, bytes.length);
          } finally {
            buffers.delete(id);
          }
        },
      },
      check() {},
      sourceEpoch: (section) => {
        assert.equal(section, target.section);
        return String(epoch);
      },
      output(invoke) {
        assert.equal(invoke(), 1);
        return { bytes: enc.encode(JSON.stringify(current)) };
      },
      u32: (value) => value,
      canvasProvider: {
        createCanvas() {
          canvas++;
          const png = new Uint8Array(33);
          png.set([137, 80, 78, 71, 13, 10, 26, 10]);
          png.set(enc.encode('IHDR'), 12);
          const dv = new DataView(png.buffer);
          dv.setUint32(8, 13);
          dv.setUint32(16, pixels);
          dv.setUint32(20, pixels);
          return {
            getContext: () => context().ctx,
            convertToBlob: () => new Blob([png], { type: 'image/png' }),
          };
        },
      },
    }),
  };
  const worker = createHwp5ChartCategoryCommands(
    () => editor,
    () => true,
  );
  const begin = () => worker.handle({ kind: 'hwp5-chart-category-capture', ...target });
  return {
    editor,
    renewEpoch: () => {
      epoch++;
    },
    worker,
    begin,
    calls,
    packet,
    hash,
    buffers,
    canvases: () => canvas,
  };
}

test('category wire checks row order and witnessed labels without changing numeric strings', () => {
  const observed = checkedHwp5ChartCategoryCapture(capture);
  assert.deepEqual(observed, capture);
  assert.deepEqual(checkedHwp5ChartCategoryChange(append, observed), append);
  assert.deepEqual(checkedHwp5ChartCategoryChange(remove, observed), remove);
  assert.throws(() =>
    checkedHwp5ChartCategoryChange({ ...append, values: [...append.values].reverse() }, observed),
  );
  assert.throws(() => checkedHwp5ChartCategoryChange({ ...remove, expectedLabel: '' }, observed));
  assert.throws(() => checkedHwp5ChartCategoryChange(remove, { ...observed, minCategories: 3 }));
  assert.throws(() => checkedHwp5ChartCategoryChange(append, { ...observed, maxCategories: 3 }));
});

test('category ABI is optional and candidate profile/size/hash are bound before Native commit', async () => {
  const legacy = setup({ version: 2 });
  assert.equal(legacy.editor.hwp5ChartCategoryStructureVersion(), 0);
  assert.throws(legacy.begin, /Unavailable/);
  for (const change of [append, remove]) {
    const f = setup();
    const result = f.begin();
    assert.deepEqual(result.capture, capture);
    assert.equal(Object.hasOwn(result.capture, 'leaseKey'), false);
    const message = { kind: 'hwp5-chart-category-apply', key: result.key, change };
    assert.equal((await f.worker.apply(message)).application, 'applied');
    const body = { schemaVersion: 1, leaseKey: '8', change };
    assert.deepEqual(f.calls, [
      ['preview', body],
      ['commit', { ...body, candidateXmlSha256: f.hash }],
    ]);
    await assert.rejects(f.worker.apply(message), /StaleChartCategoryCapture/);
    assert.equal(f.buffers.size, 0);
  }
});

test('category rejects bad profile/scope/dimensions or no-op preview and releases lease', async () => {
  for (const invalid of [
    { profile: 'other' },
    { scope: 'hwp5-chart-series-structure-preview' },
    { pixel_width: 191 },
    { changed: false },
  ]) {
    const f = setup();
    Object.assign(f.packet, invalid);
    const before = f.begin();
    await assert.rejects(
      f.worker.apply({ kind: 'hwp5-chart-category-apply', key: before.key, change: append }),
      /InvalidChartCreatePreview/,
    );
    assert.equal(f.canvases(), 0);
    assert.deepEqual(
      f.calls.map(([kind]) => kind),
      ['preview', 'release'],
    );
  }
});

test('category PNG or request allocation errors release the unconsumed Native capture', async () => {
  for (const failAllocation of [2, 3]) {
    const f = setup({ failAllocation });
    const before = f.begin();
    await assert.rejects(
      f.worker.apply({ kind: 'hwp5-chart-category-apply', key: before.key, change: append }),
      /OutOfMemory/,
    );
    assert.deepEqual(
      f.calls.map(([kind]) => kind),
      ['preview', 'release'],
    );
    assert.equal(f.buffers.size, 0);
  }
});

test('category Core binds chart and literal profile, exact handles and mutation classification', async () => {
  const state = {
    status: 'ready',
    token: {},
    nativeHistoryRevision: 5,
    nativeHistoryStats: { protocolVersion: 2 },
    content: { format: 'hwp5', hwp5ChartCategoryStructureAvailable: true },
  };
  const f = setup();
  const calls = [];
  const editor = createHwp5ChartCategoryStructureEditor({
    getEditorState: () => state,
    readResource: async (message) => f.worker.handle(message),
    requestExperimental: async (message) => {
      calls.push(message);
      const outcome = await f.worker.apply(message);
      return {
        status:
          outcome.application === 'applied' ? 'committed-with-snapshot' : 'rejected-unapplied',
        state,
      };
    },
  });
  const source = {
    state,
    target,
    profile: capture.profile,
    literals: { categories: capture.categories },
  };
  await assert.rejects(
    editor.capture({ ...source, profile: 'different' }),
    /StaleChartCategoryCapture/,
  );
  const before = await editor.capture(source);
  assert.equal(editor.current(before), true);
  await assert.rejects(editor.apply({ ...before }, append), /StaleChartCategoryCapture/);
  assert.equal((await editor.apply(before, append)).status, 'committed-with-snapshot');
  assert.equal(surfaceOperation(calls[0].kind), 'mutation');
  assert.equal(surfaceOperation('hwp5-chart-category-capture'), 'read');
});

test('grouped category preview keeps the grouping from the capture profile', async () => {
  const observed = { ...capture, profile: 'spec24_stacked_area_literals_v1' };
  const f = setup({ observed, kind: 'areaChart', grouping: 'stacked' });
  const { key } = f.begin();
  assert.equal(
    (await f.worker.apply({ kind: 'hwp5-chart-category-apply', key, change: append })).application,
    'applied',
  );
  const bad = setup({ observed, kind: 'areaChart', grouping: 'standard' });
  const stale = bad.begin();
  await assert.rejects(
    bad.worker.apply({ kind: 'hwp5-chart-category-apply', key: stale.key, change: append }),
    /UnsupportedChartCreatePreviewKind/,
  );
  assert.equal(bad.canvases(), 0);
});

test('grouped 3D bar category preview keeps its observed grouping', async () => {
  const observed = { ...capture, profile: 'spec24_stacked_bar_3d_literals_v1' };
  for (const grouping of ['stacked', 'clustered']) {
    const f = setup({ observed, kind: 'bar3DChart', grouping });
    const { key } = f.begin();
    const pending = f.worker.apply({ kind: 'hwp5-chart-category-apply', key, change: append });
    if (grouping === 'stacked') assert.equal((await pending).application, 'applied');
    else await assert.rejects(pending, /UnsupportedChartCreatePreviewKind/);
  }
});

test('undo to the same revision expires the category capture', async () => {
  const { editor, renewEpoch, calls } = setup();
  const capture = editor.captureHwp5ChartCategories(target.section, target.controlNode);
  assert.equal(editor.isHwp5ChartCategoriesCurrent(capture), true);
  renewEpoch();
  assert.equal(editor.isHwp5ChartCategoriesCurrent(capture), false);
  await assert.rejects(
    editor.editHwp5ChartCategories(capture, append),
    /StaleChartCategoryCapture/,
  );
  assert.deepEqual(calls, []);
});
