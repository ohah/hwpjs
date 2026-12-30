import assert from 'node:assert/strict';
import test from 'node:test';
import {
  innerTableHeader,
  nestedHeaderAtCut,
  replayNestedHeaders,
} from '../../web/preview/nested-table-headers.mjs';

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
