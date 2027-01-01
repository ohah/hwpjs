import assert from 'node:assert/strict';
import test from 'node:test';
import { layoutMeasuredMultipleTables } from '../../web/preview/multiple-table-page-layout.mjs';
import { projectCellPageCuts } from '../../web/preview/table-cell-page-projection.mjs';
import { measureTableCells } from '../../web/preview/table-cell-measurement.mjs';

const paper = {
  gutter_type: 'left_only',
  width: 37500,
  wide_tables: true,
  height: 7500,
  orientation: 'widely',
  duplicate_margins: 0,
  margin: { left: 0, right: 0, top: 0, bottom: 0, header: 0, footer: 0, gutter: 0 },
};
const declaration = {
  count: 2,
  gap: 1500,
  ambiguous: false,
  kind: 'newspaper',
  same_size: true,
  direction: 'left',
};
const flow = (paragraph) => ({
  section: 0,
  paragraph,
  top_level: true,
  single_column: false,
  column_declaration: declaration,
  column_break: false,
  page_break: false,
});
const options = { origin: { x: 0, y: 0 }, padding: 0 };
function sample({ repeat = true, lines = 15 } = {}) {
  const cells = [0, 1].map((row) => ({
    listNode: row + 2,
    row,
    column: 0,
    rowSpan: 1,
    columnSpan: 1,
    paragraphs: [row + 2],
    sourceMargin: { header: row === 0 },
  }));
  const table = {
    section: 0,
    tableNode: 1,
    hostParagraph: 1,
    rows: 2,
    columns: 1,
    cells,
    pagination: { page_break: 'cell', repeat_header: repeat },
    sourceGeometry: {
      geometry: { treat_as_character: false, vertical_offset: 0 },
      vertical_relative: 2,
      horizontal_relative: 2,
      flow_with_text: true,
    },
  };
  const rowHeights = [10, lines * 20];
  const flows = new Map(
    cells.map(({ listNode }, i) => [
      listNode,
      {
        height: rowHeights[i],
        rows: Array.from({ length: i ? lines : 1 }, (_, j) => ({
          kind: 'text',
          text: i ? String.fromCharCode(65 + j) : '제목',
          section: 0,
          paragraph: listNode,
          tableNode: 1,
          listNode,
          startUnit: j,
          endUnit: j + 1,
          y: i ? j * 20 : 0,
          height: i ? 20 : 10,
          textHeight: 10,
          textTop: 0,
        })),
      },
    ]),
  );
  const measured = {
    state: 'measured',
    grid: {
      width: 200,
      height: rowHeights[0] + rowHeights[1],
      rows: rowHeights,
      cells: cells.map(({ listNode }, i) => ({
        listNode,
        x: 0,
        y: i ? 10 : 0,
        width: 200,
        height: rowHeights[i],
      })),
    },
    flows,
  };
  return { table, measured, rowHeights, splitMode: 'row-bands', ...options };
}
function place(entry, before = 0, overrides = {}) {
  const sequence = before ? [{ kind: 'gap', section: 0, paragraph: 0, height: before }] : [];
  const result = layoutMeasuredMultipleTables(
    [entry],
    [...sequence, { tableIndex: 0 }],
    paper,
    [flow(0), flow(1)],
    { columnZones: true, ...overrides },
  );
  return result;
}

test('multiline headings retain vertical alignment across columns without shifting split text', () => {
  for (const alignment of [0, 1, 2]) {
    const entry = sample();
    const { table, measured } = entry;
    const [title, body] = table.cells;
    Object.assign(title, { width: 15000, height: 3000, sourceVerticalAlignment: alignment });
    Object.assign(body, { width: 15000, height: 22500, sourceVerticalAlignment: 1 });
    const header = measured.flows.get(title.listNode);
    header.height = 20;
    header.rows = ['산업', '분류'].map((text, index) => ({
      ...header.rows[0],
      text,
      y: index * 10,
      startUnit: index * 2,
      endUnit: index * 2 + 2,
    }));
    const paragraphs = table.cells.map(({ listNode }) => ({
      section: 0,
      paragraph: listNode,
      tableCell: { tableNode: table.tableNode, listNode },
      text: measured.flows
        .get(listNode)
        .rows.map((r) => r.text)
        .join(''),
    }));
    entry.measured = measureTableCells(table, paragraphs, () => 4, {
      ...options,
      deferMultilineAlignment: true,
      measureCellFlow: ({ cell }) => measured.flows.get(cell.listNode),
    });
    assert.equal(entry.measured.state, 'measured', entry.measured.error);
    entry.rowHeights = entry.measured.grid.rows;
    const out = place(entry);
    assert.equal(out.state, 'placed', out.error);
    const expected = [
      ['산업', alignment * 10],
      ['분류', alignment * 10 + 10],
    ];
    const heading = (rows, box) =>
      rows.filter((r) => r.listNode === title.listNode).map((r) => [r.text, r.y - box.y]);
    const first = out.boxes.find((box) => box.listNode === title.listNode);
    assert.deepEqual(heading(out.rows, first), expected);
    assert.ok(out.repeatedTableHeaderBoxes.length > 0);
    for (const box of out.repeatedTableHeaderBoxes) {
      const copy = out.repeatedTableHeaderRows.filter(
        (r) => r.pageOrdinal === box.pageOrdinal && r.columnOrdinal === box.columnOrdinal,
      );
      assert.deepEqual(heading(copy, box), expected);
      assert.ok(copy.every((r) => r.editable === false && r.selectable === false));
    }
    const lines = out.rows.filter((r) => r.listNode === body.listNode);
    assert.equal(lines.map((r) => r.text).join(''), 'ABCDEFGHIJKLMNO');
    assert.equal(lines[0].y, first.y + first.height);
    assert.deepEqual(
      header.rows.map((r) => r.y),
      [0, 10],
    );
  }
});

