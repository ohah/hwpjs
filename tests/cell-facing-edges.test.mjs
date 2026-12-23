import test from 'node:test';
import assert from 'node:assert/strict';
import { facingCellBorders } from '../js/cell-facing-edges.mjs';

const cell = (listNode, row, column, rowSpan = 1, columnSpan = 1) => ({
  listNode,
  row,
  column,
  rowSpan,
  columnSpan,
});
const table = (cells, more) => ({ section: 0, tableNode: 9, partial: false, cells, ...more });
const line = { style: 'DASH', width: 50, color: 0x112233 };
const border = (listNode, edges, patch = line) => ({
  section: 0,
  tableNode: 9,
  listNode,
  edges,
  ...patch,
});
const never = () => assert.fail('a whole line needs no observation');
// 1 2 3
// 4 5 6
// 7 8 9
const grid = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((id, n) => cell(id, Math.floor(n / 3), n % 3));

test('each neighbor of a cell gets the line on the edge that faces it', () => {
  assert.deepEqual(facingCellBorders(table(grid), [border(5, 15)], never), [
    border(2, 8),
    border(4, 2),
    border(6, 1),
    border(8, 4),
  ]);
  assert.deepEqual(facingCellBorders(table(grid), [border(5, 2)], never), [border(6, 1)]);
  assert.deepEqual(facingCellBorders(table(grid), [border(1, 5)], never), []);
});

test('a block changes only the cells around it, and its inner lines stay inside', () => {
  const block = [1, 2, 4, 5];
  const all = facingCellBorders(
    table(grid),
    block.map((id) => border(id, 15)),
    never,
  );
  assert.deepEqual(all, [border(3, 1), border(6, 1), border(7, 4), border(8, 4)]);
  const inner = [
    [1, 10],
    [2, 9],
    [4, 6],
    [5, 5],
  ].map(([id, edges]) => border(id, edges));
  assert.deepEqual(facingCellBorders(table(grid), inner, never), []);
});

test('a merged edge follows only when the changed cells cover all of it', () => {
  const merged = table([cell(1, 0, 0), cell(2, 1, 0), cell(3, 0, 1, 2)]);
  assert.deepEqual(facingCellBorders(merged, [border(1, 2)], never), []);
  assert.deepEqual(facingCellBorders(merged, [border(1, 2), border(2, 2)], never), [border(3, 1)]);
  assert.deepEqual(facingCellBorders(merged, [border(3, 1)], never), [border(1, 2), border(2, 2)]);
});

test('a partial change gives the neighbor the line that results', () => {
  const solid = { style: 'SOLID', width: 12, color: 0 };
  const known = () => ({ right: solid, left: solid, top: solid, bottom: solid });
  const change = [border(5, 2, { style: 'DOT' })];
  assert.deepEqual(facingCellBorders(table(grid), change, known), [
    border(6, 1, { ...solid, style: 'DOT' }),
  ]);
  // A line that cannot be written whole passes on only what was chosen.
  for (const observe of [() => null, () => ({ right: { style: 'WAVE' } }), () => ({})])
    assert.deepEqual(facingCellBorders(table(grid), change, observe), [
      border(6, 1, { style: 'DOT' }),
    ]);
  const absent = () => ({ right: { ...solid, style: 'NONE' } });
  assert.deepEqual(facingCellBorders(table(grid), [border(5, 2, { color: 7 })], absent), [
    border(6, 1, { color: 7 }),
  ]);
  const merged = table([cell(1, 0, 0), cell(2, 1, 0), cell(3, 0, 1, 2)]);
  const differ = (id) => ({ right: { ...solid, width: id * 10 } });
  assert.deepEqual(
    facingCellBorders(
      merged,
      [1, 2].map((id) => border(id, 2, { color: 7 })),
      differ,
    ),
    [border(3, 1, { color: 7 })],
  );
});

test('protected neighbors and cells that are apart keep their lines', () => {
  const locked = grid.map((value) =>
    value.listNode === 6 ? { ...value, protected: true } : value,
  );
  assert.deepEqual(facingCellBorders(table(locked), [border(5, 10)], never), [border(8, 4)]);
  for (const apart of [{ pagination: { cell_spacing: 1 } }, { layoutSource: { cell_spacing: 1 } }])
    assert.deepEqual(facingCellBorders(table(grid, apart), [border(5, 15)], never), []);
  const joined = { pagination: { cell_spacing: 0 } };
  assert.equal(facingCellBorders(table(grid, joined), [border(5, 15)], never).length, 4);
});
