import test from 'node:test';
import assert from 'node:assert/strict';
import {
  sourceTableBlockRectangle,
  sourceTableCellBand,
} from '../../web/preview/source-table-cell-band.mjs';
import { sourceTableCellWidthPlan } from '../../web/preview/source-table-cell-width.mjs';
import { sourceTableCellHeightPlan } from '../../web/preview/source-table-cell-height.mjs';

const fixture = (count) => ({
  section: 0,
  tableNode: 1,
  rows: count / 2,
  columns: 2,
  sourceGeometry: { in_margin: [0, 0, 0, 0] },
  cells: Array.from({ length: count }, (_, i) => ({
    listNode: i,
    row: i >> 1,
    column: i % 2,
    rowSpan: 1,
    columnSpan: 1,
    width: i % 2 ? 14000 : 6000,
    height: (i >> 1) % 2 ? 4500 : 1500,
    sourceMargin: { has_margin: false },
  })).reverse(),
});
const whole = (table) => ({
  section: table.section,
  tableNode: table.tableNode,
  expectedRows: table.rows,
  expectedColumns: table.columns,
  top: 0,
  left: 0,
  bottom: table.rows,
  right: table.columns,
});
/** Cells as [row, column, rowSpan, columnSpan, width, height]. */
const spanned = (rows, columns, cells) => ({
  section: 0,
  tableNode: 1,
  rows,
  columns,
  sourceGeometry: { in_margin: [0, 0, 0, 0] },
  cells: cells.map(([row, column, rowSpan, columnSpan, width, height], listNode) => ({
    listNode,
    row,
    column,
    rowSpan,
    columnSpan,
    width,
    height,
    sourceMargin: { has_margin: false },
  })),
});
const widths = (table, rectangle = {}) => {
  const edits = new Map(
    sourceTableCellWidthPlan(table, { ...whole(table), ...rectangle }).map((edit) => [
      edit.listNode,
      edit.width,
    ]),
  );
  return table.cells.map((cell) => edits.get(cell.listNode) ?? cell.width);
};
const heights = (table, needed = {}, rectangle = {}) => {
  const request = { ...whole(table), ...rectangle };
  const minimums = table.cells
    .filter((cell) => cell.row < request.bottom && cell.row + cell.rowSpan > request.top)
    .map(({ listNode }) => ({ listNode, height: needed[listNode] ?? 0 }));
  const edits = new Map(
    sourceTableCellHeightPlan(table, { ...request, minimums }).map((edit) => [
      edit.listNode,
      edit.height,
    ]),
  );
  return table.cells.map((cell) => edits.get(cell.listNode) ?? cell.height);
};
test('unordered source cells yield the same row-major grid and reject duplicate addresses', () => {
  const table = fixture(4);
  const band = (value) => sourceTableCellBand(value, whole(table), 'InvalidGrid');
  assert.deepEqual(
    band(table).map((c) => c.listNode),
    [0, 1, 2, 3],
  );
  for (const cells of [
    [table.cells[0], table.cells[0], ...table.cells.slice(2)],
    table.cells.slice(1),
    ...[{ row: -1 }, { column: 2 }, { rowSpan: 2 }, { columnSpan: 0 }].map((edit) => [
      { ...table.cells[0], ...edit },
      ...table.cells.slice(1),
    ]),
  ])
    assert.throws(() => band({ ...table, cells }), /InvalidGrid/);
  for (const name of ['locked', 'size_protected'])
    assert.throws(
      () => band({ ...table, sourceGeometry: { ...table.sourceGeometry, [name]: true } }),
      /ProtectedSourceTableSize/,
    );
});
test('equal widths give a merged cell its share of the columns', () => {
  const table = spanned(3, 3, [
    [0, 0, 1, 1, 3000, 1000],
    [0, 1, 1, 2, 15001, 1000],
    [1, 0, 2, 1, 3000, 2000],
    [1, 1, 1, 1, 5000, 1000],
    [1, 2, 1, 1, 10001, 1000],
    [2, 1, 1, 1, 5000, 1000],
    [2, 2, 1, 1, 10001, 1000],
  ]);
  assert.deepEqual(widths(table), [6001, 12000, 6001, 6000, 6000, 6000, 6000]);
  assert.deepEqual(widths(table, { left: 1 }), [3000, 15001, 3000, 7501, 7500, 7501, 7500]);
  // The merged cell of the first row starts inside the selection and ends outside it.
  assert.throws(() => widths(table, { right: 2 }), /InvalidSourceTableCellWidthRectangle/);
  const witness = {
    section: 0,
    tableNode: 1,
    rows: 3,
    columns: 3,
    cells: [{ listNode: 1 }, { listNode: 3 }, { listNode: 4 }],
  };
  assert.deepEqual(sourceTableBlockRectangle(table, witness), {
    ...whole(table),
    left: 1,
    bottom: 2,
  });
});
test('equal widths keep the total of every row', () => {
  const rows = [
    [0, 0, 1, 1, 4000, 1000],
    [0, 1, 1, 1, 8000, 1000],
    [1, 0, 1, 1, 3000, 1000],
    [1, 1, 1, 1, 8001, 1000],
  ];
  assert.deepEqual(widths(spanned(2, 2, rows)), [6000, 6000, 5501, 5500]);
  // A cell over both rows cannot follow two different totals.
  const joined = spanned(2, 3, [
    ...rows.map(([row, column, ...rest]) => [row, column + 1, ...rest]),
    [0, 0, 2, 1, 2000, 2000],
  ]);
  assert.throws(() => widths(joined), /NonRectangular/);
  assert.deepEqual(widths(joined, { left: 1 }), [6000, 6000, 5501, 5500, 2000]);
});
test('equal heights keep the total and follow merged cells', () => {
  const table = spanned(4, 2, [
    [0, 0, 1, 1, 5000, 1000],
    [0, 1, 2, 1, 5000, 4000],
    [1, 0, 1, 1, 5000, 3000],
    [2, 0, 2, 1, 5000, 5000],
    [2, 1, 1, 1, 5000, 4000],
    [3, 1, 1, 1, 5000, 1000],
  ]);
  assert.deepEqual(heights(table), [2250, 4500, 2250, 4500, 2250, 2250]);
  // Both merged cells reach out of the two middle rows, which change from 3000 and 4000.
  assert.deepEqual(heights(table, {}, { top: 1, bottom: 3 }), [1000, 4500, 3500, 4500, 3500, 1000]);
  // The selected column does not matter: a row has one height.
  assert.deepEqual(
    heights(table, {}, { left: 1, bottom: 2 }),
    [2000, 4000, 2000, 5000, 4000, 1000],
  );
});
test('equal heights grow every row to the largest content', () => {
  const table = spanned(2, 2, [
    [0, 0, 1, 1, 5000, 1000],
    [0, 1, 1, 1, 5000, 1200],
    [1, 0, 1, 1, 5000, 1001],
    [1, 1, 1, 1, 5000, 0xffffffff],
  ]);
  // The tallest cell of a row is its height, and a negative HWP5 height sets none.
  assert.deepEqual(heights(table), [1101, 1101, 1100, 1100]);
  assert.deepEqual(heights(table, { 2: 1500 }), [1500, 1500, 1500, 1500]);
  assert.deepEqual(heights(table, { 2: 1300 }), [1300, 1300, 1300, 1300]);
  const merged = spanned(3, 2, [
    [0, 0, 3, 1, 5000, 3000],
    [0, 1, 2, 1, 5000, 1400],
    [2, 1, 1, 1, 5000, 1000],
  ]);
  // Two rows only merged cells cover share the rest of the smaller one.
  assert.deepEqual(heights(merged), [2400, 1600, 800]);
  assert.deepEqual(heights(merged, { 0: 3001 }), [3003, 2002, 1001]);
});
test('width and height plans use linear source access and perform no row scans or sorting', () => {
  for (const count of [1024, 2048, 4096]) {
    const table = fixture(count),
      source = table.cells;
    const rectangle = {
      section: 0,
      tableNode: 1,
      expectedRows: table.rows,
      expectedColumns: 2,
      top: 0,
      left: 0,
      bottom: table.rows,
      right: 2,
    };
    let reads = 0;
    table.cells = new Proxy(source, {
      get(target, key, receiver) {
        if (key === 'filter' || key === 'sort') throw Error('RepeatedSourceScan');
        if (typeof key === 'string' && /^\d+$/.test(key)) reads++;
        return Reflect.get(target, key, receiver);
      },
    });
    const sort = Array.prototype.sort;
    Array.prototype.sort = function () {
      throw Error('GridPlanSort');
    };
    try {
      const width = sourceTableCellWidthPlan(table, rectangle);
      assert.equal(width.length, count);
      assert(width.every((c) => c.width === 10000));
      assert(reads <= 3 * count);
      reads = 0;
      const height = sourceTableCellHeightPlan(table, {
        ...rectangle,
        minimums: source.map((c) => ({ listNode: c.listNode, height: 0 })),
      });
      assert.equal(height.length, count);
      assert(height.every((c) => c.height === 3000));
      assert(reads <= 4 * count, `${reads} source reads for ${count} cells`);
    } finally {
      Array.prototype.sort = sort;
    }
  }
});
