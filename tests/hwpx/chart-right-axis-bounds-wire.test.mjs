import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkedHwpxChartRightAxisBounds,
  checkedChartRightAxisBoundsChange,
  createHwpxChartRightAxisBoundsApi,
} from '../../js/hwpx-chart-right-axis-bounds.mjs';
import { createHwpxChartRightAxisBoundsEditor } from '../../packages/core/src/commands/hwpx-chart-right-axis-bounds.ts';
import { createHwpxChartRightAxisBoundsCommands } from '../../web/preview/hwpx-chart-right-axis-bounds-commands.mjs';

const target = { section: 0, wrapper: 7 };
const expected = { minimum: '9e2', maximum: '1700.00' };
const change = { expected, value: { minimum: '850', maximum: '1800' } };
const wireCapture = { schemaVersion: 1, leaseKey: '4', ...expected };
const prefix = 'hwpx_edit_chart_right_axis_bounds_';
const kind = 'hwpx-chart-right-axis-bounds-';

function setup(code, capture = wireCapture) {
  const decoder = new TextDecoder();
  const output = new TextEncoder().encode(JSON.stringify(capture));
  const buffers = [];
  const calls = [];
  let revision = 8;
  const editor = {
    ...createHwpxChartRightAxisBoundsApi({
      wasm: {
        [prefix + 'version']: () => 1,
        [prefix + 'capture'](section, wrapper) {
          assert.deepEqual({ section, wrapper }, target);
          return 1;
        },
        [prefix + 'apply'](key, keyLength, body, bodyLength) {
          assert.equal(keyLength, buffers[key].length);
          assert.equal(bodyLength, buffers[body].length);
          calls.push([
            'apply',
            decoder.decode(buffers[key]),
            JSON.parse(decoder.decode(buffers[body])),
          ]);
          return code;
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
        error: () => Error('AxisBoundsNativeDiagnostic'),
        withBytes: (bytes, invoke) => invoke(buffers.push(bytes) - 1, bytes.length),
      },
      check() {},
    }),
    historyRevision: () => revision,
  };
  const worker = createHwpxChartRightAxisBoundsCommands(
    () => editor,
    () => true,
  );
  return { worker, calls, advance: () => ++revision };
}

test('right-axis bounds require both exact lexical witnesses and separate finite endpoints', () => {
  assert.deepEqual(checkedChartRightAxisBoundsChange(change, expected), change);
  assert.throws(
    () =>
      checkedChartRightAxisBoundsChange(
        { ...change, expected: { ...expected, minimum: '900' } },
        expected,
      ),
    /ExpectedMismatch/,
  );
  for (const value of [
    { minimum: '1', maximum: '1.00000000000000001' },
    { minimum: '2', maximum: '1' },
    { minimum: '0', maximum: '1e309' },
    { minimum: '-1e308', maximum: '1e308' },
    { minimum: ' 1', maximum: '2' },
  ])
    assert.throws(() => checkedHwpxChartRightAxisBounds(value), /InvalidChartCombinationBounds/);
});

test('right-axis optional ABI, stale History and managed outcome classification are independent', () => {
  const unsupported = createHwpxChartRightAxisBoundsApi({
    wasm: { [prefix + 'version']: () => 1 },
    memory: {},
    check() {},
  });
  assert.equal(unsupported.chartRightAxisBoundsVersion(), 0);
  assert.throws(
    () => unsupported.captureChartRightAxisBounds(target),
    /ChartRightAxisBoundsUnavailable/,
  );
  const stale = setup(1);
  stale.worker.capture(target);
  stale.advance();
  assert.throws(() => stale.worker.apply('4', change), /StaleChartRightAxisBoundsCapture/);
  assert.deepEqual(stale.calls, [['release', '4']]);
  for (const [code, application, changed] of [
    [0, 'unapplied', false],
    [1, 'applied', true],
    [2, 'unapplied', false],
    [3, 'unknown', null],
  ]) {
    const f = setup(code);
    f.worker.capture(target);
    const request = code === 2 ? { expected, value: expected } : change;
    assert.deepEqual(f.worker.apply('4', request), {
      nativeCode: code,
      application,
      changed,
      ...((code === 0 || code === 3) && { error: 'AxisBoundsNativeDiagnostic' }),
    });
    assert.deepEqual(f.calls, [['apply', '4', { schemaVersion: 1, ...request }]]);
    assert.throws(() => f.worker.apply('4', change), /StaleChartRightAxisBoundsCapture/);
  }
});

test('Core owns the capture reference and uses tracked History mutation', async () => {
  let state = {
    status: 'ready',
    token: {},
    editorId: 'editor',
    documentId: 'file',
    generation: 1,
    operationRevision: 0,
    viewRevision: 0,
    nativeHistoryRevision: 8,
    nativeHistoryStats: { protocolVersion: 2 },
    content: { format: 'hwpx', chartRightAxisBoundsVersion: 1 },
  };
  const calls = [];
  const port = createHwpxChartRightAxisBoundsEditor({
    getEditorState: () => state,
    readResource: async (message, context) => {
      assert.deepEqual(context, { token: state.token });
      assert.deepEqual(message, { kind: kind + 'capture', target });
      return { kind: message.kind, capture: wireCapture, captureRevision: 8, historyRevision: 8 };
    },
    requestExperimental: async (message, context) => {
      calls.push({ message, context });
      return { status: 'committed-with-snapshot', state };
    },
  });
  assert.equal(port.available(), true);
  const capture = await port.capture(target);
  assert.deepEqual(capture, { ...expected, schemaVersion: 1, target });
  await assert.rejects(port.apply({ ...capture }, change), /StaleChartRightAxisBoundsCapture/);
  assert.equal((await port.apply(capture, change)).status, 'committed-with-snapshot');
  assert.deepEqual(calls, [
    {
      message: { kind: kind + 'apply', leaseKey: '4', change },
      context: { mutation: true, token: state.token },
    },
  ]);
  state = { ...state, content: { format: 'hwpx' } };
  assert.equal(port.available(), false);
});
