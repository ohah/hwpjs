import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createEditor } from '../../packages/core/src/editor/create-editor.ts';
import { createReaderRuntimeFactory } from '../../packages/core/src/runtime.ts';
import {
  EQUALIZE_SOURCE_TABLE_CELL_HEIGHT_COMMAND as HEIGHT,
  EQUALIZE_SOURCE_TABLE_CELL_WIDTH_COMMAND as WIDTH,
  MERGE_SOURCE_TABLE_CELLS_COMMAND as MERGE,
  UNDO_COMMAND,
  REDO_COMMAND,
} from '../../packages/core/src/commands/commands.ts';
import { createCellHeightFixture } from '../helpers/hwp5-cell-height-fixture.mjs';
import { measureSourceTableCellHeights } from '../../web/preview/source-table-cell-height-measurement.mjs';
import { sourceTableCellHeightPlan } from '../../web/preview/source-table-cell-height.mjs';

const module = await WebAssembly.compile(
  readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm'),
);
const original = await createCellHeightFixture(module);
const create = async (t, { source = original, hooks = {} } = {}) => {
  const editor = createEditor({
    runtimeFactory: createReaderRuntimeFactory({ wasmModule: module }),
  });
  t.after(() => editor.dispose());
  await editor.load(source, { format: 'hwp5', editable: true });
  const lease = editor.acquireInputSurface({
    commitComposition: () => 'unchanged',
    cancelComposition() {},
    ...hooks,
  });
  return { editor, lease };
};
const rect = (table, top = 0, bottom = 2) => ({
  section: table.section,
  tableNode: table.tableNode,
  expectedRows: table.rows,
  expectedColumns: table.columns,
  top,
  left: 0,
  bottom,
  right: table.columns,
});
const witness = (editor, top = 0, bottom = 2) => {
  const table = editor.getEditorState().content.tables[0];
  return {
    section: table.section,
    tableNode: table.tableNode,
    rows: table.rows,
    columns: table.columns,
    cells: table.cells
      .filter((c) => c.row >= top && c.row < bottom)
      .map(({ listNode, row, column, paragraphs }) => ({ listNode, row, column, paragraphs })),
  };
};
const minima = (editor, top = 0, bottom = 2, height = 12) => {
  const content = editor.getEditorState().content,
    table = content.tables[0],
    measure = () => ({ width: 8, height });
  return measureSourceTableCellHeights(content, table, rect(table, top, bottom), measure);
};
const save = async (editor) => (await editor.save({ allowStaleLayout: true })).bytes;
const dispatch = async (editor, command) =>
  editor.dispatchCommand(command, { token: editor.getEditorState().token });
