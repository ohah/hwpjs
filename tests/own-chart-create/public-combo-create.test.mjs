import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { createExperimentalHwp5Editor } from '../../js/hwp5-editor.mjs';
import { chartPreviewPrimitives } from '../../web/preview/chart-preview-primitives.mjs';
import { createMemory } from '../../js/wasm-memory.mjs';
import { createNewDocumentBytes } from '../../js/new-document.mjs';
import { HWP5_COMBO_CHART_CREATE_PROFILE } from '../../js/hwp5-chart-create.mjs';
import {
  HWP5_LINE_CHART_CREATE_PROFILE,
  HWP5_PIE_CHART_CREATE_PROFILE,
} from '../../js/hwp5-chart-create-profiles.mjs';
import { HWP5_CHART_LITERAL_COMBO_PROFILE } from '../../js/hwp5-chart-literal-profiles.mjs';
import { createCanvasKitHwp5ChartCanvasProvider } from '../../packages/cli/src/hwp5-chart-canvaskit.ts';

assert(process.env.HWPJS_TEST_WASM && process.env.HWPJS_TEST_BASELINE_WASM);
const moduleOf = async (path) => WebAssembly.compile(await readFile(path));
const module = await moduleOf(process.env.HWPJS_TEST_WASM);
const baseline = await moduleOf(process.env.HWPJS_TEST_BASELINE_WASM);
const vendor = new URL('../../packages/cli/vendor/chart-canvas/', import.meta.url);
const initialize = createRequire(import.meta.url)(
  fileURLToPath(new URL('chart-canvas.cjs', vendor)),
);
const provider = await createCanvasKitHwp5ChartCanvasProvider({
  initialize: () =>
    initialize({ locateFile: () => fileURLToPath(new URL('chart-canvas.wasm', vendor)) }),
  loadFont: async () => gunzipSync(await readFile(new URL('chart-sans-kr.otf.gz', vendor))),
});

const request = (editor, dual) => ({
  reference: editor.currentSourceReferences(0, { first: 0, count: 1 }).references[0],
  start: 16,
  profile: HWP5_COMBO_CHART_CREATE_PROFILE,
  width: 12000,
  height: 12000,
  preview: { width: 320, height: 320 },
  categories: ['A', 'B', 'C'],
  combo: dual ? { secondary_axis: { minimum: 900, maximum: 1700 } } : {},
  series: [
    { name: 'Columns', family: 'column', value_axis: 'primary', values: [10, -2, 20] },
    {
      name: 'Line',
      family: 'line',
      value_axis: dual ? 'secondary' : 'primary',
      values: dual ? [1000, 1500, 1300] : [10, 40, 5],
    },
  ],
});

test('baseline refuses the combo profile before calling the renderer', async () => {
  const input = await createNewDocumentBytes(baseline, 'hwp5');
  const editor = await createExperimentalHwp5Editor(baseline, input);
  try {
    editor.enableHistoryV2();
    assert.equal(editor.chartCreateComboVersion(), 0);
    await assert.rejects(
      editor.createChart(request(editor, false), {
        createCanvas() {
          assert.fail('Unexpected canvas');
        },
      }),
      /UnsupportedChartCreateProfile/,
    );
    assert.deepEqual(editor.save().bytes, input);
  } finally {
    editor.close();
  }
});

