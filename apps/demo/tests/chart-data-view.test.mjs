import test from 'node:test';
import assert from 'node:assert/strict';
import { installFormattingTestStyles } from './formatting-style-preload.mjs';
import { documentFixture, fire, all } from './formatting-dialog-test-dom.ts';
import { fixture } from './chart-data-fixture.mjs';
import { createChartDataController } from '../src/chart-data-controller.ts';
import { createChartSeriesStructurePort } from '../src/chart-series-structure-port.ts';
const hooks = installFormattingTestStyles();
const { chartDataViewFactory } = await import('../src/chart-data-view.ts');
hooks.deregister();
function setup(targets = [{ section: 0, wrapper: 7 }]) {
  const dom = documentFixture(),
    calls = [];
  let dismissed = 0;
  // Extend only the event fixture's missing DOM operation; this is not a browser.
  const original = dom.doc.createElement;
  dom.doc.createElement = (tag) => {
    const element = original(tag);
    element.replaceChildren = (...nodes) => {
      for (const child of element.children) child.remove();
      element.append(...nodes);
    };
    return element;
  };
  const view = chartDataViewFactory(dom.root)(targets, {
    onSelect(t) {
      calls.push(['select', t]);
    },
    onApply(v) {
      calls.push(['apply', v]);
    },
    onDismiss() {
      dismissed++;
    },
  });
  const nodes = () => all(dom.root);
  const apply = nodes().find((n) => n.textContent === '변경 일괄 적용');
  return { ...dom, view, calls, apply, nodes, dismissed: () => dismissed };
}
test('modal is existing-data editing; apply disabled until eligible query capture', async () => {
  const f = setup();
  assert.equal(f.role('chart-data').getAttribute('aria-label'), '기존 차트 데이터 편집');
  assert.equal(f.role('chart-data').getAttribute('aria-modal'), 'true');
  assert.equal(f.apply.disabled, true);
  const capture = await fixture().port.capture({ section: 0, wrapper: 7 });
  f.view.showCapture(capture);
  assert.equal(f.apply.disabled, false);
  const inputs = f.nodes().filter((n) => n.tagName === 'INPUT');
  assert.deepEqual(
    inputs.map((n) => n.value),
    ['1', '범주', '?'],
  );
  assert.equal(inputs[2].disabled, true);
  inputs[0].value = '2';
  fire(f.apply, 'click');
  assert.deepEqual(f.calls, [['apply', ['2', '범주', '?']]]);
  f.view.destroy();
});
test('busy/stale/composition events suppress edits and escape while composing', async () => {
  const f = setup(),
    capture = await fixture().port.capture({ section: 0, wrapper: 7 });
  f.view.showCapture(capture);
  f.view.setBusy(true);
  fire(f.apply, 'click');
  assert.equal(f.calls.length, 0);
  f.view.setBusy(false);
  fire(f.role('chart-data'), 'compositionstart');
  fire(f.apply, 'click');
  fire(f.role('chart-data'), 'keydown', { key: 'Escape', isComposing: true });
  assert.equal(f.calls.length, 0);
  assert.equal(f.dismissed(), 0);
  fire(f.role('chart-data'), 'compositionend');
  assert.equal(f.apply.disabled, false);
  f.view.invalidate();
  assert.equal(f.apply.disabled, true);
  fire(f.apply, 'click');
  assert.equal(f.calls.length, 0);
  f.view.destroy();
});
test('destroy removes callbacks and raw source labels stay text', async () => {
  const f = setup(),
    capture = await fixture().port.capture({ section: 0, wrapper: 7 });
  f.view.showCapture({
    ...capture,
    points: [{ kind: 'string_cache', value: '<img src=x onerror=alert(1)>' }],
  });
  assert.equal(
    f.nodes().filter((n) => n.tagName === 'INPUT')[0].value,
    '<img src=x onerror=alert(1)>',
  );
  f.view.destroy();
  fire(f.apply, 'click');
  assert.equal(f.calls.length, 0);
  assert.equal(f.root.children.length, 0);
});

