import test from 'node:test';
import assert from 'node:assert/strict';
import {
  captureInlineObjectInsertPayload,
  inlineObjectInsertMessage,
  hwp5ChartCreatePreviewMessage,
  getInlineObjectInsertAvailability,
} from '../../packages/core/src/commands/inline-object-insert.ts';
import {
  HWP5_DOUGHNUT_CHART_CREATE_PROFILE,
  HWP5_AREA_CHART_CREATE_PROFILE,
  HWP5_SCATTER_CHART_CREATE_PROFILE,
  HWP5_BUBBLE_CHART_CREATE_PROFILE,
  HWP5_PIE_CHART_CREATE_PROFILE,
} from '../../js/hwp5-chart-create-profiles.mjs';
import { surfaceOperation } from '../../packages/core/src/commands/surface-protocol.ts';
const profile = 'spec24-registered-png-presentation-v1';
const options = () => ({
  profile,
  width: 20001,
  height: 12000,
  categories: ['One', 'Two', 'Three'],
  series: [{ name: 'Own', values: [10, 20, 30] }],
  preview: { width: 270, height: 162 },
});
function fixture(format = 'hwp5') {
  const token = {
    editorId: 'e',
    documentId: 'd',
    generation: 1,
    operationRevision: 2,
    viewRevision: 3,
  };
  const reference = Object.freeze({
    scope: 'editor:1',
    epoch: '9',
    kind: 'original',
    section: 0,
    id: '4',
    row: 0,
    column: 0,
  });
  const row = {
    section: 0,
    paragraph: 0,
    text: '\ufffc\ufffchello',
    editable: true,
    plainEditable: true,
    selectionOwner: 'section:0:body',
    currentReference: reference,
    sourceOffsets: [
      { at: 0, source: 0 },
      { at: 1, source: 8 },
      { at: 2, source: 16 },
    ],
  };
  const target = {
    ...token,
    coordinateSpace: 'display',
    format,
    owner: 'section:0:body',
    section: 0,
    paragraph: 0,
    startUnit: 2,
    endUnit: 2,
    affinity: 'forward',
  };
  const state = {
    ...token,
    token,
    stateVersion: 7,
    status: 'ready',
    nativeHistoryRevision: 5,
    nativeHistoryStats: { protocolVersion: 2 },
    selection: target,
    content: {
      format,
      paragraphs: [row],
      chartCreationAvailable: true,
      hwp5ChartCreateProfileVersion: 1,
      chartCreateProfileVersion: 1,
    },
    capabilities: {},
  };
  const payload = { target, selectionVersion: 7, options: options() };
  return { state, row, target, payload, reference };
}
test('public SDK maps a fresh HWP5 display caret to its scoped current reference and raw source unit', () => {
  const f = fixture();
  const captured = captureInlineObjectInsertPayload(f.payload, 'chart');
  f.payload.options.series[0].values[0] = 999;
  const message = inlineObjectInsertMessage(captured, f.state, 'chart');
  assert.equal(message.kind, 'create-chart');
  assert.equal(message.request.reference, f.reference);
  assert.equal(message.request.start, 16);
  assert.equal(message.request.width, 20001);
  assert.equal(message.request.series[0].values[0], 10);
  assert.equal(message.request.profile, profile);
  assert.equal(Object.hasOwn(message.request, 'png'), false);
  assert.equal(Object.hasOwn(message.request, 'paragraph'), false);
});
test('SDK readonly preview uses the same admitted request and stays a read operation', () => {
  const f = fixture();
  const message = hwp5ChartCreatePreviewMessage(f.payload, f.state);
  assert.equal(message.kind, 'hwp5-chart-create-preview');
  assert.equal(surfaceOperation(message.kind), 'read');
  assert.deepEqual(message.request, inlineObjectInsertMessage(f.payload, f.state, 'chart').request);
  f.state.stateVersion++;
  assert.throws(
    () => hwp5ChartCreatePreviewMessage(f.payload, f.state),
    /StaleInlineObjectInsertSelection/,
  );
});
test('missing capability, profile and History2 never become a creation attempt', () => {
  for (const mutate of [
    (f) => {
      f.state.content.chartCreationAvailable = false;
    },
    (f) => {
      f.state.content.hwp5ChartCreateProfileVersion = 0;
    },
    (f) => {
      f.state.nativeHistoryStats.protocolVersion = 1;
    },
    (f) => {
      f.state.historyRecoveryRequired = true;
    },
  ]) {
    const f = fixture();
    mutate(f);
    assert.equal(getInlineObjectInsertAvailability(f.state, 'chart').enabled, false);
    assert.throws(() => inlineObjectInsertMessage(f.payload, f.state, 'chart'));
  }
});
test('table, drawing and missing current-reference owners remain refused', () => {
  for (const mutate of [
    (f) => {
      f.row.tableCell = {};
    },
    (f) => {
      f.row.createdCell = {};
    },
    (f) => {
      f.row.drawingText = {};
    },
    (f) => {
      delete f.row.currentReference;
    },
  ]) {
    const f = fixture();
    mutate(f);
    assert.throws(() => inlineObjectInsertMessage(f.payload, f.state, 'chart'));
  }
});
test('readonly, limited windows and pending unproven owners remain refused', () => {
  for (const mutate of [
    (f) => {
      f.state.content.readOnly = true;
    },
    (f) => {
      f.state.content.limited = true;
    },
    (f) => {
      f.state.content.window = {};
    },
    (f) => {
      f.state.content.createdTableHostPending = true;
    },
  ]) {
    const f = fixture();
    mutate(f);
    assert.throws(() => inlineObjectInsertMessage(f.payload, f.state, 'chart'));
  }
});
test('a range or stale generation cannot be rewritten into the current caret', () => {
  const f = fixture();
  f.payload.target = { ...f.target, startUnit: 2, endUnit: 3 };
  assert.throws(
    () => inlineObjectInsertMessage(f.payload, f.state, 'chart'),
    /InlineObjectInsertionRequiresCaret/,
  );
  const g = fixture();
  g.payload.target = { ...g.target, generation: 0 };
  assert.throws(() => inlineObjectInsertMessage(g.payload, g.state, 'chart'), /StaleTarget/);
});
test('existing HWPX default chart request preserves its prior wire contract', () => {
  const f = fixture('hwpx');
  const o = options();
  delete o.profile;
  delete o.preview;
  f.payload.options = o;
  const captured = captureInlineObjectInsertPayload(f.payload, 'chart');
  const message = inlineObjectInsertMessage(captured, f.state, 'chart');
  assert.deepEqual(Object.keys(message.request).sort(), ['data', 'size', 'target']);
  assert.deepEqual(message.request.size, { width: 20001, height: 12000 });
  assert.deepEqual(message.request.data.series[0].values, ['10', '20', '30']);
  assert.equal(message.request.target.paragraph, 1);
  assert.equal(message.request.target.unit, 2);
});

