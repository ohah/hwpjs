import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import * as core from '../../packages/hwpjs/dist/index.js';
import {
  createWasmModuleLoader,
  createReaderRuntimeFactory,
} from '../../packages/hwpjs/dist/runtime.js';
import { raster } from '../own-chart-create/png-raster.mjs';
import { chartCellClip } from '../../web/preview/chart-cell-placement.mjs';
import {
  inlineHwp5ChartIndex,
  previewHwp5ChartLayers,
} from '../../web/preview/hwp5-chart-layers.mjs';
import { indexPrintCharts } from '../../web/preview/print-charts.mjs';
import { hwp5CellSpace } from '../../web/preview/hwp5-inline-cell-box.mjs';
import { pictureTextMeasure } from '../../web/preview/picture-text-measurement.mjs';
import { createPreviewTextMeasure } from '../../web/preview/preview-text-measure.mjs';
import { createTextStyle } from '../../web/preview/text-style.mjs';
import { layoutHwp5PageContent } from '../../web/preview/hwp5-page-layout.mjs';
import { printHwp5PictureSources } from '../../web/preview/print-picture-pages.mjs';

// The runtime draws the preview of a new chart on this canvas.
globalThis.OffscreenCanvas = class {
  constructor(width, height) {
    Object.assign(this, { width, height });
  }
  getContext() {
    const measureText = (text) => ({ width: text.length * 6 });
    return new Proxy(
      {},
      { get: (own, key) => own[key] ?? (key === 'measureText' ? measureText : () => {}) },
    );
  }
  async convertToBlob({ type }) {
    return new Blob([raster(this.width, this.height)], { type });
  }
};

const wasm = await readFile(new URL('../../packages/hwpjs/dist/hwpjs.wasm', import.meta.url));
assert.equal(
  createHash('sha256').update(wasm).digest('hex'),
  process.env.HWPJS_TEST_WASM_EXPECTED_SHA256,
);
const wasmModule = await createWasmModuleLoader({ fetch: async () => new Response(wasm) })();
const imageBytes = await readFile(
  new URL('../../src/testing/fixtures/image-source-crop/own-quadrants.png', import.meta.url),
);

async function open(t, name) {
  const editor = core.createEditor({ runtimeFactory: createReaderRuntimeFactory({ wasmModule }) });
  t.after(() => editor.dispose());
  const state = () => editor.getEditorState();
  const load = (bytes) => editor.load(Uint8Array.from(bytes), { format: 'hwp5', editable: true });
  const save = async () => Buffer.from((await editor.save({ allowStaleLayout: true })).bytes);
  const run = async (command, payload) => {
    const result = await editor.dispatchCommand(command, payload);
    assert.equal(result.status, 'committed-with-snapshot', String(result.error));
  };
  await load(
    await readFile(new URL(`../../apps/docs/docs/public/editor/fixtures/${name}`, import.meta.url)),
  );
  return { editor, state, load, save, run };
}

async function removeWith(deletion, editor, target) {
  const lease = editor.acquireInputSurface({
    commitComposition: () => 'unchanged',
    cancelComposition() {},
  });
  try {
    const capture = await deletion.capture(target, editor.getEditorState().token, () => true);
    return await deletion.apply(capture);
  } finally {
    lease.release();
  }
}

const equation = {
  script: 'x over y',
  width: 800,
  height: 4000,
  baseLine: 85,
  baseUnit: 1000,
  version: 'Equation Version 60',
  font: 'HYhwpEQ',
  colorRgb: 0,
  lineMode: false,
};
const chart = {
  profile: 'spec24-registered-png-presentation-horizontal-bar-v1',
  width: 900,
  height: 4500,
  preview: {},
  categories: ['가', '나', '다'],
  series: [{ name: '값', values: [3, -2, 7] }],
};
const objects = {
  picture: {
    command: core.INSERT_IMAGE_COMMAND,
    options: { imageBytes, width: 700, height: 4500 },
    list: (content) => (content.pictures ?? []).map((p) => [p, p.geometry.width]),
    remove: (editor, p) =>
      removeWith(core.createHwp5PictureDeletionEditor(editor), editor, {
        kind: 'picture',
        section: p.section,
        pictureNode: p.recordNode,
      }),
  },
  equation: {
    command: core.INSERT_EQUATION_COMMAND,
    options: equation,
    list: (content) =>
      content.paragraphs.flatMap((row) =>
        (row.cellPrintEquations ?? []).map((e) => [{ ...e, ...row }, e.width]),
      ),
    remove: (editor, e) =>
      removeWith(core.createHwp5EquationDeletionEditor(editor), editor, {
        kind: 'equation',
        section: e.section,
        equationNode: e.node,
      }),
  },
  chart: {
    command: core.CREATE_CHART_COMMAND,
    options: chart,
    list: (content) => (content.hwp5ChartTargets ?? []).map((c) => [c, c.frame.geometry.width]),
    remove: (editor, c) =>
      core.deleteChartObject(
        editor,
        core
          .listChartObjectDeletionTargets(editor.getEditorState())
          .find((target) => target.controlNode === c.controlNode),
        editor.getEditorState().token,
      ),
  },
};

