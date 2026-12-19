import test from 'node:test';
import assert from 'node:assert/strict';
import { createHwp5ChartDataEditor } from '../../../packages/core/src/commands/hwp5-chart-data.ts';
import { observeNativeReadSource } from '../../../packages/core/src/internal/native-read-source-evidence.ts';
import {
  HWP5_CHART_LITERAL_PIE_PROFILE as PIE,
  HWP5_CHART_LITERAL_DOUGHNUT_PROFILE as DOUGHNUT,
  HWP5_CHART_LITERAL_AREA_PROFILE as AREA,
  HWP5_CHART_LITERAL_AREA_3D_PROFILE as AREA_3D,
  HWP5_CHART_LITERAL_STACKED_COLUMN_PROFILE as STACKED_COLUMN,
  HWP5_CHART_LITERAL_BAR_3D_PROFILE as BAR_3D,
  HWP5_CHART_LITERAL_LINE_PROFILE as LINE,
  HWP5_CHART_LITERAL_LINE_3D_PROFILE as LINE_3D,
  HWP5_CHART_LITERAL_COMBO_PROFILE as COMBO,
  HWP5_CHART_LITERAL_SCATTER_PROFILE as SCATTER,
  HWP5_CHART_LITERAL_SCATTER_LINE_PROFILE as SCATTER_LINE,
  HWP5_CHART_LITERAL_BUBBLE_PROFILE as BUBBLE,
} from '../../../js/hwp5-chart-literal-profiles.mjs';
import { installFormattingTestStyles } from './formatting-style-preload.mjs';
import { documentFixture, fire, all } from './formatting-dialog-test-dom.ts';
const styles = installFormattingTestStyles();
const { createHwp5ChartDataTool } = await import('../src/hwp5-chart-data-tool.ts');
const { createHwp5ChartPropertiesTool } = await import('../src/hwp5-chart-properties-tool.ts');
styles.deregister();
function fixture(
  qualified = true,
  suppliedLiterals = null,
  profile = undefined,
  renameAvailable = false,
  rightValueAxisBounds = undefined,
  chartKind = undefined,
  barDirection = undefined,
  barGrouping = undefined,
  lineAreaGrouping = undefined,
) {
  const target = { section: 0, controlNode: 17 };
  const owner = {
    control_node: 17,
    component_node: 18,
    ole_node: 19,
    paragraph_node: 14,
    paragraph: 2,
    current_unit: 0,
  };
  const token = {
    editorId: 'e',
    documentId: 'd',
    generation: 1,
    operationRevision: 1,
    viewRevision: 1,
  };
  let state = {
    ...token,
    token,
    status: 'ready',
    nativeHistoryRevision: 0,
    nativeHistoryStats: { protocolVersion: 2 },
    capabilities: {},
    content: {
      format: 'hwp5',
      hwp5ChartLiteralEditAvailable: true,
      hwp5ChartDisplayAvailable: true,
      hwp5ChartSourceEpoch: '2',
      hwp5ChartHistoryRevision: 0,
      hwp5ChartTargets: [
        {
          kind: 'hwp5-chart',
          ...target,
          componentNode: 18,
          oleNode: 19,
          physicalParagraphNode: 14,
          paragraph: 2,
          anchorUnit: 0,
          owner,
          sourceEpoch: '2',
          historyRevision: 0,
          resource: {},
        },
      ],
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
    },
  };
  // Controlled private-source observation fixture, never product admission/profile registration.
  if (qualified)
    observeNativeReadSource(state, {
      kind: 'load',
      binding: { format: 'hwp5' },
      context: { ...token, requestId: 1 },
      sourceContext: {},
      publicationSequence: 1,
      authority: () => true,
    });
  const calls = [],
    listeners = new Set();
  let wait = null,
    beforeReply = () => {};
  const literals = suppliedLiterals ?? {
    categories: ['A', 'B'],
    series: [{ name: 'S', values: ['20', '40'] }],
  };
  const editor = {
    getEditorState: () => state,
    registerStateListener(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    async readResource(message, settings) {
      calls.push(['read', message, settings]);
      if (wait) await wait;
      beforeReply();
      return {
        kind: 'hwp5-chart-data-capture',
        ...target,
        leaseKey: 'private',
        historyRevision: 0,
        literals,
        ...(profile === undefined ? {} : { profile }),
        ...(renameAvailable ? { seriesRenameAvailable: true } : {}),
        ...(rightValueAxisBounds === undefined ? {} : { rightValueAxisBounds }),
        ...(chartKind === undefined ? {} : { chartKind }),
        ...(barDirection === undefined ? {} : { barDirection }),
        ...(barGrouping === undefined ? {} : { barGrouping }),
        ...(lineAreaGrouping === undefined ? {} : { lineAreaGrouping }),
      };
    },
    async requestExperimental(message, settings) {
      calls.push(['write', message, settings]);
      return { status: 'committed-with-snapshot', state, context: {}, changed: true };
    },
  };
  return {
    editor,
    target,
    calls,
    getState: () => state,
    replace() {
      state = { ...state };
      for (const f of listeners) f();
    },
    delay(p) {
      wait = p;
    },
    beforeReply(fn) {
      beforeReply = fn;
    },
  };
}
test('Core rejects unqualified direct/counterfeit capability state before querying', async () => {
  const f = fixture(false),
    api = createHwp5ChartDataEditor(f.editor);
  assert.equal(api.presentation().enabled, false);
  await assert.rejects(api.capture(f.target), /Unavailable/);
  assert.equal(f.calls.length, 0);
});
test('Core capture is private, exact target/token, copied data; stale response and cloned capture refuse', async () => {
  const f = fixture(),
    api = createHwp5ChartDataEditor(f.editor),
    c = await api.capture(f.target);
  assert.equal(f.calls[0][1].controlNode, 17);
  assert.equal(f.calls[0][1].wrapper, undefined);
  assert.deepEqual(f.calls[0][2], { token: f.getState().token });
  assert(Object.isFrozen(c.literals.series[0].values));
  assert.equal(api.current(c), true);
  await assert.rejects(api.apply({ ...c }, []), /Stale/);
  f.replace();
  assert.equal(api.current(c), false);
  const g = fixture(),
    other = createHwp5ChartDataEditor(g.editor);
  g.beforeReply(() => g.replace());
  await assert.rejects(other.capture(g.target), /Unavailable|Stale/);
});
test('Core applies logical edit once and keeps PNG and full witness out of public DTO', async () => {
  const f = fixture(),
    api = createHwp5ChartDataEditor(f.editor),
    c = await api.capture(f.target);
  const edits = [{ value: { series: 0, category: 0, expected: '20', value: '73' } }];
  await api.apply(c, edits);
  assert.deepEqual(f.calls[1][1], { kind: 'hwp5-chart-data-apply', leaseKey: 'private', edits });
  assert.deepEqual(f.calls[1][2], { mutation: true, token: c.state.token });
  await assert.rejects(api.apply(c, edits), /Stale/);
  assert.equal(f.calls.filter((x) => x[0] === 'write').length, 1);
});
function domFixture() {
  const d = documentFixture(),
    original = d.doc.createElement;
  d.doc.createElement = (tag) => {
    const e = original(tag);
    e.replaceChildren = (...nodes) => {
      const previous = [...e.children];
      for (const n of previous) n.remove();
      e.append(...nodes);
    };
    e.closest = (selector) =>
      e.tagName === 'BUTTON' && e.dataset.chartGridPoint !== undefined
        ? e
        : e.parentElement?.closest?.(selector);
    return e;
  };
  return d;
}
test('actual H5 dialog/grid input and Apply events produce one logical data edit, not a PNG', async () => {
  const f = fixture(),
    dom = domFixture(),
    notes = [];
  const tool = createHwp5ChartDataTool({
    root: dom.root,
    editor: f.editor,
    onStatus: (s) => notes.push(s),
    onClose() {},
  });
  await tool.open(f.target);
  const nodes = all(dom.root),
    input = nodes.find((n) => n.tagName === 'INPUT'),
    apply = nodes.find((n) => n.textContent === '변경 일괄 적용');
  assert.equal(dom.role('hwp5-chart-data').getAttribute('aria-modal'), 'true');
  assert.equal(input.value, '20');
  input.value = '73';
  fire(input, 'input');
  assert.equal(apply.disabled, false);
  fire(apply, 'click');
  fire(apply, 'click');
  await new Promise((r) => setImmediate(r));
  const write = f.calls.find((x) => x[0] === 'write');
  assert.deepEqual(write[1].edits, [
    { value: { series: 0, category: 0, expected: '20', value: '73' } },
  ]);
  assert.equal('rendered' in write[1], false);
  assert.match(notes[0], /수정/);
  tool.dispose();
});
test('close while capture pending drops late reply; IME and stale publication disable edits', async () => {
  const f = fixture(),
    dom = domFixture();
  let release;
  f.delay(new Promise((r) => (release = r)));
  const tool = createHwp5ChartDataTool({
    root: dom.root,
    editor: f.editor,
    onStatus() {},
    onClose() {},
  });
  const pending = tool.open(f.target);
  tool.dispose();
  release();
  await pending;
  assert.equal(
    all(dom.root).some((n) => n.dataset.role === 'hwp5-chart-data'),
    false,
  );
  const g = fixture(),
    d = domFixture(),
    t = createHwp5ChartDataTool({ root: d.root, editor: g.editor, onStatus() {}, onClose() {} });
  await t.open(g.target);
  const layer = d.role('hwp5-chart-data'),
    input = all(d.root).find((n) => n.tagName === 'INPUT'),
    apply = all(d.root).find((n) => n.textContent === '변경 일괄 적용');
  input.value = '73';
  fire(input, 'input');
  fire(layer, 'compositionstart');
  assert.equal(input.disabled, false, 'composition keeps the active text field enabled');
  fire(apply, 'click');
  assert.equal(g.calls.filter((x) => x[0] === 'write').length, 0);
  fire(layer, 'compositionend');
  assert.equal(apply.disabled, false);
  g.replace();
  assert.equal(
    all(d.root).some((n) => n.dataset.role === 'hwp5-chart-data'),
    false,
  );
  t.dispose();
});

test('H5 read-only properties exposes data action only after canonical admission and preserves exact clicked target', async () => {
  for (const allowed of [false, true]) {
    const f = fixture(),
      dom = domFixture(),
      state = f.getState(),
      row = state.content.hwp5ChartTargets[0],
      actions = [];
    row.owner.geometry = { width: 36000, height: 22000 };
    row.resource = { physical_id: 1, resource_sha256: Array(32).fill(9) };
    f.editor.readResource = async () => ({
      kind: 'hwp5-chart-display',
      ...f.target,
      historyRevision: 0,
      chart: {
        kind: 'hwp5_chart_display',
        format: 'hwp5',
        version: 1,
        section: 0,
        owner: structuredClone(row.owner),
        physical_id: 1,
        resource_sha256: Array(32).fill(9),
        data: { rich_text: [] },
      },
    });
    const tool = createHwp5ChartPropertiesTool({
      root: dom.root,
      editor: f.editor,
      onStatus() {},
      onClose() {},
      canEditData: async (t) => {
        assert.deepEqual(t, f.target);
        return allowed;
      },
      onEditData: (t) => actions.push(t),
    });
    tool.open(f.target);
    await new Promise((r) => setImmediate(r));
    const button = all(dom.root).find((n) => n.textContent === '차트 데이터 편집');
    assert.equal(!!button, allowed);
    if (button) {
      fire(button, 'click');
      assert.deepEqual(actions, [f.target]);
      assert.equal(
        all(dom.root).some((n) => n.dataset.role === 'hwp5-chart-properties'),
        false,
      );
    }
    tool.dispose();
  }
});

test('horizontal catalog-shaped data reuses grid and routes one exact value command', async () => {
  // Logical data only. Native canonical admission and real Worker paint are separate gates.
  const f = fixture(true, {
    categories: ['North', 'East', 'South'],
    series: [
      { name: 'Blue', values: ['30', '-10', '0'] },
      { name: 'Orange', values: ['20', '-20', '10'] },
    ],
  });
  const dom = domFixture();
  const tool = createHwp5ChartDataTool({
    root: dom.root,
    editor: f.editor,
    onStatus() {},
    onClose() {},
  });
  await tool.open(f.target);
  const nodes = all(dom.root),
    input = nodes.find((n) => n.tagName === 'INPUT'),
    apply = nodes.find((n) => n.textContent === '변경 일괄 적용');
  assert.equal(input.value, '30');
  input.value = '77';
  fire(input, 'input');
  fire(apply, 'click');
  await new Promise((resolve) => setImmediate(resolve));
  const writes = f.calls.filter((x) => x[0] === 'write');
  assert.equal(writes.length, 1);
  assert.deepEqual(writes[0][1].edits, [
    { value: { series: 0, category: 0, expected: '30', value: '77' } },
  ]);
  assert.equal('profile' in writes[0][1], false);
  assert.equal('rendered' in writes[0][1], false);
  tool.dispose();
});

for (const profile of [PIE, DOUGHNUT])
  test(
    profile + ' dialog validates raw drafts before dispatch and keeps exact spelling after refusal',
    async () => {
      const f = fixture(
        true,
        { categories: ['가', '나', '다'], series: [{ name: '원형', values: ['1', '2', '3'] }] },
        profile,
      );
      const dom = domFixture();
      const tool = createHwp5ChartDataTool({
        root: dom.root,
        editor: f.editor,
        onStatus() {},
        onClose() {},
      });
      await tool.open(f.target);
      const nodes = all(dom.root),
        input = nodes.find((n) => n.tagName === 'INPUT'),
        apply = nodes.find((n) => n.textContent === '변경 일괄 적용');
      for (const text of ['-1e-5000', '1e-5000', 'NaN', '1e-320']) {
        input.value = text;
        fire(input, 'input');
        assert.equal(input.value, text);
        assert.equal(apply.disabled, true);
        assert.equal(input.getAttribute('aria-invalid'), 'true');
        fire(apply, 'click');
        await new Promise((r) => setImmediate(r));
        assert.equal(f.calls.filter((c) => c[0] === 'write').length, 0);
      }
      input.value = '+7.00';
      fire(input, 'input');
      assert.equal(apply.disabled, false);
      fire(apply, 'click');
      await new Promise((r) => setImmediate(r));
      assert.deepEqual(f.calls.find((c) => c[0] === 'write')[1].edits, [
        { value: { series: 0, category: 0, expected: '1', value: '+7.00' } },
      ]);
      tool.dispose();
    },
  );
test('Core propagates pie profile observation without publishing witness or authority', async () => {
  const f = fixture(true, null, 'spec24_standard_pie_literals_v1');
  const c = await createHwp5ChartDataEditor(f.editor).capture(f.target);
  assert.equal(c.profile, 'spec24_standard_pie_literals_v1');
  assert.equal('witness' in c, false);
  assert.equal('leaseKey' in c, false);
});

test('Core rejects malformed doughnut capture and validates value edits before consuming the lease', async () => {
  const valid = {
    categories: ['a'],
    series: [
      { name: 'a', values: ['1'] },
      { name: 'b', values: ['2'] },
    ],
  };
  const rings = fixture(true, valid, DOUGHNUT);
  const ringApi = createHwp5ChartDataEditor(rings.editor);
  const ringCapture = await ringApi.capture(rings.target);
  const change = { value: { series: 1, category: 0, expected: '2', value: '0' } };
  await assert.rejects(ringApi.apply(ringCapture, [change]), /EmptyPieMagnitude/);
  assert(ringApi.current(ringCapture));
  const next = [{ value: { ...change.value, value: '3' } }];
  await ringApi.apply(ringCapture, next);
  assert.deepEqual(rings.calls.find(([mode]) => mode === 'write')[1].edits, next);
  const malformed = fixture(
    true,
    {
      categories: ['a'],
      series: [
        { name: 'a', values: ['1'] },
        { name: 'b', values: ['2', '3'] },
      ],
    },
    DOUGHNUT,
  );
  await assert.rejects(
    createHwp5ChartDataEditor(malformed.editor).capture(malformed.target),
    /InvalidChartLiteralData/,
  );
  const f = fixture(true, null, DOUGHNUT);
  const api = createHwp5ChartDataEditor(f.editor);
  const capture = await api.capture(f.target);
  assert.equal(capture.profile, DOUGHNUT);
  await assert.rejects(
    api.apply(capture, [{ value: { series: 0, category: 0, expected: '20', value: '-1' } }]),
    /InvalidChartNumericValue/,
  );
  assert(api.current(capture));
  assert.equal(f.calls.filter(([mode]) => mode === 'write').length, 0);
  const edits = [
    { category: { category: 0, expected: capture.literals.categories[0], value: '새 범주' } },
  ];
  await api.apply(capture, edits);
  assert.deepEqual(f.calls.find(([mode]) => mode === 'write')[1].edits, edits);
  assert.equal(api.current(capture), false);
});

for (const [name, profile] of [
  ['area', AREA],
  ['combination', COMBO],
]) {
  test(`canonical ${name} dialog edits a category and a signed value in the second series`, async () => {
    const f = fixture(
      true,
      {
        categories: ['North', 'East'],
        series: [
          { name: 'Blue', values: ['30', '4'] },
          { name: 'Orange', values: ['20', '6'] },
        ],
      },
      profile,
    );
    const dom = domFixture();
    const tool = createHwp5ChartDataTool({
      root: dom.root,
      editor: f.editor,
      onStatus() {},
      onClose() {},
    });
    try {
      await tool.open(f.target);
      const input = all(dom.root).find((node) => node.tagName === 'INPUT');
      for (const [original, value] of [
        ['East', '서쪽'],
        ['6', '-7.50'],
      ]) {
        const nodes = all(dom.root);
        const cell = nodes.find(
          (node) => node.dataset.chartGridPoint !== undefined && node.textContent === original,
        );
        assert(cell);
        const click = new Event('click');
        Object.defineProperty(click, 'target', { value: cell });
        nodes.find((node) => node.tagName === 'TBODY').dispatchEvent(click);
        assert.equal(input.value, original);
        input.value = value;
        fire(input, 'input');
      }
      fire(
        all(dom.root).find((node) => node.textContent === '변경 일괄 적용'),
        'click',
      );
      await new Promise((resolve) => setImmediate(resolve));
      const writes = f.calls.filter(([mode]) => mode === 'write');
      assert.equal(writes.length, 1);
      assert.deepEqual(writes[0][1].edits, [
        { category: { category: 1, expected: 'East', value: '서쪽' } },
        { value: { series: 1, category: 1, expected: '6', value: '-7.50' } },
      ]);
    } finally {
      tool.dispose();
    }
  });
}

test('scatter dialog preserves series holes and dispatches real X/Y cell addresses', async () => {
  const literals = {
    categories: [],
    series: [
      { name: 'Short', x_values: ['1'], values: ['2'] },
      { name: 'Long', x_values: ['3', '4'], values: ['5', '6'] },
    ],
  };
  const f = fixture(true, literals, SCATTER);
  const api = createHwp5ChartDataEditor(f.editor);
  const capture = await api.capture(f.target);
  assert.deepEqual(capture.literals, literals);
  assert(Object.isFrozen(capture.literals.series[0].x_values));
  await assert.rejects(
    api.apply(capture, [{ value: { series: 0, category: 0, expected: '2', value: '7' } }]),
    /InvalidChartLiteralEdits/,
  );
  assert(api.current(capture));
  const malformed = fixture(
    true,
    { ...literals, series: [{ ...literals.series[0], values: ['2', '3'] }] },
    SCATTER,
  );
  await assert.rejects(
    createHwp5ChartDataEditor(malformed.editor).capture(malformed.target),
    /InvalidChartLiteralData/,
  );
  const dom = domFixture();
  const tool = createHwp5ChartDataTool({
    root: dom.root,
    editor: f.editor,
    onStatus() {},
    onClose() {},
  });
  try {
    await tool.open(f.target);
    const input = all(dom.root).find((node) => node.tagName === 'INPUT');
    const body = all(dom.root).find((node) => node.tagName === 'TBODY');
    assert.deepEqual(
      body.children[1].children.slice(1, 3).map((cell) => [cell.textContent, cell.children.length]),
      [
        ['—', 0],
        ['—', 0],
      ],
    );
    for (const [original, value, axis] of [
      ['4', '-7.50', 'X'],
      ['6', '+0.2', 'Y'],
    ]) {
      const button = all(body).find(
        (node) => node.dataset.chartGridPoint !== undefined && node.textContent === original,
      );
      assert.match(button.getAttribute('aria-label'), new RegExp('Long ' + axis));
      const click = new Event('click');
      Object.defineProperty(click, 'target', { value: button });
      body.dispatchEvent(click);
      assert.equal(input.value, original);
      input.value = value;
      fire(input, 'input');
    }
    fire(
      all(dom.root).find((node) => node.textContent === '변경 일괄 적용'),
      'click',
    );
    await new Promise((resolve) => setImmediate(resolve));
    const writes = f.calls.filter(([mode]) => mode === 'write');
    assert.equal(writes.length, 1);
    assert.deepEqual(writes[0][1].edits, [
      { coordinate: { axis: 'x', series: 1, point: 1, expected: '4', value: '-7.50' } },
      { coordinate: { axis: 'y', series: 1, point: 1, expected: '6', value: '+0.2' } },
    ]);
  } finally {
    tool.dispose();
  }
});

test('bubble dialog preserves ragged X/Y/size columns and submits a nonnegative size edit', async () => {
  const literals = {
    categories: [],
    series: [
      { name: 'Short', x_values: ['1'], values: ['2'], bubble_sizes: ['3'] },
      { name: 'Long', x_values: ['4', '5'], values: ['6', '7'], bubble_sizes: ['8', '9'] },
    ],
  };
  const f = fixture(true, literals, BUBBLE);
  const api = createHwp5ChartDataEditor(f.editor);
  const capture = await api.capture(f.target);
  assert(Object.isFrozen(capture.literals.series[0].bubble_sizes));
  const malformed = fixture(
    true,
    { ...literals, series: [{ ...literals.series[0], bubble_sizes: [] }] },
    BUBBLE,
  );
  await assert.rejects(
    createHwp5ChartDataEditor(malformed.editor).capture(malformed.target),
    /InvalidChartLiteralData/,
  );
  const dom = domFixture();
  const tool = createHwp5ChartDataTool({
    root: dom.root,
    editor: f.editor,
    onStatus() {},
    onClose() {},
  });
  try {
    await tool.open(f.target);
    const input = all(dom.root).find((node) => node.tagName === 'INPUT');
    const body = all(dom.root).find((node) => node.tagName === 'TBODY');
    assert.deepEqual(
      body.children[1].children.slice(1, 4).map((cell) => [cell.textContent, cell.children.length]),
      [
        ['—', 0],
        ['—', 0],
        ['—', 0],
      ],
    );
    const button = all(body).find(
      (node) => node.dataset.chartGridPoint !== undefined && node.textContent === '9',
    );
    assert.match(button.getAttribute('aria-label'), /Long 크기/);
    const click = new Event('click');
    Object.defineProperty(click, 'target', { value: button });
    body.dispatchEvent(click);
    assert.equal(input.value, '9');
    input.value = '-3';
    fire(input, 'input');
    assert.equal(input.getAttribute('aria-invalid'), 'true');
    const apply = all(dom.root).find((node) => node.textContent === '변경 일괄 적용');
    assert.equal(apply.disabled, true);
    input.value = '+0.50';
    fire(input, 'input');
    assert.equal(apply.disabled, false);
    fire(apply, 'click');
    await new Promise((resolve) => setImmediate(resolve));
    const writes = f.calls.filter(([mode]) => mode === 'write');
    assert.equal(writes.length, 1);
    assert.deepEqual(writes[0][1].edits, [
      { coordinate: { axis: 'size', series: 1, point: 1, expected: '9', value: '+0.50' } },
    ]);
  } finally {
    tool.dispose();
  }
});

function structureDialog(profile = COMBO, renameAvailable = false, maxAppendPoints = 2) {
  const isBubble = profile === BUBBLE;
  const isCoordinate = isBubble || profile === SCATTER || profile === SCATTER_LINE;
  const categories = isCoordinate ? [] : ['A', 'B'];
  const f = fixture(
    true,
    {
      categories,
      series: [
        {
          name: 'Bar',
          values: ['1', '2'],
          ...(isCoordinate ? { x_values: ['3', '4'] } : {}),
          ...(isBubble ? { bubble_sizes: ['5', '6'] } : {}),
        },
        ...(profile === PIE || isCoordinate ? [] : [{ name: 'Trend', values: ['10', '20'] }]),
      ],
    },
    profile,
    renameAvailable,
  );
  const dom = domFixture();
  const primary = {
    plotNode: 5,
    kind: isBubble
      ? 'bubbleChart'
      : isCoordinate
        ? 'scatterChart'
        : profile === AREA
          ? 'areaChart'
          : 'barChart',
    canAdd: !isCoordinate || maxAppendPoints > 0,
    ...(isCoordinate ? { maxAppendPoints } : {}),
    series: [{ seriesNode: 15, index: 4, order: 0, name: 'Bar', canRemove: true }],
  };
  const line = {
    plotNode: 6,
    kind: 'lineChart',
    canAdd: false,
    series: [{ seriesNode: 19, index: 1, order: 1, name: 'Trend', canRemove: false }],
  };
  const discovery = {
    categories,
    plots: profile === AREA || isCoordinate ? [primary] : [primary, line],
  };
  const writes = [],
    released = [];
  let issued,
    delay,
    discoveries = 0;
  const tool = createHwp5ChartDataTool({
    root: dom.root,
    editor: f.editor,
    onStatus() {},
    onClose() {},
    seriesPort: {
      async discover() {
        discoveries++;
        return discovery;
      },
      discoveryCurrent: (d) => d === discovery,
      async capturePlot(d, plot) {
        assert.equal(d, discovery);
        assert.equal(plot, primary);
        if (delay) await delay;
        return (issued = { categories, plot });
      },
      current: (capture) => capture === issued,
      async apply(capture, change) {
        assert.equal(capture, issued);
        writes.push(change);
        return { status: 'committed-with-snapshot' };
      },
      release(capture) {
        released.push(capture);
      },
    },
  });
  const nodes = () => all(dom.root);
  const byText = (text) => nodes().find((n) => n.textContent === text);
  const input = (label) => nodes().find((n) => n.getAttribute('aria-label') === label);
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  const choosePlot = () => {
    const select = input('계열을 변경할 플롯');
    if (profile === COMBO) assert.equal(select.children[2].disabled, true);
    select.value = String(primary.plotNode);
    fire(select, 'change');
  };
  return {
    f,
    dom,
    tool,
    byText,
    input,
    settle,
    choosePlot,
    writes,
    released,
    discoveries: () => discoveries,
    delay: (p) => {
      delay = p;
    },
  };
}

test('H5 combo structure uses one owned append or remove and refuses mixed literal drafts', async () => {
  const h = structureDialog();
  await h.tool.open(h.f.target);
  await h.settle();
  h.choosePlot();
  await h.settle();
  fire(h.byText('계열 추가'), 'click');
  for (const [label, value] of [
    ['새 계열 이름', 'Added'],
    ['1. A 값', '3'],
    ['2. B 값', '4'],
  ]) {
    const input = h.input(label);
    input.value = value;
    fire(input, 'input');
  }
  const literal = h.input('선택한 차트 값');
  literal.value = '9';
  fire(literal, 'input');
  fire(h.byText('변경 일괄 적용'), 'click');
  assert.equal(h.writes.length, 0);
  assert.equal(h.f.calls.filter(([kind]) => kind === 'write').length, 0);
  literal.value = '1';
  fire(literal, 'input');
  const apply = h.byText('변경 일괄 적용');
  fire(apply, 'click');
  fire(apply, 'click');
  await h.settle();
  assert.deepEqual(h.writes, [{ kind: 'append', name: 'Added', values: ['3', '4'] }]);
  assert.equal(h.released.length, 1);

  await h.tool.open(h.f.target);
  await h.settle();
  h.choosePlot();
  await h.settle();
  fire(h.byText('1. Bar 삭제'), 'click');
  fire(h.byText('변경 일괄 적용'), 'click');
  await h.settle();
  assert.deepEqual(h.writes[1], { kind: 'remove', seriesNode: 15, index: 4, order: 0 });
  assert.equal(h.writes.length, 2);
  assert.equal(h.released.length, 2);
  h.tool.dispose();
});

test('H5 stale plot capture is released and unsupported profiles keep only the literal lane', async () => {
  const h = structureDialog();
  let resolve;
  h.delay(
    new Promise((finish) => {
      resolve = finish;
    }),
  );
  await h.tool.open(h.f.target);
  await h.settle();
  h.choosePlot();
  await h.settle();
  h.f.replace();
  resolve();
  await h.settle();
  assert.equal(h.byText('계열 추가'), undefined);
  assert.equal(h.released.length, 1);
  assert.deepEqual(h.writes, []);
  h.tool.dispose();

  const other = structureDialog(PIE);
  await other.tool.open(other.f.target);
  await other.settle();
  assert.equal(other.discoveries(), 0);
  assert.equal(other.input('계열을 변경할 플롯'), undefined);
  const literal = other.input('선택한 차트 값');
  literal.value = '7';
  fire(literal, 'input');
  fire(other.byText('변경 일괄 적용'), 'click');
  await other.settle();
  assert.equal(other.f.calls.filter(([kind]) => kind === 'write').length, 1);
  assert.deepEqual(other.writes, []);
  other.tool.dispose();
});

test('H5 single area plot offers the correct label and sends an owned series edit', async (t) => {
  const h = structureDialog(AREA);
  t.after(() => h.tool.dispose());
  await h.tool.open(h.f.target);
  await h.settle();
  const select = h.input('계열을 변경할 플롯');
  assert.deepEqual(
    select.children.map((option) => option.textContent),
    ['플롯 선택', '영역'],
  );
  h.choosePlot();
  await h.settle();
  fire(h.byText('1. Bar 삭제'), 'click');
  fire(h.byText('변경 일괄 적용'), 'click');
  await h.settle();
  assert.deepEqual(h.writes, [{ kind: 'remove', seriesNode: 15, index: 4, order: 0 }]);
});

test('H5 bubble structure stages variable X/Y/size rows and rejects mixed or negative edits', async (t) => {
  const h = structureDialog(BUBBLE);
  t.after(() => h.tool.dispose());
  await h.tool.open(h.f.target);
  await h.settle();
  h.choosePlot();
  await h.settle();
  fire(h.byText('계열 추가'), 'click');
  assert.equal(h.byText('점 1 삭제').disabled, true);
  fire(h.byText('점 추가'), 'click');
  assert.equal(h.byText('점 추가').disabled, true);
  const oldField = h.input('점 2 크기');
  fire(h.byText('점 2 삭제'), 'click');
  assert.equal(h.input('점 2 크기'), undefined);
  fire(oldField, 'input');
  fire(h.byText('점 추가'), 'click');
  const fill = (label, value) => {
    const input = h.input(label);
    input.value = value;
    fire(input, 'input');
  };
  for (const [label, value] of Object.entries({
    '새 계열 이름': ' 좌표 ',
    '점 1 X': '-3.50',
    '점 1 Y': '9e0',
    '점 1 크기': '-1e-999',
    '점 2 X': '4',
    '점 2 Y': '8',
    '점 2 크기': '0',
  }))
    fill(label, value);
  const apply = h.byText('변경 일괄 적용');
  fire(apply, 'click');
  assert.deepEqual(h.writes, []);
  fill('점 1 크기', '0.25');
  const literal = h.input('선택한 차트 좌표');
  const original = literal.value;
  fill('선택한 차트 좌표', '6');
  fire(apply, 'click');
  assert.deepEqual(h.writes, []);
  fill('선택한 차트 좌표', original);
  fire(apply, 'click');
  fire(apply, 'click');
  await h.settle();
  assert.deepEqual(h.writes, [
    {
      kind: 'append_xy',
      name: ' 좌표 ',
      x_values: ['-3.50', '4'],
      values: ['9e0', '8'],
      bubble_sizes: ['0.25', '0'],
    },
  ]);
  assert.equal(h.released.length, 1);
});

test('H5 line scatter enforces two points and remove keeps exact captured series identity', async (t) => {
  const h = structureDialog(SCATTER_LINE);
  t.after(() => h.tool.dispose());
  await h.tool.open(h.f.target);
  await h.settle();
  h.choosePlot();
  await h.settle();
  fire(h.byText('계열 추가'), 'click');
  assert(h.input('점 2 X'));
  assert.equal(h.input('점 2 크기'), undefined);
  assert.equal(h.byText('점 2 삭제').disabled, true);
  assert.equal(h.byText('점 추가').disabled, true);
  fire(h.byText('계열 변경 취소'), 'click');
  fire(h.byText('1. Bar 삭제'), 'click');
  fire(h.byText('변경 일괄 적용'), 'click');
  await h.settle();
  assert.deepEqual(h.writes, [{ kind: 'remove', seriesNode: 15, index: 4, order: 0 }]);
});

test('H5 rename uses the selected literal series ordinal, exact Unicode, and one standalone apply', async (t) => {
  const h = structureDialog(COMBO, true);
  t.after(() => h.tool.dispose());
  await h.tool.open(h.f.target);
  const select = h.input('이름을 변경할 계열');
  select.value = '1';
  fire(select, 'change');
  const name = h.input('계열 이름');
  assert.equal(name.value, 'Trend');
  const exact = '  새<&😀_x0041_\n이름  ';
  name.value = exact;
  fire(name, 'input');
  const apply = h.byText('변경 일괄 적용');
  const dialog = h.dom.role('hwp5-chart-data');
  fire(dialog, 'compositionstart');
  assert.equal(apply.disabled, true);
  fire(apply, 'click');
  fire(dialog, 'compositionend');

  const literal = h.input('선택한 차트 값');
  literal.value = '9';
  fire(literal, 'input');
  assert.equal(apply.disabled, true);
  fire(apply, 'click');
  literal.value = '1';
  fire(literal, 'input');
  assert.equal(apply.disabled, false);

  await h.settle();
  h.choosePlot();
  await h.settle();
  fire(h.byText('1. Bar 삭제'), 'click');
  assert.equal(apply.disabled, true);
  fire(apply, 'click');
  fire(h.byText('계열 변경 취소'), 'click');
  assert.equal(apply.disabled, false);
  fire(apply, 'click');
  fire(apply, 'click');
  await h.settle();
  assert.deepEqual(h.writes, []);
  const writes = h.f.calls.filter(([kind]) => kind === 'write');
  assert.equal(writes.length, 1);
  assert.deepEqual(writes[0][1].edits, [
    { series_name: { series: 1, expected: 'Trend', value: exact } },
  ]);
});

test('H5 rename hides on old capability and refuses invalid or expired names while allowing empty text', async (t) => {
  const old = structureDialog();
  t.after(() => old.tool.dispose());
  await old.tool.open(old.f.target);
  assert.equal(old.input('계열 이름'), undefined);

  const h = structureDialog(COMBO, true);
  t.after(() => h.tool.dispose());
  await h.tool.open(h.f.target);
  const field = h.input('계열 이름');
  const apply = h.byText('변경 일괄 적용');
  for (const raw of ['bad\u0000', '😀'.repeat(1025)]) {
    field.value = raw;
    fire(field, 'input');
    assert.equal(apply.disabled, true);
    fire(apply, 'click');
  }
  field.value = '';
  fire(field, 'input');
  assert.equal(apply.disabled, false);
  h.f.replace();
  fire(apply, 'click');
  await h.settle();
  assert.equal(h.f.calls.filter(([kind]) => kind === 'write').length, 0);

  // Independent ready document: refreshing the synthetic object identity retires its Core binding.
  const empty = structureDialog(COMBO, true);
  t.after(() => empty.tool.dispose());
  await empty.tool.open(empty.f.target);
  empty.input('계열 이름').value = '';
  fire(empty.input('계열 이름'), 'input');
  fire(empty.byText('변경 일괄 적용'), 'click');
  await empty.settle();
  assert.deepEqual(empty.f.calls.find(([kind]) => kind === 'write')[1].edits, [
    { series_name: { series: 0, expected: 'Bar', value: '' } },
  ]);
});

test('H5 chart-wide categories preserve captured series order and refuse mixed or composing drafts', async (t) => {
  const categories = ['duplicate', 'duplicate', 'third'];
  const f = fixture(
    true,
    {
      categories,
      series: [
        { name: 'Bar', values: ['1', '2', '3'] },
        { name: 'Line', values: ['4', '5', '6'] },
      ],
    },
    COMBO,
    true,
  );
  const dom = domFixture();
  let captures = 0;
  let owner;
  const writes = [],
    released = [];
  const tool = createHwp5ChartDataTool({
    root: dom.root,
    editor: f.editor,
    onStatus() {},
    onClose() {},
    categoryPort: {
      available: () => true,
      async capture(literal) {
        assert.equal(literal.profile, COMBO);
        captures++;
        return (owner = {
          profile: COMBO,
          categories,
          series: [
            { seriesNode: 90, plotNode: 70, name: 'Bar' },
            { seriesNode: 5, plotNode: 84, name: 'Line' },
          ],
          minCategories: 2,
          maxCategories: 4,
        });
      },
      current: (capture) => owner === capture,
      async apply(capture, change) {
        assert.equal(capture, owner);
        writes.push(change);
        return { status: 'committed-with-snapshot' };
      },
      release(capture) {
        released.push(capture);
      },
    },
  });
  t.after(() => tool.dispose());
  const nodes = () => all(dom.root);
  const button = (text) => nodes().find((n) => n.tagName === 'BUTTON' && n.textContent === text);
  const input = (label) => nodes().find((n) => n.getAttribute('aria-label') === label);
  const fill = (label, value) => {
    const field = input(label);
    field.value = value;
    fire(field, 'input');
  };
  const tick = () => new Promise((resolve) => setImmediate(resolve));
  const openCategory = async () => {
    await tool.open(f.target);
    fire(button('차트 범주 변경'), 'click');
    await tick();
  };
  await openCategory();
  assert.equal(captures, 1);
  fire(button('범주 추가'), 'click');
  fill('새 범주 이름', '  한<&😀_x0041_  ');
  fill('1. Bar 새 범주 값', '-1.50');
  fill('2. Line 새 범주 값', '2e1');
  const apply = button('변경 일괄 적용');
  const old = input('선택한 차트 값').value;
  fill('선택한 차트 값', '9');
  fire(apply, 'click');
  assert.deepEqual(writes, []);
  fill('선택한 차트 값', old);
  const dialog = dom.role('hwp5-chart-data');
  fire(dialog, 'compositionstart');
  fire(apply, 'click');
  assert.deepEqual(writes, []);
  fire(dialog, 'compositionend');
  fire(apply, 'click');
  fire(apply, 'click');
  await tick();
  assert.deepEqual(writes, [
    {
      kind: 'append_category',
      label: '  한<&😀_x0041_  ',
      values: [
        { seriesNode: 90, value: '-1.50' },
        { seriesNode: 5, value: '2e1' },
      ],
    },
  ]);
  assert.equal(released.length, 1);
  await openCategory();
  input('삭제할 범주').value = '1';
  fire(button('선택 범주 삭제'), 'click');
  input('삭제할 범주').value = '0';
  fire(button('변경 일괄 적용'), 'click');
  await tick();
  assert.deepEqual(writes[1], {
    kind: 'remove_category',
    categoryIndex: 1,
    expectedLabel: 'duplicate',
  });
  assert.equal(released.length, 2);
});

test('H5 XY point edits target a captured series and occurrence with standalone validation', async (t) => {
  const literals = {
    categories: [],
    series: [
      { name: 'One', x_values: ['1'], values: ['2'], bubble_sizes: ['1'] },
      { name: 'Two', x_values: ['7', '7'], values: ['8', '8'], bubble_sizes: ['9', '9'] },
    ],
  };
  const f = fixture(true, literals, BUBBLE);
  const dom = domFixture();
  let owner;
  const writes = [],
    released = [];
  const tool = createHwp5ChartDataTool({
    root: dom.root,
    editor: f.editor,
    onStatus() {},
    onClose() {},
    pointPort: {
      available: () => true,
      async capture(literal) {
        assert.equal(literal.profile, BUBBLE);
        return (owner = {
          profile: BUBBLE,
          series: [
            {
              seriesNode: 18,
              name: 'One',
              points: [{ x: '1', y: '2', size: '1' }],
              minPoints: 1,
              maxPoints: 1,
            },
            {
              seriesNode: 8,
              name: 'Two',
              points: [
                { x: '7', y: '8', size: '9' },
                { x: '7', y: '8', size: '9' },
              ],
              minPoints: 1,
              maxPoints: 3,
            },
          ],
        });
      },
      current: (capture) => owner === capture,
      async apply(capture, change) {
        assert.equal(capture, owner);
        writes.push(change);
        return { status: 'committed-with-snapshot' };
      },
      release(capture) {
        released.push(capture);
      },
    },
  });
  t.after(() => tool.dispose());
  const nodes = () => all(dom.root);
  const button = (text) => nodes().find((n) => n.tagName === 'BUTTON' && n.textContent === text);
  const input = (label) => nodes().find((n) => n.getAttribute('aria-label') === label);
  const fill = (label, value) => {
    const field = input(label);
    field.value = value;
    fire(field, 'input');
  };
  const tick = () => new Promise((resolve) => setImmediate(resolve));
  const open = async () => {
    await tool.open(f.target);
    await tick();
    fire(button('차트 점 변경'), 'click');
    await tick();
  };
  const select = (label, value) => {
    const field = input(label);
    field.value = value;
    fire(field, 'change');
  };
  await open();
  assert.equal(button('선택 계열에 점 추가').disabled, true);
  assert.equal(button('선택 점 삭제').disabled, true);
  select('점을 변경할 계열', '1');
  fire(button('선택 계열에 점 추가'), 'click');
  fill('새 점 X', '-2.50');
  fill('새 점 Y', '+7e0');
  fill('새 점 크기', '-1e-999');
  const apply = button('변경 일괄 적용');
  fire(apply, 'click');
  assert.deepEqual(writes, []);
  fill('새 점 크기', '0');
  const original = input('선택한 차트 좌표').value;
  fill('선택한 차트 좌표', '10');
  fire(apply, 'click');
  assert.deepEqual(writes, []);
  fill('선택한 차트 좌표', original);
  const dialog = dom.role('hwp5-chart-data');
  fire(dialog, 'compositionstart');
  fire(apply, 'click');
  assert.deepEqual(writes, []);
  fire(dialog, 'compositionend');
  fire(apply, 'click');
  fire(apply, 'click');
  await tick();
  assert.deepEqual(writes, [
    {
      kind: 'append_point',
      seriesNode: 8,
      point: { x: '-2.50', y: '+7e0', size: '0' },
    },
  ]);
  await open();
  select('점을 변경할 계열', '1');
  select('삭제할 점', '1');
  fire(button('선택 점 삭제'), 'click');
  select('삭제할 점', '0');
  fire(button('변경 일괄 적용'), 'click');
  await tick();
  assert.deepEqual(writes[1], {
    kind: 'remove_point',
    seriesNode: 8,
    pointIndex: 1,
    expected: { x: '7', y: '8', size: '9' },
  });
  assert.equal(released.length, 2);
});

test('H5 right bounds use the captured lexical endpoints and a standalone edit only', async (t) => {
  const literals = {
    categories: ['A', 'B'],
    series: [
      { name: 'Bars', values: ['10', '20'] },
      { name: 'Line', values: ['1000', '1500'] },
    ],
  };
  async function open(bounds) {
    const f = fixture(true, literals, COMBO, false, bounds);
    const dom = domFixture();
    const tool = createHwp5ChartDataTool({
      root: dom.root,
      editor: f.editor,
      onStatus() {},
      onClose() {},
    });
    t.after(() => tool.dispose());
    await tool.open(f.target);
    return {
      f,
      dom,
      input: (label) => all(dom.root).find((n) => n.getAttribute('aria-label') === label),
      apply: all(dom.root).find((n) => n.textContent === '변경 일괄 적용'),
    };
  }
  const minLabel = '오른쪽 값 축 최소';
  const maxLabel = '오른쪽 값 축 최대';
  for (const unsupported of [undefined, null]) {
    const f = await open(unsupported);
    assert.equal(f.input(minLabel), undefined);
  }
  const h = await open({ min: '9e2', max: '1700' });
  const fill = (label, value) => {
    const field = h.input(label);
    field.value = value;
    fire(field, 'input');
  };
  const writes = () => h.f.calls.filter(([kind]) => kind === 'write');
  assert.equal(h.input(minLabel).value, '9e2');
  assert.equal(h.input(maxLabel).value, '1700');
  assert.equal(h.apply.disabled, true);
  fill(minLabel, '1800');
  assert.equal(h.apply.disabled, true);
  fire(h.apply, 'click');
  assert.equal(writes().length, 0);
  fill(minLabel, '800');
  fill(maxLabel, '1.80e3');
  const old = h.input('선택한 차트 값').value;
  fill('선택한 차트 값', '42');
  assert.equal(h.apply.disabled, true);
  fire(h.apply, 'click');
  fill('선택한 차트 값', old);
  const dialog = h.dom.role('hwp5-chart-data');
  fire(dialog, 'compositionstart');
  fire(h.apply, 'click');
  assert.equal(writes().length, 0);
  fire(dialog, 'compositionend');
  fire(h.apply, 'click');
  fire(h.apply, 'click');
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(writes().length, 1);
  assert.deepEqual(writes()[0][1].edits, [
    {
      right_value_axis_bounds: {
        expected: { min: '9e2', max: '1700' },
        value: { min: '800', max: '1.80e3' },
      },
    },
  ]);
});

test('H5 line and area convert through one standalone owned kind request', async (t) => {
  const literals = { categories: ['A', 'B'], series: [{ name: 'S', values: ['20', '40'] }] };
  async function open(profile, chartKind) {
    const f = fixture(true, literals, profile, false, undefined, chartKind);
    const dom = domFixture();
    const tool = createHwp5ChartDataTool({
      root: dom.root,
      editor: f.editor,
      onStatus() {},
      onClose() {},
    });
    t.after(() => tool.dispose());
    await tool.open(f.target);
    return {
      dom,
      f,
      input: (label) => all(dom.root).find((n) => n.getAttribute('aria-label') === label),
      apply: all(dom.root).find((n) => n.textContent === '변경 일괄 적용'),
    };
  }
  assert.equal((await open(LINE)).input('차트 종류'), undefined);
  assert.equal((await open(AREA_3D)).input('차트 종류'), undefined);
  assert.equal((await open(AREA_3D, 'line3DChart')).input('차트 종류'), undefined);
  assert.equal((await open('spec24_stacked_line_literals_v1')).input('차트 종류'), undefined);
  assert.equal(
    (await open('spec24_stacked_line_literals_v1', 'areaChart')).input('차트 종류'),
    undefined,
  );
  for (const [profile, expected, value] of [
    [LINE, 'lineChart', 'areaChart'],
    [AREA, 'areaChart', 'lineChart'],
    [LINE_3D, 'line3DChart', 'area3DChart'],
    [AREA_3D, 'area3DChart', 'line3DChart'],
    ['spec24_stacked_line_literals_v1', 'lineChart', 'areaChart'],
    ['spec24_percent_stacked_area_3d_literals_v1', 'area3DChart', 'line3DChart'],
  ]) {
    const h = await open(profile, expected);
    const select = h.input('차트 종류');
    assert.equal(select.value, expected);
    assert.deepEqual(
      select.children.map((option) => option.value),
      [expected, value],
    );
    assert.equal(h.apply.disabled, true);
    select.value = value;
    fire(select, 'change');
    assert.equal(h.apply.disabled, false);
    const literal = h.input('선택한 차트 값');
    const before = literal.value;
    literal.value = '41';
    fire(literal, 'input');
    fire(h.apply, 'click');
    assert.equal(h.f.calls.filter(([kind]) => kind === 'write').length, 0);
    literal.value = before;
    fire(literal, 'input');
    const dialog = h.dom.role('hwp5-chart-data');
    fire(dialog, 'compositionstart');
    fire(h.apply, 'click');
    assert.equal(h.f.calls.filter(([kind]) => kind === 'write').length, 0);
    fire(dialog, 'compositionend');
    fire(h.apply, 'click');
    fire(h.apply, 'click');
    await new Promise((resolve) => setImmediate(resolve));
    const writes = h.f.calls.filter(([kind]) => kind === 'write');
    assert.equal(writes.length, 1);
    assert.deepEqual(writes[0][1].edits, [{ chart_kind: { expected, value } }]);
  }
});

test('H5 stacked columns and 3D horizontal bars change orientation through one owned edit', async (t) => {
  const literals = { categories: ['A', 'B'], series: [{ name: 'S', values: ['20', '40'] }] };
  const tick = () => new Promise((resolve) => setImmediate(resolve));
  for (const [profile, expected, value] of [
    [STACKED_COLUMN, undefined, undefined],
    [STACKED_COLUMN, 'col', 'bar'],
    [BAR_3D, 'bar', 'col'],
  ]) {
    const f = fixture(true, literals, profile, false, undefined, undefined, expected);
    const dom = domFixture();
    const tool = createHwp5ChartDataTool({
      root: dom.root,
      editor: f.editor,
      onStatus() {},
      onClose() {},
    });
    t.after(() => tool.dispose());
    await tool.open(f.target);
    const nodes = () => all(dom.root);
    const field = (label) => nodes().find((node) => node.getAttribute('aria-label') === label);
    const select = field('막대 방향');
    if (!expected) {
      assert.equal(select, undefined);
      continue;
    }
    const apply = nodes().find((node) => node.textContent === '변경 일괄 적용');
    assert.equal(select.value, expected);
    assert.equal(apply.disabled, true);
    select.value = value;
    fire(select, 'change');
    const literal = field('선택한 차트 값');
    const original = literal.value;
    literal.value = '42';
    fire(literal, 'input');
    fire(apply, 'click');
    literal.value = original;
    fire(literal, 'input');
    fire(dom.role('hwp5-chart-data'), 'compositionstart');
    fire(apply, 'click');
    assert.equal(f.calls.filter(([k]) => k === 'write').length, 0);
    fire(dom.role('hwp5-chart-data'), 'compositionend');
    fire(apply, 'click');
    fire(apply, 'click');
    await tick();
    const writes = f.calls.filter(([k]) => k === 'write');
    assert.equal(writes.length, 1);
    assert.deepEqual(writes[0][1].edits, [{ bar_direction: { expected, value } }]);
  }
});

test('H5 bar grouping keeps direction separate and applies the captured grouping once', async (t) => {
  const literals = { categories: ['A', 'B'], series: [{ name: 'S', values: ['20', '40'] }] };
  for (const grouping of [undefined, 'stacked']) {
    const f = fixture(true, literals, STACKED_COLUMN, false, undefined, undefined, 'col', grouping);
    const dom = domFixture();
    const tool = createHwp5ChartDataTool({
      root: dom.root,
      editor: f.editor,
      onStatus() {},
      onClose() {},
    });
    t.after(() => tool.dispose());
    await tool.open(f.target);
    const find = (label) => all(dom.root).find((node) => node.getAttribute('aria-label') === label);
    const select = find('막대 그룹 방식');
    if (!grouping) {
      assert.equal(select, undefined);
      continue;
    }
    assert.deepEqual(
      select.children.map((o) => o.value),
      ['clustered', 'stacked', 'percentStacked'],
    );
    assert.equal(select.value, 'stacked');
    const apply = all(dom.root).find((node) => node.textContent === '변경 일괄 적용');
    const direction = find('막대 방향');
    select.value = 'percentStacked';
    fire(select, 'change');
    direction.value = 'bar';
    fire(direction, 'change');
    assert.equal(apply.disabled, true);
    fire(apply, 'click');
    direction.value = 'col';
    fire(direction, 'change');
    fire(dom.role('hwp5-chart-data'), 'compositionstart');
    fire(apply, 'click');
    assert.equal(f.calls.filter(([k]) => k === 'write').length, 0);
    fire(dom.role('hwp5-chart-data'), 'compositionend');
    fire(apply, 'click');
    fire(apply, 'click');
    await new Promise((resolve) => setImmediate(resolve));
    const writes = f.calls.filter(([k]) => k === 'write');
    assert.equal(writes.length, 1);
    assert.deepEqual(writes[0][1].edits, [
      { bar_grouping: { expected: 'stacked', value: 'percentStacked' } },
    ]);
  }
});

test('H5 line and 3D area grouping changes remain separate from kind and literal edits', async (t) => {
  const literals = { categories: ['A', 'B'], series: [{ name: 'S', values: ['20', '40'] }] };
  for (const [profile, kind, grouping, value] of [
    [LINE, 'lineChart', undefined, undefined],
    [LINE, 'lineChart', 'standard', 'stacked'],
    [AREA_3D, 'area3DChart', 'standard', 'percentStacked'],
  ]) {
    const f = fixture(
      true,
      literals,
      profile,
      false,
      undefined,
      kind,
      undefined,
      undefined,
      grouping,
    );
    const dom = domFixture();
    const tool = createHwp5ChartDataTool({
      root: dom.root,
      editor: f.editor,
      onStatus() {},
      onClose() {},
    });
    t.after(() => tool.dispose());
    await tool.open(f.target);
    const find = (label) => all(dom.root).find((node) => node.getAttribute('aria-label') === label);
    const select = find('선·영역 그룹 방식');
    if (!grouping) {
      assert.equal(select, undefined);
      continue;
    }
    assert.deepEqual(
      select.children.map((option) => option.value),
      ['standard', 'stacked', 'percentStacked'],
    );
    assert.equal(select.value, grouping);
    const apply = all(dom.root).find((node) => node.textContent === '변경 일괄 적용');
    const kindSelect = find('차트 종류');
    select.value = value;
    fire(select, 'change');
    kindSelect.value = kind === 'lineChart' ? 'areaChart' : 'line3DChart';
    fire(kindSelect, 'change');
    assert.equal(apply.disabled, true);
    fire(apply, 'click');
    kindSelect.value = kind;
    fire(kindSelect, 'change');
    const literal = find('선택한 차트 값');
    literal.value = '41';
    fire(literal, 'input');
    assert.equal(apply.disabled, true);
    fire(apply, 'click');
    literal.value = '20';
    fire(literal, 'input');
    fire(dom.role('hwp5-chart-data'), 'compositionstart');
    fire(apply, 'click');
    assert.equal(f.calls.filter(([k]) => k === 'write').length, 0);
    fire(dom.role('hwp5-chart-data'), 'compositionend');
    fire(apply, 'click');
    fire(apply, 'click');
    await new Promise((resolve) => setImmediate(resolve));
    const writes = f.calls.filter(([k]) => k === 'write');
    assert.equal(writes.length, 1);
    assert.deepEqual(writes[0][1].edits, [{ line_area_grouping: { expected: grouping, value } }]);
  }
});