test('version two admits the exact line profile in both readonly preview and mutation', () => {
  const f = fixture();
  f.payload.options.profile = 'spec24-registered-png-presentation-line-v1';
  assert.throws(
    () => inlineObjectInsertMessage(f.payload, f.state, 'chart'),
    /ChartCreateProfileUnavailable/,
  );
  f.state.content.hwp5ChartCreateProfileVersion = 2;
  const message = inlineObjectInsertMessage(f.payload, f.state, 'chart');
  assert.equal(message.request.profile, f.payload.options.profile);
  assert.deepEqual(hwp5ChartCreatePreviewMessage(f.payload, f.state).request, message.request);
  f.state.content.hwp5ChartCreateProfileVersion = 0xffffffff;
  assert.throws(
    () => inlineObjectInsertMessage(f.payload, f.state, 'chart'),
    /ChartCreateProfileUnavailable/,
  );
});

test('capability five admits doughnut preview and mutation while retaining pie', () => {
  const f = fixture();
  f.payload.options.profile = HWP5_DOUGHNUT_CHART_CREATE_PROFILE;
  f.state.content.hwp5ChartCreateProfileVersion = 4;
  assert.throws(
    () => hwp5ChartCreatePreviewMessage(f.payload, f.state),
    /ChartCreateProfileUnavailable/,
  );
  assert.throws(
    () => inlineObjectInsertMessage(f.payload, f.state, 'chart'),
    /ChartCreateProfileUnavailable/,
  );
  f.state.content.hwp5ChartCreateProfileVersion = 5;
  for (const profile of [HWP5_DOUGHNUT_CHART_CREATE_PROFILE, HWP5_PIE_CHART_CREATE_PROFILE]) {
    f.payload.options.profile = profile;
    const mutation = inlineObjectInsertMessage(f.payload, f.state, 'chart');
    assert.equal(mutation.request.profile, profile);
    assert.deepEqual(hwp5ChartCreatePreviewMessage(f.payload, f.state).request, mutation.request);
  }
});