test('capture of the clicked second chart selects its matching option without changing source values', async () => {
  const f = setup([
    { section: 0, wrapper: 7 },
    { section: 0, wrapper: 9 },
  ]);
  const captured = await fixture().port.capture({ section: 0, wrapper: 7 });
  const capture = {
    ...captured,
    target: { section: 0, wrapper: 9 },
    points: [{ kind: 'numeric_literal', value: '101' }],
  };
  f.view.showCapture(capture);
  const select = f.nodes().find((n) => n.tagName === 'SELECT');
  assert.equal(select.value, '1');
  assert.equal(f.nodes().find((n) => n.tagName === 'INPUT').value, '101');
  assert.deepEqual(
    f
      .nodes()
      .filter((n) => n.tagName === 'OPTION')
      .map((n) => n.textContent),
    ['차트 1 (1구역)', '차트 2 (1구역)'],
  );
  assert.equal(f.calls.length, 0);
  f.view.destroy();
});
test('an absent or ambiguous captured chart cannot display another target data', async () => {
  const captured = await fixture().port.capture({ section: 0, wrapper: 7 });
  for (const targets of [
    [{ section: 0, wrapper: 9 }],
    [
      { section: 0, wrapper: 7 },
      { section: 0, wrapper: 7 },
    ],
  ]) {
    const f = setup(targets);
    f.view.showCapture(captured);
    assert.equal(f.apply.disabled, true);
    assert.equal(f.nodes().filter((n) => n.tagName === 'INPUT').length, 0);
    f.view.destroy();
  }
});

function renameDialog() {
  const dom = documentFixture();
  const create = dom.doc.createElement;
  dom.doc.createElement = (tag) => {
    const element = create(tag);
    element.replaceChildren = (...nodes) => {
      for (const child of element.children) child.remove();
      element.append(...nodes);
    };
    return element;
  };
  const f = fixture();
  const bar = { seriesNode: 41, name: 'Bar', canRename: true };
  const line = { seriesNode: 72, name: 'Line', canRename: true };
  const discovery = {
    plots: [
      { plotNode: 40, kind: 'barChart', series: [bar] },
      { plotNode: 70, kind: 'lineChart', series: [line] },
    ],
  };
  const issued = new Set(),
    writes = [],
    captures = [],
    releases = [],
    seriesWrites = [];
  let gate, callbacks;
  const structure = {
    plots: [
      {
        kind: 'barChart',
        canAdd: false,
        categories: [],
        series: [{ id: 'bar', name: 'Bar', canRemove: true }],
      },
    ],
  };
  const controller = createChartDataController({
    port: f.port,
    seriesPort: {
      async capture() {
        return structure;
      },
      current: (value) => value === structure,
      async apply(...args) {
        seriesWrites.push(args);
        return { status: 'committed-with-snapshot' };
      },
    },
    renamePort: {
      async discover(chart) {
        assert.equal(chart.target.wrapper, 7);
        return discovery;
      },
      discoveryCurrent: (d) => d === discovery,
      async capture(d, plot, series) {
        assert.equal(d, discovery);
        assert.equal(
          plot,
          discovery.plots.find((p) => p.series.includes(series)),
        );
        captures.push(series);
        if (gate) await gate;
        const capture = { name: series.name, seriesRenameAvailable: true };
        issued.add(capture);
        return capture;
      },
      current: (c) => issued.has(c),
      async apply(c, change) {
        assert(issued.has(c));
        writes.push([c, change]);
        return { status: 'committed-with-snapshot' };
      },
      release(c) {
        releases.push(c);
        issued.delete(c);
      },
    },
    createView(targets, cb) {
      callbacks = cb;
      return chartDataViewFactory(dom.root)(targets, cb);
    },
    onStatus() {},
    onClose() {},
  });
  const nodes = () => all(dom.root);
  const input = (label) => nodes().find((node) => node.getAttribute('aria-label') === label);
  const button = (text) => nodes().find((node) => node.textContent === text);
  const tick = () => new Promise((resolve) => setImmediate(resolve));
  const choose = (value) => {
    const select = input('이름을 변경할 계열');
    select.value = value;
    fire(select, 'change');
  };
  return {
    dom,
    f,
    controller,
    discovery,
    line,
    input,
    button,
    choose,
    tick,
    writes,
    captures,
    releases,
    seriesWrites,
    callbacks: () => callbacks,
    delay: (p) => {
      gate = p;
    },
  };
}

test('HWPX rename submits one exact owned plot/series name, refusing mixed and composing drafts', async (t) => {
  const f = renameDialog();
  t.after(() => f.controller.dispose());
  f.controller.open();
  await f.tick();
  f.callbacks().onRenameSelect(f.discovery, { plot: { ...f.discovery.plots[1] }, series: f.line });
  await f.tick();
  assert.deepEqual(f.captures, []);
  f.choose('1');
  await f.tick();
  const field = f.input('계열 이름');
  assert.equal(field.value, 'Line');
  assert.deepEqual(f.captures, [f.line]);
  const exact = '  한<&😀_x0041_  ';
  field.value = exact;
  fire(field, 'input');
  const apply = f.button('변경 일괄 적용');
  const dialog = f.dom.role('chart-data');
  fire(dialog, 'compositionstart');
  fire(apply, 'click');
  fire(dialog, 'compositionend');
  const value = f.input('값 1');
  value.value = '2';
  fire(apply, 'click');
  value.value = '1';
  fire(f.button('1. Bar 삭제'), 'click');
  fire(apply, 'click');
  fire(f.button('계열 변경 취소'), 'click');
  assert.deepEqual(f.writes, []);
  assert.deepEqual(f.seriesWrites, []);
  assert.equal(f.f.calls.filter(([kind]) => kind === 'write').length, 0);
  fire(apply, 'click');
  fire(apply, 'click');
  await f.tick();
  assert.deepEqual(
    f.writes.map(([, change]) => change),
    [{ expected: 'Line', value: exact }],
  );
});

