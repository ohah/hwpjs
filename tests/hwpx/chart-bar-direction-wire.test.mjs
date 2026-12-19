import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkedChartBarDirectionCapture,
  checkedChartBarDirectionChange,
  createHwpxChartBarDirectionApi,
} from '../../js/hwpx-chart-bar-direction.mjs';
import { createHwpxChartBarDirectionEditor } from '../../packages/core/src/commands/hwpx-chart-bar-direction.ts';
import { createHwpxChartBarDirectionCommands } from '../../web/preview/hwpx-chart-bar-direction-commands.mjs';

const target = { section: 0, wrapper: 7 };
const expected = 'col';
const change = { expected, value: 'bar' };
const wireCapture = {
  schemaVersion: 1,
  leaseKey: '4',
  direction: expected,
  plotKind: 'bar3DChart',
  grouping: 'percentStacked',
};
const prefix = 'hwpx_edit_chart_bar_direction_';
const kind = 'hwpx-chart-bar-direction-';

function setup(code, capture = wireCapture, extended = false) {
  const decoder = new TextDecoder();
  const output = new TextEncoder().encode(JSON.stringify(capture));
  const buffers = [];
  const calls = [];
  let revision = 8;
  const editor = {
    ...createHwpxChartBarDirectionApi({
      wasm: {
        [prefix + 'version']: () => 1,
        ...(extended && {
          [prefix + 'capture_v2'](section, wrapper) {
            assert.deepEqual({ section, wrapper }, target);
            calls.push(['capture_v2']);
            return 1;
          },
        }),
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
        error: () => Error('ChartBarDirectionNativeDiagnostic'),
        withBytes: (bytes, invoke) => invoke(buffers.push(bytes) - 1, bytes.length),
      },
      check() {},
    }),
    historyRevision: () => revision,
  };
  const worker = createHwpxChartBarDirectionCommands(
    () => editor,
    () => true,
  );
  return { worker, calls, advance: () => ++revision };
}

test('only the optional bar direction capture authorizes standard on generated envelopes', () => {
  for (const [grouping, request] of [['standard', change]]) {
    const wire = { ...wireCapture, schemaVersion: 2, grouping };
    const legacy = setup(1, wire);
    assert.throws(() => legacy.worker.capture(target), /InvalidChartBarDirectionWire/);
    assert.deepEqual(legacy.calls, [['release', '4']]);
    const f = setup(1, wire, true);
    assert.deepEqual(f.worker.capture(target).capture, wire);
    assert.equal(f.worker.apply('4', request).application, 'applied');
    assert.deepEqual(f.calls, [['capture_v2'], ['apply', '4', { schemaVersion: 1, ...request }]]);
  }
  const observed = setup(1, wireCapture, true);
  assert.deepEqual(observed.worker.capture(target).capture, wireCapture);
  assert.equal(observed.worker.apply('4', change).application, 'applied');
});

test('bar direction preserves grouping and plot kind across all six capture profiles', () => {
  for (const plotKind of ['barChart', 'bar3DChart'])
    for (const grouping of ['clustered', 'stacked', 'percentStacked'])
      for (const direction of ['col', 'bar']) {
        const capture = checkedChartBarDirectionCapture({
          ...wireCapture,
          grouping,
          plotKind,
          direction,
        });
        const request = { expected: direction, value: direction === 'col' ? 'bar' : 'col' };
        assert.equal(capture.grouping, grouping);
        assert.equal(capture.plotKind, plotKind);
        assert.ok(Object.isFrozen(capture));
        assert.deepEqual(checkedChartBarDirectionChange(request, capture), request);
        assert.throws(() => checkedChartBarDirectionChange({ ...request, grouping }, capture));
        assert.throws(() => checkedChartBarDirectionChange({ ...request, plotKind }, capture));
        assert.throws(
          () => checkedChartBarDirectionChange({ ...request, value: 'lineChart' }, capture),
          /InvalidChartBarDirectionWire/,
        );
        assert.throws(
          () => checkedChartBarDirectionChange({ ...request, expected: request.value }, capture),
          /ChartBarDirectionExpectedMismatch/,
        );
      }
  assert.throws(
    () => checkedChartBarDirectionCapture({ ...wireCapture, grouping: 'standard' }),
    /InvalidChartBarDirectionWire/,
  );
  assert.throws(
    () => checkedChartBarDirectionCapture({ ...wireCapture, plotKind: 'lineChart' }),
    /InvalidChartBarDirectionWire/,
  );
});

test('bar direction optional ABI, stale History and managed outcome classification are independent', () => {
  const unsupported = createHwpxChartBarDirectionApi({
    wasm: { [prefix + 'version']: () => 1 },
    memory: {},
    check() {},
  });
  assert.equal(unsupported.chartBarDirectionVersion(), 0);
  assert.throws(() => unsupported.captureChartBarDirection(target), /ChartBarDirectionUnavailable/);
  const stale = setup(1);
  stale.worker.capture(target);
  stale.advance();
  assert.throws(() => stale.worker.apply('4', change), /StaleChartBarDirectionCapture/);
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
      ...((code === 0 || code === 3) && { error: 'ChartBarDirectionNativeDiagnostic' }),
    });
    assert.deepEqual(f.calls, [['apply', '4', { schemaVersion: 1, ...request }]]);
    assert.throws(() => f.worker.apply('4', change), /StaleChartBarDirectionCapture/);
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
    content: { format: 'hwpx', chartBarDirectionVersion: 1 },
  };
  const calls = [];
  const port = createHwpxChartBarDirectionEditor({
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
    direction: expected,
    plotKind: 'bar3DChart',
    grouping: 'percentStacked',
    schemaVersion: 1,
    target,
  });
  await assert.rejects(port.apply({ ...capture }, change), /StaleChartBarDirectionCapture/);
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
