import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkedHwp5ChartPointCapture,
  checkedHwp5ChartPointChange,
  createHwp5ChartPointStructureApi,
} from '../../js/hwp5-chart-point-structure.mjs';
import { createHwp5ChartPointCommands } from '../../web/preview/hwp5-chart-point-command.mjs';
import { context, model } from '../hwpx/chart-family-model.mjs';

const prefix = 'hwp5_edit_chart_point_structure_';
const target = { section: 1, controlNode: 9 };
const capture = {
  profile: 'spec24_marker_scatter_literals_v1',
  series: [
    {
      seriesNode: 10,
      name: '계열',
      points: [
        { x: '-0', y: '2.50' },
        { x: '2', y: '3' },
      ],
      minPoints: 1,
      maxPoints: 4096,
    },
  ],
};
const append = { kind: 'append_point', seriesNode: 10, point: { x: '-0', y: '4.00' } };
const remove = {
  kind: 'remove_point',
  seriesNode: 10,
  pointIndex: 0,
  expected: capture.series[0].points[0],
};

function setup({ version = 1, failAllocation } = {}) {
  const data = model('bubbleChart', [[2, 3, 4]]);
  data.plots[0].kind = 'scatterChart';
  data.plot_settings[0].scatter_style = { node: 4, value: 'marker' };
  const bindings = data.bindings.filter(({ role }) => role !== 'bubble_size');
  data.points = bindings.map(({ point }) => data.points[point]);
  data.bindings = bindings.map((binding, point) => ({ ...binding, point }));
  const hash = Array(32).fill(9);
  const pixels = 192;
  const packet = {
    schemaVersion: 1,
    scope: 'hwp5-chart-point-structure-preview',
    executionAuthority: false,
    changed: true,
    profile: capture.profile,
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
        ...capture,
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
    ...createHwp5ChartPointStructureApi({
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
  const worker = createHwp5ChartPointCommands(
    () => editor,
    () => true,
  );
  const begin = () => worker.handle({ kind: 'hwp5-chart-point-capture', ...target });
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

test('point witness uses lexical tuples and the selected series floor', () => {
  const observed = checkedHwp5ChartPointCapture(capture);
  assert.deepEqual(checkedHwp5ChartPointChange(append, observed), append);
  assert.deepEqual(checkedHwp5ChartPointChange(remove, observed), remove);
  assert.throws(() =>
    checkedHwp5ChartPointChange({ ...remove, expected: { x: '0', y: '2.50' } }, observed),
  );
  assert.throws(() =>
    checkedHwp5ChartPointChange({ ...append, point: { ...append.point, size: '3' } }, observed),
  );
  assert.throws(() => checkedHwp5ChartPointChange({ ...append, seriesNode: 999 }, observed));
  const bubble = {
    ...capture,
    profile: 'spec24_standard_bubble_literals_v1',
    series: [
      {
        ...capture.series[0],
        points: capture.series[0].points.map((point) => ({ ...point, size: '-0' })),
      },
    ],
  };
  assert.deepEqual(checkedHwp5ChartPointCapture(bubble), bubble);
  assert.throws(() => checkedHwp5ChartPointChange(append, bubble));
  assert.throws(() =>
    checkedHwp5ChartPointChange({ ...append, point: { ...append.point, size: '-3' } }, bubble),
  );
  const line = {
    ...capture,
    profile: 'spec24_line_scatter_literals_v1',
    series: [{ ...capture.series[0], minPoints: 2 }],
  };
  assert.throws(() => checkedHwp5ChartPointChange(remove, checkedHwp5ChartPointCapture(line)));
});

test('point ABI is optional and candidate profile/size/hash are bound before Native commit', async () => {
  const legacy = setup({ version: 2 });
  assert.equal(legacy.editor.hwp5ChartPointStructureVersion(), 0);
  assert.throws(legacy.begin, /Unavailable/);
  for (const change of [append, remove]) {
    const f = setup();
    const result = f.begin();
    assert.deepEqual(result.capture, capture);
    assert.equal(Object.hasOwn(result.capture, 'leaseKey'), false);
    const message = { kind: 'hwp5-chart-point-apply', key: result.key, change };
    assert.equal((await f.worker.apply(message)).application, 'applied');
    const body = { schemaVersion: 1, leaseKey: '8', change };
    assert.deepEqual(f.calls, [
      ['preview', body],
      ['commit', { ...body, candidateXmlSha256: f.hash }],
    ]);
    await assert.rejects(f.worker.apply(message), /StaleChartPointCapture/);
    assert.equal(f.buffers.size, 0);
  }
});

test('point preview admits only matching scope, profile and scatter style', async () => {
  for (const invalidate of [
    (packet) => {
      packet.changed = false;
    },
    (packet) => {
      packet.scope = 'hwp5-chart-category-structure-preview';
    },
    (packet) => {
      packet.profile = 'spec24_line_scatter_literals_v1';
    },
    (packet) => {
      packet.data.plot_settings[0].scatter_style.value = 'line';
    },
  ]) {
    const f = setup();
    const { key } = f.begin();
    invalidate(f.packet);
    await assert.rejects(f.worker.apply({ kind: 'hwp5-chart-point-apply', key, change: append }));
    assert.deepEqual(
      f.calls.map(([step]) => step),
      ['preview', 'release'],
    );
    assert.equal(f.canvases(), 0);
    assert.equal(f.buffers.size, 0);
  }
});

test('undo to the same revision expires the point capture', async () => {
  const { editor, renewEpoch, calls } = setup();
  const capture = editor.captureHwp5ChartPoints(target.section, target.controlNode);
  assert.equal(editor.isHwp5ChartPointsCurrent(capture), true);
  renewEpoch();
  assert.equal(editor.isHwp5ChartPointsCurrent(capture), false);
  await assert.rejects(editor.editHwp5ChartPoints(capture, append), /StaleChartPointCapture/);
  assert.deepEqual(calls, []);
});