/** `total` is the stored height of the rows before the edit when content makes them grow. */
function oracle(before, after, rectangle, heights, total) {
  const request = {
    before: Buffer.from(before).toString('base64'),
    after: Buffer.from(after).toString('base64'),
    part: 'BodyText/Section0',
    listHeaderBytes: 8,
    rectangle,
    heights,
    total,
  };
  for (const flags of [[], ['-O']]) {
    const path = new URL('../../tools/hwp5-cell-height-oracle.py', import.meta.url).pathname;
    const result = JSON.parse(
      execFileSync('python3', [...flags, path], {
        input: JSON.stringify(request),
        stdio: ['pipe', 'pipe', 'pipe'],
      }),
    );
    assert.equal(result.cells, (rectangle[2] - rectangle[0]) * 2);
    assert.throws(
      () =>
        execFileSync('python3', [...flags, path], {
          input: JSON.stringify({
            ...request,
            heights: heights.map((h, i) => h + (i === 0 ? 1 : i === 1 ? -1 : 0)),
          }),
          stdio: ['pipe', 'pipe', 'pipe'],
        }),
      (error) => error.status === 1,
    );
  }
}
for (const [name, top, bottom, heights] of [
  ['first-band', 0, 2, [3000, 3000]],
  ['last-band', 1, 3, [3750, 3750]],
  ['whole-table', 0, 3, [3000, 3000, 3000]],
]) {
  test(name + ' uses real source measurement and atomic exact history/CFB/reopen', async (t) => {
    const { editor, lease } = await create(t);
    const before = await save(editor);
    const table = editor.getEditorState().content.tables[0];
    const minimums = minima(editor, top, bottom);
    assert(minimums.every((m) => m.height === 900));
    const target = lease.captureSourceTableCellHeight(
      witness(editor, top, bottom),
      minimums,
      () => true,
    );
    assert(target);
    const result = await editor.dispatchCommand(HEIGHT, target);
    assert.equal(result.status, 'committed-with-snapshot', result.error);
    await assert.rejects(editor.save(), /LayoutReflowRequired/);
    assert.equal(editor.getEditorState().nativeHistoryRevision, 1);
    const after = await save(editor);
    oracle(before, after, [top, 0, bottom, table.columns], heights);
    await dispatch(editor, UNDO_COMMAND);
    assert.deepEqual(await save(editor), before);
    await dispatch(editor, REDO_COMMAND);
    assert.deepEqual(await save(editor), after);
    await editor.load(after, { format: 'hwp5', editable: true });
    assert.deepEqual(await save(editor), after);
  });
}
test('intrinsic height includes actual line flow and grows every selected row', async (t) => {
  const source = await createCellHeightFixture(module, {
    text: '긴 문장 '.repeat(60),
  });
  const { editor, lease } = await create(t, { source });
  const before = await save(editor);
  const minimums = minima(editor);
  const needed = minimums[0].height;
  assert(needed > 3000);
  assert(minimums.slice(1).every((minimum) => minimum.height === 900));
  const target = lease.captureSourceTableCellHeight(witness(editor), minimums, () => true);
  assert(target);
  assert.equal((await editor.dispatchCommand(HEIGHT, target)).status, 'committed-with-snapshot');
  oracle(before, await save(editor), [0, 0, 2, 2], [needed, needed], 6000);
  await dispatch(editor, UNDO_COMMAND);
  assert.deepEqual(await save(editor), before);
});
test('geometry and measurement remain read-only and invalid grids are refused', async (t) => {
  const { editor, lease } = await create(t);
  const content = editor.getEditorState().content;
  const before = JSON.stringify(content);
  minima(editor);
  assert.equal(JSON.stringify(content), before);
  const table = content.tables[0],
    request = { ...rect(table), minimums: minima(editor) };
  for (const cell of [
    { ...table.cells[0], rowSpan: 2 },
    { ...table.cells[0], columnSpan: 2 },
  ]) {
    const mixed = { ...table, cells: [cell, ...table.cells.slice(1)] };
    assert.throws(() => sourceTableCellHeightPlan(mixed, request), /Rectangle/);
  }
  // A row is as high as its highest cell.
  const uneven = structuredClone(table);
  uneven.cells[0].height += 2;
  assert(sourceTableCellHeightPlan(uneven, request).every((edit) => edit.height === 3001));
  assert.equal(
    lease.captureSourceTableCellHeight(
      { ...witness(editor), cells: witness(editor).cells.slice(0, 2) },
      minima(editor),
      () => true,
    ),
    null,
  );
});
test('opaque target expires on selection, state, detach and never borrows width or merge authority', async (t) => {
  const a = await create(t),
    b = await create(t);
  let live = true;
  const w = witness(a.editor),
    m = minima(a.editor);
  const target = a.lease.captureSourceTableCellHeight(w, m, () => live);
  assert(target);
  assert.equal(
    (await b.editor.dispatchCommand(HEIGHT, target)).error,
    'ForeignSourceTableCellHeightTarget',
  );
  assert.equal(
    (await a.editor.dispatchCommand(HEIGHT, { ...target })).error,
    'ForeignSourceTableCellHeightTarget',
  );
  assert.equal(
    (await a.editor.dispatchCommand(WIDTH, target)).error,
    'ForeignSourceTableCellWidthTarget',
  );
  assert.equal(
    (await a.editor.dispatchCommand(MERGE, target)).error,
    'ForeignSourceTableCellMergeTarget',
  );
  live = false;
  assert.equal(
    (await a.editor.dispatchCommand(HEIGHT, target)).error,
    'StaleSourceTableCellHeightTarget',
  );
  live = true;
  assert.equal(
    (await a.editor.dispatchCommand(HEIGHT, target)).error,
    'StaleSourceTableCellHeightTarget',
  );
  const fresh = a.lease.captureSourceTableCellHeight(w, m, () => true);
  a.lease.release();
  assert.equal(
    (await a.editor.dispatchCommand(HEIGHT, fresh)).error,
    'StaleSourceTableCellHeightTarget',
  );
  assert.deepEqual(await save(a.editor), original);
});
test('composition settlement rechecks measured selection before Native admission', async (t) => {
  const gate = Promise.withResolvers(),
    entered = Promise.withResolvers();
  let live = true;
  const { editor, lease } = await create(t, {
    hooks: {
      commitComposition() {
        entered.resolve();
        return gate.promise;
      },
    },
  });
  const target = lease.captureSourceTableCellHeight(witness(editor), minima(editor), () => live);
  const pending = editor.dispatchCommand(HEIGHT, target);
  await entered.promise;
  live = false;
  gate.resolve('unchanged');
  assert.equal((await pending).error, 'StaleSourceTableCellHeightTarget');
  assert.deepEqual(await save(editor), original);
});
test('no-op keeps a pending redo branch', async (t) => {
  const { editor, lease } = await create(t);
  const target = lease.captureSourceTableCellHeight(witness(editor), minima(editor), () => true);
  await editor.dispatchCommand(HEIGHT, target);
  const sized = await save(editor);
  const merge = lease.captureSourceTableCellWidth(witness(editor), () => true);
  assert(merge);
  assert.equal((await editor.dispatchCommand(WIDTH, merge)).status, 'committed-with-snapshot');
  const merged = await save(editor);
  await dispatch(editor, UNDO_COMMAND);
  assert.deepEqual(await save(editor), sized);
  const noop = lease.captureSourceTableCellHeight(witness(editor), minima(editor), () => true);
  assert(noop);
  assert.equal((await editor.dispatchCommand(HEIGHT, noop)).status, 'known-no-op');
  await dispatch(editor, REDO_COMMAND);
  assert.deepEqual(await save(editor), merged);
});

