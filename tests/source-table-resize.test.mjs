import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { withHwp5OpaqueTableGeometry } from '../web/preview/hwp5-table-geometry.mjs';
import { createReaderRuntime } from '../web/preview/reader-runtime.mjs';
import {
  sourceTableResizeEdits,
  sourceTableResizePlan,
  tableResizeScope,
} from '../web/preview/source-table-resize.mjs';
import {
  tableBorderAt,
  tableBorderExtent,
  tableBorderRequest,
} from '../web/preview/table-border-hit.mjs';

const margin = { has_margin: false, header: false, margin: [0, 0, 0, 0] };
/** Three rows of three columns. The first two cells of the first row are one. */
function table() {
  const cells = [];
  for (let row = 0; row < 3; row++)
    for (let column = 0; column < 3; column++) {
      if (row === 0 && column === 1) continue;
      const columnSpan = row === 0 && column === 0 ? 2 : 1;
      cells.push({
        listNode: 10 + row * 3 + column,
        row,
        column,
        rowSpan: 1,
        columnSpan,
        width: 3000 * columnSpan,
        height: 1000,
        paragraphs: [1 + row * 3 + column],
        sourceMargin: margin,
      });
    }
  return {
    section: 0,
    tableNode: 5,
    rows: 3,
    columns: 3,
    cells,
    sourceGeometry: { geometry: { width: 9000, height: 3000 }, in_margin: [100, 100, 0, 0] },
  };
}
const block = (top, left, bottom, right, more) => ({
  section: 0,
  tableNode: 5,
  expectedRows: 3,
  expectedColumns: 3,
  top,
  left,
  bottom,
  right,
  ...more,
});
const sizes = (plan) =>
  Object.fromEntries(plan.cells.map((cell) => [cell.listNode, [cell.width, cell.height]]));

test('a column grows with its table, or takes from the column beside it', () => {
  const plan = (request) => sourceTableResizePlan(table(), request);
  const grid = plan(block(1, 0, 2, 1, { axis: 'width', delta: 500, scope: 'grid' }));
  assert.deepEqual(sizes(grid), { 10: [6500, 1000], 13: [3500, 1000], 16: [3500, 1000] });
  assert.deepEqual(grid.size, { width: 9500, height: 3000 });
  const fixed = plan(block(1, 1, 2, 2, { axis: 'width', delta: 500, scope: 'fixed' }));
  assert.deepEqual(sizes(fixed), {
    10: [6500, 1000],
    12: [2500, 1000],
    14: [3500, 1000],
    15: [2500, 1000],
    17: [3500, 1000],
    18: [2500, 1000],
  });
  assert.equal(fixed.size, null);
  // The last column takes from the one before it, and no cell loses the room for its text.
  const last = plan(block(1, 2, 2, 3, { axis: 'width', delta: 99999, scope: 'fixed' }));
  assert.deepEqual(
    [sizes(last)[14], sizes(last)[15]],
    [
      [400, 1000],
      [5600, 1000],
    ],
  );
  assert.equal(plan(block(0, 0, 3, 3, { axis: 'width', delta: 500, scope: 'fixed' })), null);
});

test('a line moves in the rows of the block, with the merged cells beside it', () => {
  const plan = (own, request) =>
    sourceTableResizePlan(own, { axis: 'width', delta: 500, scope: 'cells', ...request });
  assert.deepEqual(plan(table(), block(1, 1, 2, 2)).line, { value: 500, x: 1, y: 2, width: 2 });
  // The last column takes from the one before it.
  const last = plan(table(), block(2, 2, 3, 3, { delta: 99999 }));
  assert.deepEqual([last.line, last.delta], [{ value: -2600, x: 2, y: 3, width: 2 }, 2600]);
  const merged = table();
  merged.cells = merged.cells.filter((cell) => cell.listNode !== 17);
  merged.cells.find((cell) => cell.listNode === 14).rowSpan = 2;
  assert.deepEqual(plan(merged, block(2, 0, 3, 1)).line, { value: 500, x: 1, y: 3, width: 1 });
  // In all rows the columns stay as they are.
  assert.equal(plan(table(), block(0, 0, 3, 2)).line, undefined);
});

test('a row stops at the height that its text needs', () => {
  const minimums = table().cells.map(({ listNode }) => ({ listNode, height: 800 }));
  const plan = (request) => sourceTableResizePlan(table(), { ...request, minimums });
  const low = plan(block(1, 0, 2, 3, { axis: 'height', delta: -500, scope: 'grid' }));
  assert.deepEqual(sizes(low), { 13: [3000, 800], 14: [3000, 800], 15: [3000, 800] });
  assert.deepEqual(low.size, { width: 9000, height: 2800 });
  const shared = plan(block(0, 0, 1, 3, { axis: 'height', delta: 100, scope: 'fixed' }));
  assert.deepEqual(sizes(shared)[10], [6000, 1100]);
  assert.deepEqual(sizes(shared)[13], [3000, 900]);
  assert.throws(
    () =>
      sourceTableResizePlan(
        { ...table(), sourceGeometry: { ...table().sourceGeometry, size_protected: true } },
        block(0, 0, 1, 3, { axis: 'height', delta: 100, scope: 'grid', minimums }),
      ),
    /ProtectedSourceTableSize/,
  );
});

