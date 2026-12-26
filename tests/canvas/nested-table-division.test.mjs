import assert from 'node:assert/strict';
import test from 'node:test';
import { planPageableCellCuts } from '../../web/preview/pageable-cell-cuts.mjs';
import { mayBreakBetween } from '../../web/preview/line-break-rules.mjs';

const UNIT = 75;
const near = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 1e-3, `${actual} ${expected}`);
const line = (paragraph, listNode, y) => ({
  kind: 'text',
  section: 0,
  paragraph,
  listNode,
  text: '글',
  startUnit: 0,
  endUnit: 1,
  boundaries: [
    { unit: 0, x: 0 },
    { unit: 1, x: 10 },
  ],
  x: 0,
  y,
  width: 90,
  height: 10,
  textHeight: 10,
  textTop: 0,
});
const cell = (row, listNode, paragraph) => ({
  row,
  column: 0,
  rowSpan: 1,
  columnSpan: 1,
  listNode,
  paragraphs: [paragraph],
  sourceMargin: { has_margin: true, margin: [0, 0, 3 * UNIT, 3 * UNIT] },
});

/** A table of one cell that holds a table with a row of one line and one of six, 20 apart. */
function holder() {
  const inner = {
    section: 0,
    tableNode: 20,
    parentTableNode: 10,
    parentListNode: 11,
    hostParagraph: 1,
    anchorUnit: 0,
    rows: 2,
    columns: 1,
    cells: [cell(0, 21, 2), cell(1, 22, 3)],
    pagination: { page_break: 'cell' },
    sourceGeometry: {
      geometry: {
        width: 90 * UNIT,
        height: 132 * UNIT,
        width_relative: 4,
        height_relative: 2,
        treat_as_character: false,
        horizontal_offset: 0,
        vertical_offset: 0,
      },
      vertical_relative: 2,
      horizontal_relative: 3,
      vertical_alignment: 0,
      horizontal_alignment: 0,
      text_wrap: 1,
      text_flow: 0,
      flow_with_text: true,
      allow_overlap: false,
      out_margin: [0, 0, 2 * UNIT, 2 * UNIT],
      in_margin: [0, 0, 0, 0],
    },
  };
  const flow = (rows) => ({ height: rows.at(-1).y + 10, width: 90, rows, limited: false });
  const measuredInner = {
    state: 'measured',
    flows: new Map([
      [21, flow([line(2, 21, 0)])],
      [22, flow([0, 20, 40, 60, 80, 100].map((y) => line(3, 22, y)))],
    ]),
    grid: {
      width: 90,
      height: 132,
      rows: [16, 116],
      cells: [
        { listNode: 21, x: 0, y: 0, width: 90, height: 16 },
        { listNode: 22, x: 0, y: 16, width: 90, height: 116 },
      ],
    },
  };
  const paragraph = {
      section: 0,
      paragraph: 1,
      text: '\ufffc',
      tableCell: { tableNode: 10, listNode: 11 },
    },
    table = {
      section: 0,
      tableNode: 10,
      hostParagraph: 0,
      rows: 1,
      columns: 1,
      cells: [cell(0, 11, 1)],
    };
  const host = {
    height: 136,
    width: 90,
    limited: false,
    rows: [{ ...line(1, 11, 0), text: '\ufffc' }],
    floatingTables: [{ table: inner, measured: measuredInner, paragraph }],
  };
  const measured = {
    state: 'measured',
    flows: new Map([[11, host]]),
    grid: {
      width: 90,
      height: 146,
      rows: [142],
      cells: [{ listNode: 11, x: 0, y: 2, width: 90, height: 142 }],
    },
  };
  return { table, measured };
}

test('a page that ends in a table inside a cell divides that table between its lines', () => {
  const { table, measured } = holder(),
    plan = planPageableCellCuts(table, measured, 200, {
      origin: { x: 0, y: 0 },
      padding: 'source',
      firstCapacity: 100,
      frameInsets: { top: 2, bottom: 2 },
      repeatedMargins: { top: 2, bottom: 2 },
      protectAtomicRows: true,
    });
  assert.equal(plan.state, 'planned', plan.error);
  assert.equal(plan.fragments.length, 2);
  const [first, second] = plan.fragments,
    rows = plan.measured.flows.get(11).rows.filter((row) => row.listNode === 22),
    // The text of the outer cell begins below its margin of 3 and that of the table of 2.
    y = rows.map((row) => 5 + row.y);
  // 2 outer, 3 cell, 2 inner margin, a row of 16 and 3 more: the lines begin at 26 and stand 20 apart.
  near(y[0], 26);
  near(y[2], 66);
  // The fourth begins below the margins of the inner table and its cell on the next page.
  near(y[3], first.end + 2 + 3);
  // Three lines, the inner margins of both tables below them, and the outer one.
  near(second.height, 2 + 3 + 50 + 3 + 2 + 3 + 2);
});

test('no line begins with a space as wide as a letter', () => {
  const rules = { latinWord: true, hangulWord: false };
  assert.equal(mayBreakBetween('계', '\u3000', rules), false);
  assert.equal(mayBreakBetween('\u3000', '계', rules), true);
});