test('HWPX rename drops pending selection on clear or close and releases the late capture', async (t) => {
  const f = renameDialog();
  t.after(() => f.controller.dispose());
  f.controller.open();
  await f.tick();
  let finish;
  f.delay(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  f.choose('1');
  await f.tick();
  f.choose('');
  finish();
  await f.tick();
  assert.equal(f.input('계열 이름').disabled, true);
  assert.equal(f.releases.length, 1);

  f.delay(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  f.choose('0');
  await f.tick();
  fire(f.button('취소'), 'click');
  finish();
  await f.tick();
  assert.equal(f.input('계열 이름'), undefined);
  assert.equal(f.releases.length, 2);
  assert.deepEqual(f.writes, []);
});

test('HWPX XY series reuses the current captured point format and applies one standalone change', async (t) => {
  const f = fixture();
  const dom = documentFixture();
  const create = dom.doc.createElement;
  dom.doc.createElement = (tag) => {
    const element = create(tag);
    element.replaceChildren = (...nodes) => {
      for (const child of element.children) child.remove();
      element.append(...nodes);
    };
    return element;
  };
  const capture = {
    plotKind: 'bubbleChart',
    scatterStyle: null,
    maxAdditionalPoints: 2,
    series: [
      { idx: 9, name: 'First', pointCount: 3 },
      { idx: 17, name: 'Peer', pointCount: 1 },
    ],
  };
  let acquired;
  const writes = [];
  const controller = createChartDataController({
    port: f.port,
    seriesPort: createChartSeriesStructurePort({
      available: () => true,
      async capture() {
        throw Error('UnsupportedChartSeriesStructure');
      },
      availableXY: () => true,
      async captureXY(target) {
        assert.deepEqual(target, { section: 0, wrapper: 7 });
        return (acquired = { ...capture });
      },
      current: (owner) => owner === acquired,
      async apply(owner, change) {
        assert.equal(owner, acquired);
        writes.push(change);
        return { status: 'committed-with-snapshot' };
      },
      async release() {},
    }),
    createView: chartDataViewFactory(dom.root),
    onStatus() {},
    onClose() {},
  });
  t.after(() => controller.dispose());
  const tick = () => new Promise((resolve) => setImmediate(resolve));
  const nodes = () => all(dom.root);
  const button = (text) => nodes().find((n) => n.tagName === 'BUTTON' && n.textContent === text);
  const fill = (label, value) => {
    const field = nodes().find((n) => n.getAttribute('aria-label') === label);
    field.value = value;
    fire(field, 'input');
  };
  controller.open();
  await tick();
  fire(button('계열 추가'), 'click');
  fire(button('점 추가'), 'click');
  assert.equal(button('점 추가').disabled, true);
  for (const [label, value] of [
    ['새 계열 이름', '  X😀 '],
    ['점 1 X', '-1.50'],
    ['점 1 Y', '2e1'],
    ['점 1 크기', '0'],
    ['점 2 X', '5'],
    ['점 2 Y', '-6'],
    ['점 2 크기', '3'],
  ])
    fill(label, value);
  const apply = button('변경 일괄 적용');
  fill('값 1', '999');
  fire(apply, 'click');
  fill('값 1', '1');
  const dialog = dom.role('chart-data');
  fire(dialog, 'compositionstart');
  fire(apply, 'click');
  assert.deepEqual(writes, []);
  fire(dialog, 'compositionend');
  fire(apply, 'click');
  fire(apply, 'click');
  await tick();
  assert.deepEqual(writes, [
    {
      add: {
        name: '  X😀 ',
        points: [
          { x: '-1.50', y: '2e1', size: '0' },
          { x: '5', y: '-6', size: '3' },
        ],
      },
    },
  ]);
  controller.open();
  await tick();
  fire(button('1. First 삭제'), 'click');
  fire(button('변경 일괄 적용'), 'click');
  await tick();
  assert.deepEqual(writes[1], { remove: 9 });
});

test('HWPX categorical surface requires two series and preserves the exact captured deletion ID', async () => {
  const target = { section: 0, wrapper: 7 };
  const base = {
    categories: ['Winter', 'Summer'],
    series: [
      { idx: 4, name: 'A' },
      { idx: 23, name: 'B' },
    ],
  };
  let capture, issued;
  const writes = [];
  const port = createChartSeriesStructurePort({
    available: () => true,
    async capture(targetArg) {
      assert.deepEqual(targetArg, target);
      return (issued = capture);
    },
    current: (owner) => owner === issued,
    async apply(owner, change) {
      assert.equal(owner, issued);
      writes.push(change);
      return { status: 'committed-with-snapshot' };
    },
  });
  for (const [kind, removable] of [
    ['surfaceChart', false],
    ['surface3DChart', false],
    ['radarChart', true],
    ['bar3DChart', true],
  ]) {
    capture = { ...base, plotKind: kind };
    const display = await port.capture({ target });
    assert.equal(display.plots[0].canAdd, true);
    assert.deepEqual(
      display.plots[0].series.map(({ canRemove }) => canRemove),
      [removable, removable],
    );
    if (!removable) {
      const refusal = await port.apply(display, { kind: 'remove', seriesId: '4' });
      assert.equal(refusal.status, 'rejected-unapplied');
    }
  }
  assert.deepEqual(writes, []);
  capture = {
    ...base,
    plotKind: 'surface3DChart',
    series: [...base.series, { idx: 42, name: 'C' }],
  };
  const display = await port.capture({ target });
  assert(display.plots[0].series.every(({ canRemove }) => canRemove));
  await port.apply(display, { kind: 'remove', seriesId: '23' });
  assert.deepEqual(writes, [{ remove: 23 }]);
});

test('HWPX chart-wide categories use captured stable IDs, occurrence ordinals, and one standalone apply', async (t) => {
  const f = fixture();
  const dom = documentFixture();
  const create = dom.doc.createElement;
  dom.doc.createElement = (tag) => {
    const element = create(tag);
    element.replaceChildren = (...nodes) => {
      for (const child of element.children) child.remove();
      element.append(...nodes);
    };
    return element;
  };
  const writes = [],
    releases = [];
  let current;
  const controller = createChartDataController({
    port: f.port,
    categoryPort: {
      available: () => true,
      async capture(target) {
        assert.deepEqual(target, { section: 0, wrapper: 7 });
        return (current = {
          schemaVersion: 1,
          target,
          categories: ['same', 'same', 'third'],
          series: [
            { idx: 12, name: 'Bars' },
            { idx: 4, name: 'Trend' },
          ],
          canAdd: true,
          canRemove: true,
        });
      },
      current: (owner) => owner === current,
      async apply(owner, change) {
        assert.equal(owner, current);
        writes.push(change);
        return { status: 'committed-with-snapshot' };
      },
      release(owner) {
        releases.push(owner);
      },
    },
    createView: chartDataViewFactory(dom.root),
    onStatus() {},
    onClose() {},
  });
  t.after(() => controller.dispose());
  const tick = () => new Promise((resolve) => setImmediate(resolve));
  const nodes = () => all(dom.root);
  const button = (text) => nodes().find((n) => n.tagName === 'BUTTON' && n.textContent === text);
  const input = (label) => nodes().find((n) => n.getAttribute('aria-label') === label);
  const fill = (label, value) => {
    const field = input(label);
    field.value = value;
    fire(field, 'input');
  };
  async function open() {
    controller.open();
    await tick();
    fire(button('차트 범주 변경'), 'click');
    await tick();
  }
  await open();
  fire(button('범주 추가'), 'click');
  fill('새 범주 이름', '  한<&😀  ');
  fill('1. Bars 새 범주 값', '0');
  fill('2. Trend 새 범주 값', '-0.25');
  const apply = button('변경 일괄 적용');
  fill('값 1', '9');
  fire(apply, 'click');
  assert.deepEqual(writes, []);
  fill('값 1', '1');
  fire(dom.role('chart-data'), 'compositionstart');
  fire(apply, 'click');
  assert.deepEqual(writes, []);
  fire(dom.role('chart-data'), 'compositionend');
  fire(apply, 'click');
  fire(apply, 'click');
  await tick();
  assert.deepEqual(writes, [
    {
      add: {
        label: '  한<&😀  ',
        values: [
          { idx: 12, value: '0' },
          { idx: 4, value: '-0.25' },
        ],
      },
    },
  ]);
  assert.equal(releases.length, 1);
  await open();
  input('삭제할 범주').value = '1';
  fire(button('선택 범주 삭제'), 'click');
  input('삭제할 범주').value = '0';
  fire(button('변경 일괄 적용'), 'click');
  await tick();
  assert.deepEqual(writes[1], { remove: { ordinal: 1, expectedLabel: 'same' } });
  assert.equal(releases.length, 2);
});

test('HWPX point edits capture a stable series ID and keep each coordinate mutation standalone', async (t) => {
  const f = fixture();
  const dom = documentFixture();
  const create = dom.doc.createElement;
  dom.doc.createElement = (tag) => {
    const element = create(tag);
    element.replaceChildren = (...nodes) => {
      for (const child of element.children) child.remove();
      element.append(...nodes);
    };
    return element;
  };
  const structure = {
    plots: [
      {
        kind: 'bubbleChart',
        canAdd: true,
        categories: [],
        xy: { bubble: true, minPoints: 1, maxPoints: 20, scatterStyle: null },
        series: [
          { id: '4', name: 'First', pointCount: 2, canRemove: true },
          { id: '29', name: 'Target', pointCount: 2, canRemove: true },
        ],
      },
    ],
  };
  let owned;
  const writes = [],
    captures = [],
    releases = [];
  const controller = createChartDataController({
    port: f.port,
    seriesPort: {
      async capture() {
        return structure;
      },
      current: (capture) => capture === structure,
      async apply() {
        assert.fail('unexpected series write');
      },
    },
    pointPort: {
      available: () => true,
      async capture(target) {
        captures.push(target);
        return (owned = {
          schemaVersion: 1,
          target,
          plotKind: 'bubbleChart',
          scatterStyle: null,
          series: { idx: 29, name: 'Target' },
          points: [
            { x: '1', y: '2', size: '3' },
            { x: '1', y: '2', size: '3' },
          ],
          canAdd: true,
          canRemove: true,
        });
      },
      current: (capture) => capture === owned,
      async apply(capture, change) {
        assert.equal(capture, owned);
        writes.push(change);
        return { status: 'committed-with-snapshot' };
      },
      release(capture) {
        releases.push(capture);
      },
    },
    createView: chartDataViewFactory(dom.root),
    onStatus() {},
    onClose() {},
  });
  t.after(() => controller.dispose());
  const tick = () => new Promise((resolve) => setImmediate(resolve));
  const nodes = () => all(dom.root);
  const button = (text) => nodes().find((n) => n.tagName === 'BUTTON' && n.textContent === text);
  const input = (label) => nodes().find((n) => n.getAttribute('aria-label') === label);
  const set = (label, value, event) => {
    const field = input(label);
    field.value = value;
    fire(field, event);
  };
  async function open() {
    controller.open();
    await tick();
    fire(button('차트 점 변경'), 'click');
    set('점을 변경할 계열', '1', 'change');
    await tick();
  }
  await open();
  assert.deepEqual(captures, [{ section: 0, wrapper: 7, seriesIdx: 29 }]);
  fire(button('선택 계열에 점 추가'), 'click');
  set('새 점 X', '-7.5', 'input');
  set('새 점 Y', '2e1', 'input');
  set('새 점 크기', '0', 'input');
  const apply = button('변경 일괄 적용');
  set('값 1', '9', 'input');
  fire(apply, 'click');
  set('값 1', '1', 'input');
  fire(dom.role('chart-data'), 'compositionstart');
  fire(apply, 'click');
  assert.deepEqual(writes, []);
  fire(dom.role('chart-data'), 'compositionend');
  fire(apply, 'click');
  fire(apply, 'click');
  await tick();
  assert.deepEqual(writes, [{ add: { x: '-7.5', y: '2e1', size: '0' } }]);
  await open();
  set('삭제할 점', '1', 'change');
  fire(button('선택 점 삭제'), 'click');
  set('삭제할 점', '0', 'change');
  fire(button('변경 일괄 적용'), 'click');
  await tick();
  assert.deepEqual(writes[1], { remove: { ordinal: 1, expected: { x: '1', y: '2', size: '3' } } });
  assert.equal(releases.length, 2);
});

test('HWPX right-axis bounds retain exact lexical ownership and refuse mixed/IME changes', async (t) => {
  const f = fixture(),
    dom = documentFixture();
  const create = dom.doc.createElement;
  dom.doc.createElement = (tag) => {
    const node = create(tag);
    node.replaceChildren = (...children) => {
      for (const child of node.children) child.remove();
      node.append(...children);
    };
    return node;
  };
  let available = false,
    rejectCapture = false,
    owner;
  const captures = [],
    writes = [],
    releases = [];
  const controller = createChartDataController({
    port: f.port,
    rightAxisPort: {
      available: () => available,
      async capture(target) {
        captures.push(target);
        if (rejectCapture) throw Error('UnsupportedChartRightAxisBounds');
        return (owner = { schemaVersion: 1, target, minimum: '9e2', maximum: '1700' });
      },
      current: (capture) => capture === owner,
      async apply(capture, change) {
        assert.equal(capture, owner);
        writes.push(change);
        return { status: 'committed-with-snapshot' };
      },
      release(capture) {
        releases.push(capture);
      },
    },
    createView: chartDataViewFactory(dom.root),
    onStatus() {},
    onClose() {},
  });
  t.after(() => controller.dispose());
  const tick = () => new Promise((resolve) => setImmediate(resolve));
  const nodes = () => all(dom.root);
  const input = (label) => nodes().find((n) => n.getAttribute('aria-label') === label);
  const button = (text) => nodes().find((n) => n.tagName === 'BUTTON' && n.textContent === text);
  const fill = (label, value) => {
    const field = input(label);
    field.value = value;
    fire(field, 'input');
  };
  const min = '오른쪽 값 축 최소',
    max = '오른쪽 값 축 최대';
  controller.open();
  await tick();
  assert.equal(input(min), undefined);
  assert.equal(captures.length, 0);
  fire(button('취소'), 'click');
  available = rejectCapture = true;
  controller.open();
  await tick();
  assert.equal(input(min), undefined);
  assert.equal(captures.length, 1);
  fire(button('취소'), 'click');
  rejectCapture = false;
  controller.open();
  await tick();
  assert.equal(input(min).value, '9e2');
  assert.equal(input(max).value, '1700');
  const apply = button('변경 일괄 적용');
  fill(min, '1800');
  assert.equal(apply.disabled, true);
  fire(apply, 'click');
  fill(min, '800');
  fill(max, '1.80e3');
  fill('값 1', '14');
  fire(apply, 'click');
  fill('값 1', '1');
  fire(dom.role('chart-data'), 'compositionstart');
  fire(apply, 'click');
  assert.deepEqual(writes, []);
  fire(dom.role('chart-data'), 'compositionend');
  fire(apply, 'click');
  fire(apply, 'click');
  await tick();
  assert.deepEqual(writes, [
    {
      expected: { minimum: '9e2', maximum: '1700' },
      value: { minimum: '800', maximum: '1.80e3' },
    },
  ]);
  assert.equal(releases.length, 1);
});

test('HWPX chart-kind conversion keeps grouping on the owner and sends one standalone request', async (t) => {
  const f = fixture(),
    dom = documentFixture();
  const create = dom.doc.createElement;
  dom.doc.createElement = (tag) => {
    const node = create(tag);
    node.replaceChildren = (...children) => {
      for (const child of node.children) child.remove();
      node.append(...children);
    };
    return node;
  };
  let offered;
  let current;
  const writes = [],
    released = [];
  const kindPort = (depth) => ({
    available: () => offered !== undefined,
    async capture(target) {
      assert.deepEqual(target, { section: 0, wrapper: 7 });
      if (offered.kind.includes('3D') !== depth) throw new Error('unsupported kind');
      return (current = { schemaVersion: 1, target, ...offered });
    },
    current: (owner) => owner === current,
    async apply(owner, change) {
      assert.equal(owner, current);
      assert.equal(owner.kind.includes('3D'), depth);
      writes.push([owner.grouping, change]);
      return { status: 'committed-with-snapshot' };
    },
    release(owner) {
      released.push(owner);
    },
  });
  const controller = createChartDataController({
    port: f.port,
    kindPort: kindPort(false),
    kind3DPort: kindPort(true),
    createView: chartDataViewFactory(dom.root),
    onStatus() {},
    onClose() {},
  });
  t.after(() => controller.dispose());
  const tick = () => new Promise((resolve) => setImmediate(resolve));
  const nodes = () => all(dom.root);
  const button = (text) => nodes().find((n) => n.tagName === 'BUTTON' && n.textContent === text);
  const field = (label) => nodes().find((n) => n.getAttribute('aria-label') === label);
  controller.open();
  await tick();
  assert.equal(field('차트 종류'), undefined);
  fire(button('취소'), 'click');
  for (const [kind, value, grouping] of [
    ['lineChart', 'areaChart', 'stacked'],
    ['areaChart', 'lineChart', 'percentStacked'],
    ['line3DChart', 'area3DChart', 'standard'],
    ['area3DChart', 'line3DChart', 'stacked'],
  ]) {
    offered = { kind, grouping };
    controller.open();
    await tick();
    const select = field('차트 종류');
    assert.equal(select.value, kind);
    assert.deepEqual(
      select.children.map((option) => option.value),
      [kind, value],
    );
    select.value = value;
    fire(select, 'change');
    const points = field('값 1');
    const apply = button('변경 일괄 적용');
    const prior = writes.length;
    points.value = '9';
    fire(apply, 'click');
    points.value = '1';
    fire(dom.role('chart-data'), 'compositionstart');
    fire(apply, 'click');
    assert.equal(writes.length, prior);
    fire(dom.role('chart-data'), 'compositionend');
    fire(apply, 'click');
    fire(apply, 'click');
    await tick();
    assert.equal(writes.length, prior + 1);
    assert.deepEqual(writes[prior], [grouping, { expected: kind, value }]);
  }
  assert.equal(released.length, 4);
});

test('HWPX bar direction keeps grouping on the owner and sends one standalone request', async (t) => {
  const f = fixture(),
    dom = documentFixture();
  const create = dom.doc.createElement;
  dom.doc.createElement = (tag) => {
    const node = create(tag);
    node.replaceChildren = (...children) => {
      for (const child of node.children) child.remove();
      node.append(...children);
    };
    return node;
  };
  let offered;
  let current;
  const writes = [],
    released = [];
  const controller = createChartDataController({
    port: f.port,
    directionPort: {
      available: () => offered !== undefined,
      async capture(target) {
        assert.deepEqual(target, { section: 0, wrapper: 7 });
        return (current = { schemaVersion: 1, target, ...offered });
      },
      current: (owner) => owner === current,
      async apply(owner, change) {
        assert.equal(owner, current);
        writes.push([owner.grouping, change]);
        return { status: 'committed-with-snapshot' };
      },
      release(owner) {
        released.push(owner);
      },
    },
    createView: chartDataViewFactory(dom.root),
    onStatus() {},
    onClose() {},
  });
  t.after(() => controller.dispose());
  const tick = () => new Promise((resolve) => setImmediate(resolve));
  const nodes = () => all(dom.root);
  const button = (text) => nodes().find((n) => n.tagName === 'BUTTON' && n.textContent === text);
  const field = (label) => nodes().find((n) => n.getAttribute('aria-label') === label);
  controller.open();
  await tick();
  assert.equal(field('막대 방향'), undefined);
  fire(button('취소'), 'click');
  for (const [direction, value, grouping, plotKind] of [
    ['bar', 'col', 'percentStacked', 'barChart'],
    ['col', 'bar', 'stacked', 'bar3DChart'],
  ]) {
    offered = { direction, grouping, plotKind };
    controller.open();
    await tick();
    const select = field('막대 방향');
    assert.equal(select.value, direction);
    select.value = value;
    fire(select, 'change');
    const points = field('값 1');
    const apply = button('변경 일괄 적용');
    const prior = writes.length;
    points.value = '9';
    fire(apply, 'click');
    points.value = '1';
    fire(dom.role('chart-data'), 'compositionstart');
    fire(apply, 'click');
    assert.equal(writes.length, prior);
    fire(dom.role('chart-data'), 'compositionend');
    fire(apply, 'click');
    fire(apply, 'click');
    await tick();
    assert.equal(writes.length, prior + 1);
    assert.deepEqual(writes[prior], [grouping, { expected: direction, value }]);
  }
  assert.equal(released.length, 2);
});

test('HWPX bar grouping keeps orientation on the owner and sends one standalone request', async (t) => {
  const f = fixture(),
    dom = documentFixture();
  const create = dom.doc.createElement;
  dom.doc.createElement = (tag) => {
    const node = create(tag);
    node.replaceChildren = (...children) => {
      for (const child of node.children) child.remove();
      node.append(...children);
    };
    return node;
  };
  let offered;
  let current;
  const writes = [],
    released = [];
  const controller = createChartDataController({
    port: f.port,
    directionPort: {
      available: () => offered !== undefined,
      async capture(target) {
        return { schemaVersion: 1, target, ...offered };
      },
      current: () => true,
      async apply() {
        assert.fail('unexpected direction write');
      },
      release() {},
    },
    groupingPort: {
      available: () => offered !== undefined,
      async capture(target) {
        assert.deepEqual(target, { section: 0, wrapper: 7 });
        return (current = { schemaVersion: 1, target, ...offered });
      },
      current: (owner) => owner === current,
      async apply(owner, change) {
        assert.equal(owner, current);
        writes.push([owner.direction, change]);
        return { status: 'committed-with-snapshot' };
      },
      release(owner) {
        released.push(owner);
      },
    },
    createView: chartDataViewFactory(dom.root),
    onStatus() {},
    onClose() {},
  });
  t.after(() => controller.dispose());
  const tick = () => new Promise((resolve) => setImmediate(resolve));
  const nodes = () => all(dom.root);
  const button = (text) => nodes().find((n) => n.tagName === 'BUTTON' && n.textContent === text);
  const field = (label) => nodes().find((n) => n.getAttribute('aria-label') === label);
  controller.open();
  await tick();
  assert.equal(field('막대 그룹 방식'), undefined);
  fire(button('취소'), 'click');
  for (const [grouping, value, direction, plotKind, schemaVersion = 1] of [
    ['percentStacked', 'clustered', 'bar', 'barChart'],
    ['stacked', 'percentStacked', 'col', 'bar3DChart'],
    ['standard', 'stacked', 'bar', 'bar3DChart', 2],
    ['clustered', 'standard', 'col', 'barChart', 2],
  ]) {
    offered = { schemaVersion, direction, grouping, plotKind };
    controller.open();
    await tick();
    const prior = writes.length;
    const select = field('막대 그룹 방식');
    assert.equal(select.value, grouping);
    assert.equal(
      select.children.some((option) => option.value === 'standard'),
      schemaVersion === 2,
    );
    select.value = value;
    fire(select, 'change');
    const orientation = field('막대 방향');
    orientation.value = direction === 'col' ? 'bar' : 'col';
    fire(orientation, 'change');
    fire(button('변경 일괄 적용'), 'click');
    assert.equal(writes.length, prior);
    orientation.value = direction;
    fire(orientation, 'change');
    const points = field('값 1');
    const apply = button('변경 일괄 적용');
    points.value = '9';
    fire(apply, 'click');
    points.value = '1';
    fire(dom.role('chart-data'), 'compositionstart');
    fire(apply, 'click');
    assert.equal(writes.length, prior);
    fire(dom.role('chart-data'), 'compositionend');
    fire(apply, 'click');
    fire(apply, 'click');
    await tick();
    assert.equal(writes.length, prior + 1);
    assert.deepEqual(writes[prior], [direction, { expected: grouping, value }]);
  }
  assert.equal(released.length, 4);
});

test('HWPX line and area grouping keeps plot kind on the owner and sends one standalone request', async (t) => {
  const f = fixture(),
    dom = documentFixture();
  const create = dom.doc.createElement;
  dom.doc.createElement = (tag) => {
    const node = create(tag);
    node.replaceChildren = (...children) => {
      for (const child of node.children) child.remove();
      node.append(...children);
    };
    return node;
  };
  let offered;
  let current;
  const writes = [],
    released = [];
  const controller = createChartDataController({
    port: f.port,
    kindPort: {
      available: () => offered?.plotKind === 'lineChart',
      async capture(target) {
        return { schemaVersion: 1, target, kind: offered.plotKind };
      },
      current: () => true,
      async apply() {
        assert.fail('unexpected kind write');
      },
      release() {},
    },
    lineAreaGroupingPort: {
      available: () => offered !== undefined,
      async capture(target) {
        assert.deepEqual(target, { section: 0, wrapper: 7 });
        return (current = { schemaVersion: 1, target, ...offered });
      },
      current: (owner) => owner === current,
      async apply(owner, change) {
        assert.equal(owner, current);
        writes.push([owner.plotKind, change]);
        return { status: 'committed-with-snapshot' };
      },
      release(owner) {
        released.push(owner);
      },
    },
    createView: chartDataViewFactory(dom.root),
    onStatus() {},
    onClose() {},
  });
  t.after(() => controller.dispose());
  const tick = () => new Promise((resolve) => setImmediate(resolve));
  const nodes = () => all(dom.root);
  const button = (text) => nodes().find((n) => n.tagName === 'BUTTON' && n.textContent === text);
  const field = (label) => nodes().find((n) => n.getAttribute('aria-label') === label);
  controller.open();
  await tick();
  assert.equal(field('선·영역 그룹 방식'), undefined);
  fire(button('취소'), 'click');
  for (const [grouping, value, plotKind] of [
    ['stacked', 'standard', 'lineChart'],
    ['standard', 'percentStacked', 'area3DChart'],
  ]) {
    offered = { grouping, plotKind };
    controller.open();
    await tick();
    const prior = writes.length;
    const select = field('선·영역 그룹 방식');
    assert.equal(select.value, grouping);
    select.value = value;
    fire(select, 'change');
    const kind = field('차트 종류');
    if (kind) {
      kind.value = 'areaChart';
      fire(kind, 'change');
      fire(button('변경 일괄 적용'), 'click');
      assert.equal(writes.length, prior);
      kind.value = 'lineChart';
      fire(kind, 'change');
    }
    const points = field('값 1');
    const apply = button('변경 일괄 적용');
    points.value = '9';
    fire(apply, 'click');
    points.value = '1';
    fire(dom.role('chart-data'), 'compositionstart');
    fire(apply, 'click');
    assert.equal(writes.length, prior);
    fire(dom.role('chart-data'), 'compositionend');
    fire(apply, 'click');
    fire(apply, 'click');
    await tick();
    assert.equal(writes.length, prior + 1);
    assert.deepEqual(writes[prior], [plotKind, { expected: grouping, value }]);
  }
  assert.equal(released.length, 2);
});
