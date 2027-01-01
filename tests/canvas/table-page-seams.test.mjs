import assert from 'node:assert/strict';
import test from 'node:test';
import { alignCellFragmentFlow } from '../../web/preview/cell-fragment-alignment.mjs';
import { layoutTableBodyContent } from '../../web/preview/table-body-content-layout.mjs';
import { layoutFloatingTableBody } from '../../web/preview/floating-table-body-layout.mjs';
import { layoutContent } from '../../web/preview/layout.mjs';
import { withoutSpaceBelowTables } from '../../web/preview/below-host-floating-table-flow.mjs';
import { createFootnoteColumnReservation } from '../../web/preview/footnote-column-reservation.mjs';
import { layoutMandatoryCellBreakTable } from '../../web/preview/mandatory-cell-break-table-layout.mjs';
import { paginateBodyRows } from '../../web/preview/page-row-flow.mjs';
import { planCellPageCuts } from '../../web/preview/table-cell-page-cuts.mjs';
import { planPageableCellCuts } from '../../web/preview/pageable-cell-cuts.mjs';
import { planCellTableBodyPages } from '../../web/preview/table-cell-body-plan.mjs';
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
// What a row that goes on leaves free above the end of its page.
const ROOM = 101 * (96 / 7200);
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
  // Both margins below the first part fit on the page with it, and a hair of room.
  near(first.end, 65 - 2 - 3 - ROOM);
  assert.deepEqual([second.above, first.below], [{ outer: 2, inner: 3 }, 3]);
  // Three lines fit, and the fourth stands at the very top of the next page.
  const y = plan.measured.flows.get(1).rows.map((row) => 2 + 3 + row.y);
  near(y[2], 45);
  near(y[3], first.end);
  near(second.height, 3 * 20 - 10 + 3 + 2, 'what is left of the text, and the margins below it');
});

test('a divided row keeps the height that the file gives it, less the part on the page before', () => {
  const source = oneRow([4], { declared: 150 });
  // 150 pixels, of which the text takes only the first half.
  source.table.cells[0].height = 150 * 75;
  const [first, second] = cuts(source, 120).fragments;
  // Both parts have margins of 3 above and below the text, and the table one of 2 below.
  near(first.end - 2 + 3 + (3 + second.height - 2), 150);
});

