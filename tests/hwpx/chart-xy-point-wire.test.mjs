import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkedChartXYPointCapture,
  checkedChartXYPointChange,
  createHwpxChartXYPointApi,
} from '../../js/hwpx-chart-xy-point.mjs';
import { createHwpxChartXYPointCommands } from '../../web/preview/hwpx-chart-xy-point-commands.mjs';

const prefix = 'hwpx_edit_chart_xy_point_';
const target = { section: 0, wrapper: 9, seriesIdx: 7 };
const observed = {
  schemaVersion: 1,
  leaseKey: '11',
  plotKind: 'bubbleChart',
  scatterStyle: null,
  series: { idx: 7, name: '계열' },
  points: [
    { x: '-0', y: '1.50', size: '-0' },
    { x: '1', y: '4', size: '20' },
  ],
  canAdd: true,
  canRemove: true,
};
const add = { add: { x: '1.00', y: '-2e2', size: '-0' } };
const remove = { remove: { ordinal: 0, expected: observed.points[0] } };

function setup({ observation = observed, status = 1 } = {}) {
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const output = encoder.encode(JSON.stringify(observation));
  const buffers = [];
  const calls = [];
  let rev = 3;
  const editor = {
    historyRevision: () => rev,
    ...createHwpxChartXYPointApi({
      wasm: {
        [prefix + 'version']: () => 1,
        [prefix + 'capture'](section, wrapper, idx) {
          assert.deepEqual([section, wrapper, idx], [0, 9, 7]);
          return 1;
        },
        [prefix + 'apply'](key, keyLen, body, bodyLen) {
          assert.equal(keyLen, buffers[key].length);
          assert.equal(bodyLen, buffers[body].length);
          calls.push([
            'apply',
            decoder.decode(buffers[key]),
            JSON.parse(decoder.decode(buffers[body])),
          ]);
          return status;
        },
        [prefix + 'release'](key, len) {
          assert.equal(len, buffers[key].length);
          calls.push(['release', decoder.decode(buffers[key])]);
          return 1;
        },
        hwpx_edit_output_len: () => output.length,
        hwpx_edit_output_ptr: () => 0,
        hwpx_edit_output_free() {},
      },
      memory: {
        copy: () => output,
        error: () => Error('NativePointDiagnostic'),
        withBytes: (bytes, invoke) => invoke(buffers.push(bytes) - 1, bytes.length),
      },
      check() {},
    }),
  };
  const worker = createHwpxChartXYPointCommands(
    () => editor,
    () => true,
  );
  return { editor, worker, calls, advance: () => ++rev };
}

test('XY point wire retains exact lexical values and axis-dependent tuple shape', () => {
  const capture = checkedChartXYPointCapture(observed);
  assert.deepEqual(checkedChartXYPointChange(add, capture), add);
  assert.deepEqual(checkedChartXYPointChange(remove, capture), remove);
  assert.throws(
    () =>
      checkedChartXYPointChange(
        { remove: { ordinal: 0, expected: { ...remove.remove.expected, x: '0' } } },
        capture,
      ),
    /StaleChartXYPoint/,
  );
  assert.throws(() => checkedChartXYPointChange({ add: { ...add.add, size: '-1' } }, capture));
  assert.throws(() => checkedChartXYPointChange(add, { ...capture, canAdd: false }));
  assert.throws(() => checkedChartXYPointChange({ add: { x: '1', y: '2' } }, capture));
  const scatter = checkedChartXYPointCapture({
    ...observed,
    plotKind: 'scatterChart',
    scatterStyle: 'smooth',
    points: [{ x: '1', y: '2' }],
    canRemove: false,
  });
  assert.throws(() => checkedChartXYPointChange(add, scatter));
  assert.throws(() => checkedChartXYPointChange(remove, scatter));
  assert.deepEqual(checkedChartXYPointChange({ add: { x: '1', y: '2' } }, scatter), {
    add: { x: '1', y: '2' },
  });
});

test('old ABI and mismatched stable series are refused; mismatched Native capture releases', () => {
  const old = createHwpxChartXYPointApi({
    wasm: { [prefix + 'version']: () => 1 },
    memory: {},
    check() {},
  });
  assert.equal(old.chartXYPointVersion(), 0);
  assert.throws(() => old.captureChartXYPoint(target), /ChartXYPointUnavailable/);
  const f = setup({ observation: { ...observed, series: { idx: 8, name: 'other' } } });
  assert.throws(() => f.worker.capture(target), /InvalidChartXYPointWire/);
  assert.deepEqual(f.calls, [['release', '11']]);
});

test('worker refuses stale history; status 3 consumes the exact scoped lease without retry', () => {
  const f = setup();
  const before = f.worker.capture(target);
  f.advance();
  assert.throws(() => f.worker.apply(before.capture.leaseKey, add), /StaleChartXYPointCapture/);
  assert.deepEqual(f.calls, [['release', '11']]);
  const uncertain = setup({ status: 3 });
  const { capture } = uncertain.worker.capture(target);
  const outcome = uncertain.worker.apply(capture.leaseKey, remove);
  assert.deepEqual(outcome, {
    nativeCode: 3,
    application: 'unknown',
    changed: null,
    error: 'NativePointDiagnostic',
  });
  assert.deepEqual(uncertain.calls, [['apply', '11', { schemaVersion: 1, ...remove }]]);
  assert.throws(() => uncertain.worker.apply(capture.leaseKey, remove), /StaleChartXYPointCapture/);
});
