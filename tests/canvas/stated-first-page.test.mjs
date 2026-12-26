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