const payloadOf = (state, options, patch) => {
  const next = { ...structuredClone(options), ...patch };
  // A chart preview has the aspect of its frame.
  const { width, height } = next;
  if (next.preview) {
    const long = Math.max(width, height);
    const side = (n) => Math.floor((1024 * n + Math.floor(long / 2)) / long);
    next.preview = { width: side(width), height: side(height) };
  }
  return { target: state.selection, selectionVersion: state.stateVersion, options: next };
};

// noori.hwp has table flags without a known meaning. Its first cell has text.
for (const name of ['noori.hwp', 'table2.hwp', 'hwp5-table-merge.hwp'])
  for (const [kind, { command, options, list, remove }] of Object.entries(objects))
    test(`${kind} in a table cell of ${name} survives saving, undo and deletion`, async (t) => {
      const { editor, state, load, save, run } = await open(t, name);
      const original = await save();
      const row = state().content.paragraphs.find((p) => p.tableCell);
      const { section, paragraph } = row;
      const own = () => {
        const { content } = state();
        const found = list(content).filter(([o]) => o.paragraph === paragraph);
        return { found, text: content.paragraphs.find((p) => p.paragraph === paragraph).text };
      };
      await editor.setSelection(
        core.createParagraphSelection(state(), { section, paragraph, startUnit: 0 }),
      );
      const payload = (patch) => payloadOf(state(), options, patch);
      const { width } = hwp5CellSpace(state().content, row, 0);
      const denied = await editor.dispatchCommand(command, payload({ width: width + 1 }));
      assert.equal(denied.status, 'rejected-unapplied');
      assert.deepEqual(await save(), original);

      await run(command, payload());
      const inserted = await save();
      const check = (width) => {
        const { found, text } = own();
        assert.equal(text, '\ufffc' + row.text);
        assert.deepEqual(
          found.map(([, width]) => width),
          [width],
        );
        return found[0][0];
      };
      check(options.width);
      await editor.undo();
      assert.deepEqual(await save(), original);
      await editor.redo();
      assert.deepEqual(await save(), inserted);
      await load(inserted);
      const object = check(options.width);
      if (kind === 'picture') assert.ok(printHwp5PictureSources(state().content));
      const removed = await remove(editor, object);
      assert.equal(removed.status, 'committed-with-snapshot', String(removed.error));
      await load(await save());
      const after = own();
      assert.equal(after.text, row.text);
      assert.deepEqual(after.found, []);
    });

async function withCells(editor, { section, tableNode, rows, columns }, cells, edit) {
  const lease = editor.acquireInputSurface({
    commitComposition: () => 'unchanged',
    cancelComposition() {},
  });
  const block = cells.map(({ listNode, row, column, paragraphs }) => ({
    listNode,
    row,
    column,
    paragraphs,
  }));
  try {
    return await edit(lease, { section, tableNode, rows, columns, cells: block }, () => true);
  } finally {
    lease.release();
  }
}
const merge = (editor, run, table, cells) =>
  withCells(editor, table, cells, (lease, block, current) =>
    run(core.MERGE_SOURCE_TABLE_CELLS_COMMAND, lease.captureSourceTableCellMerge(block, current)),
  );
const split = (editor, table, cell, rows, columns) =>
  withCells(editor, table, [cell], (lease, block, current) => {
    const { target } = lease.captureSourceTableCellSplit(block, current);
    const request = { target, rows, columns, mode: 'each', equalizeRows: true };
    return editor.dispatchCommand(core.SPLIT_SOURCE_TABLE_CELLS_COMMAND, request);
  });