test('raw combo ABI rejects numeric JSON tokens on preview and insertion without changing history', async () => {
  const input = await createNewDocumentBytes(module, 'hwp5');
  const { exports: wasm } = await WebAssembly.instantiate(module, {});
  const memory = createMemory(wasm);
  const encode = (value) => new TextEncoder().encode(JSON.stringify(value));
  const output = () => {
    try {
      return memory.copy(wasm.hwp5_edit_output_ptr(), wasm.hwp5_edit_output_len());
    } finally {
      wasm.hwp5_edit_output_free();
    }
  };
  assert.equal(memory.withBytes(input, wasm.hwp5_edit_open), 1);
  try {
    assert.equal(memory.withBytes(encode({}), wasm.hwp5_edit_history_enable_options), 1);
    assert.equal(wasm.hwp5_edit_current_source_references(0, 0, 1), 1);
    const [reference] = JSON.parse(new TextDecoder().decode(output())).references;
    const revision = wasm.hwp5_edit_history_revision();
    const opts = request({ currentSourceReferences: () => ({ references: [reference] }) }, true);
    const data = { categories: opts.categories, combo: opts.combo, series: opts.series };
    const body = { start: opts.start, profile: opts.profile, data };
    memory.withBytes(encode(reference), (refPtr, refLen) => {
      const valid = {
        ...body,
        data: {
          ...data,
          combo: { secondary_axis: { minimum: '900', maximum: '1700' } },
          series: data.series.map((row) => ({ ...row, values: row.values.map(String) })),
        },
      };
      assert.equal(
        memory.withBytes(encode(valid), (ptr, len) =>
          wasm.hwp5_edit_chart_create_preview(refPtr, refLen, ptr, len),
        ),
        1,
      );
      output();
      assert.equal(
        memory.withBytes(encode(body), (ptr, len) =>
          wasm.hwp5_edit_chart_create_preview(refPtr, refLen, ptr, len),
        ),
        0,
      );
      const mutation = {
        ...body,
        width: 12000,
        height: 12000,
        expected_text_utf16le: [],
        source_xml_sha256: Array(32).fill(0),
        pixel_width: 320,
        pixel_height: 320,
      };
      memory.withBytes(new Uint8Array([1]), (imagePtr, imageLen) => {
        assert.equal(
          memory.withBytes(encode(mutation), (ptr, len) =>
            wasm.hwp5_edit_create_chart_current(refPtr, refLen, ptr, len, imagePtr, imageLen),
          ),
          0,
        );
      });
    });
    assert.equal(wasm.hwp5_edit_history_revision(), revision);
    assert.equal(wasm.hwp5_edit_save(0), 1);
    assert.deepEqual(output(), input);
  } finally {
    wasm.hwp5_edit_close();
  }
});

