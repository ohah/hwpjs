import { settleSplitRow } from '../../web/preview/split-row-settlement.mjs';
import { measureNestedCellPictureParagraph } from '../../web/preview/nested-cell-picture-flow.mjs';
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

test('같은 셀 앞쪽 그림과 기준 줄이 모두 남을 때만 뒤의 표를 줄 사이에서 나눈다', () => {
  for (const kind of ['above', 'crossing', 'caption', 'after', 'unowned', 'unknown', 'overlay']) {
    const { table, measured } = holder();
    const host = measured.flows.get(11);
    table.cells[0].paragraphs.unshift(0);
    host.rows[0].y += 20;
    host.rows.unshift(line(0, 11, kind === 'after' ? 110 : 0));
    host.height += 20;
    measured.grid.height += 20;
    measured.grid.rows[0] += 20;
    measured.grid.cells[0].height += 20;
    host.flowPictures = [
      {
        section: 0,
        paragraph: 0,
        cell: { tableNode: 10, listNode: 11 },
        pictureNode: 1,
        anchorUnit: kind === 'unowned' ? 1 : 0,
        rectangle: { x: 0, y: 1, width: 6, height: 8 },
        captionRectangle: { x: 0, y: 9, width: 6, height: 5 },
        captionRows: [{ y: kind === 'caption' ? 98 : 9, height: 5 }],
        flowRectangle: { x: 0, y: 1, width: 6, height: kind === 'crossing' ? 110 : 13 },
        flow: { textWrap: kind === 'overlay' ? 2 : kind === 'unknown' ? undefined : 1 },
      },
    ];
    const before = structuredClone({ table, measured });
    const plan = planPageableCellCuts(table, measured, 200, {
      origin: { x: 0, y: 0 },
      padding: 'source',
      firstCapacity: 100,
      frameInsets: { top: 2, bottom: 2 },
      repeatedMargins: { top: 2, bottom: 2 },
      protectAtomicRows: true,
    });
    assert.equal(plan.state, 'planned', plan.error);
    const divided = plan.measured?.flows.get(11);
    assert.equal(Boolean(divided?.dividedAt), kind === 'above', kind);
    if (kind === 'above') {
      assert.equal(plan.fragments.length, 2);
      assert.deepEqual(divided.flowPictures, host.flowPictures);
      assert.equal(divided.rows.find((r) => r.paragraph === 0).y, 0);
      const lines = divided.rows.filter((r) => r.listNode === 22);
      assert.equal(lines.length, 6);
      assert.ok(lines.some((r) => r.y < plan.fragments[0].end - 5));
      assert.ok(lines.some((r) => r.y > plan.fragments[0].end - 5));
    }
    assert.deepEqual({ table, measured }, before);
  }
});

test('no line begins with a space as wide as a letter', () => {
  const rules = { latinWord: true, hangulWord: false };
  assert.equal(mayBreakBetween('계', '\u3000', rules), false);
  assert.equal(mayBreakBetween('\u3000', '계', rules), true);
});

// The earlier floating picture is still tracked when measuring a later paragraph.
function afterPicture(spacingFormat, last, inlineHeight) {
  const owner = { tableNode: 10, listNode: 11 };
  const paragraph = {
    section: 0,
    paragraph: 1,
    tableCell: owner,
    text: inlineHeight ? '가\ufffc나' : '가나다',
    paragraphShape: { spacingFormat, modernSpacing: { attributes: 0, value: 160 }, after: 600 },
  };
  const picture = {
    section: 0,
    paragraph: 0,
    cell: owner,
    pictureNode: 5,
    rectangle: { x: 0, y: 1, width: 10, height: 10 },
    flow: { textWrap: 2, textFlow: 0 },
  };
  const flow = measureNestedCellPictureParagraph(
    {
      table: { tableNode: owner.tableNode },
      cell: owner,
      paragraphs: last ? [paragraph] : [paragraph, { ...paragraph, paragraph: 2 }],
      width: 140,
      maxRows: 10,
      measure: (text) => ({ width: text.length * 12, height: 16 }),
      compactTerminalAdvance: last,
    },
    paragraph,
    inlineHeight ? [{ unit: 1, objectNode: 12, width: 10, height: inlineHeight }] : [],
    [],
    30,
    [],
    [picture],
    'reject',
  );
  assert.equal(flow.rows[0].text, paragraph.text);
  assert.deepEqual(flow.flowPictures, []);
  if (inlineHeight) assert.equal(flow.anchors[0].height, inlineHeight);
  return flow;
}

for (const format of ['hwpx', 'hwp5']) {
  test(format + ' nested cell retains inter-paragraph leading after a floating picture', () => {
    for (const h of [0, 8, 40]) {
      const ink = Math.max(h, 16);
      const continuing = afterPicture(format, false, h);
      near(continuing.rows[0].height, ink + 9.6);
      near(continuing.height, ink + 9.6 + 4);
      const terminal = afterPicture(format, true, h);
      near(terminal.rows[0].height, ink);
      near(terminal.height, ink);
    }
  });
}

// A 16 px line at 160% leaves 9.6 px below it. Only the part that fits
// belongs to the page that ends here.
function carry(overrides = {}, options = {}) {
  const owner = { section: 0, tableNode: 10, listNode: 11 };
  const picture = {
    ...owner,
    paragraph: 1,
    cell: owner,
    rectangle: { x: 0, y: 0, width: 10, height: 10 },
  };
  const flow = {
    height: 71.6,
    flowPictures: [picture],
    rows: [
      { ...line(1, 11, 0), text: '\ufffc' },
      { ...line(2, 11, 30), height: 25.6, textHeight: 16 },
      { ...line(3, 11, 55.6), height: 16, textHeight: 16 },
    ],
    ...overrides,
  };
  const measured = {
    flows: new Map([[11, flow]]),
    grid: {
      height: flow.height,
      rows: [flow.height],
      cells: [{ x: 0, y: 0, width: 90, height: flow.height }],
    },
  };
  const result = settleSplitRow(
    { section: 0, tableNode: 10, columns: 1, cells: [cell(0, 11, 1)], ...options },
    measured,
    0,
    0,
    50,
    100,
  );
  assert.equal(flow.rows.at(-1).y, 55.6);
  return result;
}

test('a continuing cell drops the remainder of the previous line spacing after all pictures', () => {
  const adjusted = carry(),
    flow = adjusted.flows.get(11);
  near(flow.rows[2].y, 50);
  near(flow.height, 66);
  near(adjusted.grid.height, 66);
  assert.equal(flow.flowPictures[0].rectangle.y, 0);
  assert.equal(flow.rows[0].y, 0);
  assert.equal(flow.rows[1].y, 30);
});

test('a picture, its caption or its owner at the cut keeps the original placement', () => {
  const rectangle = { x: 0, y: 0, width: 20, height: 15 },
    across = { ...rectangle, y: 40 };
  const p = { section: 0, paragraph: 1, cell: { tableNode: 10, listNode: 11 }, rectangle };
  for (const change of [
    { rectangle: across },
    { flowRectangle: across },
    { captionRectangle: across },
    { captionRows: [across] },
    { paragraph: 2 },
    { paragraph: 3 },
    { paragraph: 4 },
    { cell: { tableNode: 11, listNode: 11 } },
  ])
    assert.equal(carry({ flowPictures: [{ ...p, ...change }] }), null);
  assert.equal(carry({ boxes: [across] }), null);
  assert.equal(carry({ cellPageBreaks: [{ y: 50 }] }), null);
  assert.equal(carry({}, { columns: 2 }), null);
});
