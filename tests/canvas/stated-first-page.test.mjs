import assert from 'node:assert/strict';
import test from 'node:test';
import { planPageableCellCuts } from '../../web/preview/pageable-cell-cuts.mjs';

const UNIT = 96 / 7200;
const near = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 1, `${actual} ${expected}`);

// One cell whose lines are 10 high and 20 apart, in a table with a margin of 2 and cells with 3.
function plan({ lines, height, top = 0, stated, page, first = page, edited = false }) {
  const table = {
    section: 0,
    tableNode: 9,
    rows: 1,
    columns: 1,
    cells: [{ listNode: 1, row: 0, column: 0, rowSpan: 1, columnSpan: 1, paragraphs: [1] }],
    stated: { height: stated, number: () => (edited ? null : 1) },
  };
  const measured = {
    state: 'measured',
    flows: new Map([
      [
        1,
        {
          height: height - 6,
          rows: Array.from({ length: lines }, (_, line) => ({
            kind: 'text',
            section: 0,
            paragraph: 1,
            text: String(line),
            y: top + line * 20,
            height: 20,
            textHeight: 10,
            textTop: 0,
          })),
        },
      ],
    ]),
    grid: {
      height: height + 4,
      rows: [height],
      cells: [{ listNode: 1, x: 0, y: 2, width: 50, height }],
    },
  };
  const cuts = planPageableCellCuts(table, measured, page, {
    firstCapacity: first,
    origin: { x: 0, y: 0 },
    padding: 3,
    frameInsets: { top: 2, bottom: 2 },
    repeatedMargins: { top: 2, bottom: 2 },
  });
  assert.equal(cuts.state, 'planned', cuts.error);
  return cuts;
}

test('the first page of a table ends where the file says', () => {
  // The rules leave three lines on the page, and the file has two there.
  const table = { lines: 6, height: 126, stated: 36, page: 70 };
  near(plan({ ...table, edited: true }).fragments[0].end, 70 - 2 - 3 - 101 * UNIT);
  near(plan(table).fragments[0].end, 2 + 36 - 3);
  // A part that ends far above the foot of the page tells of another place in the document.
  near(plan({ ...table, page: 110 }).fragments[0].end, 110 - 2 - 3 - 101 * UNIT);
  // A part that the page has no room for tells nothing either.
  near(plan({ ...table, stated: 80 }).fragments[0].end, 70 - 2 - 3 - 101 * UNIT);
});

test('a high cell goes on without text, and its text stays on the first page', () => {
  const cuts = plan({ lines: 1, height: 100, top: 42, stated: 40, page: 120, first: 46 }),
    [first, second] = cuts.fragments;
  near(first.end, 2 + 40);
  // Only the rest of the cell and the margins of the table follow.
  assert.deepEqual([second.above, first.below], [{ outer: 2, inner: 0 }, 0]);
  near(second.height, 60 + 2);
  const [row] = cuts.measured.flows.get(1).rows;
  assert.ok(2 + 3 + row.y + 10 <= first.end - 3 + 1e-6);
});

test('반복 제목 아래 저장된 경계가 마지막 글줄을 가르면 온전히 들어가는 행을 유지한다', () => {
  const cells = [0, 1].map((row) => ({
    row,
    column: 0,
    rowSpan: 1,
    columnSpan: 1,
    listNode: row + 1,
    paragraphs: [row + 1],
  }));
  const measured = {
    state: 'measured',
    grid: {
      height: 84,
      rows: [40, 40],
      cells: cells.map(({ listNode, row }) => ({
        listNode,
        x: 0,
        y: 2 + row * 40,
        width: 60,
        height: 40,
      })),
    },
    flows: new Map(
      cells.map(({ listNode }) => [
        listNode,
        {
          height: 34,
          rows: [0, 20].map((y) => ({
            kind: 'text',
            section: 0,
            paragraph: listNode,
            text: '두 줄',
            y,
            height: 14,
            textHeight: 10,
            textTop: 0,
          })),
        },
      ]),
    ),
  };
  function first({ part = 28, headerHeight = 10, noAdjust = false, room = 48 } = {}) {
    const table = {
      section: 0,
      tableNode: 9,
      rows: 2,
      columns: 1,
      cells,
      pagination: { page_break: 'cell', no_adjust: noAdjust },
      stated: { height: part + headerHeight, number: () => 1 },
    };
    const cuts = planPageableCellCuts(table, measured, 60, {
      firstCapacity: room,
      headerHeight,
      origin: { x: 0, y: 0 },
      padding: 3,
      frameInsets: { top: 2, bottom: 2 },
      repeatedMargins: { top: 2, bottom: 2 },
    });
    assert.equal(cuts.state, 'planned', cuts.error);
    const end = cuts.fragments[0].end;
    const lastStart = 2 + 3 + (cuts.measured ?? measured).flows.get(1).rows[1].y;
    return { end, lastStart };
  }
  // The last line occupies [25,35]. The row ends at 42.
  assert.deepEqual(first(), { end: 42, lastStart: 25 });
  for (const options of [{ part: 20 }, { headerHeight: 0 }, { noAdjust: true }, { room: 37 }]) {
    const { end, lastStart } = first(options);
    near(end, 2 + (options.part ?? 28) - 3);
    assert.ok(lastStart >= end, JSON.stringify(options));
  }
  cells[0].paragraphs.push(3);
  measured.flows.get(1).rows[1].paragraph = 3;
  near(first().end, 2 + 28 - 3);
});

test('rounding the first table edge does not lift centered text out of the following row', () => {
  // The XML measurement and the stated height differ by one floating point step.
  const top = 1.88,
    height = 44.133333333333326;
  const table = {
    section: 0,
    tableNode: 9,
    rows: 2,
    columns: 1,
    pagination: { page_break: 'cell', no_adjust: false },
    cells: [0, 1].map((row) => ({
      listNode: row + 1,
      row,
      column: 0,
      rowSpan: 1,
      columnSpan: 1,
      paragraphs: [row + 1],
    })),
    stated: { height: 3310 / 75, number: () => 1 },
  };
  assert.ok(height < table.stated.height);
  const measured = {
    state: 'measured',
    flows: new Map(
      [1, 2].map((listNode) => [
        listNode,
        {
          height: 27.733333333333327,
          rows: [
            {
              kind: 'text',
              section: 0,
              paragraph: listNode,
              text: '2025',
              y: 10.4,
              height: 17.333333333333332,
              textHeight: 17.333333333333332,
              textTop: 0,
            },
          ],
        },
      ]),
    ),
    grid: {
      height: 2 * (height + top),
      rows: [height, height],
      cells: [0, 1].map((row) => ({
        listNode: row + 1,
        x: 0,
        y: top + row * height,
        width: 60,
        height,
      })),
    },
  };
  const result = planPageableCellCuts(table, measured, 100, {
    firstCapacity: 48,
    origin: { x: 0, y: 0 },
    padding: 3,
    frameInsets: { top, bottom: top },
    repeatedMargins: { top, bottom: top },
  });
  assert.equal(result.state, 'planned');
  assert.equal(result.fragments.length, 2);
  assert.equal((result.measured ?? measured).flows.get(2).rows[0].y, 10.4);
});