for (const dual of [false, true]) {
  test(`public HWP5 WASM creates and edits ${dual ? 'dual' : 'shared'} combo with a CanvasKit PNG`, async () => {
    const input = await createNewDocumentBytes(module, 'hwp5');
    const editor = await createExperimentalHwp5Editor(module, input);
    try {
      editor.enableHistoryV2();
      assert.equal(editor.chartCreateProfileVersion(), 21);
      assert.equal(editor.chartCreateComboVersion(), 1);
      const options = request(editor, dual);
      const preview = JSON.parse(new TextDecoder().decode(editor.chartCreatePreview(options)));
      assert.equal(
        preview.data[dual ? 'combo_distinct_value_axes' : 'combo_between_category_axes'],
        true,
      );
      let png;
      const result = await editor.createChart(options, {
        createCanvas(width, height) {
          const surface = provider.createCanvas(width, height);
          const encode = surface.convertToBlob.bind(surface);
          surface.convertToBlob = async (options) => {
            const blob = await encode(options);
            png = new Uint8Array(await blob.arrayBuffer());
            return blob;
          };
          return surface;
        },
      });
      assert.equal(result.changed, true, result.error);
      const saved = editor.save({ allowStaleLayout: true }).bytes;
      const fresh = await createExperimentalHwp5Editor(module, saved, {
        chartLiteralCanvasProvider: provider,
      });
      try {
        const [chart] = fresh.hwp5ChartCandidates().candidates;
        assert.equal(chart.owner.ole_layout, 'observed26');
        assert.equal(chart.owner.opaque_tail_bytes, 0);
        const display = fresh.hwp5ChartDisplay(chart.section, chart.owner.control_node);
        assert.equal(display.data.axes.length, dual ? 4 : 2);
        assert.equal(display.data.appearance.legend, dual ? 'b' : 'r');
        if (dual) {
          const hidden = display.data.axes.filter((axis) => axis.deleted?.value);
          assert.equal(hidden.length, 1);
          assert.equal(hidden[0].kind, 'catAx');
          assert.equal(hidden[0].id.value, 4);
        }
        assert.deepEqual(
          display.data.plots.map(({ kind }) => kind),
          ['barChart', 'lineChart'],
        );
        assert.equal(
          display.data[dual ? 'combo_distinct_value_axes' : 'combo_between_category_axes'],
          true,
        );
        const reopened = chartPreviewPrimitives(display.data);
        assert.equal(reopened.state, 'ready');
        assert.equal(reopened.bars.length, 3);
        assert.equal(reopened.lines.length, 1);
        assert.equal(Boolean(reopened.right_value_axis), dual);
        assert.deepEqual(fresh.save().bytes, saved);
        fresh.enableHistoryV2();
        const capture = fresh.captureHwp5ChartData(chart.section, chart.owner.control_node);
        assert.equal(capture.profile, HWP5_CHART_LITERAL_COMBO_PROFILE);
        const target = capture.literals.series[1].values[0];
        const editedValue = dual ? '1200' : '-12.5';
        const changes = [
          { category: { category: 0, expected: 'A', value: '새 범주' } },
          { value: { series: 1, category: 0, expected: target, value: editedValue } },
        ];
        const edit = await fresh.editHwp5ChartData(capture, changes);
        assert.equal(edit.application, 'applied');
        assert.equal(fresh.isHwp5ChartDataCurrent(capture), false);
        const edited = fresh.save({ allowStaleLayout: true }).bytes;
        await fresh.undo();
        assert.deepEqual(fresh.save().bytes, saved);
        await fresh.redo();
        assert.deepEqual(fresh.save({ allowStaleLayout: true }).bytes, edited);
        const editedFresh = await createExperimentalHwp5Editor(module, edited);
        try {
          editedFresh.enableHistoryV2();
          const [editedChart] = editedFresh.hwp5ChartCandidates().candidates;
          const editedCapture = editedFresh.captureHwp5ChartData(
            editedChart.section,
            editedChart.owner.control_node,
          );
          assert.deepEqual(editedCapture.literals.categories, ['새 범주', 'B', 'C']);
          assert.deepEqual(editedCapture.literals.series[0], capture.literals.series[0]);
          assert.deepEqual(editedCapture.literals.series[1].values, [
            editedValue,
            ...capture.literals.series[1].values.slice(1),
          ]);
          const editedDisplay = editedFresh.hwp5ChartDisplay(
            editedChart.section,
            editedChart.owner.control_node,
          );
          assert.equal(
            editedDisplay.data[dual ? 'combo_distinct_value_axes' : 'combo_between_category_axes'],
            true,
          );
          assert.equal(chartPreviewPrimitives(editedDisplay.data).state, 'ready');
          assert.deepEqual(editedFresh.save().bytes, edited);
        } finally {
          editedFresh.close();
        }
      } finally {
        fresh.close();
      }
      assert.ok(png.length > 1000);
      if (process.env.HWPJS_H5_COMBO_OUTPUT_DIR) {
        const base = process.env.HWPJS_H5_COMBO_OUTPUT_DIR + (dual ? '/dual' : '/shared');
        await writeFile(base + '.hwp', saved, { flag: 'wx' });
        await writeFile(base + '.png', png, { flag: 'wx' });
      }
    } finally {
      editor.close();
    }
  });
}