test('one HU remainder keeps band sum and all unselected CFB exact', async (t) => {
  const source = await createCellHeightFixture(module, { heights: [1500, 4501, 2999] });
  const { editor, lease } = await create(t, { source });
  const target = lease.captureSourceTableCellHeight(witness(editor), minima(editor), () => true);
  assert(target);
  assert.equal((await editor.dispatchCommand(HEIGHT, target)).status, 'committed-with-snapshot');
  oracle(source, await save(editor), [0, 0, 2, 2], [3001, 3000]);
});
test('measurement snapshots are owned and readonly sources cannot mint height targets', async (t) => {
  const { editor, lease } = await create(t);
  const w = structuredClone(witness(editor)),
    m = minima(editor);
  const target = lease.captureSourceTableCellHeight(w, m, () => true);
  assert(target);
  m[0].height = 4000000000;
  w.cells[0].paragraphs.length = 0;
  assert.equal((await editor.dispatchCommand(HEIGHT, target)).status, 'committed-with-snapshot');
  lease.release();
  await editor.load(original, { format: 'hwp5', editable: false });
  const readonly = editor.acquireInputSurface({
    commitComposition: () => 'unchanged',
    cancelComposition() {},
  });
  const block = witness(editor);
  assert.equal(
    readonly.captureSourceTableCellHeight(
      block,
      block.cells.map((c) => ({ listNode: c.listNode, height: 0 })),
      () => true,
    ),
    null,
  );
});
test('real Native commit with a mismatched reply needs refresh and never retries', async (t) => {
  const { createReaderEditorRuntime } = await import('../../packages/core/src/runtime.ts');
  const { bindRuntimeAdmission } =
    await import('../../packages/core/src/internal/runtime-admission.ts');
  let writes = 0;
  const actual = createReaderEditorRuntime({ wasmModule: module });
  const runtime = { request: (m, c) => actual.request(m, c), dispose: () => actual.dispose() };
  bindRuntimeAdmission(
    runtime,
    async (message, context, admission) => {
      admission();
      const reply = await actual.request(message, context);
      if (message.kind === 'source-table-cell-height') {
        writes++;
        return { ...reply, kind: 'mismatched-height' };
      }
      return reply;
    },
    () => true,
  );
  const editor = createEditor({ runtimeFactory: () => runtime });
  t.after(() => editor.dispose());
  await editor.load(original, { format: 'hwp5', editable: true });
  const lease = editor.acquireInputSurface({
    commitComposition: () => 'unchanged',
    cancelComposition() {},
  });
  const target = lease.captureSourceTableCellHeight(witness(editor), minima(editor), () => true);
  assert(target);
  assert.equal((await editor.dispatchCommand(HEIGHT, target)).status, 'committed-refresh-required');
  assert.equal(writes, 1);
  assert.equal(
    (await editor.dispatchCommand(HEIGHT, target)).error,
    'StaleSourceTableCellHeightTarget',
  );
  assert.equal(writes, 1);
  await editor.refresh();
  oracle(original, await save(editor), [0, 0, 2, 2], [3000, 3000]);
});
test('last line pitch and active source margins determine the content minimum', async () => {
  const { measureTableCells } = await import('../../web/preview/table-cell-measurement.mjs');
  const paragraph = {
    section: 0,
    paragraph: 0,
    text: 'A' + String.fromCharCode(10) + 'B',
    editable: true,
    tableCell: { tableNode: 1, listNode: 2 },
    paragraphShape: { spacingFormat: 'hwpx', legacySpacingKind: 0, legacySpacing: 160 },
  };
  const table = {
    section: 0,
    tableNode: 1,
    rows: 1,
    columns: 1,
    sourceGeometry: { in_margin: [0, 0, 150, 225] },
    cells: [
      {
        listNode: 2,
        row: 0,
        column: 0,
        rowSpan: 1,
        columnSpan: 1,
        width: 15000,
        height: 0,
        sourceMargin: { has_margin: false },
        paragraphs: [0],
      },
    ],
  };
  const measure = () => ({ width: 8, height: 12 });
  const measured = measureTableCells(table, [paragraph], measure, {
    origin: { x: 0, y: 0 },
    padding: 'source',
  });
  assert.equal(measured.state, 'measured', measured.error);
  assert(Math.abs(measured.grid.height - (19.2 + 12 + 5)) < 1e-8);
  table.cells[0].sourceMargin = { has_margin: true, margin: [0, 0, 300, 300] };
  const own = measureTableCells(table, [paragraph], measure, {
    origin: { x: 0, y: 0 },
    padding: 'source',
  });
  assert.equal(own.state, 'measured', own.error);
  assert(Math.abs(own.grid.height - (19.2 + 12 + 8)) < 1e-8);
});

