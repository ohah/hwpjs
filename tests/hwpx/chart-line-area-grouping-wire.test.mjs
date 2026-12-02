import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkedChartLineAreaGroupingCapture,
  checkedChartLineAreaGroupingChange,
  createHwpxChartLineAreaGroupingApi,
} from '../../js/hwpx-chart-line-area-grouping.mjs';
import { createHwpxChartLineAreaGroupingEditor } from '../../packages/core/src/commands/hwpx-chart-line-area-grouping.ts';
import { createHwpxChartLineAreaGroupingCommands } from '../../web/preview/hwpx-chart-line-area-grouping-commands.mjs';

const target = { section: 0, wrapper: 7 };
const expected = 'percentStacked';
const change = { expected, value: 'stacked' };
const wireCapture = {
  schemaVersion: 1,
  leaseKey: '4',
  plotKind: 'area3DChart',
  grouping: 'percentStacked',
};
const prefix = 'hwpx_edit_chart_line_area_grouping_';
const kind = 'hwpx-chart-line-area-grouping-';

function setup(code, capture = wireCapture) {
  const decoder = new TextDecoder();
  const output = new TextEncoder().encode(JSON.stringify(capture));
  const buffers = [];
  const calls = [];
  let revision = 8;
  const editor = {
    ...createHwpxChartLineAreaGroupingApi({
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
        error: () => Error('ChartLineAreaGroupingNativeDiagnostic'),
        withBytes: (bytes, invoke) => invoke(buffers.push(bytes) - 1, bytes.length),
      },
      check() {},
    }),
    historyRevision: () => revision,
  };
  const worker = createHwpxChartLineAreaGroupingCommands(
    () => editor,
    () => true,
  );
  return { worker, calls, advance: () => ++revision };
}

test('line/area grouping keeps the exact 2D or 3D family and rejects extra fields', () => {
  for (const plotKind of ['lineChart', 'areaChart', 'line3DChart', 'area3DChart'])
    for (const grouping of ['standard', 'stacked', 'percentStacked']) {
      const capture = checkedChartLineAreaGroupingCapture({ ...wireCapture, grouping, plotKind });
      assert.equal(capture.plotKind, plotKind);
      assert.ok(Object.isFrozen(capture));
      for (const value of ['standard', 'stacked', 'percentStacked']) {
        const request = { expected: grouping, value };
        assert.deepEqual(checkedChartLineAreaGroupingChange(request, capture), request);
        assert.throws(() => checkedChartLineAreaGroupingChange({ ...request, plotKind }, capture));
        assert.throws(
          () => checkedChartLineAreaGroupingChange({ ...request, value: 'clustered' }, capture),
          /InvalidChartLineAreaGroupingWire/,
        );
        if (grouping !== value)
          assert.throws(
            () => checkedChartLineAreaGroupingChange({ expected: value, value }, capture),
            /ChartLineAreaGroupingExpectedMismatch/,
          );
      }
    }
  assert.throws(
    () => checkedChartLineAreaGroupingCapture({ ...wireCapture, plotKind: 'barChart' }),
    /InvalidChartLineAreaGroupingWire/,
  );
  assert.throws(() => checkedChartLineAreaGroupingCapture({ ...wireCapture, direction: 'col' }));
});

test('line/area grouping optional ABI, stale History and managed outcome classification are independent', () => {
  const unsupported = createHwpxChartLineAreaGroupingApi({
    wasm: { [prefix + 'version']: () => 1 },
    memory: {},
    check() {},
  });
  assert.equal(unsupported.chartLineAreaGroupingVersion(), 0);
  assert.throws(
    () => unsupported.captureChartLineAreaGrouping(target),
    /ChartLineAreaGroupingUnavailable/,
  );
  const stale = setup(1);
  stale.worker.capture(target);
  stale.advance();
  assert.throws(() => stale.worker.apply('4', change), /StaleChartLineAreaGroupingCapture/);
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
      ...((code === 0 || code === 3) && { error: 'ChartLineAreaGroupingNativeDiagnostic' }),
    });
    assert.deepEqual(f.calls, [['apply', '4', { schemaVersion: 1, ...request }]]);
    assert.throws(() => f.worker.apply('4', change), /StaleChartLineAreaGroupingCapture/);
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
    content: { format: 'hwpx', chartLineAreaGroupingVersion: 1 },
  };
  const calls = [];
  const port = createHwpxChartLineAreaGroupingEditor({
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
    plotKind: 'area3DChart',
    grouping: 'percentStacked',
    schemaVersion: 1,
    target,
  });
  await assert.rejects(port.apply({ ...capture }, change), /StaleChartLineAreaGroupingCapture/);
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