test('merged cells keep the paragraphs of every cell that has content', async (t) => {
  const { editor, state, load, save, run } = await open(t, 'noori.hwp');
  const original = await save();
  const row = state().content.paragraphs.find((p) => p.text === '장인숙(02-2110-2430)');
  const table = state().content.tables.find((x) => x.tableNode === row.tableCell.tableNode);
  const { tableNode } = table;
  const { column } = row.tableCell;
  const last = row.tableCell.row;
  const cells = table.cells.filter(
    (c) => c.column === column && (c.row === last - 1 || c.row === last),
  );
  assert.equal(cells.length, 2);
  const texts = (c) =>
    c.paragraphs.map((n) => state().content.paragraphs.find((p) => p.paragraph === n).text);
  const expected = cells.flatMap(texts);
  assert.equal(expected.length, 2);
  await merge(editor, run, table, cells);
  const check = () => {
    const now = state().content.tables.find((x) => x.tableNode === tableNode);
    assert.equal(now.cells.length, table.cells.length - 1);
    const cell = now.cells.find((c) => c.column === column && c.row === last - 1);
    assert.equal(cell.rowSpan, 2);
    assert.deepEqual(texts(cell), expected);
  };
  check();
  const merged = await save();
  await editor.undo();
  assert.deepEqual(await save(), original);
  await editor.redo();
  assert.deepEqual(await save(), merged);
  await load(merged);
  check();
});

test('the data of a chart stays editable right after its cell is merged', async (t) => {
  const { editor, state, load, save, run } = await open(t, 'hwp5-table-merge.hwp');
  const [table] = state().content.tables;
  const cells = table.cells.filter((c) => c.row === 0).slice(0, 2);
  const [paragraph] = cells[0].paragraphs;
  await editor.setSelection(
    core.createParagraphSelection(state(), { section: table.section, paragraph, startUnit: 0 }),
  );
  await run(objects.chart.command, payloadOf(state(), chart));
  const [merged] = state().content.tables;
  const now = merged.cells.filter((c) =>
    cells.some((o) => o.row === c.row && o.column === c.column),
  );
  await merge(editor, run, merged, now);
  const data = core.createHwp5ChartDataEditor(editor);
  const [target] = data.targets();
  const capture = await data.capture(target);
  const edit = { bar_grouping: { expected: 'clustered', value: 'stacked' } };
  const result = await data.apply(capture, [edit]);
  assert.equal(result.status, 'committed-with-snapshot', String(result.error));
  await load(await save());
  const [saved] = data.targets();
  assert.equal((await data.capture(saved)).barGrouping, 'stacked');
});

test('a cell with a picture can be split, also into cells narrower than the picture', async (t) => {
  const { editor, state, load, save, run } = await open(t, 'hwp5-table-merge.hwp');
  const [before] = state().content.tables;
  const row = state().content.paragraphs.find((p) => p.tableCell);
  const { section, paragraph } = row;
  await editor.setSelection(
    core.createParagraphSelection(state(), { section, paragraph, startUnit: 0 }),
  );
  const { width } = hwp5CellSpace(state().content, row, 0);
  const { command, options, list } = objects.picture;
  await run(command, payloadOf(state(), options, { width: width - 100 }));
  const inserted = await save();
  const cellOf = () => {
    const [table] = state().content.tables;
    return [table, table.cells.find((c) => c.paragraphs.includes(paragraph))];
  };
  // The picture keeps its size and reaches over the edge of its cell.
  const narrow = await split(editor, ...cellOf(), 1, 2);
  assert.equal(narrow.status, 'committed-with-snapshot', String(narrow.error));
  assert.equal(list(state().content).length, 1);
  await editor.undo();
  assert.deepEqual(await save(), inserted);
  const result = await split(editor, ...cellOf(), 2, 1);
  assert.equal(result.status, 'committed-with-snapshot', String(result.error));
  const divided = await save();
  await editor.undo();
  assert.deepEqual(await save(), inserted);
  await editor.redo();
  await load(divided);
  const [table, cell] = cellOf();
  assert.equal(table.cells.length, before.cells.length + 1);
  assert.equal(cell.width, before.cells[0].width);
  assert.deepEqual(
    list(state().content).map(([p]) => p.paragraph),
    [paragraph],
  );
  // The new empty cell must not claim the picture of the divided one.
  const added = table.cells.find((c) => c.row === 1 && c.column === cell.column);
  assert.equal(state().content.paragraphs[added.paragraphs[0]].text, '');
  await run(core.EDIT_SOURCE_TABLE_GRID_COMMAND, {
    section,
    tableNode: table.tableNode,
    expectedRows: table.rows,
    expectedColumns: table.columns,
    layout: 'observed8',
    action: 'insert-row',
    index: 1,
  });
  await load(await save());
  assert.equal(state().content.tables[0].rows, table.rows + 1);
});

