import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import {
  CREATE_CHART_COMMAND,
  createEditor,
  createParagraphSelection,
  getInlineObjectInsertAvailability,
  type ChartCreateOptions,
  type SelectionTarget,
} from '../../packages/core/dist/index.js';
import { createReaderRuntimeFactory } from '../../packages/core/dist/runtime.js';
import { createHwpxEditor } from '../../js/hwpx-editor.mjs';
import { chartCreateWireData } from '../../js/hwpx-inline-object-insert.mjs';

const candidatePath = process.env.HWPJS_TEST_WASM;
const candidateSha = process.env.HWPJS_TEST_WASM_SHA256;
assert(candidatePath && candidateSha, 'ExplicitCandidateWasmAndShaRequired');
const pinned = await readFile(candidatePath);
assert.equal(createHash('sha256').update(pinned).digest('hex'), candidateSha);
const built = await readFile(new URL('../../packages/core/dist/hwpjs.wasm', import.meta.url));
assert.deepEqual(built, pinned, 'CoreBuildMustUseCandidateWasm');
const candidate = await WebAssembly.compile(pinned);
const baselinePath = process.env.HWPJS_TEST_OLD_WASM;
assert(baselinePath, 'ExplicitBaselineWasmRequired');
const baselineBytes = await readFile(baselinePath);
assert.equal(
  createHash('sha256').update(baselineBytes).digest('hex'),
  'f9b921aa0e80a81807893a4729470eb89657d40d219c22f85113ecbc7219b9b4',
  'BaselineMustPrecedeComboCreation',
);
const baseline = await WebAssembly.compile(baselineBytes);
const seed = await readFile(
  new URL('./fixtures/inline-object-caret/caret-after-split.hwpx', import.meta.url),
);
assert.equal(
  createHash('sha256').update(seed).digest('hex'),
  '64d5eb7db444b5d11e3775074ed84aadee1ae0f62ae5e25670f1ca7f91ef958c',
);

function options(right: boolean): ChartCreateOptions {
  return {
    width: 21600,
    height: 14400,
    categories: ['1분기', '2분기'],
    combo: right ? { secondary_axis: { minimum: 90, maximum: 170 } } : {},
    series: [
      { name: '실적', family: 'column', value_axis: 'primary', values: [12, -5] },
      {
        name: '추세',
        family: 'line',
        value_axis: right ? 'secondary' : 'primary',
        values: right ? [100, 150] : [6, 9],
      },
    ],
  };
}

async function sdk(binary: WebAssembly.Module, bytes: Uint8Array) {
  const editor = await createHwpxEditor(binary);
  editor.open(bytes);
  return editor;
}

function charts(editor: Awaited<ReturnType<typeof sdk>>) {
  return editor.chartNodes(0).map((node: number) => {
    const display = editor.chartDisplay(0, node);
    const points = editor.chartPoints(0, node);
    const values = (role: string) =>
      points.bindings
        .filter((binding: { role: string }) => binding.role === role)
        .map(({ point }: { point: number }) => points.values.points[point].value);
    return {
      plots: display.plots.map((plot: { kind: string }) => plot.kind),
      axes: display.axis_links.map((axis: { id: number }) => axis.id),
      shared: display.combo_between_category_axes === true,
      right: display.combo_distinct_value_axes === true,
      categories: values('category'),
      values: values('value'),
    };
  });
}

function verifyChart(editor: Awaited<ReturnType<typeof sdk>>, right: boolean) {
  const after = charts(editor);
  const created = {
    plots: ['barChart', 'lineChart'],
    axes: [1, 2, 1, right ? 3 : 2],
    shared: !right,
    right,
    categories: ['1분기', '2분기', '1분기', '2분기'],
    values: right ? ['12', '-5', '100', '150'] : ['12', '-5', '6', '9'],
  };
  assert.deepEqual(after, [...baselineCharts, created]);
}

const original = await sdk(candidate, seed);
const baselineCharts = charts(original);
original.close();
assert.equal(baselineCharts.length, 1);

