import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkedChartKind3DCapture,
  checkedChartKind3DChange,
  createHwpxChartKind3DApi,
} from '../../js/hwpx-chart-kind-3d.mjs';
import { createHwpxChartKind3DEditor } from '../../packages/core/src/commands/hwpx-chart-kind-3d.ts';
import { createHwpxChartKind3DCommands } from '../../web/preview/hwpx-chart-kind-3d-commands.mjs';

const target = { section: 0, wrapper: 7 };
const expected = 'line3DChart';
const change = { expected, value: 'area3DChart' };
const wireCapture = { schemaVersion: 1, leaseKey: '4', kind: expected, grouping: 'percentStacked' };
const prefix = 'hwpx_edit_chart_kind_3d_';
const kind = 'hwpx-chart-kind-3d-';

function setup(code, capture = wireCapture) {
  const decoder = new TextDecoder();
  const output = new TextEncoder().encode(JSON.stringify(capture));
  const buffers = [];
  const calls = [];
  let revision = 8;
  const editor = {
    ...createHwpxChartKind3DApi({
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
        error: () => Error('ChartKind3DNativeDiagnostic'),
        withBytes: (bytes, invoke) => invoke(buffers.push(bytes) - 1, bytes.length),
      },
      check() {},
    }),
    historyRevision: () => revision,
  };
  const worker = createHwpxChartKind3DCommands(
    () => editor,
    () => true,
  );
  return { worker, calls, advance: () => ++revision };
}

test('3D chart kind capture preserves grouping and apply cannot set grouping', () => {
  for (const grouping of ['standard', 'stacked', 'percentStacked']) {
    const capture = checkedChartKind3DCapture({ ...wireCapture, grouping });
    assert.equal(capture.grouping, grouping);
    assert.ok(Object.isFrozen(capture));
    assert.deepEqual(checkedChartKind3DChange(change, capture), change);
    const reverse = { expected: change.value, value: change.expected };
    assert.deepEqual(
      checkedChartKind3DChange(
        reverse,
        checkedChartKind3DCapture({ ...wireCapture, grouping, kind: reverse.expected }),
      ),
      reverse,
    );
    assert.throws(() => checkedChartKind3DChange({ ...change, grouping }, capture));
    assert.throws(
      () => checkedChartKind3DChange({ ...change, value: 'lineChart' }, capture),
      /InvalidChartKind3DWire/,
    );
    assert.throws(
      () => checkedChartKind3DChange({ expected: 'area3DChart', value: 'line3DChart' }, capture),
      /ChartKind3DExpectedMismatch/,
    );
  }
  assert.throws(
    () => checkedChartKind3DCapture({ ...wireCapture, grouping: 'clustered' }),
    /InvalidChartKind3DWire/,
  );
});

test('3D chart kind optional ABI, stale History and managed outcome classification are independent', () => {
  const unsupported = createHwpxChartKind3DApi({
    wasm: { [prefix + 'version']: () => 1 },
    memory: {},
    check() {},
  });
  assert.equal(unsupported.chartKind3DVersion(), 0);
  assert.throws(() => unsupported.captureChartKind3D(target), /ChartKind3DUnavailable/);
  const stale = setup(1);
  stale.worker.capture(target);
  stale.advance();
  assert.throws(() => stale.worker.apply('4', change), /StaleChartKind3DCapture/);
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
      ...((code === 0 || code === 3) && { error: 'ChartKind3DNativeDiagnostic' }),
    });
    assert.deepEqual(f.calls, [['apply', '4', { schemaVersion: 1, ...request }]]);
    assert.throws(() => f.worker.apply('4', change), /StaleChartKind3DCapture/);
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
    content: { format: 'hwpx', chartKind3DVersion: 1 },
  };
  const calls = [];
  const port = createHwpxChartKind3DEditor({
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
  assert.deepEqual(capture, {
    kind: expected,
    grouping: 'percentStacked',
    schemaVersion: 1,
    target,
  });
  await assert.rejects(port.apply({ ...capture }, change), /StaleChartKind3DCapture/);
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
