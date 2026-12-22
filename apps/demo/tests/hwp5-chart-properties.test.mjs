import test from 'node:test';
import { Document, all } from './fake-dom.mjs';
import { createHwp5ChartPropertiesTool } from '../src/hwp5-chart-properties-tool.ts';
import { SET_OBJECT_GEOMETRY_COMMAND } from '@hwpjs/core';
import assert from 'node:assert/strict';
import { currentHwp5ChartTarget } from '../../../web/preview/hwp5-chart-resources.mjs';
import { objectActivationTarget } from '../../../web/preview/object-activation-target.mjs';
import {
  objectSelectionRectangle,
  sameObjectSelection,
} from '../../../web/preview/object-selection-paint.mjs';
import { objectSelectionOwner } from '../../../packages/vanilla/src/object-selection.ts';
import { createHwp5ChartPropertiesPort } from '../src/hwp5-chart-properties-port.ts';
import { connectObjectActivation } from '../src/object-activation-bridge.ts';
const address = { section: 0, controlNode: 17 };
const hit = { kind: 'hwp5-chart', ...address };
function fixture() {
  const listeners = new Set();
  const owner = {
    control_node: 17,
    component_node: 18,
    ole_node: 19,
    paragraph_node: 14,
    paragraph: 2,
    current_unit: 0,
    geometry: { width: 36000, height: 22000 },
  };
  const row = {
    kind: 'hwp5-chart',
    ...address,
    componentNode: 18,
    oleNode: 19,
    physicalParagraphNode: 14,
    paragraph: 2,
    anchorUnit: 0,
    owner,
    sourceEpoch: '2',
    historyRevision: 0,
    resource: { physical_id: 1, resource_sha256: Array(32).fill(9) },
  };
  const content = {
    format: 'hwp5',
    hwp5ChartDisplayAvailable: true,
    hwp5ChartSourceEpoch: '2',
    hwp5ChartHistoryRevision: 0,
    hwp5ChartTargets: [row],
    paragraphs: [
      {
        section: 0,
        paragraph: 2,
        text: '\ufffc',
        sourceOffsets: [
          { at: 0, source: 0 },
          { at: 1, source: 8 },
        ],
      },
    ],
  };
  const token = {
    editorId: 'editor',
    documentId: 'doc',
    generation: 1,
    operationRevision: 1,
    viewRevision: 1,
  };
  let state = { ...token, token, status: 'ready', content, documentId: 'doc' };
  const value = {
    kind: 'hwp5_chart_display',
    format: 'hwp5',
    version: 1,
    section: 0,
    owner: structuredClone(owner),
    physical_id: 1,
    resource_sha256: Array(32).fill(9),
    data: { rich_text: [] },
  };
  const reply = { kind: 'hwp5-chart-display', ...address, historyRevision: 0, chart: value };
  const reads = [];
  let read = async () => reply;
  const editor = {
    getEditorState: () => state,
    registerStateListener(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    readResource(request, token) {
      reads.push({ request, token });
      return read();
    },
    dispatchCommand() {
      assert.fail('Display must not issue edit command');
    },
  };
  return {
    owner,
    row,
    content,
    token,
    value,
    reply,
    reads,
    editor,
    listeners,
    replaceState: (s) => {
      state = s;
    },
    getState: () => state,
    readWith: (fn) => {
      read = fn;
    },
  };
}
test('current HWP5 painted chart retains control address through hit, owner and selection paint', () => {
  const f = fixture(),
    painted = { target: f.row, x: 10, y: 20, width: 100, height: 80 };
  const scene = { content: f.content, layout: {}, charts: [painted] };
  assert.deepEqual(objectActivationTarget(scene, 30, 40), hit);
  assert.equal(objectSelectionOwner(f.content, hit), true);
  assert.equal(objectSelectionRectangle(hit, f.content, [painted], []), painted);
  assert.equal(sameObjectSelection(hit, { kind: 'chart', section: 0, wrapper: 17 }), false);
  assert.equal(
    objectActivationTarget({ ...scene, charts: [{ ...painted, provisional: true }] }, 30, 40),
    null,
  );
  assert.equal(
    objectSelectionRectangle(hit, f.content, [{ ...painted, provisional: true }], []),
    null,
  );
});
for (const [name, mutate] of [
  [
    'epoch',
    (f) => {
      f.content.hwp5ChartSourceEpoch = '3';
    },
  ],
  [
    'history',
    (f) => {
      f.content.hwp5ChartHistoryRevision = 1;
    },
  ],
  [
    'duplicate owner',
    (f) => {
      f.content.hwp5ChartTargets.push({ ...f.row });
    },
  ],
  [
    'component identity',
    (f) => {
      f.row.componentNode = 77;
    },
  ],
  [
    'OLE identity',
    (f) => {
      f.row.oleNode = 77;
    },
  ],
  [
    'body ownership',
    (f) => {
      f.content.paragraphs[0].text = 'x';
    },
  ],
  [
    'capability',
    (f) => {
      f.content.hwp5ChartDisplayAvailable = false;
    },
  ],
  [
    'format',
    (f) => {
      f.content.format = 'hwpx';
    },
  ],
])
  test('HWP5 activation denies stale/invalid ' + name, () => {
    const f = fixture();
    mutate(f);
    assert.equal(currentHwp5ChartTarget(f.content, address), null);
    assert.equal(objectSelectionOwner(f.content, hit), false);
    const port = createHwp5ChartPropertiesPort(f.editor);
    assert.throws(() => port.observe(address));
    assert.equal(f.reads.length, 0);
  });
test('HWP5 properties request uses its native kind/control address and returns read-only dimensions', async () => {
  const f = fixture(),
    port = createHwp5ChartPropertiesPort(f.editor);
  const value = await port.capture(port.observe(address));
  assert.deepEqual(f.reads, [
    { request: { kind: 'hwp5-chart-display', section: 0, controlNode: 17 }, token: f.token },
  ]);
  assert.equal(value.width, 36000);
  assert.equal(value.height, 22000);
  assert.equal(value.title, null);
  assert.equal(Object.isFrozen(value), true);
  assert.equal(f.getState().content.hwp5ChartHistoryRevision, 0);
});
for (const [name, mutate] of [
  [
    'resource hash',
    (f) => {
      f.value.resource_sha256[0] = 1;
    },
  ],
  [
    'owner',
    (f) => {
      f.value.owner.ole_node = 77;
    },
  ],
  [
    'reply control',
    (f) => {
      f.reply.controlNode = 77;
    },
  ],
  [
    'reply revision',
    (f) => {
      f.reply.historyRevision = 1;
    },
  ],
  [
    'cross-format reply',
    (f) => {
      f.reply.kind = 'chart-display';
    },
  ],
])
  test('HWP5 properties refuse mismatched ' + name, async () => {
    const f = fixture(),
      port = createHwp5ChartPropertiesPort(f.editor),
      obs = port.observe(address);
    mutate(f);
    await assert.rejects(port.capture(obs));
  });
test('pending HWP5 resource cannot publish after document/state replacement', async () => {
  const f = fixture(),
    port = createHwp5ChartPropertiesPort(f.editor),
    obs = port.observe(address);
  let resolve;
  f.readWith(
    () =>
      new Promise((r) => {
        resolve = r;
      }),
  );
  const pending = port.capture(obs);
  f.replaceState({
    ...f.getState(),
    documentId: 'next',
    token: { ...f.token, documentId: 'next' },
  });
  resolve(f.reply);
  await assert.rejects(pending);
  assert.equal(port.current(obs), false);
});
test('HWP5 properties rejects accessor/extra wrapper targets before reads', () => {
  const f = fixture(),
    port = createHwp5ChartPropertiesPort(f.editor);
  assert.throws(() => port.observe({ ...address, wrapper: 17 }));
  let getterCalls = 0;
  assert.throws(() =>
    port.observe({
      section: 0,
      get controlNode() {
        getterCalls++;
        return address.controlNode;
      },
    }),
  );
  assert.equal(getterCalls, 0);
  assert.equal(f.reads.length, 0);
});
function placeInCell(f) {
  const { content, owner, row, value } = f;
  const address = { tableNode: 8, listNode: 13, row: 0, column: 0, rowSpan: 1, columnSpan: 1 };
  const geometry = {
    width: 9000,
    height: 4800,
    flags: 0xa0315,
    treat_as_character: true,
    horizontal_offset: 0,
    vertical_offset: 0,
  };
  Object.assign(owner, { geometry, ole_layout: 'spec24', attributes: 1, opaque_tail_bytes: 0 });
  value.owner = structuredClone(owner);
  row.frame = { geometry: { ...geometry }, has_caption: false, out_margin: [0, 0, 0, 0] };
  Object.assign(content.paragraphs[0], {
    tableCell: address,
    currentReference: { kind: 'original', section: 0, id: '14' },
  });
  Object.assign(content, {
    hwp5ChartLiteralEditAvailable: true,
    hwp5CellChartDataAvailable: true,
    currentParagraphFlows: [
      {
        section: 0,
        paragraph: 2,
        host: 'table_cell',
        top_level: false,
        source_node: 14,
        list_node: 13,
      },
    ],
    tables: [
      {
        section: 0,
        tableNode: 8,
        partial: false,
        parentTableNode: null,
        sourceGeometry: {
          locked: false,
          size_protected: false,
          has_caption: false,
          in_margin: [0, 0, 0, 0],
        },
        layoutSource: { object_flags: 0x6a2211, table_flags: 1 },
        cells: [
          {
            ...address,
            sourceMargin: { has_margin: false },
            width: 18000,
            height: 5400,
            paragraphs: [2],
            layoutSource: { protected: false },
            sourceTextDirection: 0,
          },
        ],
      },
    ],
  });
}
test('bridge routes HWP5 only to its own properties port and rejects stale tokens', () => {
  const f = fixture(),
    calls = [];
  let dispatch;
  const stop = connectObjectActivation(
    {
      registerObjectActivation(fn) {
        dispatch = fn;
        return () => {};
      },
    },
    f.editor,
    {
      picture: {
        open() {
          assert.fail('picture alias');
        },
      },
      chart: {
        open() {
          assert.fail('HWPX alias');
        },
      },
      drawing: {
        open() {
          assert.fail('drawing alias');
        },
      },
      hwp5Chart: {
        open(t) {
          calls.push(t);
        },
      },
    },
  );
  dispatch({ type: 'double-click', target: hit, token: f.token });
  assert.deepEqual(calls, [address]);
  dispatch({ type: 'double-click', target: hit, token: { ...f.token, generation: 2 } });
  assert.equal(calls.length, 1);
  placeInCell(f);
  assert.equal(currentHwp5ChartTarget(f.content, address), null);
  dispatch({ type: 'double-click', target: hit, token: f.token });
  assert.deepEqual(calls, [address, address]);
  f.content.currentParagraphFlows[0].list_node++;
  dispatch({ type: 'double-click', target: hit, token: f.token });
  assert.equal(calls.length, 2);
  stop();
});

const tick = () => new Promise((resolve) => setImmediate(resolve));
function geometryDialog(options = {}) {
  const f = fixture(),
    doc = new Document(),
    calls = [],
    target = Object.freeze({});
  const root = doc.createElement('main');
  const create = doc.createElement.bind(doc);
  doc.createElement = (tag) => {
    const node = create(tag);
    node.style = {};
    node.showModal = () => {
      node.open = true;
    };
    node.close = () => {
      node.open = false;
    };
    return node;
  };
  let finish;
  f.editor.getObjectGeometry = async (selector, settings) => {
    calls.push({ kind: 'query', selector, settings });
    const reply = options.unavailable
      ? { state: 'unavailable', reason: 'Hwp5ChartGeometryLineCacheUnproved' }
      : {
          state: 'available',
          target,
          observation: {
            format: 'hwp5',
            frame: {
              width: options.cell ? f.owner.geometry.width : 20000,
              height: options.cell ? f.owner.geometry.height : 12000,
              horizontalOffset: 0,
              verticalOffset: 0,
              treatAsCharacter: !options.floating,
            },
            editable: {
              size: (!options.floating || options.floatingSize) && !options.protected,
              position: !!options.floating && !options.protected,
              ...options.placementCapability,
            },
          },
        };
    if (options.delayed)
      return await new Promise((resolve) => {
        finish = () => resolve(reply);
      });
    return reply;
  };
  f.editor.dispatchCommand = async (command, payload) => {
    calls.push({ kind: 'write', command, payload });
    options.onWrite?.(f);
    return { status: 'committed-with-snapshot' };
  };
  const data = [];
  const statuses = [];
  const tool = createHwp5ChartPropertiesTool({
    root,
    editor: f.editor,
    onStatus: (value) => statuses.push(value),
    onClose: () => calls.push({ kind: 'close' }),
    titlePort: options.titlePort?.(f),
    canEditData: options.canEditData ?? (async () => true),
    onEditData: (value) => data.push(value),
  });
  tool.open(address);
  return {
    ...f,
    root,
    tool,
    calls,
    target,
    data,
    statuses,
    finish: () => finish(),
    input: (field) => all(root, (n) => n.dataset.role === 'object-geometry-' + field)[0],
    button: () => all(root, (n) => n.dataset.role === 'object-geometry-apply')[0],
  };
}
test('H5 geometry bridge uses verified component, never painted control, without granting write authority', async () => {
  const f = fixture(),
    port = createHwp5ChartPropertiesPort(f.editor);
  const capture = await port.capture(port.observe(address));
  assert.deepEqual(capture.geometrySelector, { kind: 'chart', section: 0, node: 18 });
  assert(Object.isFrozen(capture.geometrySelector));
  assert.notEqual(capture.geometrySelector.node, address.controlNode);
  const forged = { ...port.observe(address) };
  assert.equal(port.current(forged), false);
  await assert.rejects(port.capture(forged));
});
test('H5 Properties returns to the chart after its own edit moved the document, not after a replacement', async () => {
  for (const [change, closes] of [
    [{ operationRevision: 9 }, 1],
    [{ documentId: 'other' }, 0],
  ]) {
    const h = geometryDialog({
      onWrite: (f) => {
        const state = f.editor.getEditorState();
        const token = { ...state.token, ...change };
        f.replaceState({ ...state, ...token, token });
      },
    });
    try {
      await tick();
      h.input('width').value = '88.2';
      h.input('width').dispatchEvent(new Event('input'));
      h.button().dispatchEvent(new Event('click'));
      await tick();
      assert.equal(h.root.children.length, 0);
      assert.equal(h.calls.filter((c) => c.kind === 'close').length, closes);
    } finally {
      h.tool.dispose();
    }
  }
});
for (const [axis, patch] of [
  ['width', { width: 25002 }],
  ['height', { height: 15001 }],
])
  test(
    'H5 properties independently submits ' +
      axis +
      ' with one typed target and no other axis or position',
    async () => {
      const h = geometryDialog();
      try {
        await tick();
        assert.deepEqual(h.calls[0].selector, { kind: 'chart', section: 0, node: 18 });
        assert.equal(h.input('width').disabled, false);
        assert.equal(h.input('height').disabled, false);
        assert.equal(h.input('horizontalOffset').disabled, true);
        assert.equal(h.input('verticalOffset').disabled, true);
        assert.equal(all(h.root, (n) => n.type === 'checkbox')[0].disabled, true);
        h.input(axis).value = axis === 'width' ? '88.2' : '52.92';
        h.input(axis).dispatchEvent(new Event('input'));
        h.button().dispatchEvent(new Event('click'));
        await tick();
        const writes = h.calls.filter((c) => c.kind === 'write');
        assert.equal(writes.length, 1);
        assert.equal(writes[0].command, SET_OBJECT_GEOMETRY_COMMAND);
        assert.equal(writes[0].payload.target, h.target);
        assert.deepEqual(writes[0].payload.patch, patch);
      } finally {
        h.tool.dispose();
      }
    },
  );
for (const options of [{ unavailable: true }, { protected: true }])
  test(
    'H5 properties preserves Native size refusal ' +
      JSON.stringify(options) +
      ' and independent data action',
    async () => {
      const h = geometryDialog(options);
      try {
        await tick();
        assert.equal(h.input('width').disabled, true);
        assert.equal(h.input('height').disabled, true);
        assert.equal(h.button().disabled, true);
        // A disabled browser button does not dispatch a trusted click.
        // Assert the UI boundary; Native/Core refusal is tested separately.
        assert.equal(h.calls.filter((c) => c.kind === 'write').length, 0);
        const dataButton = all(h.root, (n) => n.textContent === '차트 데이터 편집')[0];
        dataButton.dispatchEvent(new Event('click'));
        assert.deepEqual(h.data, [address]);
        assert.equal(h.root.children.length, 0);
      } finally {
        h.tool.dispose();
      }
    },
  );
for (const action of ['replace', 'close'])
  test('H5 delayed geometry query cannot revive controls after ' + action, async () => {
    const h = geometryDialog({ delayed: true });
    try {
      await tick();
      if (action === 'close') h.tool.dispose();
      else {
        h.replaceState({ ...h.getState() });
        for (const notify of h.listeners) notify();
      }
      h.finish();
      await tick();
      assert.equal(h.root.children.length, 0);
      assert.equal(h.calls.filter((c) => c.kind === 'write').length, 0);
    } finally {
      h.tool.dispose();
    }
  });
test('H5 geometry capture refuses a state change before apply and retains untouched Native precision', async () => {
  const h = geometryDialog();
  try {
    await tick();
    h.replaceState({ ...h.getState() });
    h.input('width').value = '88.2';
    h.input('width').dispatchEvent(new Event('input'));
    h.button().dispatchEvent(new Event('click'));
    await tick();
    assert.equal(h.calls.filter((c) => c.kind === 'write').length, 0);
  } finally {
    h.tool.dispose();
  }
});

test('H5 floating chart submits only supported offsets and locks the wrapping checkbox', async () => {
  const h = geometryDialog({ floating: true });
  try {
    await tick();
    assert.equal(h.input('width').disabled, true);
    assert.equal(h.input('height').disabled, true);
    assert.equal(h.input('horizontalOffset').disabled, false);
    assert.equal(h.input('verticalOffset').disabled, false);
    const inline = all(h.root, (n) => n.type === 'checkbox')[0];
    assert.equal(inline.disabled, true);
    assert.equal(inline.checked, false);
    inline.checked = true;
    inline.dispatchEvent(new Event('change'));
    h.input('width').value = '88.2';
    h.input('width').dispatchEvent(new Event('input'));
    h.input('horizontalOffset').value = '-25.4';
    h.input('horizontalOffset').dispatchEvent(new Event('input'));
    h.button().dispatchEvent(new Event('click'));
    await tick();
    assert.deepEqual(
      h.calls.filter((call) => call.kind === 'write'),
      [
        {
          kind: 'write',
          command: SET_OBJECT_GEOMETRY_COMMAND,
          payload: { target: h.target, patch: { horizontalOffset: -7200 } },
        },
      ],
    );
  } finally {
    h.tool.dispose();
  }
});

test('H5 floating chart applies supported size and position changes in one command', async () => {
  const h = geometryDialog({ floating: true, floatingSize: true });
  try {
    await tick();
    for (const [field, value] of [
      ['width', '88.9'],
      ['verticalOffset', '-25.4'],
    ]) {
      const input = h.input(field);
      assert.equal(input.disabled, false);
      input.value = value;
      input.dispatchEvent(new Event('input'));
    }
    assert.equal(all(h.root, (node) => node.type === 'checkbox')[0].disabled, true);
    h.button().dispatchEvent(new Event('click'));
    await tick();
    assert.deepEqual(
      h.calls.filter(({ kind }) => kind === 'write'),
      [
        {
          kind: 'write',
          command: SET_OBJECT_GEOMETRY_COMMAND,
          payload: { target: h.target, patch: { width: 25200, verticalOffset: -7200 } },
        },
      ],
    );
  } finally {
    h.tool.dispose();
  }
});

test('H5 chart placement checkbox needs explicit authority and can apply on its own', async () => {
  for (const inlinePlacement of [false, true]) {
    const h = geometryDialog({
      floating: true,
      protected: inlinePlacement,
      placementCapability: { inlinePlacement },
    });
    try {
      await tick();
      const checkbox = all(h.root, (n) => n.type === 'checkbox')[0];
      assert.equal(checkbox.checked, false);
      assert.equal(checkbox.disabled, !inlinePlacement);
      if (!inlinePlacement) continue;
      assert.equal(h.input('horizontalOffset').disabled, true);
      assert.equal(h.button().disabled, false);
      checkbox.checked = true;
      h.button().dispatchEvent(new Event('click'));
      await tick();
      assert.deepEqual(
        h.calls.filter((c) => c.kind === 'write').map((c) => c.payload.patch),
        [{ treatAsCharacter: true }],
      );
    } finally {
      h.tool.dispose();
    }
  }
});

test('H5 chart applies floating placement, size and offset in a single command', async () => {
  const h = geometryDialog({ placementCapability: { inlinePlacement: true } });
  try {
    await tick();
    const width = h.input('width');
    width.value = '88.2';
    width.dispatchEvent(new Event('input'));
    const inline = all(h.root, (n) => n.type === 'checkbox')[0];
    const offset = h.input('horizontalOffset');
    assert.equal(offset.disabled, true);
    inline.checked = false;
    inline.dispatchEvent(new Event('change'));
    assert.equal(offset.disabled, false);
    offset.value = '-2.54';
    offset.dispatchEvent(new Event('input'));
    h.button().dispatchEvent(new Event('click'));
    await tick();
    assert.deepEqual(
      h.calls.filter((c) => c.kind === 'write').map((c) => c.payload.patch),
      [{ width: 25002, horizontalOffset: -720, treatAsCharacter: false }],
    );
  } finally {
    h.tool.dispose();
  }
});

const titleField = (h) => all(h.root, (n) => n.dataset.role === 'chart-properties-title')[0];
const titleApply = (h) => all(h.root, (n) => n.dataset.role === 'chart-properties-apply-title')[0];
const titleClear = (h) => all(h.root, (n) => n.dataset.role === 'chart-properties-clear-title')[0];
const dataAction = (h) => all(h.root, (n) => n.textContent === '차트 데이터 편집')[0];
const editTitle = (h, value) => {
  titleField(h).value = value;
  titleField(h).dispatchEvent(new Event('input'));
};

test('H5 Properties applies one retained exact title without mixing geometry or data', async () => {
  const opened = [];
  const writes = [];
  let finish;
  const before = '  원본 😀  ';
  const after = '  바뀐 <&>  ';
  let retained;
  const h = geometryDialog({
    canEditData: () => assert.fail('title receipt already determines data availability'),
    titlePort: (f) => ({
      async capture(target) {
        opened.push(target);
        retained = Object.freeze({ chartTitle: before, state: f.getState(), target });
        return retained;
      },
      current: (capture) => capture === retained,
      apply(...args) {
        writes.push(args);
        return new Promise((resolve) => {
          finish = resolve;
        });
      },
    }),
  });
  await tick();
  assert.deepEqual(opened, [address]);
  assert.equal(titleField(h).value, before);
  assert.equal(titleField(h).rows, 1);
  assert.equal(titleApply(h).disabled, true);
  assert.equal(titleClear(h).hidden, true);
  titleClear(h).dispatchEvent(new Event('click'));
  assert.deepEqual(writes, []);
  for (const invalid of ['', 'a\nb', 'a\tb', '😀'.repeat(129)]) {
    editTitle(h, invalid);
    assert.equal(titleApply(h).disabled, true);
  }
  editTitle(h, after);
  const width = h.input('width');
  const originalWidth = width.value;
  width.value = '88.2';
  width.dispatchEvent(new Event('input'));
  assert.equal(titleApply(h).disabled, true);
  assert.equal(h.button().disabled, true);
  width.value = originalWidth;
  width.dispatchEvent(new Event('input'));
  assert.equal(titleApply(h).disabled, false);
  assert.equal(dataAction(h).disabled, true);
  dataAction(h).dispatchEvent(new Event('click'));
  assert.deepEqual(h.data, []);
  titleField(h).dispatchEvent(new Event('compositionstart'));
  titleApply(h).dispatchEvent(new Event('click'));
  assert.deepEqual(writes, []);
  titleField(h).dispatchEvent(new Event('compositionend'));
  titleApply(h).dispatchEvent(new Event('click'));
  titleApply(h).dispatchEvent(new Event('click'));
  assert.deepEqual(writes, [[retained, [{ chart_title: { expected: before, value: after } }]]]);
  h.replaceState({ ...h.getState() });
  for (const listener of h.listeners) listener();
  finish({ status: 'committed-with-snapshot' });
  await tick();
  assert.deepEqual(h.statuses, ['차트 제목을 변경했습니다.']);
  assert.equal(h.root.children.length, 0);
  h.tool.dispose();
});

test('H5 Properties keeps data handoff and locks unsupported title and geometry edits', async () => {
  for (const valid of [true, false]) {
    const h = geometryDialog({
      titlePort(f) {
        placeInCell(f);
        return {
          capture: async (target) => ({
            state: f.getState(),
            target,
            ...(valid ? { cellDataOnly: true } : {}),
            chartTitle: 'stale title',
            chartTitleCanChangePresence: true,
          }),
          current: () => true,
          apply: () => assert.fail('cell title edit'),
        };
      },
    });
    await tick();
    assert.deepEqual(h.calls, []);
    assert.equal(h.button(), undefined);
    assert.equal(titleApply(h), undefined);
    if (valid) {
      dataAction(h).dispatchEvent(new Event('click'));
      assert.deepEqual(h.data, [address]);
    } else assert.equal(dataAction(h), undefined);
    h.tool.dispose();
  }
  for (const title of [null, '기존 제목']) {
    const writes = [];
    const h = geometryDialog({
      titlePort(f) {
        placeInCell(f);
        return {
          capture: async (target) => ({
            state: f.getState(),
            target,
            cellDataOnly: true,
            cellTitleEditable: true,
            chartTitle: title,
            chartTitleCanChangePresence: true,
          }),
          current: () => true,
          async apply(_capture, edits) {
            writes.push(edits);
            return { status: 'committed-with-snapshot' };
          },
        };
      },
    });
    await tick();
    assert.deepEqual(h.calls, []);
    assert.equal(h.button(), undefined);
    assert.equal(titleField(h).value, title ?? '');
    if (title === null) {
      editTitle(h, '셀 제목');
      assert.equal(dataAction(h).disabled, true);
      titleApply(h).dispatchEvent(new Event('click'));
    } else titleClear(h).dispatchEvent(new Event('click'));
    await tick();
    assert.deepEqual(writes, [
      [{ chart_title: { expected: title, value: title === null ? '셀 제목' : null } }],
    ]);
    h.tool.dispose();
  }
  const f = fixture();
  placeInCell(f);
  const port = createHwp5ChartPropertiesPort(f.editor);
  const observation = port.observe(address);
  const info = await port.capture(observation);
  assert.deepEqual([info.width, info.height, info.geometrySelector], [9000, 4800, null]);
  f.content.hwp5CellChartSizeAvailable = true;
  const active = await port.capture(port.observe(address));
  assert.equal(active.inCell, true);
  assert.deepEqual(active.geometrySelector, { kind: 'chart', section: 0, node: 18 });
  for (const locked of [false, true]) {
    const h = geometryDialog({
      cell: true,
      protected: locked,
      titlePort(inner) {
        placeInCell(inner);
        inner.content.hwp5CellChartSizeAvailable = true;
        return {
          capture: async (target) => ({
            state: inner.getState(),
            target,
            cellDataOnly: true,
            chartTitle: 'uneditable',
          }),
          current: () => true,
          apply: () => assert.fail('size does not imply title authority'),
        };
      },
    });
    await tick();
    assert.equal(h.input('width').disabled, locked);
    assert.equal(h.input('height').disabled, locked);
    assert.equal(h.input('horizontalOffset').disabled, true);
    assert.equal(h.input('verticalOffset').disabled, true);
    assert.equal(all(h.root, (n) => n.type === 'checkbox')[0].disabled, true);
    assert.equal(titleApply(h), undefined);
    assert(dataAction(h));
    if (!locked) {
      h.input('width').value = '25.4';
      h.input('width').dispatchEvent(new Event('input'));
      h.button().dispatchEvent(new Event('click'));
      await tick();
      assert.deepEqual(
        h.calls.filter((c) => c.kind === 'write').map((c) => c.payload.patch),
        [{ width: 7200 }],
      );
    }
    h.tool.dispose();
  }
  f.row.frame.geometry.width++;
  await assert.rejects(port.capture(observation));
  f.content.hwp5CellChartDataAvailable = false;
  assert.equal(port.current(observation), false);
  for (const retained of [{}, { chartTitle: null }, { chartTitleCanChangePresence: true }]) {
    const h = geometryDialog({
      canEditData: () => assert.fail('title port capture suffices'),
      titlePort: (f) => ({
        capture: async (target) => ({ ...retained, state: f.getState(), target }),
        current: () => true,
        apply: () => assert.fail('old/untitled charts cannot replace titles'),
      }),
    });
    await tick();
    assert.equal(titleApply(h).hidden, true);
    assert.equal(titleClear(h).hidden, true);
    dataAction(h).dispatchEvent(new Event('click'));
    assert.deepEqual(h.data, [address]);
    h.tool.dispose();
  }
});

test('H5 Properties discards a delayed title capture and fences expired authority', async () => {
  let finish;
  let alive = true;
  const titlePort = (f) => ({
    capture: (target) =>
      new Promise((resolve) => {
        const state = f.getState();
        finish = () => resolve({ chartTitle: '기존', state, target });
      }),
    current: () => alive,
    apply: () => assert.fail('stale title cannot write'),
  });
  const stale = geometryDialog({ titlePort });
  await tick();
  stale.replaceState({ ...stale.getState(), documentId: 'another' });
  for (const listener of stale.listeners) listener();
  finish();
  await tick();
  assert.equal(stale.root.children.length, 0);
  stale.tool.dispose();

  const expired = geometryDialog({ titlePort });
  await tick();
  finish();
  await tick();
  editTitle(expired, '새 제목');
  alive = false;
  titleApply(expired).dispatchEvent(new Event('click'));
  assert.equal(expired.root.children.length, 0);
  expired.tool.dispose();
});

test('v23 H5 Properties adds an exact title from an explicit null capture', async () => {
  const writes = [];
  let retained;
  const h = geometryDialog({
    titlePort: (f) => ({
      async capture(target) {
        return (retained = {
          state: f.getState(),
          target,
          chartTitle: null,
          chartTitleCanChangePresence: true,
        });
      },
      current: (value) => value === retained,
      async apply(...args) {
        writes.push(args);
        return { status: 'committed-with-snapshot' };
      },
    }),
  });
  await tick();
  assert.equal(titleField(h).value, '');
  assert.equal(titleField(h).getAttribute('aria-invalid'), 'false');
  assert.equal(titleApply(h).textContent, '제목 추가');
  assert.equal(titleApply(h).disabled, true);
  assert.equal(titleClear(h).hidden, true);
  titleApply(h).dispatchEvent(new Event('click'));
  titleClear(h).dispatchEvent(new Event('click'));
  assert.deepEqual(writes, []);
  const value = '  새 제목 😀<&>  ';
  editTitle(h, value);
  titleApply(h).dispatchEvent(new Event('click'));
  await tick();
  assert.deepEqual(writes, [[retained, [{ chart_title: { expected: null, value } }]]]);
  assert.deepEqual(h.statuses, ['차트 제목을 추가했습니다.']);
  h.tool.dispose();
});

test('v23 H5 Properties clears through an explicit null action with no geometry or empty draft write', async () => {
  const expected = '  기존 제목 😀  ';
  const writes = [];
  let retained, finish;
  const h = geometryDialog({
    titlePort: (f) => ({
      async capture(target) {
        return (retained = {
          state: f.getState(),
          target,
          chartTitle: expected,
          chartTitleCanChangePresence: true,
        });
      },
      current: (value) => value === retained,
      apply(...args) {
        writes.push(args);
        return new Promise((resolve) => {
          finish = resolve;
        });
      },
    }),
  });
  await tick();
  assert.equal(titleClear(h).hidden, false);
  const width = h.input('width');
  const originalWidth = width.value;
  width.value = '88.2';
  width.dispatchEvent(new Event('input'));
  assert.equal(titleClear(h).disabled, true);
  titleClear(h).dispatchEvent(new Event('click'));
  assert.deepEqual(writes, []);
  width.value = originalWidth;
  width.dispatchEvent(new Event('input'));
  editTitle(h, '');
  assert.equal(titleApply(h).disabled, true);
  titleApply(h).dispatchEvent(new Event('click'));
  assert.deepEqual(writes, []);
  titleField(h).dispatchEvent(new Event('compositionstart'));
  titleClear(h).dispatchEvent(new Event('click'));
  assert.deepEqual(writes, []);
  titleField(h).dispatchEvent(new Event('compositionend'));
  titleClear(h).dispatchEvent(new Event('click'));
  titleClear(h).dispatchEvent(new Event('click'));
  assert.deepEqual(writes, [[retained, [{ chart_title: { expected, value: null } }]]]);
  finish({ status: 'committed-with-snapshot' });
  await tick();
  assert.deepEqual(h.statuses, ['차트 제목을 지웠습니다.']);
  h.tool.dispose();
});
