import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { fixture } from './chart-data-fixture.mjs';
import { all, documentFixture, fire } from './formatting-dialog-test-dom.ts';
import { installFormattingTestStyles } from './formatting-style-preload.mjs';

const tool = new URL('../src/chart-data-tool.ts', import.meta.url).href;
const core = new URL(
  '../../../packages/core/src/commands/hwpx-chart-series-structure.ts',
  import.meta.url,
).href;
const styles = installFormattingTestStyles();
const imports = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL === tool) {
      if (specifier === '@hwpjs/core') return nextResolve(core, context);
      if (specifier === './hwp5-chart-data-tool.ts') {
        return nextResolve(
          'data:text/javascript,export const createHwp5ChartDataTool=()=>({dispose(){}})',
          context,
        );
      }
    }
    return nextResolve(specifier, context);
  },
});
const { createChartDataTool } = await import(tool);
imports.deregister();
styles.deregister();

const tick = () => new Promise((resolve) => setImmediate(resolve));
const captureKind = 'hwpx-chart-series-structure-capture';
const releaseKind = 'hwpx-chart-series-structure-release';
const applyKind = 'hwpx-chart-series-structure-apply';

function setup(t, version = 1) {
  const f = fixture();
  f.content.chartSeriesStructureVersion = version;
  f.replace({ nativeHistoryStats: { protocolVersion: 2 } });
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
  const runtime = {
    categories: ['겨울', '여름'],
    series: [
      { idx: 9, name: '계열 A' },
      { idx: 0, name: '계열 B' },
    ],
    captureCount: 0,
    beforeCapture: async () => {},
    onWrite: () => ({
      status: 'rejected-unapplied',
      state: f.editor.getEditorState(),
      error: '확정 거부',
    }),
  };
  f.onRead(async (request) => {
    if (request.kind === releaseKind) return { kind: releaseKind };
    if (request.kind !== captureKind) return structuredClone(f.reply);
    assert.deepEqual(request.target, { section: 0, wrapper: 7 });
    const leaseKey = String(++runtime.captureCount);
    await runtime.beforeCapture();
    return {
      kind: captureKind,
      captureRevision: 4,
      historyRevision: 4,
      capture: structuredClone({
        schemaVersion: 1,
        leaseKey,
        plotKind: 'barChart',
        categories: runtime.categories,
        series: runtime.series,
      }),
    };
  });
  f.onWrite((request) => runtime.onWrite(request));
  const editorTool = createChartDataTool({
    root: dom.root,
    editor: f.editor,
    onClose() {},
    onStatus() {},
  });
  t.after(() => editorTool.dispose());
  const button = (name) =>
    all(dom.root).find((node) => node.tagName === 'BUTTON' && node.textContent === name);
  const input = (label) =>
    all(dom.root).find(
      (node) => node.tagName === 'INPUT' && node.getAttribute('aria-label') === label,
    );
  return {
    ...f,
    runtime,
    editorTool,
    button,
    input,
    requests: (kind) =>
      f.calls.map(([, request]) => request).filter((request) => request.kind === kind),
    async open() {
      editorTool.open({ section: 0, wrapper: 7 });
      await tick();
    },
    click(name) {
      const target = button(name);
      assert.ok(target, name);
      fire(target, 'click');
    },
    fill(label, value) {
      const target = input(label);
      assert.ok(target, label);
      target.value = value;
      fire(target, 'input');
    },
  };
}

test('demo rebinds a refused add to a fresh Core lease without replaying the request', async (t) => {
  const f = setup(t);
  await f.open();
  f.click('계열 추가');
  f.fill('새 계열 이름', '새 계열😀');
  f.fill('1. 겨울 값', '1.50');
  f.fill('2. 여름 값', '2e1');
  f.click('변경 일괄 적용');
  await tick();
  const change = { add: { name: '새 계열😀', values: ['1.50', '2e1'] } };
  assert.deepEqual(f.requests(applyKind), [{ kind: applyKind, leaseKey: '1', change }]);
  assert.equal(f.runtime.captureCount, 2);
  assert.deepEqual(f.requests(releaseKind), []);
  assert.equal(f.input('새 계열 이름').value, '새 계열😀');
  assert.equal(f.input('2. 여름 값').value, '2e1');
  f.click('변경 일괄 적용');
  await tick();
  assert.deepEqual(f.requests(applyKind)[1], { kind: applyKind, leaseKey: '2', change });
  f.editorTool.dispose();
  await tick();
  assert.deepEqual(f.requests(releaseKind), [{ kind: releaseKind, leaseKey: '3' }]);
});

for (const [label, change, releases] of [
  ['category order', (f) => f.runtime.categories.reverse(), 1],
  [
    'series idx',
    (f) => {
      f.runtime.series[1].idx = 4;
    },
    1,
  ],
  [
    'section digest',
    (f) => {
      f.reply.chart.pair.section_sha256[0] = 2;
    },
    0,
  ],
]) {
  test(`demo blocks a new submission when ${label} changes after a confirmed refusal`, async (t) => {
    const f = setup(t);
    await f.open();
    f.runtime.onWrite = () => {
      change(f);
      return { status: 'rejected-unapplied', state: f.editor.getEditorState(), error: '확정 거부' };
    };
    f.click('2. 계열 B 삭제');
    f.click('변경 일괄 적용');
    await tick();
    assert.deepEqual(f.requests(applyKind), [
      { kind: applyKind, leaseKey: '1', change: { remove: 0 } },
    ]);
    const apply = f.button('변경 일괄 적용');
    assert.ok(!apply || apply.disabled);
    if (apply) fire(apply, 'click');
    await tick();
    assert.equal(f.requests(applyKind).length, 1);
    assert.deepEqual(
      f.requests(releaseKind),
      releases ? [{ kind: releaseKind, leaseKey: '2' }] : [],
    );
  });
}

test('demo disposal releases a pending capture once its Core lease arrives', async (t) => {
  const f = setup(t);
  const capture = Promise.withResolvers();
  f.runtime.beforeCapture = () => capture.promise;
  await f.open();
  assert.equal(f.runtime.captureCount, 1);
  f.editorTool.dispose();
  capture.resolve();
  await tick();
  assert.deepEqual(f.requests(releaseKind), [{ kind: releaseKind, leaseKey: '1' }]);
});

test('demo exposes series actions only when Core reports a supported runtime', async (t) => {
  const f = setup(t, 0);
  await f.open();
  assert.equal(f.button('계열 추가'), undefined);
  assert.equal(f.runtime.captureCount, 0);
  assert.ok(f.input('값 1'));
});

test('demo closes after committed removal and does not reuse the consumed lease', async (t) => {
  const f = setup(t);
  await f.open();
  f.runtime.onWrite = () => ({
    status: 'committed-with-snapshot',
    state: f.replace({ nativeHistoryRevision: 5, nativeHistoryStats: { protocolVersion: 2 } }),
  });
  f.click('2. 계열 B 삭제');
  f.click('변경 일괄 적용');
  await tick();
  assert.deepEqual(f.requests(applyKind), [
    { kind: applyKind, leaseKey: '1', change: { remove: 0 } },
  ]);
  assert.equal(f.button('변경 일괄 적용'), undefined);
  assert.equal(f.runtime.captureCount, 1);
  assert.deepEqual(f.requests(releaseKind), []);
});