test('multiple HWP5 doughnut rings share the preview and insertion capability', () => {
  const f = fixture();
  const opts = f.payload.options;
  opts.profile = HWP5_DOUGHNUT_CHART_CREATE_PROFILE;
  opts.series = [...opts.series, ...opts.series];
  f.state.content.hwp5ChartCreateProfileVersion = 19;
  assert.throws(
    () => hwp5ChartCreatePreviewMessage(f.payload, f.state),
    /ChartCreateProfileUnavailable/,
  );
  assert.throws(
    () => inlineObjectInsertMessage(f.payload, f.state, 'chart'),
    /ChartCreateProfileUnavailable/,
  );
  f.state.content.hwp5ChartCreateProfileVersion = 20;
  const message = inlineObjectInsertMessage(f.payload, f.state, 'chart');
  assert.equal(message.request.series.length, 2);
  assert.deepEqual(hwp5ChartCreatePreviewMessage(f.payload, f.state).request, message.request);
});

test('capability six admits area in both Core requests and keeps earlier chart profiles', () => {
  const f = fixture();
  f.payload.options.profile = HWP5_AREA_CHART_CREATE_PROFILE;
  f.state.content.hwp5ChartCreateProfileVersion = 5;
  assert.throws(
    () => inlineObjectInsertMessage(f.payload, f.state, 'chart'),
    /ChartCreateProfileUnavailable/,
  );
  f.state.content.hwp5ChartCreateProfileVersion = 6;
  for (const profile of [
    HWP5_AREA_CHART_CREATE_PROFILE,
    HWP5_DOUGHNUT_CHART_CREATE_PROFILE,
    HWP5_PIE_CHART_CREATE_PROFILE,
  ]) {
    f.payload.options.profile = profile;
    const mutation = inlineObjectInsertMessage(f.payload, f.state, 'chart');
    assert.equal(mutation.request.profile, profile);
    assert.deepEqual(hwp5ChartCreatePreviewMessage(f.payload, f.state).request, mutation.request);
  }
});

test('Core scatter preview and command preserve X/Y and use create capability seven', () => {
  const f = fixture();
  f.payload.options = {
    ...f.payload.options,
    profile: HWP5_SCATTER_CHART_CREATE_PROFILE,
    categories: [],
    series: [{ name: 'S', x_values: [0.5, 4], values: [1, -2] }],
  };
  f.state.content.hwp5ChartCreateProfileVersion = 6;
  assert.throws(
    () => inlineObjectInsertMessage(f.payload, f.state, 'chart'),
    /ChartCreateProfileUnavailable/,
  );
  f.state.content.hwp5ChartCreateProfileVersion = 7;
  const command = inlineObjectInsertMessage(f.payload, f.state, 'chart');
  assert.deepEqual(command.request.series, f.payload.options.series);
  assert.deepEqual(hwp5ChartCreatePreviewMessage(f.payload, f.state).request, command.request);
  f.payload.options = options();
  f.payload.options.profile = HWP5_AREA_CHART_CREATE_PROFILE;
  assert.equal(
    inlineObjectInsertMessage(f.payload, f.state, 'chart').request.profile,
    HWP5_AREA_CHART_CREATE_PROFILE,
  );
});

