import test from 'node:test';
import assert from 'node:assert/strict';
import { createChartDataController } from '../src/chart-data-controller.ts';
import { chartSeriesAddBudgetError } from '../src/chart-series-draft.ts';
import { installFormattingTestStyles } from './formatting-style-preload.mjs';
import { documentFixture, all, fire } from './formatting-dialog-test-dom.ts';
import { fixture } from './chart-data-fixture.mjs';

const hooks = installFormattingTestStyles();
const { chartDataViewFactory } = await import('../src/chart-data-view.ts');
hooks.deregister();
const tick = () => new Promise((resolve) => setImmediate(resolve));

function setup({ inject = true, kind = 'barChart', editPlots = (plots) => plots } = {}) {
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
  let issued, reply, captureHook, viewCallbacks;
  const writes = [],
    statuses = [],
    views = [];
  const seriesPort = {
    async capture(chart) {
      if (captureHook) await captureHook(chart);
      issued = {
        plots: editPlots([
          {
            kind,
            canAdd: true,
            categories: [
              { id: 'winter', name: '겨울😀' },
              { id: 'summer', name: null },
            ],
            series: [
              { id: 'a', name: '계열 A', canRemove: true },
              { id: 'b', name: '계열 B', canRemove: false },
            ],
          },
        ]),
      };
      return issued;
    },
    current: (capture) => capture === issued,
    async apply(capture, draft) {
      assert.equal(capture, issued);
      writes.push({ capture, draft });
      return reply ? reply() : { status: 'committed-with-snapshot' };
    },
  };
  const factory = chartDataViewFactory(dom.root);
  const controller = createChartDataController({
    port: f.port,
    ...(inject ? { seriesPort } : {}),
    createView(targets, callbacks) {
      viewCallbacks = callbacks;
      views.push(callbacks);
      return factory(targets, callbacks);
    },
    onStatus: (status) => statuses.push(status),
    onClose() {},
  });
  const nodes = () => all(dom.root);
  return {
    ...f,
    ...dom,
    controller,
    writes,
    statuses,
    views,
    nodes,
    callbacks: () => viewCallbacks,
    issued: () => issued,
    expireSeries() {
      issued = undefined;
    },
    onApply(fn) {
      reply = fn;
    },
    onCapture(fn) {
      captureHook = fn;
    },
    button: (text) => nodes().find((el) => el.tagName === 'BUTTON' && el.textContent === text),
    input: (label) =>
      nodes().find((el) => el.tagName === 'INPUT' && el.getAttribute('aria-label') === label),
    async open() {
      controller.open();
      await tick();
    },
  };
}

test('without an injected port the structure controls and callbacks are absent', async (t) => {
  const f = setup({ inject: false });
  t.after(() => f.controller.dispose());
  await f.open();
  assert.equal(f.button('계열 추가'), undefined);
  assert.equal(f.callbacks().onSeriesDraft, undefined);
  assert.equal(f.button('변경 일괄 적용').disabled, false);
});

test('value and series drafts coexist; mixed apply preserves both and issues no command', async (t) => {
  const f = setup();
  t.after(() => f.controller.dispose());
  await f.open();
  const point = f.input('값 1');
  point.value = '42';
  fire(f.button('계열 추가'), 'click');
  const name = f.input('새 계열 이름');
  name.value = '신규';
  fire(name, 'input');
  const category = f.input('1. 겨울😀 값');
  category.value = '3.00';
  fire(category, 'input');
  fire(f.button('변경 일괄 적용'), 'click');
  await tick();
  assert.equal(f.writes.length, 0);
  assert.equal(f.calls.filter(([kind]) => kind === 'write').length, 0);
  assert.equal(point.value, '42');
  assert.equal(name.value, '신규');
  assert.equal(category.value, '3.00');
  assert.ok(f.nodes().some((node) => /따로 적용/.test(node.textContent)));
  fire(f.button('계열 변경 취소'), 'click');
  fire(f.button('변경 일괄 적용'), 'click');
  await tick();
  assert.equal(f.writes.length, 0);
  assert.equal(f.calls.filter(([kind]) => kind === 'write').length, 1);
});