for (const right of [false, true]) {
  test(`public Core command creates, saves, reopens and undoes combo (right=${right})`, async () => {
    const editor = createEditor({
      runtimeFactory: createReaderRuntimeFactory({ wasmModule: candidate }),
    });
    try {
      await editor.load(seed, { format: 'hwpx', editable: true });
      await editor.setSelection(
        createParagraphSelection(editor.getEditorState(), {
          section: 0,
          paragraph: 1,
          startUnit: 0,
        }),
      );
      const captured = editor.getEditorState();
      assert.equal((captured.selection as SelectionTarget).paragraph, 1);
      const before = (await editor.save()).bytes;
      const stale = await editor.dispatchCommand(CREATE_CHART_COMMAND, {
        target: captured.selection as SelectionTarget,
        selectionVersion: captured.stateVersion,
        options: options(right),
      });
      assert.equal(stale.status, 'rejected-unapplied');
      assert.equal(stale.error, 'StaleInlineObjectInsertSelection');
      assert.deepEqual((await editor.save()).bytes, before);
      const state = editor.getEditorState();
      assert.deepEqual(getInlineObjectInsertAvailability(state, 'chart', 'combo'), {
        enabled: true,
      });
      const result = await editor.dispatchCommand(CREATE_CHART_COMMAND, {
        target: state.selection as SelectionTarget,
        selectionVersion: state.stateVersion,
        options: options(right),
      });
      assert.equal(result.status, 'committed-with-snapshot', result.error);
      assert.equal(editor.getEditorState().nativeHistoryRevision, state.nativeHistoryRevision! + 1);
      const saved = (await editor.save()).bytes;
      const reopened = await sdk(candidate, saved);
      try {
        verifyChart(reopened, right);
      } finally {
        reopened.close();
      }
      assert.equal((await editor.undo()).status, 'committed-with-snapshot');
      assert.deepEqual((await editor.save()).bytes, before);
      assert.equal((await editor.redo()).status, 'committed-with-snapshot');
      assert.deepEqual((await editor.save()).bytes, saved);
      const evidence = process.env.HWPJS_TEST_EVIDENCE_DIR;
      if (evidence)
        await writeFile(resolve(evidence, right ? 'right.hwpx' : 'shared.hwpx'), saved, {
          flag: 'wx',
        });
    } finally {
      await editor.dispose();
    }
  });
}

test('public SDK creates with combo v1 and rejects the same wire on the baseline engine', async () => {
  const draft = options(true);
  const request = {
    target: { section: 0, paragraph: 2, unit: 0, expected_text: '' },
    size: { width: draft.width, height: draft.height },
    data: chartCreateWireData(draft),
  };
  const old = await sdk(baseline, seed);
  const current = await sdk(candidate, seed);
  try {
    old.enableHistoryV2();
    current.enableHistoryV2();
    assert.equal(old.chartCreateComboVersion(), 0);
    assert.equal(current.chartCreateComboVersion(), 1);
    const oldBytes = old.save();
    const revision = old.historyRevision();
    assert.throws(() => old.createChart(request), /ChartCreateComboUnavailable/);
    assert.deepEqual(old.save(), oldBytes);
    assert.equal(old.historyRevision(), revision);
    assert.equal(current.createChart(request).application, 'applied');
    verifyChart(current, true);
  } finally {
    old.close();
    current.close();
  }
});

test('public Core creates a titled combination and the reopened SDK reads the exact title', async () => {
  const editor = createEditor({
    runtimeFactory: createReaderRuntimeFactory({ wasmModule: candidate }),
  });
  const title = '  실적과 추세 😀 <&> _x0041_  ';
  try {
    await editor.load(seed, { format: 'hwpx', editable: true });
    const coordinates = { section: 0, paragraph: 1, startUnit: 0 };
    await editor.setSelection(createParagraphSelection(editor.getEditorState(), coordinates));
    const state = editor.getEditorState();
    assert.equal(
      (state.content as { chartCreateTitleVersion?: number }).chartCreateTitleVersion,
      1,
    );
    const result = await editor.dispatchCommand(CREATE_CHART_COMMAND, {
      target: createParagraphSelection(state, coordinates),
      selectionVersion: state.stateVersion,
      options: { ...options(true), title },
    });
    assert.equal(result.status, 'committed-with-snapshot', result.error);
    const saved = (await editor.save()).bytes;
    const reopened = await sdk(candidate, saved);
    try {
      verifyChart(reopened, true);
      reopened.enableHistoryDefault();
      const wrapper = reopened.chartNodes(0).at(-1)!;
      assert.equal(reopened.captureHwpxChartTitle(0, wrapper).title, title);
    } finally {
      reopened.close();
    }
  } finally {
    await editor.dispose();
  }
});