test('every cell goes on by itself, and a row that only grew with its text ends with it', () => {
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

// A table in its own paragraph, a paragraph with room below, and one on a new page.
function tableBody() {
  const flow = (paragraph, page_break = false) => ({
    section: 0,
    paragraph,
    host: 'body',
    top_level: true,
    single_column: true,
    column_break: false,
    page_break,
  });
  const paragraph = (number, text, more) => ({
    section: 0,
    paragraph: number,
    text,
    label: '',
    paragraphShape: { spacingFormat: 'hwpx', modernSpacing: { attributes: 0, value: 100 } },
    ...more,
  });
  return {
    format: 'hwpx',
    limited: false,
    // A page of 100 pixels of text.
    pageSettings: [
      {
        section_ordinal: 0,
        gutter_type: 'left_only',
        width: 37500,
        height: 7500,
        orientation: 'widely',
        duplicate_margins: 0,
        margin: { left: 0, right: 0, top: 0, bottom: 0, header: 0, footer: 0, gutter: 0 },
      },
    ],
    paragraphFlows: [
      flow(0),
      { ...flow(1), host: 'table_cell', top_level: false, column_declaration: null },
      flow(2),
      flow(3, true),
    ],
    paragraphs: [
      paragraph(0, '\ufffc'),
      paragraph(1, '칸', { tableCell: { tableNode: 9, listNode: 5 } }),
      paragraph(2, '글', {
        paragraphShape: {
          spacingFormat: 'hwpx',
          modernSpacing: { attributes: 0, value: 100 },
          after: 6000,
        },
      }),
      paragraph(3, '새 쪽'),
    ],
    tables: [
      {
        section: 0,
        tableNode: 9,
        hostParagraph: 0,
        anchorUnit: 0,
        parentTableNode: null,
        parentListNode: null,
        rows: 1,
        columns: 1,
        captionParagraphs: [],
        cells: [
          {
            listNode: 5,
            row: 0,
            column: 0,
            rowSpan: 1,
            columnSpan: 1,
            width: 7500,
            height: 3750,
            paragraphs: [1],
            sourceMargin: { header: false, has_margin: false, margin: [0, 0, 0, 0] },
          },
        ],
        sourceCaption: null,
        sourceGeometry: {
          geometry: {
            width: 7500,
            height: 3750,
            width_relative: 4,
            height_relative: 2,
            treat_as_character: false,
            horizontal_offset: 0,
            vertical_offset: 0,
          },
          z_order: 1,
          text_wrap: 1,
          text_flow: 0,
          affect_line_spacing: false,
          flow_with_text: true,
          allow_overlap: false,
          hold_anchor: false,
          vertical_relative: 2,
          horizontal_relative: 2,
          vertical_alignment: 0,
          horizontal_alignment: 0,
          out_margin: [0, 0, 0, 0],
          in_margin: [0, 0, 0, 0],
        },
        pagination: {
          page_break: 'none',
          repeat_header: false,
          no_adjust: false,
          cell_spacing: 0,
          border_fill_id: 1,
        },
      },
    ],
  };
}

function deferredTableSample({ held = false, lines = 7, breakAfter = false } = {}) {
  const content = tableBody();
  const [table] = content.tables;
  const [marker, cell] = content.paragraphs;
  const [flow, cellFlow] = content.paragraphFlows;
  const body = (text) => ({ ...marker, text });
  table.pagination.page_break = 'cell';
  table.pagination.repeat_header = true;
  table.sourceGeometry.hold_anchor = held;
  table.sourceGeometry.geometry.height = 7500;
  table.hostParagraph = lines;
  table.rows = 3;
  table.cells = [0, 1, 2].map((row) => ({
    ...table.cells[0],
    height: row ? 2250 : 3000,
    row,
    listNode: 5 + row,
    paragraphs: [lines + 1 + row],
    sourceMargin: { ...table.cells[0].sourceMargin, header: row === 0 },
  }));
  content.paragraphs = [
    ...Array.from({ length: lines }, () => body('앞')),
    marker,
    ...table.cells.map(({ listNode }, row) => ({
      ...cell,
      text: ['제목', '가', '나'][row],
      tableCell: { tableNode: 9, listNode },
    })),
    body('뒤'),
    body('끝'),
    body('다음'),
  ].map((p, paragraph) => ({ ...p, paragraph }));
  content.paragraphFlows = content.paragraphs.map(({ tableCell, paragraph }) => ({
    ...(tableCell ? cellFlow : flow),
    paragraph,
    page_break: breakAfter && paragraph === lines + 4,
  }));
  return content;
}

test('text can use the rest of the page when only the repeated heading has to move', () => {
  for (const [options, expected] of [
    [{}, [0, 0, 2]],
    [{ lines: 8 }, [0, 2, 2]],
    [{ lines: 9 }, [2, 2, 2]],
    [{ lines: 10 }, [2, 2, 2]],
    [{ held: true }, [2, 2, 2]],
    [{ breakAfter: true }, [2, 2, 2]],
    [{ footnote: true }, [2, 2, 2]],
  ]) {
    const content = deferredTableSample(options);
    const before = structuredClone(content);
    const result = layoutTableBodyContent(
      content,
      (text) => ({ width: 10 * text.length, height: 10 }),
      100,
      options.footnote ? { columnBottom: noteReservation([sampleFootnote(11)]) } : {},
    );
    assert.equal(result.state, 'paginated', result.error);
    const after = result.rows.filter((r) => ['뒤', '끝', '다음'].includes(r.text));
    assert.deepEqual(
      after.map((r) => r.text),
      ['뒤', '끝', '다음'],
    );
    assert.deepEqual(
      after.map((r) => r.pageOrdinal),
      expected,
    );
    assert.deepEqual(
      result.rows.filter((r) => r.tableNode === 9).map((r) => [r.text, r.pageOrdinal]),
      [
        ['제목', 1],
        ['가', 1],
        ['나', 1],
      ],
    );
    assert.deepEqual(content, before);
  }
});

test('a footnote reservation keeps empty paragraphs editable when the heading moves', () => {
  for (const hide of [false, true]) {
    const content = deferredTableSample({ lines: 9 });
    content.pageSettings[0].hide_first_empty_line = hide;
    for (const paragraph of [13, 14]) {
      content.paragraphs[paragraph].text = '';
      content.paragraphFlows[paragraph].empty_line_eligible = true;
    }
    const result = layoutTableBodyContent(
      content,
      (text) => ({ width: 10 * text.length, height: 10 }),
      100,
      { columnBottom: noteReservation([]) },
    );
    assert.equal(result.state, 'paginated', result.error);
    const after = result.rows.filter((r) => r.kind === 'text' && r.paragraph >= 13);
    assert.deepEqual(
      after.map((r) => [r.paragraph, r.pageOrdinal, r.height]),
      [
        [13, hide ? 0 : 2, hide ? 0 : 10],
        [14, hide ? 0 : 2, hide ? 0 : 10],
        [15, 2, 10],
      ],
    );
  }
});

test('space below a hidden paragraph ends before the deferred heading', () => {
  const content = deferredTableSample();
  content.pageSettings[0].hide_first_empty_line = true;
  for (const paragraph of [11, 12]) {
    content.paragraphs[paragraph].text = '';
    content.paragraphs[paragraph].paragraphShape = {
      ...content.paragraphs[paragraph].paragraphShape,
      after: 900,
    };
    content.paragraphFlows[paragraph].empty_line_eligible = true;
  }
  const result = layoutTableBodyContent(
    content,
    (text) => ({ width: 10 * text.length, height: 10 }),
    100,
  );
  assert.equal(result.state, 'paginated', result.error);
  assert.deepEqual(
    result.rows
      .filter((row) => row.paragraph >= 11 && row.kind === 'text')
      .map((row) => [row.paragraph, row.pageOrdinal, row.y - result.pages[row.pageOrdinal].page.y]),
    [
      [11, 0, 80],
      [12, 0, 96],
      [13, 2, 0],
    ],
  );
});

test('the space below the last line of a page does not leave an empty page before the next break', () => {
  const content = tableBody();
  const layout = layoutFloatingTableBody(
    content,
    (text) => ({ width: [...text].length * 10, height: 20 }),
    100,
  );
  assert.equal(layout.state, 'paginated', JSON.stringify(layout));
  assert.deepEqual(
    layout.rows.filter((row) => row.text).map((row) => [row.text, row.pageOrdinal]),
    [
      ['칸', 0],
      ['글', 0],
      ['새 쪽', 1],
    ],
  );
});

test('text beside a table begins below the line of the paragraph that holds the table', () => {
  const measure = (text) => ({ width: [...text].length * 10, height: 20 }),
    top = (text_wrap) => {
      const content = tableBody();
      content.tables[0].sourceGeometry.text_wrap = text_wrap;
      const layout = layoutFloatingTableBody(content, measure, 100);
      assert.equal(layout.state, 'paginated', JSON.stringify(layout));
      return layout.rows.find((row) => row.text === '글').y - layout.pages[0].page.y;
    };
  // The table is 50 pixels high and the page is wide enough for both.
  near(top(0), 20);
  near(top(1), 50);
});

test('the last line of a page needs room for its letters, not for the space below them', () => {
  const source = oneRow([6]),
    flow = source.measured.flows.get(1);
  flow.rows = flow.rows.map((row) => ({ ...row, height: 20 }));
  flow.height = 120;
  source.measured.grid.rows[0] = source.measured.grid.cells[0].height = 126;
  source.measured.grid.height = 130;
  // The letters of the third line end at 55, and its space at 65. Margins of 5 follow.
  const plan = cuts(source, 63);
  assert.equal(plan.state, 'planned', plan.error);
  const [first] = plan.fragments,
    rows = plan.measured.flows.get(1).rows;
  near(first.end, 63 - 5 - ROOM);
  assert.ok(2 + 3 + rows[2].y + rows[2].height <= first.end, 'the space ends with the page');
  near(2 + 3 + rows[3].y, first.end);
  // Without a hair of room below the letters the line goes on with the rest.
  near(2 + 3 + cuts(source, 61).measured.flows.get(1).rows[2].y, 61 - 5 - ROOM);
});

test('a paragraph below a table keeps the space above it only on a page of its own', () => {
  const entries = [
      {
        table: {
          sourceGeometry: {
            geometry: { treat_as_character: false },
            text_wrap: 1,
            vertical_relative: 2,
          },
        },
      },
    ],
    gap = { kind: 'gap', paragraph: 1 },
    line = { kind: 'text', paragraph: 1 },
    sequence = [{ tableIndex: 0 }, gap, line];
  assert.deepEqual(withoutSpaceBelowTables(sequence, entries), [{ tableIndex: 0 }, line]);
  assert.deepEqual(
    withoutSpaceBelowTables(sequence, entries, [{ paragraph: 1, page_break: true }]),
    sequence,
  );
});

test('a table right below another counts its place from above the space of its paragraph', () => {
  const { table, measured } = oneRow([1]),
    flow = (paragraph) => ({
      section: 0,
      paragraph,
      top_level: true,
      column_break: false,
      page_break: false,
      single_column: true,
    }),
    // A page of 800 pixels, and a place 40 pixels below the paragraph.
    setting = {
      gutter_type: 'left_only',
      width: 37500,
      height: 60000,
      orientation: 'widely',
      duplicate_margins: 0,
      margin: { left: 0, right: 0, top: 0, bottom: 0, header: 0, footer: 0, gutter: 0 },
    };
  Object.assign(table, {
    pagination: { page_break: 'cell' },
    sourceGeometry: {
      geometry: { treat_as_character: false, vertical_offset: 3000 },
      vertical_relative: 2,
      vertical_alignment: 0,
      flow_with_text: true,
      allow_overlap: false,
    },
  });
  table.hostParagraph = 1;
  const gap = (spaceAbove) => {
    const plan = planCellTableBodyPages(table, measured, setting, flow(1), {
      beforeRows: [{ kind: 'gap', section: 0, paragraph: 0, height: 100 }],
      bodyFlows: [flow(0)],
      origin: { x: 0, y: 0 },
      padding: 3,
      frameInsets: { top: 2, bottom: 2 },
      repeatedMargins: { top: 2, bottom: 2 },
      spaceAbove,
    });
    assert.equal(plan.state, 'planned', plan.error);
    return plan.leadingGap;
  };
  near(gap(0), 40);
  near(gap(15), 25);
  near(gap(60), 0);
});

test('다음 쪽으로 옮긴 셀 표의 기록된 첫 조각에 쪽을 넘기는 간격을 다시 더하지 않는다', () => {
  const { table, measured } = oneRow([75]);
  const flow = (paragraph) => ({
    section: 0,
    paragraph,
    top_level: true,
    column_break: false,
    page_break: false,
    single_column: true,
  });
  const setting = {
    gutter_type: 'left_only',
    width: 37500,
    height: 60000,
    orientation: 'widely',
    duplicate_margins: 0,
    margin: { left: 0, right: 0, top: 0, bottom: 0, header: 0, footer: 0, gutter: 0 },
  };
  Object.assign(table, {
    hostParagraph: 1,
    pagination: { page_break: 'cell' },
    sourceGeometry: {
      geometry: { treat_as_character: false, vertical_offset: 3000 },
      vertical_relative: 2,
      vertical_alignment: 0,
      flow_with_text: true,
      allow_overlap: false,
    },
  });
  const plan = (height, current = true, used = 790) => {
    const source = { ...table, stated: { height, number: () => (current ? 1 : null) } };
    const result = planCellTableBodyPages(source, measured, setting, flow(1), {
      beforeRows: [{ kind: 'gap', section: 0, paragraph: 0, height: used }],
      bodyFlows: [flow(0)],
      origin: { x: 0, y: 0 },
      padding: 3,
      frameInsets: { top: 2, bottom: 2 },
      repeatedMargins: { top: 2, bottom: 2 },
    });
    assert.equal(result.state, 'planned', result.error);
    return [result.placements[0].pageOrdinal, result.leadingGap];
  };
  // Page height 800, offset 40, outside margins 2 on each side.
  assert.deepEqual(plan(796), [1, 0]);
  assert.deepEqual(plan(756), [1, 40]);
  assert.deepEqual(plan(757), [1, 0]);
  assert.deepEqual(plan(797), [1, 40]);
  assert.deepEqual(plan(796, false), [1, 40]);
  assert.deepEqual(plan(796, true, 100), [0, 40]);
});

test('merged cell lines move below a page seam without mutating the source or losing empty anchors', async () => {
  const { withoutMergedText, withMergedText } =
    await import('../../web/preview/merged-cells-over-pages.mjs');
  const table = { cells: [{ listNode: 1, rowSpan: 2 }] };
  const grid = { cells: [{ y: 0, height: 100 }], rows: [50, 50] };
  const flow = {
    height: 56,
    rows: [
      { y: 0, height: 15 },
      { y: 41, height: 15 },
    ],
  };
  const source = { grid, flows: new Map([[1, flow]]) };
  const measured = withoutMergedText(table, source);
  assert.deepEqual(measured.flows.get(1).rows, []);
  const plan = { measured, fragments: [{ end: 50 }, { end: 100 }] };
  const moved = withMergedText(table, source, plan, 2, 0);
  assert.equal(moved.measured.flows.get(1).rows[1].y, 50);
  assert.equal(flow.rows[1].y, 41);
  const anchor = {
    kind: 'text',
    height: 0,
    y: 0,
    startUnit: 0,
    endUnit: 1,
    text: '\ufffc',
    sourceObjectAnchor: true,
  };
  const anchored = { grid, flows: new Map([[1, { height: 0, rows: [anchor] }]]) };
  assert.equal(withMergedText(table, anchored, plan, 2, 0).measured.flows.get(1).rows[0].y, 0);
  assert.equal(
    withoutMergedText(table, { grid, flows: new Map([[1, { ...flow, boxes: [{}] }]]) }),
    null,
  );
});

test('병합 셀은 행 안에서 쪽을 나눌 때 이미 확보한 아래 여백만큼만 뺀다', async () => {
  const { withoutMergedText, withMergedText } =
    await import('../../web/preview/merged-cells-over-pages.mjs');
  const table = { cells: [{ listNode: 1, rowSpan: 2 }] };
  const grid = { cells: [{ y: 0, height: 100 }], rows: [60, 40] };
  function secondLine(below, y = 29) {
    const rows = [
      { y: 0, height: 15 },
      { y, height: 15 },
    ];
    const source = { grid, flows: new Map([[1, { height: y + 15, rows }]]) };
    const measured = withoutMergedText(table, source);
    const plan = { measured, fragments: [{ end: 50, below }, { end: 100 }] };
    const result = withMergedText(table, source, plan, 4, 0);
    assert.equal(rows[1].y, y);
    return result.measured.flows.get(1).rows[1].y;
  }
  // The second line ends at 48. Two of its four pixels of padding are inside the cut.
  assert.equal(secondLine(4), 29);
  assert.equal(secondLine(2), 29);
  assert.ok(secondLine(1) >= 46);
  assert.ok(secondLine(0) >= 46);
  // Even a larger repeated margin cannot provide extra space for text.
  assert.ok(secondLine(8, 32) >= 46);
});

test('문단 기준으로 내려간 TABLE 표는 첫 조각에만 거리를 더하고 행 사이에서 나눈다', async () => {
  const { layoutTableBodyContent } =
    await import('../../web/preview/table-body-content-layout.mjs');
  const content = tableBody(),
    table = content.tables[0];
  table.sourceGeometry.geometry.vertical_offset = 750;
  table.sourceGeometry.geometry.height = 7500;
  table.pagination.page_break = 'table';
  table.rows = 2;
  table.cells.push({ ...table.cells[0], listNode: 6, paragraphs: [4], row: 1 });
  content.paragraphs.push({
    ...content.paragraphs[1],
    paragraph: 4,
    text: '둘',
    tableCell: { tableNode: 9, listNode: 6 },
  });
  content.paragraphFlows.push({ ...content.paragraphFlows[1], paragraph: 4 });
  const before = structuredClone(content);
  const result = layoutTableBodyContent(
    content,
    (text) => ({ width: text.length * 10, height: 20 }),
    100,
  );
  assert.equal(result.state, 'paginated', result.error);
  const rows = result.rows.filter((row) => ['칸', '둘'].includes(row.text));
  assert.deepEqual(
    rows.map((row) => [row.text, row.pageOrdinal]),
    [
      ['칸', 0],
      ['둘', 1],
    ],
  );
  const [one, two] = rows;
  near(one.y - result.pages[0].page.y - (two.y - result.pages[1].page.y), 10);
  assert.deepEqual(content, before);
  for (const overrides of [
    { vertical_relative: 1 },
    { allow_overlap: true },
    { flow_with_text: false },
  ]) {
    const unsafe = { ...table, sourceGeometry: { ...table.sourceGeometry, ...overrides } };
    assert.equal(
      prepareTablePageBands(unsafe, [50, 50], 'row-bands').error,
      'UnsupportedSplitTableVerticalFlow',
    );
  }
});

test('제목 행의 문단 간격을 고려해 첫 본문 행까지 함께 넘기고 다음 쪽에는 제목 행만 반복한다', async () => {
  const { planMultipleTablePages } = await import('../../web/preview/multiple-table-page-plan.mjs');
  const {
    tables: [table],
    pageSettings: [setting],
    paragraphFlows,
  } = tableBody();
  table.sourceGeometry.geometry.vertical_offset = 750;
  table.pagination.page_break = 'table';
  table.pagination.repeat_header = true;
  table.rows = 3;
  table.hostParagraph = 2;
  table.cells = [0, 1, 2].map((row) => ({
    ...table.cells[0],
    row,
    listNode: 5 + row,
    paragraphs: [row + 3],
    sourceMargin: { ...table.cells[0].sourceMargin, header: row === 0 },
  }));
  const result = planMultipleTablePages(
    [{ table, rowHeights: [35, 35, 35], splitMode: 'row-bands' }],
    [{ section: 0, paragraph: 0, kind: 'gap', height: 25 }, { tableIndex: 0 }],
    setting,
    paragraphFlows.filter((flow) => flow.top_level && flow.paragraph <= 2),
  );
  assert.equal(result.state, 'planned', result.error);
  const { repeatedHeaderFragments } = result.plans[0];
  assert.equal(repeatedHeaderFragments.length, 1);
  const [header] = repeatedHeaderFragments;
  assert.deepEqual([header.pageOrdinal, header.startRow, header.endRow], [2, 0, 1]);
  near(header.y, result.pages[2].page.y);
  assert.deepEqual(
    result.plans[0].fragments.map(({ pageOrdinal, startRow, y }) => [
      pageOrdinal,
      startRow,
      Math.round(y - result.pages[pageOrdinal].page.y),
    ]),
    [
      [1, 0, 10],
      [1, 1, 45],
      [2, 2, 35],
    ],
  );
});

const noteFlow = (paragraph) => ({
  section: 0,
  paragraph,
  top_level: true,
  column_break: false,
  page_break: false,
  single_column: true,
});
const notePaper = {
  gutter_type: 'left_only',
  width: 37500,
  height: 7500,
  orientation: 'widely',
  duplicate_margins: 0,
  margin: { left: 0, right: 0, top: 0, bottom: 0, header: 0, footer: 0, gutter: 0 },
};
const noteReservation = (notes) =>
  createFootnoteColumnReservation(
    notes,
    {
      state: 'selected',
      kind: 'footnote',
      section: 0,
      aboveLine: 4,
      belowLine: 2,
      betweenNotes: 3,
    },
    0,
    { split: true },
  ).columnBottom;
const tableForNotes = (host, count, whole = false) => {
  const { table, measured } = oneRow([count]);
  table.hostParagraph = host;
  table.tableNode = host + 9;
  table.pagination = { page_break: whole ? 'none' : 'cell' };
  table.cells[0].paragraphs = [host + 1];
  for (const row of measured.flows.get(1).rows)
    Object.assign(row, {
      paragraph: host + 1,
      startUnit: 0,
      endUnit: 1,
      boundaries: [
        { unit: 0, x: 0 },
        { unit: 1, x: 10 },
      ],
    });
  return {
    table,
    measured,
    splitMode: whole ? 'whole' : 'row-bands',
    rowHeights: measured.grid.rows,
    padding: 3,
    outerInsets: 2,
    origin: { x: 0, y: 0 },
  };
};
test('앞 문단의 개체 아래에 남는 높이로 셀 표의 첫 조각을 나눈다', () => {
  const run = (clearance, options = {}) =>
    layoutMandatoryCellBreakTable(
      [tableForNotes(2, 6)],
      [{ kind: 'gap', section: 0, paragraph: 0, height: 10 }, { tableIndex: 0 }],
      notePaper,
      [noteFlow(0), noteFlow(2)],
      {
        rowY(row, { y, column, pageOrdinal }) {
          if (row.paragraph !== 2 || pageOrdinal !== 0 || !row.height) return y;
          return Math.max(y, column.y + clearance);
        },
        ...options,
      },
    );
  for (const options of [{}, { columnBottom: noteReservation([]) }]) {
    const result = run(35, options);
    assert.equal(result.state, 'placed', result.error);
    assert.equal(result.pages.length, 2);
    const rows = result.rows.filter((r) => r.kind === 'text');
    assert.deepEqual(
      rows.map((r) => r.text),
      ['0', '1', '2', '3', '4', '5'],
    );
    assert.deepEqual(
      rows.map((r) => r.pageOrdinal),
      [0, 0, 0, 1, 1, 1],
    );
    // The outer frame and the measured cell each start 2px below their owner.
    near(result.boxes[0].y, result.pages[0].page.y + 35 + 2 + 2);
  }
  assert.deepEqual(run(5), run(10));
  assert.equal(run(100).boxes[0].pageOrdinal, 1);
  assert.equal(run(NaN).error, 'InvalidPageRowPosition');
});

test('개체를 피하는 함수가 표를 옮기지 않으면 분할 셀의 세로 정렬도 같다', async () => {
  const { layoutTableBodyContent } =
    await import('../../web/preview/table-body-content-layout.mjs');
  const content = tableBody();
  const table = content.tables[0];
  table.pagination.page_break = 'cell';
  table.sourceGeometry.geometry.height = 140 * 75;
  table.cells[0].height = table.sourceGeometry.geometry.height;
  table.cells[0].sourceVerticalAlignment = 1;
  content.paragraphs[1].text = '가\n나\n다\n라';
  const rows = (options) => {
    const result = layoutTableBodyContent(
      content,
      (text) => ({ width: text.length * 10, height: 15 }),
      100,
      options,
    );
    assert.equal(result.state, 'paginated', result.error);
    return result.rows
      .filter((row) => row.tableNode === 9 && row.text)
      .map((row) => [row.text, row.pageOrdinal, row.y]);
  };
  const expected = rows({});
  assert.deepEqual(
    expected.map((row) => row[1]),
    [0, 0, 0, 0],
  );
  assert.deepEqual(rows({ rowY: (_, { y }) => y }), expected);
});

test('쪽 나눔 뒤의 표는 새 쪽에서만 개체 공간을 빼고 다음 조각에 반복하지 않는다', () => {
  const run = (clearance) =>
    layoutMandatoryCellBreakTable(
      [tableForNotes(2, 6)],
      [{ kind: 'gap', section: 0, paragraph: 0, height: 10 }, { tableIndex: 0 }],
      notePaper,
      [noteFlow(0), { ...noteFlow(2), page_break: true }],
      {
        rowY(row, { y, column, pageOrdinal }) {
          if (row.paragraph !== 2 || pageOrdinal !== 1) return y;
          return Math.max(y, column.y + clearance);
        },
      },
    );
  for (const [clearance, start] of [
    [35, 1],
    [100, 2],
  ]) {
    const page = run(clearance);
    assert.equal(page.state, 'placed', page.error);
    assert.equal(page.boxes[0].pageOrdinal, start);
    assert.equal(page.boxes.at(-1).pageOrdinal, start + 1);
    assert.equal(page.rows.filter((row) => row.kind === 'text').length, 6);
  }
});

test('본문의 마지막 글자는 맞고 뒤 간격만 넘칠 때 셀 분할은 다음 쪽에서 시작한다', () => {
  const { table, measured } = tableForNotes(2, 1);
  const plan = planCellTableBodyPages(table, measured, notePaper, noteFlow(2), {
    beforeRows: [
      { kind: 'gap', section: 0, paragraph: 0, height: 85 },
      {
        kind: 'text',
        text: '끝',
        section: 0,
        paragraph: 1,
        startUnit: 0,
        endUnit: 1,
        height: 20,
        textTop: 0,
        textHeight: 10,
        paragraphShape: { spacingFormat: 'hwpx' },
        boundaries: [
          { unit: 0, x: 0 },
          { unit: 1, x: 10 },
        ],
      },
    ],
    bodyFlows: [noteFlow(0), noteFlow(1)],
    padding: 3,
    origin: { x: 0, y: 0 },
    frameInsets: { top: 2, bottom: 2 },
    columnBottom: noteReservation([]),
  });
  assert.equal(plan.state, 'planned', plan.error);
  assert.equal(plan.placements[0].pageOrdinal, 1);
});
function sampleFootnote(hostParagraph) {
  return {
    kind: 'footnote',
    section: 0,
    hostParagraph,
    anchorUnit: 0,
    noteNode: 7,
    width: 500,
    height: 10,
    rows: [
      {
        kind: 'text',
        section: 0,
        paragraph: 9,
        y: 0,
        height: 10,
        text: '주',
        textTop: 0,
        textHeight: 10,
      },
    ],
  };
}
test('분할 표 앞의 한 쪽짜리 셀 각주가 계획과 최종 배치에 같은 자리를 차지한다', () => {
  const note = sampleFootnote(1);
  const entries = [tableForNotes(0, 1, true), tableForNotes(2, 9)];
  const page = layoutMandatoryCellBreakTable(
    entries,
    [{ tableIndex: 0 }, { tableIndex: 1 }],
    notePaper,
    [noteFlow(0), noteFlow(2)],
    { columnBottom: noteReservation([note]) },
  );
  assert.equal(page.state, 'placed', page.error);
  assert.equal(page.rows.filter((row) => row.paragraph === 3 && row.kind === 'text').length, 9);
  assert.equal(page.pages.length, 3);
  assert.deepEqual(
    page.rows
      .filter((row) => row.paragraph === 3 && row.kind === 'text')
      .map((row) => row.pageOrdinal),
    [0, 0, 0, 1, 1, 1, 1, 2, 2],
  );
});

test('나눌 수 없는 표가 문단 첫 줄 아래에 다 들어가지 않으면 표만 다음 쪽으로 보낸다', () => {
  const run = (height) => {
    const content = tableBody(),
      [table] = content.tables;
    content.paragraphs[0].text = '\ufffc앞';
    content.paragraphs[2].paragraphShape.after = 0;
    content.paragraphs.pop();
    content.paragraphFlows.pop();
    table.sourceGeometry.geometry.vertical_offset = 1800;
    table.sourceGeometry.geometry.height = table.cells[0].height = height * 75;
    const before = structuredClone(content);
    const layout = layoutTableBodyContent(
      content,
      (text) => ({ width: [...text].length * 10, height: 20 }),
      100,
    );
    assert.equal(layout.state, 'paginated', layout.error);
    assert.deepEqual(content, before);
    return layout.rows.filter((row) => row.text).map((row) => [row.text, row.pageOrdinal]);
  };
  assert.deepEqual(run(90), [
    ['앞', 0],
    ['글', 0],
    ['칸', 1],
  ]);
  assert.deepEqual(run(50), [
    ['앞', 0],
    ['칸', 0],
    ['글', 0],
  ]);
});

test('쪽 번호 위치와 단 설정이 떠 있는 표 앞에 있어도 줄을 하나 더 차지하지 않는다', () => {
  const position = (unit) => ({
    section: 0,
    paragraph: 0,
    kind: 'position',
    control_node: 20 + unit,
    source_unit: unit * 8,
    current_unit: unit * 8,
    unit,
    attributes: 1280,
    number: null,
    symbol: 0,
    prefix: 0,
    suffix: 0,
    dash: 45,
    extra_bytes: 0,
    extra_nonzero: false,
  });
  function place({ duplicate = false, text = '' } = {}) {
    const content = tableBody();
    content.format = 'hwp5';
    const host = content.paragraphs[0];
    host.paragraphShape.spacingFormat = 'hwp5';
    host.text = '\ufffc'.repeat(5) + text;
    host.editable = true;
    host.structuralAnchors = ['section', 'column'].map((kind, unit) => ({
      kind,
      unit,
      paragraph: 0,
      control_node: 30 + unit,
    }));
    host.pageControls = [position(2), position(duplicate ? 2 : 3)];
    const table = content.tables[0];
    table.sourceGeometry.text_wrap = 0;
    table.sourceGeometry.geometry.width = table.cells[0].width = 37500;
    table.anchorUnit = 4;
    return layoutFloatingTableBody(
      content,
      (value) => ({ width: value.length * 10, height: 20 }),
      100,
    );
  }
  const layout = place();
  assert.equal(layout.state, 'paginated', layout.error);
  const row = layout.rows.find((row) => row.paragraph === 0);
  assert.equal(row.height, 0);
  assert.equal(row.editable, true);
  assert.equal(row.pageOrdinal, 0);
  assert.deepEqual(
    row.boundaries.map((b) => b.unit),
    [0, 1, 2, 3, 4, 5],
  );
  near(layout.rows.find((r) => r.text === '글').y - layout.pages[0].page.y, 50);
  assert.ok(place({ text: '한' }).rows.some((r) => r.paragraph === 0 && r.height > 0));
  assert.equal(place({ duplicate: true }).state, 'unavailable');
});

test('continued CELL tables keep the last lines together when only unused row height crosses the rule', () => {
  function source(fixed = false) {
    const { table, measured } = oneRow([2]);
    table.pagination = { page_break: 'cell', no_adjust: fixed };
    table.rows = 3;
    const heights = [94, 48, 52];
    const cell = table.cells[0],
      box = measured.grid.cells[0],
      flow = measured.flows.get(1);
    table.cells = heights.map((height, row) => ({
      ...cell,
      row,
      listNode: row + 1,
      paragraphs: [row + 1],
      height: height * 75,
    }));
    measured.grid = {
      rows: heights,
      height: 198,
      cells: heights.map((height, row) => ({
        ...box,
        listNode: row + 1,
        height,
        y: [2, 96, 144][row],
      })),
    };
    for (const cell of table.cells)
      measured.flows.set(cell.listNode, {
        ...flow,
        rows: flow.rows.map((line) => ({ ...line, paragraph: cell.listNode })),
      });
    return { table, measured };
  }
  const original = source();
  const plan = cuts(original, 97);
  assert.equal(plan.state, 'planned');
  assert.equal(plan.fragments.length, 2);
  const firstEnd = 97 - 2 - ROOM;
  near(plan.fragments[0].end, firstEnd);
  near(plan.measured.grid.height, firstEnd + 97 - 2 - ROOM);
  near(plan.measured.grid.cells[2].height, plan.measured.grid.rows[2]);
  assert.deepEqual(plan.measured.flows.get(3), original.measured.flows.get(3));
  assert.equal(original.measured.grid.height, 198);
  assert.equal(original.measured.grid.cells[2].height, 52);
  assert.equal(cuts(source(true), 97).fragments.length, 3);
  const tight = source();
  const flow = tight.measured.flows.get(3);
  flow.rows[1].y = 36;
  flow.height = 46;
  assert.equal(cuts(tight, 97).fragments.length, 3);
});

test('one floating point step at the top of a merged cell keeps vertical centering', () => {
  const flow = {
    height: 38,
    rows: [
      { y: 0, height: 14 },
      { y: 23, height: 15 },
    ],
    fragmentVerticalAlignment: 1,
  };
  const aligned = (start) =>
    alignCellFragmentFlow(flow, 898.52, start, 1030.92, { top: 3, bottom: 3 });
  const exact = aligned(898.52);
  near(exact.rows[0].y, 44.2);
  assert.deepEqual(aligned(898.5200000000001), exact);
  assert.equal(aligned(898.520001), flow, 'an actual continuation remains top aligned');
  assert.equal(flow.rows[0].y, 0);
});

test('각주를 빼고 셀을 다시 나눌 때 조각 아래의 여백도 다시 확보한다', () => {
  const { table, measured } = oneRow([6]);
  const plan = (height) =>
    planPageableCellCuts(table, measured, 155, {
      origin: { x: 0, y: 0 },
      padding: 3,
      frameInsets: { top: 2, bottom: 2 },
      repeatedMargins: { top: 2, bottom: 2 },
      fragmentCapacity: ({ start, end, available }) =>
        start === 0 && end >= 15 ? available - height : available,
    });
  const narrow = plan(90);
  assert.equal(narrow.state, 'planned', narrow.error);
  const [first, second] = narrow.fragments;
  near(first.end + first.below + 2 + ROOM, 65);
  near(second.start, first.end);
  assert.equal(narrow.fragments.length, 2);
  const exact = plan(35);
  assert.equal(exact.fragments.length, 1);
  near(exact.fragments[0].end, measured.grid.height);
});

test('서로 어긋나는 두 칸의 줄은 쪽 아래 여백 앞에서 각각 이어진다', () => {
  const source = oneRow([10, 10]);
  for (const [key, flow] of source.measured.flows) {
    for (const row of flow.rows) {
      row.textHeight = row.height = 14;
      if (key === 2 && row.y) row.y += 10;
    }
    flow.height = flow.rows.at(-1).y + 14;
  }
  const { grid } = source.measured;
  grid.height = 214;
  grid.rows[0] = 210;
  for (const box of grid.cells) box.height = 210;
  const before = structuredClone(source);
  const plan = cuts(source, 119);
  assert.equal(plan.state, 'planned', plan.error);
  assert.equal(plan.fragments.length, 2);
  const [first, second] = plan.fragments;
  near(first.end, 119 - 5 - ROOM);
  near(second.start, first.end);
  for (const [key, flow] of plan.measured.flows) {
    const original = before.measured.flows.get(key).rows;
    assert.deepEqual(flow.rows.slice(0, 5), original.slice(0, 5));
    assert.deepEqual(
      flow.rows.map((r) => r.text),
      original.map((r) => r.text),
    );
    for (const [i, row] of flow.rows.slice(5).entries()) near(5 + row.y, second.start + i * 20);
  }
  assert.deepEqual(source, before);
});

test('병합 셀의 글을 뺀 고정 높이 표는 옆 칸의 줄이 겹쳐도 들어가는 줄까지 남긴다', () => {
  const source = oneRow([1, 1, 1]);
  const { table, measured } = source;
  table.pagination = { page_break: 'cell', no_adjust: true };
  table.rows = 2;
  table.cells[2].rowSpan = 2;
  const grid = measured.grid;
  grid.rows = [36, 100];
  grid.height = 140;
  for (const box of grid.cells) box.height = box.listNode === 3 ? 136 : 36;
  for (const col of [0, 1]) {
    const listNode = 4 + col;
    table.cells.push({ ...table.cells[col], listNode, row: 1, paragraphs: [listNode] });
    grid.cells.push({ ...grid.cells[col], listNode, y: 38, height: 100 });
    const rows = Array.from({ length: 4 }, (_, i) => ({
      ...measured.flows.get(col + 1).rows[0],
      paragraph: listNode,
      text: String(i),
      y: 2 + i * 20 + col * 10,
      height: 14,
      textHeight: 14,
    }));
    measured.flows.set(listNode, { rows, height: rows.at(-1).y + 14 });
  }
  const before = structuredClone(source);
  const plan = cuts(source, 103);
  assert.equal(plan.state, 'planned', plan.error);
  assert.equal(plan.fragments.length, 2);
  const cut = plan.fragments[0].end;
  near(cut, 103 - 5 - 2 / 75);
  const flows = plan.measured.flows;
  assert.deepEqual(flows.get(3).rows, before.measured.flows.get(3).rows);
  near(flows.get(4).rows[2].y, 42);
  near(41 + flows.get(5).rows[2].y, cut);
  for (const k of [4, 5])
    assert.deepEqual(
      flows.get(k).rows.map((r) => r.text),
      ['0', '1', '2', '3'],
    );
  assert.deepEqual(source, before);
});

// Two columns. The label in the second column spans rows 0 and 1.
function fixedLabel({ last = 20, label = 60, count = 1 } = {}) {
  const source = oneRow([1, count, 1, 1, 1]);
  const { table, measured } = source;
  table.pagination = { page_break: 'cell', no_adjust: true };
  table.rows = 3;
  table.columns = 2;
  const heights = [30, Math.max(last, label - 30), 35];
  measured.grid.rows = heights;
  measured.grid.height = heights.reduce((a, b) => a + b, 4);
  for (const [i, cell] of table.cells.entries()) {
    const row = [0, 0, 1, 2, 2][i];
    const column = [0, 1, 0, 0, 1][i];
    const declared = [30, label, last, 35, 35][i];
    Object.assign(cell, { row, column, rowSpan: i === 1 ? 2 : 1, height: 75 * declared });
    Object.assign(measured.grid.cells[i], {
      x: column * 50,
      y: heights.slice(0, row).reduce((a, b) => a + b, 2),
      height: i === 1 ? heights[0] + heights[1] : heights[row],
    });
  }
  return source;
}

test('행 사이에서 나눈 고정 병합 셀은 반복 여백을 마지막 행에 다시 더하지 않는다', () => {
  const source = fixedLabel();
  const before = structuredClone(source);
  const plan = cuts(source, 40);
  assert.equal(plan.state, 'planned');
  near(plan.fragments[0].end, 32);
  assert.deepEqual(plan.measured.grid.rows, [30, 24, 35]);
  near(plan.measured.grid.cells[1].height, 54);
  near(plan.measured.grid.cells[3].y, 56);
  near(plan.measured.grid.height, 93);
  assert.deepEqual(plan.measured.flows.get(2).rows, before.measured.flows.get(2).rows);
  assert.deepEqual(source, before);
  near(cuts(fixedLabel({ last: 27 }), 40).measured.grid.rows[1], 27);
  near(cuts(fixedLabel({ last: 30 }), 40).measured.grid.rows[1], 30);
  near(cuts(fixedLabel(), 66).measured.grid.rows[1], 30);
  source.table.pagination.no_adjust = false;
  near(cuts(source, 40).measured.grid.rows[1], 30);
});

test('첫 조각이 병합 셀 끝 한 행만 남기면 실제로 들어갈 때 그 행까지 놓는다', () => {
  const plan = (height, page, fixed = true) => {
    const source = fixedLabel({ last: 30 });
    source.table.stated = { height, number: () => 1 };
    source.table.pagination.no_adjust = fixed;
    return cuts(source, page);
  };
  near(plan(29.9, 68).fragments[0].end, 62);
  near(plan(30, 68).fragments[0].end, 62);
  near(plan(30, 46).fragments[0].end, 32);
  near(plan(30, 68, false).fragments[0].end, 32);
  assert.ok(plan(35, 68).fragments[0].end < 40);
});

test('두 문단의 첫 줄과 옆 칸의 가운데 정렬 글이 겹치면 첫 문단을 놓되 자동 줄바꿈은 유지한다', () => {
  const source = fixedLabel({ last: 30 });
  const { table, measured } = source;
  table.columns++;
  table.cells[0].columnSpan = table.cells[3].columnSpan = 2;
  table.cells[1].column = table.cells[4].column = 2;
  measured.grid.cells[0].width = measured.grid.cells[3].width = 100;
  measured.grid.cells[1].x = measured.grid.cells[4].x = 100;
  const label = measured.flows.get(3);
  label.rows[0].y = 7;
  label.rows[0].text = '안정도';
  table.cells[2].sourceVerticalAlignment = 1;
  table.cells.push({ ...table.cells[2], column: 1, listNode: 6, paragraphs: [6, 7] });
  measured.grid.cells.push({ ...measured.grid.cells[2], listNode: 6, x: 50 });
  measured.flows.set(6, {
    height: 24,
    rows: ['시험 1', '시험 2'].map((text, i) => ({
      ...label.rows[0],
      text,
      y: 14 * i,
      paragraph: 6 + i,
    })),
  });
  const before = structuredClone(source);
  const plan = cuts(source, 51.5);
  assert.equal(plan.state, 'planned');
  const first = plan.fragments[0];
  near(first.end, 51.5 - 5 - 2 / 75);
  const lines = plan.measured.flows.get(6).rows;
  near(plan.measured.flows.get(3).rows[0].y, 0);
  near(lines[0].y, 0);
  near(35 + lines[1].y, first.end);
  assert.deepEqual(
    lines.map((line) => line.text),
    ['시험 1', '시험 2'],
  );
  assert.deepEqual(source, before);
  near(cuts(source, 49).fragments[0].end, 32);
  table.pagination.no_adjust = false;
  near(cuts(source, 51.5).fragments[0].end, 32);
  table.pagination.no_adjust = true;
  table.cells.at(-1).paragraphs.pop();
  measured.flows.get(6).rows[1].paragraph = 6;
  near(cuts(source, 51.5).fragments[0].end, 32);
});

test('고정 병합 셀의 행 경계 아래 남은 공간에는 여백만 들어간다', async () => {
  const { withoutMergedText, withMergedText } =
    await import('../../web/preview/merged-cells-over-pages.mjs');
  const run = (limit, y = 29, edge = 50, fixed = true) => {
    const table = {
      pagination: { no_adjust: fixed, page_break: 'cell' },
      cells: [{ listNode: 1, rowSpan: 2 }],
    };
    const grid = { cells: [{ y: 0, height: 100 }], rows: [edge, 100 - edge] };
    const rows = [
      { y: 0, height: 15 },
      { y, height: 15 },
    ];
    const source = { grid, flows: new Map([[1, { height: y + 15, rows }]]) };
    const measured = withoutMergedText(table, source);
    const plan = { measured, fragments: [{ end: 50, limit }, { end: 100 }] };
    return withMergedText(table, source, plan, 4, 0).measured.flows.get(1).rows[1].y;
  };
  near(run(52), 29);
  near(run(51), 50);
  near(run(60, 32), 50);
  assert.ok(run(60, 29, 60) >= 46);
  near(run(60, 29, 50, false), 50);
});

test('한 쪽보다 긴 단일 행의 자동 분할은 가변 용량과 강제 경계를 존중한다', () => {
  const seams = {
    edges: [2, 214],
    inner: [{ top: 3, bottom: 3 }],
    outer: { top: 2, bottom: 2 },
    room: ROOM,
  };
  const bands = [
    { start: 25, end: 79 },
    { start: 74, end: 126 },
  ];
  const plan = (options = {}, lines = bands) => {
    const result = planCellPageCuts(216, lines, 119, { seams, ...options });
    assert.equal(result.state, 'planned', result.error);
    const first = result.fragments[0];
    near(first.end, 25);
    return first.open;
  };
  near(plan(), 119 - 5 - ROOM);
  near(plan({}, [{ start: 25, end: 126 }]), 25);
  near(plan({ mandatoryCuts: [160] }), 25);
  near(plan({ pageCapacities: [119, 119, 119, 119] }), 25);
  near(
    plan({ seams: { ...seams, edges: [2, 170, 214], inner: [...seams.inner, ...seams.inner] } }),
    25,
  );
  assert.equal(plan({ fragmentCapacity: ({ available }) => available }), undefined);
});

test('떠 있는 표가 앞 표와 겹쳐 내려갈 때 위 간격은 한 번만 빼고 앞 표 아래에서 멈춘다', () => {
  const place = (before, pageHeight = 150, offset = 20) => {
    const content = tableBody();
    content.pageSettings[0].height = pageHeight * 75;
    const first = content.tables[0];
    first.pagination.page_break = 'cell';
    first.sourceGeometry.geometry.vertical_offset = 10 * 75;
    const second = structuredClone(first);
    second.tableNode = 10;
    second.hostParagraph = 2;
    second.sourceGeometry.geometry.vertical_offset = offset * 75;
    Object.assign(second.cells[0], { listNode: 6, paragraphs: [3] });
    content.tables.push(second);
    const [host, cell] = content.paragraphs;
    content.paragraphs[2] = {
      ...host,
      paragraph: 2,
      paragraphShape: { ...host.paragraphShape, before: before * 150 },
    };
    content.paragraphs[3] = { ...cell, paragraph: 3, tableCell: { tableNode: 10, listNode: 6 } };
    content.paragraphFlows[3] = { ...content.paragraphFlows[1], paragraph: 3 };
    const original = structuredClone(content);
    const layout = layoutFloatingTableBody(content, (text) => ({
      width: text.length * 10,
      height: 20,
    }));
    assert.equal(layout.state, 'paginated', layout.error);
    assert.deepEqual(content, original);
    return layout.boxes.map(({ pageOrdinal, y }) => [
      pageOrdinal,
      y - layout.pages[pageOrdinal].page.y,
    ]);
  };
  assert.deepEqual(place(0), [
    [0, 10],
    [0, 80],
  ]);
  assert.deepEqual(place(10), [
    [0, 10],
    [0, 70],
  ]);
  assert.deepEqual(place(30), [
    [0, 10],
    [0, 60],
  ]);
  assert.deepEqual(place(10, 100), [
    [0, 10],
    [1, 20],
  ]);
  assert.deepEqual(place(10, 150, 80), [
    [0, 10],
    [0, 80],
  ]);
});

test('a fixed final row keeps its short cell when only the merged cell overflows', () => {
  const { table, measured } = oneRow([3, 1, 1]);
  table.pagination = { page_break: 'cell', no_adjust: true };
  table.rows = 2;
  table.columns = 2;
  table.cells[0].rowSpan = 2;
  Object.assign(table.cells[2], { row: 1, column: 1 });
  const [left, top, bottom] = measured.grid.cells;
  Object.assign(measured.grid, { rows: [28, 38], height: 70 });
  left.height = 66;
  top.height = 28;
  Object.assign(bottom, { x: top.x, y: 30, height: 38 });
  const merged = measured.flows.get(1);
  merged.rows[2].y = 43;
  merged.height = 53;
  const before = structuredClone(measured);
  // The cut lies inside the last merged line, which extends from 48 to 58.
  // The neighbouring line ends at 43 and has room on the first page.
  const plan = cuts({ table, measured }, 54 + 2 / 75);
  assert.equal(plan.state, 'planned', plan.error);
  assert.equal(plan.fragments.length, 2);
  near(plan.fragments[0].end, 49);
  near(plan.measured.flows.get(1).rows[2].y + 5, 49);
  assert.deepEqual(plan.measured.flows.get(3), before.flows.get(3));
  assert.deepEqual(measured, before);
});