test('two queued clicks apply one batch and reject the second stale selection', async (t) => {
  const { editor, lease } = await create(t);
  const target = lease.captureSourceTableCellHeight(witness(editor), minima(editor), () => true);
  assert(target);
  const [first, second] = await Promise.all([
    editor.dispatchCommand(HEIGHT, target),
    editor.dispatchCommand(HEIGHT, target),
  ]);
  assert.equal(first.status, 'committed-with-snapshot');
  assert.equal(second.status, 'rejected-unapplied');
  assert.match(second.error, /Stale/);
  assert.equal(editor.getEditorState().nativeHistoryRevision, 1);
  oracle(original, await save(editor), [0, 0, 2, 2], [3000, 3000]);
  await dispatch(editor, UNDO_COMMAND);
  assert.deepEqual(await save(editor), original);
});

test('explicit source zero height is measured without inventing a stored default', async (t) => {
  const source = await createCellHeightFixture(module, { heights: [0, 6000, 3000] });
  const { editor, lease } = await create(t, { source });
  const table = editor.getEditorState().content.tables[0];
  assert.equal(table.cells[0].height, 0);
  const minimums = minima(editor);
  assert(minimums[0].height > 0);
  const target = lease.captureSourceTableCellHeight(witness(editor), minimums, () => true);
  assert(target);
  assert.equal((await editor.dispatchCommand(HEIGHT, target)).status, 'committed-with-snapshot');
  // The empty row was as high as its text.
  oracle(source, await save(editor), [0, 0, 2, 2], [3450, 3450], 6000);
  await dispatch(editor, UNDO_COMMAND);
  assert.deepEqual(await save(editor), source);
});