test('the line under the pointer names its column or row', () => {
  const own = table();
  const boxes = own.cells.map((cell) => ({
    section: 0,
    tableNode: 5,
    listNode: cell.listNode,
    x: cell.column * 40,
    y: cell.row * 20,
    width: cell.columnSpan * 40,
    height: 20,
  }));
  const at = (x, y) => tableBorderAt({ boxes }, [own], x, y, 3);
  assert.equal(at(20, 30), null);
  const column = at(81, 30);
  assert.deepEqual([column.axis, column.cell.listNode, column.position], ['width', 14, 80]);
  assert.deepEqual(tableBorderExtent({ boxes }, column), { from: 0, to: 60 });
  assert.equal(tableBorderRequest(column, 75).scope, 'fixed');
  assert.equal(tableBorderRequest(column, 75, true).scope, 'grid');
  assert.equal(tableBorderRequest(at(120, 30), 75).scope, 'grid');
  const row = at(20, 41);
  assert.deepEqual([row.axis, row.cell.row], ['height', 1]);
  assert.deepEqual(
    [tableBorderRequest(row, 75).top, tableBorderRequest(row, 75).scope],
    [1, 'grid'],
  );
  assert.equal(tableResizeScope({ ctrlKey: true, altKey: true }), 'grid');
  assert.equal(tableResizeScope({ altKey: true, shiftKey: true }), 'fixed');
  assert.equal(tableResizeScope({ shiftKey: true }), 'cells');
  assert.equal(tableResizeScope({}), null);
});

const wasmModule = await WebAssembly.compile(
  readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm'),
);
for (const [format, name] of [
  ['hwpx', 'noori.hwpx'],
  ['hwp5', 'noori.hwp'],
])
  test(format + ': one undo takes back the cells and the size of their table', async () => {
    let runtime;
    const ask = async (message) => {
      const reply = await runtime.request(message);
      assert.equal(reply.error, undefined, reply.error);
      return reply;
    };
    const load = async (bytes) => {
      runtime = createReaderRuntime({ wasmModule });
      await ask({ kind: 'load', format, bytes });
      return (await ask({ kind: 'enable' })).content.tables[0];
    };
    const read = (own) => [
      withHwp5OpaqueTableGeometry(own).sourceGeometry.geometry.width,
      ...own.cells.map((cell) => cell.width),
    ];
    const start = await load(
      new Uint8Array(readFileSync('legacy/rust/crates/hwp-core/tests/fixtures/' + name)),
    );
    const plan = sourceTableResizePlan(start, {
      section: 0,
      tableNode: start.tableNode,
      expectedRows: start.rows,
      expectedColumns: start.columns,
      top: 1,
      left: 0,
      bottom: 2,
      right: 1,
      axis: 'width',
      delta: 283,
      scope: 'grid',
    });
    const { content } = await ask({
      kind: 'edit-objects',
      edits: sourceTableResizeEdits(start, plan),
    });
    const wide = read(content.tables[0]);
    assert.deepEqual([wide[0], wide[1]], [read(start)[0] + 283, read(start)[1] + 283]);
    assert.deepEqual(read((await ask({ kind: 'undo' })).content.tables[0]), read(start));
    assert.deepEqual(read((await ask({ kind: 'redo' })).content.tables[0]), wide);
    const { bytes } = await ask({ kind: 'save', allowStaleLayout: true });
    assert.deepEqual(read(await load(bytes)), wide);
  });

for (const [format, name] of [
  ['hwpx', 'noori.hwpx'],
  ['hwp5', 'noori.hwp'],
])
  test(format + ': one cell takes room from the next, and the other rows stay', async () => {
    let runtime = createReaderRuntime({ wasmModule });
    const ask = async (message) => {
      const reply = await runtime.request(message);
      assert.equal(reply.error, undefined, reply.error);
      return reply;
    };
    const bytes = readFileSync('legacy/rust/crates/hwp-core/tests/fixtures/' + name);
    await ask({ kind: 'load', format, bytes: new Uint8Array(bytes) });
    const start = (await ask({ kind: 'enable' })).content.tables[0];
    const read = ({ columns, cells }) => [
      columns,
      ...cells.map((cell) => [cell.row, cell.column, cell.columnSpan, cell.width].join('|')),
    ];
    const move = async (own, delta) => {
      const plan = sourceTableResizePlan(own, {
        section: 0,
        tableNode: own.tableNode,
        expectedRows: own.rows,
        expectedColumns: own.columns,
        top: 1,
        left: 0,
        bottom: 2,
        right: own.cells.find((cell) => cell.row === 1).columnSpan,
        axis: 'width',
        delta,
        scope: 'cells',
      });
      const edits = sourceTableResizeEdits(own, plan);
      return (await ask({ kind: 'edit-objects', edits })).content.tables[0];
    };
    const wide = await move(start, 566);
    assert.equal(wide.columns, start.columns + 1);
    const widths = (own) => own.cells.map((cell) => cell.width);
    const first = start.cells.findIndex((cell) => cell.row === 1);
    const expected = widths(start);
    expected[first] += 566;
    expected[first + 1] -= 566;
    assert.deepEqual(widths(wide), expected);
    // Back at its place the line is one with that of the other rows.
    assert.deepEqual(read(await move(wide, -566)), read(start));
    await ask({ kind: 'undo' });
    assert.deepEqual(read((await ask({ kind: 'undo' })).content.tables[0]), read(start));
    assert.deepEqual(read((await ask({ kind: 'redo' })).content.tables[0]), read(wide));
    const saved = await ask({ kind: 'save', allowStaleLayout: true });
    runtime = createReaderRuntime({ wasmModule });
    await ask({ kind: 'load', format, bytes: saved.bytes });
    assert.deepEqual(read((await ask({ kind: 'enable' })).content.tables[0]), read(wide));
  });
