import assert from 'node:assert/strict';
import test from 'node:test';
import { layoutContent } from '../../web/preview/layout.mjs';
import { paginateBodyRows } from '../../web/preview/page-row-flow.mjs';
import { planPageableCellCuts } from '../../web/preview/pageable-cell-cuts.mjs';
import { prepareTablePageBands } from '../../web/preview/table-page-bands.mjs';
import { sourceTableRowHorizontals } from '../../web/preview/source-table-row-horizontals.mjs';

const near = (actual, expected, message) =>
  assert.ok(Math.abs(actual - expected) < 1e-3, `${message ?? ''} ${actual} ${expected}`);

test('the cells of all rows share the boundaries of the columns', () => {
  const cell = (listNode, row, column, width, columnSpan = 1) => ({
    listNode,
    row,
    column,
    width,
    rowSpan: 1,
    columnSpan,
  });
  const table = {
    rows: 3,
    columns: 3,
    cells: [
      cell(1, 0, 0, 100),
      cell(2, 0, 1, 100),
      cell(3, 0, 2, 100),
      cell(4, 1, 0, 230, 2),
      cell(5, 1, 2, 100),
      cell(6, 2, 0, 300, 3),
    ],
  };
  const shared = sourceTableRowHorizontals(table, { settleSpans: true });
  assert.deepEqual(
    shared.cells.map(({ x, width }) => [x, width]),
    [
      [0, 100],
      [100, 130],
      [230, 100],
      [0, 230],
      [230, 100],
      [0, 330],
    ],
  );
  assert.equal(shared.width, 330);
});

test('text fills 1440 units before it breaks, however narrow its cell is', () => {
  const rows = (width) =>
    layoutContent(
      { format: 'hwpx', paragraphs: [{ section: 0, paragraph: 0, text: '가나', label: '' }] },
      width,
      (text) => ({ width: [...text].length * 9, height: 10 }),
      100,
      { documentBody: true },
    ).rows.map((row) => row.text);
  assert.deepEqual(rows(10), ['가나']);
  assert.deepEqual(rows(17), ['가나']);
});

// One row of cells, whose lines are 10 high and stand 20 apart.
function oneRow(lines, { declared = 0, insets = 3 } = {}) {
  const table = {
    section: 0,
    tableNode: 9,
    hostParagraph: 0,
    rows: 1,
    columns: lines.length,
    cells: lines.map((_, column) => ({
      listNode: column + 1,
      row: 0,
      column,
      rowSpan: 1,
      columnSpan: 1,
      paragraphs: [column + 1],
    })),
  };
  const flows = new Map(
    lines.map((count, column) => [
      column + 1,
      {
        height: count * 20 - 10,
        rows: Array.from({ length: count }, (_, line) => ({
          kind: 'text',
          section: 0,
          paragraph: column + 1,
          text: String(line),
          y: line * 20,
          height: 10,
          textHeight: 10,
          textTop: 0,
        })),
      },
    ]),
  );
  const height = Math.max(declared, ...[...flows.values()].map((flow) => flow.height + 2 * insets));
  return {
    table,
    measured: {
      state: 'measured',
      flows,
      grid: {
        height: height + 4,
        rows: [height],
        cells: table.cells.map((cell) => ({
          listNode: cell.listNode,
          x: cell.column * 50,
          y: 2,
          width: 50,
          height,
        })),
      },
    },
  };
}
const cuts = ({ table, measured }, page) =>
  planPageableCellCuts(table, measured, page, {
    origin: { x: 0, y: 0 },
    padding: 3,
    frameInsets: { top: 2, bottom: 2 },
    repeatedMargins: { top: 2, bottom: 2 },
  });

test('a row that goes on repeats the outer margin of the table and the inner margin of its cells', () => {
  const source = oneRow([6]),
    plan = cuts(source, 65);
  assert.equal(plan.state, 'planned', plan.error);
  assert.equal(plan.fragments.length, 2);
  const [first, second] = plan.fragments;
  // Both margins below the first part fit on the page with it.
  near(first.end, 65 - 2 - 3);
  assert.deepEqual([second.above, first.below], [{ outer: 2, inner: 3 }, 3]);
  // Three lines fit, and the fourth stands at the very top of the next page.
  const y = plan.measured.flows.get(1).rows.map((row) => 2 + 3 + row.y);
  near(y[2], 45);
  near(y[3], first.end);
  near(second.height, 3 * 20 - 10 + 3 + 2, 'what is left of the text, and the margins below it');
});

test('every cell goes on by itself, and a declared height does not outlive the text', () => {
  const plan = cuts(oneRow([6, 4], { declared: 150 }), 65);
  assert.equal(plan.fragments.length, 2);
  const [first, second] = plan.fragments;
  for (const [listNode, line] of [
    [1, 3],
    [2, 3],
  ])
    near(2 + 3 + plan.measured.flows.get(listNode).rows[line].y, first.end);
  near(second.height, 3 * 20 - 10 + 3 + 2);
});

test('rows that go on by themselves begin below the outer margin and end above it', () => {
  const table = {
    section: 0,
    tableNode: 9,
    hostParagraph: 0,
    rows: 3,
    columns: 1,
    cells: [0, 1, 2].map((row) => ({
      listNode: row + 1,
      row,
      column: 0,
      rowSpan: 1,
      columnSpan: 1,
      width: 100,
      height: 100,
      paragraphs: [row + 1],
    })),
    sourceGeometry: {
      geometry: { treat_as_character: false, vertical_offset: 0 },
      vertical_relative: 2,
    },
  };
  const bands = prepareTablePageBands(table, [300, 300, 300], 'row-bands', {
    left: 0,
    right: 0,
    top: 5,
    bottom: 5,
  });
  assert.equal(bands.state, 'prepared', bands.error);
  // A page of 800 pixels.
  const setting = {
    gutter_type: 'left_only',
    width: 37500,
    height: 60000,
    orientation: 'widely',
    duplicate_margins: 0,
    margin: { left: 0, right: 0, top: 0, bottom: 0, header: 0, footer: 0, gutter: 0 },
  };
  const layout = paginateBodyRows(bands.rows, setting, [
    {
      section: 0,
      paragraph: 0,
      top_level: true,
      column_break: false,
      page_break: false,
      single_column: true,
    },
  ]);
  assert.equal(layout.state, 'paginated', layout.error);
  assert.deepEqual(
    layout.rows.map((row) => [row.pageOrdinal, row.cutMarginTop ?? 0, row.height]),
    [
      [0, 0, 305],
      [0, 0, 300],
      [1, 5, 310],
    ],
  );
});