test('unknown attributes and signed heights are equalized and an overlapping span is refused', async (t) => {
  for (const kind of ['attributes', 'row-span', 'signed']) {
    const source =
      kind === 'signed'
        ? await createCellHeightFixture(module, { heights: [0xffffffff, 4500, 3000] })
        : new Uint8Array(
            Buffer.from(
              execFileSync('python3', ['tests/helpers/hwp5-cell-width-mutator.py'], {
                input: JSON.stringify({
                  before: Buffer.from(original).toString('base64'),
                  field: kind,
                  value: kind === 'attributes' ? 0x80000000 : 2,
                }),
              })
                .toString()
                .trim(),
              'base64',
            ),
          );
    const { editor, lease } = await create(t, { source });
    if (kind === 'row-span') {
      const w = witness(editor);
      assert.equal(
        lease.captureSourceTableCellHeight(
          w,
          w.cells.map((c) => ({ listNode: c.listNode, height: 0 })),
          () => true,
        ),
        null,
      );
      assert.throws(() => minima(editor), /Rectangle|Grid|Geometry|Unavailable/);
    } else {
      const target = lease.captureSourceTableCellHeight(
        witness(editor),
        minima(editor),
        () => true,
      );
      assert(target, kind);
      const result = await editor.dispatchCommand(HEIGHT, target);
      assert.equal(result.status, 'committed-with-snapshot', kind + ' ' + result.error);
      // A negative height sets none, so the content height of 900 counts for that row.
      const height = kind === 'signed' ? 2700 : 3000;
      const total = kind === 'signed' ? 0xffffffff + 4500 : 6000;
      oracle(source, await save(editor), [0, 0, 2, 2], [height, height], total);
      await dispatch(editor, UNDO_COMMAND);
    }
    assert.deepEqual(await save(editor), source);
  }
});
test('actual HWP5 has-margin flag selects source insets and preserves inactive raw fields', async (t) => {
  const change = (before, field, value) =>
    new Uint8Array(
      Buffer.from(
        execFileSync('python3', ['tests/helpers/hwp5-cell-width-mutator.py'], {
          input: JSON.stringify({ before: Buffer.from(before).toString('base64'), field, value }),
        })
          .toString()
          .trim(),
        'base64',
      ),
    );
  for (const [active, margin, minimum] of [
    [false, 1500, 900],
    [true, 900, 2700],
    [true, 1500, 3900],
  ]) {
    let source = change(original, 'top-margin', margin);
    source = change(source, 'bottom-margin', margin);
    if (active) source = change(source, 'attributes', 0x10000);
    const { editor, lease } = await create(t, { source });
    const table = editor.getEditorState().content.tables[0];
    assert.equal(table.cells[0].sourceMargin.has_margin, active);
    assert.deepEqual(table.cells[0].sourceMargin.margin, [0, 0, margin, margin]);
    const m = minima(editor);
    assert.equal(m[0].height, minimum);
    const target = lease.captureSourceTableCellHeight(witness(editor), m, () => true);
    assert(target);
    assert.equal((await editor.dispatchCommand(HEIGHT, target)).status, 'committed-with-snapshot');
    // The rows are stored as 1500 and 4500, and the first is as high as its content.
    const height = (Math.max(1500, minimum) + 4500) / 2;
    oracle(source, await save(editor), [0, 0, 2, 2], [height, height], 6000);
    await dispatch(editor, UNDO_COMMAND);
    assert.deepEqual(await save(editor), source);
  }
});

test('content heights must be complete finite numbers', async (t) => {
  const { editor } = await create(t);
  const table = editor.getEditorState().content.tables[0];
  const minimums = minima(editor);
  const plan = (values) => sourceTableCellHeightPlan(table, { ...rect(table), minimums: values });
  assert.equal(plan(minimums).length, 4);
  for (const height of [NaN, Infinity, -1, undefined, '40'])
    assert.throws(
      () => plan([{ ...minimums[0], height }, ...minimums.slice(1)]),
      /InvalidSourceTableCellHeightMinimums/,
    );
  for (const values of [undefined, minimums.slice(1), [...minimums, minimums[0]]])
    assert.throws(() => plan(values), /InvalidSourceTableCellHeightMinimums/);
});

test('Hancom tables with unknown attribute bits, merged cells or a wide nested table get equal rows', async (t) => {
  for (const [name, index] of [
    ['noori.hwp', 0],
    ['table-bug.hwp', 7],
  ]) {
    const source = new Uint8Array(
      readFileSync(
        new URL(`../../legacy/rust/crates/hwp-core/tests/fixtures/${name}`, import.meta.url),
      ),
    );
    const { editor, lease } = await create(t, { source });
    const table = () => editor.getEditorState().content.tables[index];
    assert.equal(table().sourceGeometry, undefined, name);
    assert(table().cells.some((cell) => cell.columnSpan > 1));
    const { section, tableNode, rows, columns, cells } = table();
    const minimums = measureSourceTableCellHeights(
      editor.getEditorState().content,
      table(),
      rect(table(), 0, rows),
      () => ({ width: 8, height: 12 }),
    );
    const target = lease.captureSourceTableCellHeight(
      {
        section,
        tableNode,
        rows,
        columns,
        cells: cells.map(({ listNode, row, column, paragraphs }) => ({
          listNode,
          row,
          column,
          paragraphs,
        })),
      },
      minimums,
      () => true,
    );
    assert(target, name);
    const result = await editor.dispatchCommand(HEIGHT, target);
    assert.equal(result.status, 'committed-with-snapshot', name + ' ' + result.error);
    await editor.load(await save(editor), { format: 'hwp5', editable: true });
    const heights = table().cells.map((cell) => cell.height);
    assert(Math.max(...heights) - Math.min(...heights) <= 1, name + ' ' + heights);
    assert(minimums.every(({ height }) => height <= Math.max(...heights)));
  }
});