for (const [kind, profile] of [
  ['combo', HWP5_COMBO_CHART_CREATE_PROFILE],
  ['line', HWP5_LINE_CHART_CREATE_PROFILE],
  ['pie', HWP5_PIE_CHART_CREATE_PROFILE],
]) {
  test(`a titled HWP5 ${kind} preserves its title through PNG generation and a data edit`, async () => {
    const input = await createNewDocumentBytes(module, 'hwp5');
    const title = '  실적 😀 <&> _x0041_  ';
    const editor = await createExperimentalHwp5Editor(module, input);
    try {
      editor.enableHistoryV2();
      assert.equal(editor.chartCreateTitleVersion(), 1);
      const comboOptions = request(editor, true);
      const { reference, start, width, height, preview: size, categories } = comboOptions;
      const options =
        kind === 'combo'
          ? { ...comboOptions, title }
          : {
              reference,
              start,
              width,
              height,
              preview: size,
              categories,
              profile,
              title,
              series: [{ name: 'Data', values: [10, 20, 40] }],
            };
      const preview = JSON.parse(new TextDecoder().decode(editor.chartCreatePreview(options)));
      const expectTitle = (data, expectedTitle = title) => {
        assert.deepEqual(
          data.rich_text.filter((row) => row.owner_role === 'chart_title').map((row) => row.text),
          [expectedTitle],
        );
        const painted = chartPreviewPrimitives(data);
        assert.equal(painted.state, 'ready');
        assert.deepEqual(painted.title.lines, [expectedTitle]);
      };
      expectTitle(preview.data);

      assert.equal((await editor.createChart(options, provider)).changed, true);
      const created = editor.save({ allowStaleLayout: true }).bytes;
      const reopened = await createExperimentalHwp5Editor(module, created, {
        chartLiteralCanvasProvider: provider,
      });
      try {
        reopened.enableHistoryV2();
        const [chart] = reopened.hwp5ChartCandidates().candidates;
        const {
          section,
          owner: { control_node: control },
        } = chart;
        expectTitle(reopened.hwp5ChartDisplay(section, control).data);
        const captured = reopened.captureHwp5ChartData(section, control);
        const expected = captured.literals.series[0].values[0];
        const edited = await reopened.editHwp5ChartData(captured, [
          { value: { series: 0, category: 0, expected, value: '11' } },
        ]);
        assert.equal(edited.application, 'applied', edited.error);
        const changed = reopened.save({ allowStaleLayout: true }).bytes;
        const after = await createExperimentalHwp5Editor(module, changed);
        try {
          const [current] = after.hwp5ChartCandidates().candidates;
          expectTitle(after.hwp5ChartDisplay(current.section, current.owner.control_node).data);
          assert.deepEqual(after.save().bytes, changed);
        } finally {
          after.close();
        }
        assert.equal(await reopened.undo(), true);
        assert.deepEqual(reopened.save({ allowStaleLayout: true }).bytes, created);
        assert.equal(await reopened.redo(), true);
        assert.deepEqual(reopened.save({ allowStaleLayout: true }).bytes, changed);

        const renameCapture = reopened.captureHwp5ChartData(section, control);
        assert.equal(renameCapture.chartTitle, title);
        const replacement = '  새 제목 & < 😀 >  ';
        const renamed = await reopened.editHwp5ChartData(renameCapture, [
          { chart_title: { expected: title, value: replacement } },
        ]);
        assert.equal(renamed.application, 'applied', renamed.error);
        const renamedBytes = reopened.save({ allowStaleLayout: true }).bytes;
        const renamedFresh = await createExperimentalHwp5Editor(module, renamedBytes);
        try {
          renamedFresh.enableHistoryV2();
          const [current] = renamedFresh.hwp5ChartCandidates().candidates;
          expectTitle(
            renamedFresh.hwp5ChartDisplay(current.section, current.owner.control_node).data,
            replacement,
          );
          assert.deepEqual(
            renamedFresh.captureHwp5ChartData(current.section, current.owner.control_node).literals,
            renameCapture.literals,
          );
        } finally {
          renamedFresh.close();
        }
        assert.equal(await reopened.undo(), true);
        assert.deepEqual(reopened.save({ allowStaleLayout: true }).bytes, changed);
        assert.equal(await reopened.redo(), true);
        assert.deepEqual(reopened.save({ allowStaleLayout: true }).bytes, renamedBytes);

        let beforeBytes = renamedBytes;
        for (const [previous, value] of [
          [replacement, null],
          [null, title],
        ]) {
          const current = reopened.captureHwp5ChartData(section, control);
          assert.equal(current.chartTitle, previous);
          const result = await reopened.editHwp5ChartData(current, [
            { chart_title: { expected: previous, value } },
          ]);
          assert.equal(result.application, 'applied', result.error);
          const saved = reopened.save({ allowStaleLayout: true }).bytes;
          const fresh = await createExperimentalHwp5Editor(module, saved);
          try {
            fresh.enableHistoryV2();
            const [owner] = fresh.hwp5ChartCandidates().candidates;
            const data = fresh.hwp5ChartDisplay(owner.section, owner.owner.control_node).data;
            if (value === null) {
              assert.deepEqual(data.rich_text, []);
              assert.equal(chartPreviewPrimitives(data).state, 'ready');
            } else {
              expectTitle(data, value);
            }
            const observed = fresh.captureHwp5ChartData(owner.section, owner.owner.control_node);
            assert.equal(observed.chartTitle, value);
            assert.deepEqual(observed.literals, renameCapture.literals);
          } finally {
            fresh.close();
          }
          assert.equal(await reopened.undo(), true);
          assert.deepEqual(reopened.save({ allowStaleLayout: true }).bytes, beforeBytes);
          assert.equal(await reopened.redo(), true);
          assert.deepEqual(reopened.save({ allowStaleLayout: true }).bytes, saved);
          beforeBytes = saved;
        }
      } finally {
        reopened.close();
      }
    } finally {
      editor.close();
    }
  });
}