test('the free width of a cell line excludes the paragraph margins and the objects on it', async (t) => {
  const { state } = await open(t, 'hwp5-table-merge.hwp');
  const { content } = state();
  const row = content.paragraphs.find((p) => p.tableCell);
  const plain = { ...row, paragraphShape: undefined };
  const { width } = hwp5CellSpace(content, plain, 0);
  // Paragraph margins use twice the coordinate scale. The hanging lines are narrower.
  for (const paragraphShape of [
    { left: 1000, right: 1000, indent: 0 },
    { left: 0, right: 0, indent: 2000 },
    { left: 0, right: 0, indent: -2000 },
  ])
    assert.equal(hwp5CellSpace(content, { ...row, paragraphShape }, 0).width, width - 1000);
  const withObject = { ...plain, cellPrintEquations: [{ unit: 0, width: 700 }] };
  assert.equal(hwp5CellSpace(content, withObject, 0).width, width - 700);
});

test('a chart wider than its cell keeps the cell as its clip', () => {
  const ref = { section: 0, tableNode: 4, listNode: 5 };
  const box = { ...ref, x: 10, y: 20, width: 100, height: 50 };
  const row = { ...ref, y: 25 };
  const inside = { x: 12, y: 25, width: 90, height: 40 };
  assert.deepEqual(chartCellClip(ref, row, [box], inside), {});
  assert.deepEqual(chartCellClip(ref, row, [box], { ...inside, width: 120 }), {
    clip: { x: 10, y: 20, width: 100, height: 50 },
  });
  assert.equal(chartCellClip(ref, row, [], inside), null);
});

test('print shows the same part of a wide chart as the screen', async (t) => {
  const { editor, state, run } = await open(t, 'hwp5-table-merge.hwp');
  const { section, paragraph } = state().content.paragraphs.find((p) => p.tableCell);
  await editor.setSelection(
    core.createParagraphSelection(state(), { section, paragraph, startUnit: 0 }),
  );
  await run(core.CREATE_CHART_COMMAND, payloadOf(state(), chart, { width: 3000, height: 3000 }));
  const { content } = state();
  const [target] = content.hwp5ChartTargets;
  const { controlNode } = target;
  const reply = await editor.readResource({
    kind: 'hwp5-chart-display',
    section,
    controlNode,
    includePrintTitleSource: true,
  });
  const display = reply.chart.data;
  const measure = createPreviewTextMeasure(
    { measureText: (text) => ({ width: text.length * 8 }) },
    createTextStyle(content, '20px sans-serif'),
  );
  const layout = layoutHwp5PageContent(
    content,
    pictureTextMeasure(inlineHwp5ChartIndex(content), [], measure),
    20000,
    { documentOutput: true },
  );
  const { listNode } = content.paragraphs.find((p) => p.paragraph === paragraph).tableCell;
  const box = layout.boxes.find((b) => b.listNode === listNode);
  const narrow = {
    ...layout,
    boxes: layout.boxes.map((b) => (b === box ? { ...b, width: 20 } : b)),
  };
  const layers = (value) =>
    previewHwp5ChartLayers(content, value, value.width, () => ({ value: { data: display } }));
  const pages = layout.pages.map((p) => ({ ...p, ...p.paper }));
  const print = (value, shown) => indexPrintCharts(pages, content, value, shown, () => display);
  const whole = layers(layout);
  assert.equal(whole.items[0].clip, undefined);
  assert.deepEqual(print(layout, whole)[0], whole.items);
  const cut = layers(narrow);
  assert.deepEqual(cut.items[0].clip, { x: box.x, y: box.y, width: 20, height: box.height });
  assert.deepEqual(print(narrow, cut)[0], cut.items);
  assert.throws(() => print(narrow, whole), /PrintChartPaintIncomplete/);
  assert.throws(() => print(layout, cut), /PrintChartPaintIncomplete/);
});

test('the box of a cell is in the same page column as the lines of the cell', async (t) => {
  const { state } = await open(t, 'table2.hwp');
  const { content } = state();
  const measure = createPreviewTextMeasure(
    { measureText: (text) => ({ width: text.length * 8 }) },
    createTextStyle(content, '20px sans-serif'),
  );
  const { rows, boxes } = layoutHwp5PageContent(content, measure, 20000, { documentOutput: true });
  const lines = rows.filter((row) => row.listNode !== undefined && row.captionNode === undefined);
  assert.ok(lines.length > 0);
  for (const row of lines) {
    const own = boxes.filter(
      (box) => box.listNode === row.listNode && box.pageOrdinal === row.pageOrdinal,
    );
    assert.equal(own.length, 1);
    assert.equal(own[0].columnOrdinal, row.columnOrdinal);
  }
});