test('confirmed refusal keeps entered name and values; IME blocks apply and duplicate clicks share one dispatch', async (t) => {
  const f = setup();
  t.after(() => f.controller.dispose());
  await f.open();
  fire(f.button('계열 추가'), 'click');
  const name = f.input('새 계열 이름');
  const modal = f.role('chart-data');
  fire(modal, 'compositionstart');
  name.value = '새 계열';
  fire(name, 'input');
  const apply = f.button('변경 일괄 적용');
  fire(apply, 'click');
  f.callbacks().onApply(['1', '범주', '?']);
  fire(modal, 'keydown', { key: 'Escape', isComposing: true });
  assert.equal(f.writes.length, 0);
  assert.ok(f.role('chart-data'));
  fire(modal, 'compositionend');
  fire(modal, 'keydown', { keyCode: 229 });
  fire(apply, 'click');
  assert.equal(f.writes.length, 0);
  fire(modal, 'keyup');
  const first = f.input('1. 겨울😀 값');
  const second = f.input('범주 2 값');
  first.value = '1.50';
  second.value = '-2e1';
  fire(first, 'input');
  fire(second, 'input');
  let finish;
  f.onApply(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  fire(apply, 'click');
  fire(apply, 'click');
  assert.equal(f.writes.length, 1);
  assert.deepEqual(f.writes[0].draft, {
    kind: 'add',
    name: '새 계열',
    values: [
      { categoryId: 'winter', value: '1.50' },
      { categoryId: 'summer', value: '-2e1' },
    ],
  });
  finish({ status: 'rejected-unapplied', error: 'Native declined' });
  await tick();
  assert.equal(name.value, '새 계열');
  assert.equal(f.input('새 계열 이름'), name);
  assert.equal(first.value, '1.50');
  assert.equal(second.value, '-2e1');
  assert.ok(f.nodes().some((node) => node.textContent === 'Native declined'));
  assert.equal(apply.disabled, false);
});

test('foreign capture and retired view cannot stage or submit against the current capture', async (t) => {
  const f = setup();
  t.after(() => f.controller.dispose());
  await f.open();
  const old = f.callbacks();
  const oldCapture = f.issued();
  old.onDismiss();
  await f.open();
  const current = f.callbacks();
  assert.equal(f.button('2. 계열 B 삭제'), undefined);
  old.onSeriesDraft(f.issued(), { kind: 'remove', seriesId: 'a' });
  current.onSeriesDraft(oldCapture, { kind: 'remove', seriesId: 'a' });
  assert.ok(!f.nodes().some((node) => /삭제 예정/.test(node.textContent)));
  fire(f.button('1. 계열 A 삭제'), 'click');
  old.onApply(['1', '범주', '?']);
  assert.equal(f.writes.length, 0);
  fire(f.button('변경 일괄 적용'), 'click');
  await tick();
  assert.deepEqual(f.writes[0].draft, { kind: 'remove', seriesId: 'a' });
  assert.equal(f.writes[0].capture, f.issued());
});

for (const status of ['throw', 'unknown-application', 'committed-refresh-required']) {
  test(`uncertain ${status} blocks resubmission until the document is reopened`, async (t) => {
    const f = setup();
    t.after(() => f.controller.dispose());
    await f.open();
    const callbacks = f.callbacks();
    f.onApply(() => {
      if (status === 'throw') throw new Error('lost response');
      return { status };
    });
    fire(f.button('1. 계열 A 삭제'), 'click');
    fire(f.button('변경 일괄 적용'), 'click');
    await tick();
    assert.equal(f.root.children.length, 0);
    callbacks.onApply(['1', '범주', '?']);
    f.replace({ token: { operationRevision: 1 } });
    await f.open();
    assert.equal(f.views.length, 1);
    assert.equal(f.writes.length, 1);
    assert.equal(f.controller.presentation().enabled, false);
    f.replace({ token: { documentId: 'new', generation: 2 } });
    await f.open();
    assert.equal(f.views.length, 2);
  });
}

test('document replacement discards the delayed series capture and delayed apply result', async (t) => {
  const f = setup();
  t.after(() => f.controller.dispose());
  let finishCapture;
  f.onCapture(
    () =>
      new Promise((resolve) => {
        finishCapture = resolve;
      }),
  );
  await f.open();
  assert.ok(finishCapture);
  f.replace({ token: { documentId: 'during-capture', generation: 2 } });
  finishCapture();
  await tick();
  assert.equal(f.root.children.length, 0);
  f.onCapture(null);
  await f.open();
  let finishApply;
  f.onApply(
    () =>
      new Promise((resolve) => {
        finishApply = resolve;
      }),
  );
  fire(f.button('1. 계열 A 삭제'), 'click');
  fire(f.button('변경 일괄 적용'), 'click');
  f.replace({ token: { documentId: 'during-apply', generation: 3 } });
  finishApply({ status: 'unknown-application' });
  await tick();
  assert.equal(f.root.children.length, 0);
  assert.equal(f.statuses.length, 0);
  assert.equal(f.writes.length, 1);
  await f.open();
  assert.equal(f.views.length, 3);
});

test('a series draft whose adapter capture expired cannot fall through to value editing', async (t) => {
  const f = setup();
  t.after(() => f.controller.dispose());
  await f.open();
  fire(f.button('1. 계열 A 삭제'), 'click');
  f.expireSeries();
  const apply = f.button('변경 일괄 적용');
  fire(apply, 'click');
  await tick();
  // The values can still be edited, but nothing was written for the lost draft.
  assert.equal(apply.disabled, false);
  assert.equal(f.writes.length, 0);
  assert.equal(f.calls.filter(([kind]) => kind === 'write').length, 0);
  assert.ok(all(f.root).some((node) => node.textContent?.includes('적용하지 않았습니다')));
});

test('a pie shows one series and takes no other; ambiguous captures leave point editing available', async (t) => {
  for (const kind of ['barChart', 'lineChart', 'doughnutChart', 'bar3DChart', 'pieChart']) {
    const f = setup({ kind });
    t.after(() => f.controller.dispose());
    await f.open();
    assert.equal(Boolean(f.button('계열 추가')), kind !== 'pieChart', kind);
    assert.equal(f.button('변경 일괄 적용').disabled, false);
  }
  for (const editPlots of [
    ([plot]) => [plot, { ...plot, kind: 'lineChart' }],
    ([plot]) => [{ ...plot, categories: [plot.categories[0], plot.categories[0]] }],
  ]) {
    const f = setup({ editPlots });
    t.after(() => f.controller.dispose());
    await f.open();
    assert.equal(f.button('계열 추가'), undefined);
    assert.equal(f.button('변경 일괄 적용').disabled, false);
  }
});

test('missing, reordered or foreign category IDs cannot replace the current ordered draft', async (t) => {
  const f = setup();
  t.after(() => f.controller.dispose());
  await f.open();
  fire(f.button('계열 추가'), 'click');
  const name = f.input('새 계열 이름');
  name.value = '원래 초안';
  fire(name, 'input');
  for (const ids of [['winter'], ['summer', 'winter'], ['winter', 'foreign']]) {
    f.callbacks().onSeriesDraft(f.issued(), {
      kind: 'add',
      name: '다른 값',
      values: ids.map((categoryId) => ({ categoryId, value: '1' })),
    });
    assert.equal(name.value, '원래 초안');
    assert.match(f.text(), /현재 범주 순서/);
  }
  assert.equal(f.writes.length, 0);
});

test('blank and non-finite or non-decimal values refuse, while zero, signed decimals and exponent lexemes are preserved', async (t) => {
  const f = setup();
  t.after(() => f.controller.dispose());
  await f.open();
  fire(f.button('계열 추가'), 'click');
  const name = f.input('새 계열 이름');
  name.value = '계절 🌻';
  fire(name, 'input');
  const first = f.input('1. 겨울😀 값');
  const second = f.input('범주 2 값');
  second.value = '-0';
  fire(second, 'input');
  const apply = f.button('변경 일괄 적용');
  for (const value of ['', ' ', 'NaN', 'Infinity', '1e309', '0x20', '1\n']) {
    first.value = value;
    fire(first, 'input');
    fire(apply, 'click');
    assert.equal(f.writes.length, 0);
    assert.equal(first.value, value);
    assert.match(f.text(), /범주 1 값을 입력|유한한 숫자/);
  }
  first.value = '+1.50e2';
  fire(first, 'input');
  fire(apply, 'click');
  await tick();
  assert.deepEqual(f.writes[0].draft, {
    kind: 'add',
    name: '계절 🌻',
    values: [
      { categoryId: 'winter', value: '+1.50e2' },
      { categoryId: 'summer', value: '-0' },
    ],
  });
});

test('safe display labels keep Unicode, disambiguate duplicate names and support keyboard focus order without submitting', async (t) => {
  const source = '<b>여름👩‍💻</b>\u202E';
  const f = setup({
    editPlots: ([plot]) => [
      {
        ...plot,
        categories: [
          { id: 'z', name: source },
          { id: 'a', name: source },
        ],
        series: [{ id: 'target', name: source, canRemove: true }],
      },
    ],
  });
  t.after(() => f.controller.dispose());
  await f.open();
  fire(f.button('계열 추가'), 'click');
  const name = f.input('새 계열 이름');
  const first = f.input('1. <b>여름👩‍💻</b>� 값');
  const second = f.input('2. <b>여름👩‍💻</b>� 값');
  assert.ok(first && second);
  assert.ok(f.button('1. <b>여름👩‍💻</b>� 삭제'));
  assert.ok(!f.nodes().some(({ tagName }) => tagName === 'B'));
  assert.equal(f.issued().plots[0].categories[0].name, source);
  assert.equal(f.doc.activeElement, name);
  fire(name, 'keydown', { key: 'Enter', isComposing: true, keyCode: 229 });
  assert.equal(f.doc.activeElement, name);
  for (const [from, to] of [
    [name, first],
    [first, second],
    [second, f.button('변경 일괄 적용')],
  ]) {
    const event = fire(from, 'keydown', { key: 'Enter' });
    assert.equal(event.defaultPrevented, true);
    assert.equal(f.doc.activeElement, to);
  }
  assert.equal(f.writes.length, 0);
});

test('wire preflight reports name UTF-8 size, invalid XML text and numeric byte limits without losing inputs', async (t) => {
  const f = setup();
  t.after(() => f.controller.dispose());
  await f.open();
  fire(f.button('계열 추가'), 'click');
  const name = f.input('새 계열 이름');
  const first = f.input('1. 겨울😀 값');
  const second = f.input('범주 2 값');
  const apply = f.button('변경 일괄 적용');
  const change = (input, value) => {
    input.value = value;
    fire(input, 'input');
  };
  change(first, '1');
  change(second, '-0');
  change(name, '한'.repeat(1366)); // 4,098 UTF-8 bytes.
  fire(apply, 'click');
  assert.match(f.text(), /UTF-8 4,096바이트/);
  assert.equal(name.value, '한'.repeat(1366));
  for (const invalid of ['계열\u0000', '계열\ufffe', '계열\ud800']) {
    change(name, invalid);
    fire(apply, 'click');
    assert.match(f.text(), /XML에서 사용할 수 없는/);
    assert.equal(name.value, invalid);
  }
  const boundaryName = '한'.repeat(1365) + 'x'; // 4,096 UTF-8 bytes.
  const boundaryNumber = '0'.repeat(127) + '1';
  change(name, boundaryName);
  change(first, '0' + boundaryNumber);
  fire(apply, 'click');
  assert.match(f.text(), /범주 1.*128바이트/);
  assert.equal(f.writes.length, 0);
  change(first, boundaryNumber);
  fire(apply, 'click');
  await tick();
  assert.equal(f.writes.length, 1);
  assert.equal(f.writes[0].draft.name, boundaryName);
  assert.equal(f.writes[0].draft.values[0].value, boundaryNumber);
});

test('budget preflight charges the appended series and leaves existing removal available', async (t) => {
  const rows = (length) =>
    Array.from({ length }, (_, i) => ({ id: String(i), name: null, canRemove: i === 0 }));
  const plot = (categories, series) => ({
    kind: 'barChart',
    canAdd: true,
    categories: rows(categories),
    series: rows(series),
  });
  assert.equal(chartSeriesAddBudgetError(plot(4096, 1)), undefined);
  assert.equal(chartSeriesAddBudgetError(plot(128, 63)), undefined);
  assert.match(chartSeriesAddBudgetError(plot(4097, 1)), /범주 4,096개/);
  assert.match(chartSeriesAddBudgetError(plot(1, 64)), /계열을 64개/);
  assert.match(chartSeriesAddBudgetError(plot(129, 63)), /슬롯 한도/);

  const f = setup({ editPlots: () => [plot(129, 63)] });
  t.after(() => f.controller.dispose());
  await f.open();
  assert.equal(f.button('계열 추가'), undefined);
  assert.match(f.text(), /슬롯 한도/);
  fire(f.button('계열 1 삭제'), 'click');
  fire(f.button('변경 일괄 적용'), 'click');
  await tick();
  assert.deepEqual(f.writes[0].draft, { kind: 'remove', seriesId: '0' });
});
