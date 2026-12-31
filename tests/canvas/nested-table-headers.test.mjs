import assert from 'node:assert/strict';
import test from 'node:test';
import {
  innerTableHeader,
  nestedHeaderAtCut,
  replayNestedHeaders,
  splitBelowNestedHeader,
} from '../../web/preview/nested-table-headers.mjs';
import { nestedItemPageSlice } from '../../web/preview/nested-item-page-slice.mjs';

function pageSplit() {
  const table = {
    section: 0,
    tableNode: 23,
    rows: 4,
    columns: 1,
    pagination: { repeat_header: true, page_break: 'cell' },
    sourceGeometry: { text_wrap: 1 },
    cells: [0, 1, 2, 3].map((row) => ({
      row,
      rowSpan: 1,
      column: 0,
      columnSpan: 1,
      listNode: 30 + row,
      sourceMargin: { header: row === 0 },
    })),
  };
  const source = { table, measured: { grid: { rows: [18, 18, 18, 18] } } };
  const boxes = table.cells.map(({ row, listNode }) => ({
    tableNode: 23,
    listNode,
    section: 0,
    x: 15,
    y: row * 18 + 12,
    height: 18,
    width: 100,
  }));
  const rows = boxes.map((box) => ({
    ...box,
    kind: 'text',
    text: '내용',
    y: box.y + 3,
    height: 12,
    selectable: true,
    editable: true,
  }));
  const child = { boxes, rows };
  const header = innerTableHeader(source, child);
  const item = { cell: { listNode: 13 }, lines: [...boxes, ...rows], start: 48 };
  const measured = { flows: new Map([[13, { innerTableHeader: header }]]) };
  const ticket = nestedHeaderAtCut(item, measured);
  const paged = (v) => ({
    ...v,
    columnOrdinal: 0,
    pageOrdinal: v.listNode < 32 ? 0 : 1,
    referenceBoxes: { column: { x: 10, y: v.listNode < 32 ? 10 : 130, width: 120, height: 90 } },
    y: v.y + (v.listNode < 32 ? 0 : 100),
  });
  const projected = { rows: rows.map(paged), boxes: boxes.map(paged) };
  const plan = { flows: new Map([[1, { nestedHeaderGaps: [ticket] }]]) };
  return { source, child, item, measured, plan, projected };
}

test('a second-level table reserves one header band and keeps the original cells editable', () => {
  const { plan, projected } = pageSplit();
  const copy = structuredClone(projected);
  const out = replayNestedHeaders(plan, projected, 1, 8);
  assert.equal(out.state, 'placed', out.error);
  assert.equal(out.boxes.length, 1);
  assert.equal(out.rows.length, 1);
  assert.equal(out.boxes[0].y, 130);
  assert.equal(out.boxes[0].y + out.boxes[0].height, projected.boxes[2].y);
  assert.equal(out.boxes[0].repeatedTableHeader, true);
  assert.deepEqual(out.rows[0], {
    ...projected.rows[0],
    y: 133,
    pageOrdinal: 1,
    referenceBoxes: projected.rows[2].referenceBoxes,
    repeatedTableHeader: true,
    editable: false,
    selectable: false,
  });
  assert.deepEqual(projected, copy);
});
test('반복 머리글 아래의 본문 행은 모든 열의 글자를 보존할 수 있는 줄 경계에서 나눈다', () => {
  const { item, child, measured } = pageSplit();
  const box = child.boxes[2],
    first = child.rows[2];
  const second = { ...first, y: 58, height: 6, textHeight: 6, textTop: 0 };
  first.height = 7;
  item.lines.push(second);
  item.insets = { bottom: 1 };
  const title = nestedHeaderAtCut(item, measured);
  const split = splitBelowNestedHeader(item, title, 61);
  assert.equal(split.start, 58);
  assert.equal(split.first, box.listNode);
  assert.deepEqual([...split.cells], [box]);
  const other = { ...second, y: 55, listNode: 33 };
  item.lines.push(other);
  assert.equal(splitBelowNestedHeader(item, title, 61), null);
  item.lines.pop();
  assert.equal(splitBelowNestedHeader(item, title, 53), null);
  box.divides = true;
  assert.equal(splitBelowNestedHeader(item, title, 61), null);
});

test('다음 쪽의 이어진 셀 한 개만 반복 머리글의 기준이 된다', () => {
  const { plan, projected } = pageSplit();
  const ticket = plan.flows.get(1).nestedHeaderGaps[0];
  ticket.fromSplit = true;
  const box = projected.boxes[2];
  assert.equal(replayNestedHeaders(plan, projected, 1, 12).error, 'InvalidRepeatedTableHeader');
  const part = nestedItemPageSlice({ ...box, height: 36, afterHeader: 28 }, 48, 58, 96);
  assert.deepEqual(part, { y: 76, height: 8, continuesBefore: true, continuesAfter: false });
  Object.assign(box, part, { y: part.y + 72 });
  projected.boxes.push({
    ...projected.boxes[1],
    listNode: ticket.first,
    y: 48,
    height: 10,
    continuesAfter: true,
  });
  const result = replayNestedHeaders(plan, projected, 1, 12);
  assert.equal(result.state, 'placed', result.error);
  assert.equal(result.boxes[0].y + result.boxes[0].height, box.y);
  assert.equal(result.rows[0].editable, false);
  projected.boxes.push({ ...box });
  assert.equal(replayNestedHeaders(plan, projected, 1, 12).error, 'InvalidRepeatedTableHeader');
});

test('title selection rejects an unrelated object, divided rows and a cut directly after the title', () => {
  const { source, child, item, measured } = pageSplit();
  for (const start of [12, 30, 44, 47, 49, 93])
    assert.equal(nestedHeaderAtCut({ ...item, start }, measured), null);
  child.boxes[1].height += 1;
  assert.equal(nestedHeaderAtCut(item, measured), null);
  child.rows[0].text = '\ufffc';
  assert.equal(innerTableHeader(source, child), null);
  child.rows[0].text = '제목';
  source.table.pagination.repeat_header = false;
  assert.equal(innerTableHeader(source, child), null);
});
test('do not draw across an occupied band, outside the column or past the projection limits', () => {
  const { plan, projected } = pageSplit();
  assert.equal(replayNestedHeaders(plan, projected, 0, 8).error, 'TablePageProjectionLimit');
  assert.equal(replayNestedHeaders(plan, projected, 1, 7).error, 'TablePageProjectionLimit');
  projected.boxes[2].referenceBoxes.column.y++;
  assert.equal(replayNestedHeaders(plan, projected, 1, 8).error, 'InvalidRepeatedTableHeader');
  projected.boxes[2].referenceBoxes.column.y--;
  projected.boxes[3].y = 135;
  assert.equal(replayNestedHeaders(plan, projected, 1, 8).error, 'InvalidRepeatedTableHeader');
});
