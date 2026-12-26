import assert from 'node:assert/strict';
import test from 'node:test';
import { addTableZones, tableZoneBoxes } from '../web/preview/table-zones.mjs';
import { tableBorderPlanForBox } from '../web/preview/table-border-plan.mjs';

const line = (edge, width) => ({ edge, width, color: '#000000' });
const cell = (row, column) => ({ listNode: row * 10 + column + 1, row, column });
const content = {
  tables: [
    {
      section: 0,
      tableNode: 5,
      cells: [0, 1, 2].flatMap((row) => [cell(row, 0), cell(row, 1)]),
    },
  ],
};
const index = (zone) => {
  const cells = new Map(
    content.tables[0].cells.map(({ listNode }) => [
      `0:5:${listNode}`,
      { state: 'strokes', strokes: [0, 1, 2, 3].map((edge) => line(edge, 1)) },
    ]),
  );
  return addTableZones({ available: true, cells }, content, () => [
    { startRow: 0, startColumn: 0, endRow: 1, endColumn: 1, node: 90, ...zone },
  ]);
};
const widthOf = (made, list, edge) =>
  made.cells.get(`0:5:${list}`).strokes.find((stroke) => stroke.edge === edge).width;
const box = ({ row, column, listNode }, pageOrdinal = 0) => ({
  section: 0,
  tableNode: 5,
  listNode,
  pageOrdinal,
  x: column * 50,
  y: row * 20,
  width: 50,
  height: 20,
});

test('영역의 테두리는 둘레의 두 쪽 셀에만, 단색은 배경이 없는 셀에 놓인다', () => {
  const fill = { state: 'solid', color: '#ff0000' };
  const made = index({ plan: { state: 'strokes', strokes: [line(3, 4)], fill } });
  assert.equal(widthOf(made, 11, 3), 4);
  assert.equal(widthOf(made, 21, 2), 4);
  assert.equal(widthOf(made, 1, 3), 1);
  assert.equal(widthOf(made, 21, 3), 1);
  assert.deepEqual(made.cells.get('0:5:1').fill, fill);
  assert.equal(made.cells.get('0:5:21').fill, undefined);
  assert.equal(
    tableZoneBoxes(
      content.tables[0].cells.map((one) => box(one)),
      made,
    ),
    null,
  );
});

test('영역의 그림과 대각선은 쪽마다 그 쪽에 있는 셀을 한 칸으로 보고 그린다', () => {
  const picture = { state: 'image', resourceId: 'a', mode: 'TOTAL' },
    diagonals = [{ direction: 'rising' }];
  const made = index({ plan: { state: 'none', fill: picture, diagonals } });
  const boxes = content.tables[0].cells.map((one) => box(one, one.row));
  const { before, after, fills } = tableZoneBoxes(boxes, made);
  assert.deepEqual(
    fills.map(({ x, y, width, height, listNode }) => [x, y, width, height, listNode]),
    [
      [0, 0, 100, 20, 90],
      [0, 20, 100, 20, 90],
    ],
  );
  assert.deepEqual([...before.keys()], [boxes[0], boxes[2]]);
  assert.deepEqual([...after.keys()], [boxes[1], boxes[3]]);
  assert.deepEqual(tableBorderPlanForBox(made, fills[0]).fill, picture);
  assert.deepEqual(after.get(boxes[1])[0].zonePlan.diagonals, diagonals);
});
