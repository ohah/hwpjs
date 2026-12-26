// 합친 칸에 모자란 높이를 마지막 행이 받는지 봅니다.
import assert from 'node:assert/strict';
import test from 'node:test';
import { tableGrid } from '../../web/preview/table-grid.mjs';

const cell = (listNode, row, column, rowSpan, columnSpan, height) => ({
  listNode,
  row,
  column,
  rowSpan,
  columnSpan,
  width: 1000,
  height,
});

test('the last row of a merged cell takes what its other rows leave', () => {
  // hwpx_sample2.hwpx: the first four rows of a table that says it is 4200 high there.
  const { rows, height } = tableGrid(
    {
      rows: 4,
      columns: 4,
      cells: [
        cell(0, 0, 0, 4, 1, 4200),
        cell(1, 0, 1, 1, 1, 1077),
        cell(2, 0, 2, 2, 2, 1416),
        cell(3, 1, 1, 2, 1, 1266),
        cell(4, 2, 2, 2, 1, 2784),
        cell(5, 3, 1, 1, 1, 1857),
        cell(6, 2, 3, 2, 1, 2784),
      ],
    },
    { minColumn: 1, minRow: 0 },
  );
  assert.deepEqual(
    rows.map((value) => Math.round(value * 75)),
    [1077, 339, 927, 1857],
  );
  assert.equal(Math.round(height * 75), 4200);
});