test('split column cells keep the first available space, every letter and one editable title', () => {
  const entry = sample(),
    old = structuredClone(entry);
  const out = place(entry, 30);
  assert.equal(out.state, 'placed', out.error);
  assert.equal(out.rows.filter((r) => r.text === '제목').length, 1);
  assert.equal(
    out.rows
      .filter((r) => r.listNode === 3)
      .map((r) => r.text)
      .join(''),
    'ABCDEFGHIJKLMNO',
  );
  const parts = out.boxes.filter((b) => b.listNode === 3);
  assert.deepEqual(
    parts.map((b) => [b.pageOrdinal, b.columnOrdinal, b.height]),
    [
      [0, 0, 60],
      [0, 1, 80],
      [1, 0, 80],
      [1, 1, 80],
    ],
  );
  assert.deepEqual(
    out.repeatedTableHeaderRows.map((r) => [r.text, r.pageOrdinal, r.columnOrdinal]),
    [
      ['제목', 0, 1],
      ['제목', 1, 0],
      ['제목', 1, 1],
    ],
  );
  for (const r of [
    ...out.rows,
    ...out.boxes,
    ...out.repeatedTableHeaderRows,
    ...out.repeatedTableHeaderBoxes,
  ]) {
    const col = out.pages[r.pageOrdinal].columns[r.columnOrdinal];
    assert.ok(r.y >= col.y && r.y + r.height <= col.y + col.height);
  }
  assert.deepEqual(entry, old);
});
test('a column cell with no repeated title can continue and a short table stays whole', () => {
  const out = place(sample({ repeat: false, lines: 9 }));
  assert.equal(out.state, 'placed', out.error);
  assert.equal(out.repeatedTableHeaderRows, undefined);
  assert.deepEqual(
    out.boxes.filter((b) => b.listNode === 3).map((b) => [b.columnOrdinal, b.height]),
    [
      [0, 80],
      [1, 100],
    ],
  );
  const fit = place(sample({ lines: 4 }));
  assert.equal(fit.state, 'placed', fit.error);
  assert.equal(fit.boxes.length, 2);
  assert.equal(fit.repeatedTableHeaderRows, undefined);
});
test('column cuts respect output bounds and do not override the source division mode', () => {
  const entry = sample();
  assert.equal(place(entry, 0, { maxRows: 17 }).state, 'unavailable');
  entry.table.pagination.page_break = 'table';
  const out = place(entry);
  assert.equal(out.state, 'placed', out.error);
  assert.equal(out.boxes.length, 2);
  assert.equal(out.repeatedTableHeaderRows, undefined);
});
test('successive cuts on one page require distinct, increasing columns and explicit column mode', () => {
  const { table, measured } = sample({ lines: 4 });
  const fragments = [
    { start: 0, end: 50, height: 50 },
    { start: 50, end: 90, height: 40 },
  ];
  const cut = (cols, columnFragments) =>
    projectCellPageCuts(
      table,
      measured,
      { state: 'planned', fragments },
      cols.map((columnOrdinal) => ({
        x: columnOrdinal * 240,
        y: 0,
        pageOrdinal: 0,
        columnOrdinal,
      })),
      { ...options, columnFragments },
    );
  assert.equal(cut([0, 1]).error, 'InvalidCellPageProjection');
  assert.equal(cut([1, 1], true).error, 'InvalidCellPageProjection');
  assert.equal(cut([1, 0], true).error, 'InvalidCellPageProjection');
  assert.equal(cut([0, 1], true).state, 'placed');
});