test('Core bubble capability eight preserves triple data and retains scatter', () => {
  const f = fixture();
  f.payload.options = {
    ...f.payload.options,
    profile: HWP5_BUBBLE_CHART_CREATE_PROFILE,
    categories: [],
    series: [{ name: 'S', x_values: [0.5, 4], values: [1, -2], bubble_sizes: [0, 3] }],
  };
  f.state.content.hwp5ChartCreateProfileVersion = 7;
  assert.throws(
    () => inlineObjectInsertMessage(f.payload, f.state, 'chart'),
    /ChartCreateProfileUnavailable/,
  );
  f.state.content.hwp5ChartCreateProfileVersion = 8;
  const command = inlineObjectInsertMessage(f.payload, f.state, 'chart');
  assert.deepEqual(command.request.series, f.payload.options.series);
  assert.deepEqual(hwp5ChartCreatePreviewMessage(f.payload, f.state).request, command.request);
  f.payload.options.profile = HWP5_SCATTER_CHART_CREATE_PROFILE;
  f.payload.options.series = f.payload.options.series.map(({ name, x_values, values }) => ({
    name,
    x_values,
    values,
  }));
  assert.equal(
    inlineObjectInsertMessage(f.payload, f.state, 'chart').request.profile,
    HWP5_SCATTER_CHART_CREATE_PROFILE,
  );
});

test('Core admits the HWP5 combination profile only with its independent capability', () => {
  const f = fixture();
  f.state.content.hwp5ChartCreateProfileVersion = 19;
  const options = {
    ...f.payload.options,
    profile: 'spec24-registered-png-presentation-column-line-combo-v1',
    combo: { secondary_axis: { minimum: 900, maximum: 1700 } },
    series: [
      { name: 'Columns', family: 'column', value_axis: 'primary', values: [10, -2, 20] },
      { name: 'Line', family: 'line', value_axis: 'secondary', values: [1000, 1500, 1300] },
    ],
  };
  f.payload.options = options;
  assert.equal(getInlineObjectInsertAvailability(f.state, 'chart', 'combo').enabled, false);
  assert.throws(
    () => inlineObjectInsertMessage(f.payload, f.state, 'chart'),
    /ChartCreateProfileUnavailable/,
  );
  f.state.content.hwp5ChartCreateComboVersion = 1;
  assert.equal(getInlineObjectInsertAvailability(f.state, 'chart', 'combo').enabled, true);
  const preview = hwp5ChartCreatePreviewMessage(f.payload, f.state).request;
  const insert = inlineObjectInsertMessage(f.payload, f.state, 'chart').request;
  assert.deepEqual(preview, insert);
  assert.deepEqual(insert.combo, options.combo);
  assert.deepEqual(insert.series, options.series);
});

test('Core HWP5 title is gated for both preview and mutation, and stays top level', () => {
  const f = fixture();
  const title = '  가나다 _x0041_ 😀  ';
  const payload = captureInlineObjectInsertPayload(
    { ...f.payload, options: { ...f.payload.options, title } },
    'chart',
  );
  assert.throws(
    () => hwp5ChartCreatePreviewMessage(payload, f.state),
    /ChartCreateTitleUnavailable/,
  );
  assert.throws(
    () => inlineObjectInsertMessage(payload, f.state, 'chart'),
    /ChartCreateTitleUnavailable/,
  );
  const untitled = hwp5ChartCreatePreviewMessage(f.payload, f.state).request;
  assert.equal(Object.hasOwn(untitled, 'title'), false);
  f.state.content.hwp5ChartCreateTitleVersion = 1;
  assert.deepEqual(hwp5ChartCreatePreviewMessage(payload, f.state).request, { ...untitled, title });
  assert.deepEqual(inlineObjectInsertMessage(payload, f.state, 'chart').request, {
    ...untitled,
    title,
  });
});
