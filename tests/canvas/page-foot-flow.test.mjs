import assert from 'node:assert/strict';
import test from 'node:test';
import { layoutPageContent } from '../../web/preview/page-content-layout.mjs';
import { paginateBodyRows } from '../../web/preview/page-row-flow.mjs';
import { tableDeferral } from '../../web/preview/own-line-below-table.mjs';
import { resolveComponentWrapReservations } from '../../web/preview/component-wrap-reservations.mjs';
import { createFootnoteColumnReservation } from '../../web/preview/footnote-column-reservation.mjs';
import { tableHostFootnotes } from '../../web/preview/footnote-reference-rows.mjs';
import { documentTextPageFitHeight } from '../../web/preview/document-text-page-fit.mjs';
import { numberMarks } from '../../web/preview/automatic-number-text.mjs';
import { bodyPageOccupiedBottom } from '../../web/preview/body-footnote-projection.mjs';
import { noteColumnBottom } from '../../web/preview/note-slots.mjs';
import { lineRoom } from '../../web/preview/paragraph-geometry.mjs';
import { fitEquationFrame } from '../../web/preview/equation-frame.mjs';

// A page of 100 pixels of text.
const setting = {
  gutter_type: 'left_only',
  width: 37500,
  height: 7500,
  orientation: 'widely',
  duplicate_margins: 0,
  margin: { left: 0, right: 0, top: 0, bottom: 0, header: 0, footer: 0, gutter: 0 },
};
const flow = (paragraph) => ({
  section: 0,
  paragraph,
  top_level: true,
  column_break: false,
  page_break: false,
  single_column: true,
});
const line = (paragraph, height = 16, y) => ({
  kind: 'text',
  section: 0,
  paragraph,
  text: '가',
  startUnit: 0,
  endUnit: 1,
  boundaries: [
    { unit: 0, x: 0 },
    { unit: 1, x: 10 },
  ],
  textTop: 0,
  textHeight: 10,
  height,
  paragraphShape: { spacingFormat: 'hwpx' },
  ...(y === undefined ? {} : { y }),
});
const flows = [0, 1, 2, 3, 4, 5].map(flow);

test('단을 넘긴 표 뒤에서 단 나눔 빈 줄과 다음 문단의 쪽 나눔이 빈 쪽을 만들지 않는다', () => {
  const columns = {
    count: 2,
    same_size: true,
    gap: 750,
    direction: 'left',
    kind: 'newspaper',
    ambiguous: false,
    sizes: [],
  };
  const place = (pageBreak, empty = true, continued = true) => {
    const band = {
      section: 0,
      paragraph: 0,
      kind: 'gap',
      tableIndex: 2,
      bandOrdinal: 0,
      height: 85,
    };
    const second = continued
      ? { ...band, bandOrdinal: 1, continuingColumnCell: true, height: 70 }
      : { ...band, paragraph: 3, height: 70 };
    const result = paginateBodyRows(
      [
        band,
        second,
        empty ? { ...line(1), text: '', endUnit: 0, boundaries: [{ unit: 0, x: 0 }] } : line(1),
        line(2),
      ],
      { ...setting, hide_first_empty_line: true },
      [
        flow(0),
        { ...flow(1), column_break: true, empty_line_eligible: true },
        { ...flow(2), page_break: pageBreak },
        flow(3),
      ].map((v) => ({ ...v, single_column: false, column_declaration: columns })),
      { columnDeclaration: columns },
    );
    assert.equal(result.state, 'paginated', result.error);
    return result.rows.map((r) => [r.pageOrdinal, r.columnOrdinal, r.paragraph]);
  };
  assert.deepEqual(place(true), [
    [0, 0, 0],
    [0, 1, 0],
    [0, 1, 1],
    [1, 0, 2],
  ]);
  assert.deepEqual(place(false).slice(-2), [
    [1, 0, 1],
    [1, 0, 2],
  ]);
  assert.deepEqual(place(true, false).slice(-2), [
    [1, 0, 1],
    [2, 0, 2],
  ]);
  assert.deepEqual(place(true, true, false).slice(-2), [
    [1, 0, 1],
    [2, 0, 2],
  ]);
});

test('다단의 단독 인라인 표 아래 숨긴 두 빈 줄은 커서를 보존하고 다음 표는 다음 단에 둔다', () => {
  const columns = {
    count: 2,
    same_size: true,
    gap: 750,
    direction: 'left',
    kind: 'newspaper',
    ambiguous: false,
    sizes: [],
  };
  const band = {
    section: 0,
    paragraph: 0,
    kind: 'gap',
    tableIndex: 1,
    bandOrdinal: 0,
    height: 103,
    pageFitHeight: 99,
    inlineTableFit: { width: 200 },
  };
  const rows = [
    band,
    ...[1, 2].map((i) => ({ ...line(i), text: '', endUnit: 0, boundaries: [{ unit: 0, x: 0 }] })),
    { ...band, paragraph: 3, tableIndex: 2 },
  ];
  const place = (hide) =>
    paginateBodyRows(
      rows,
      { ...setting, hide_first_empty_line: hide },
      flows.slice(0, 4).map((v) => ({
        ...v,
        single_column: false,
        column_declaration: columns,
        empty_line_eligible: [1, 2].includes(v.paragraph),
      })),
      { columnDeclaration: columns },
    );
  const result = place(true);
  assert.equal(result.state, 'paginated', result.error);
  assert.deepEqual(
    result.rows.map((r) => [r.pageOrdinal, r.columnOrdinal, r.height]),
    [
      [0, 0, 103],
      [0, 0, 0],
      [0, 0, 0],
      [0, 1, 103],
    ],
  );
  for (const row of result.rows.slice(1, 3)) {
    assert.equal(row.hiddenEmptyLine, true);
    assert.deepEqual(row.boundaries, [{ unit: 0, x: 0 }]);
  }
  assert.equal(place(false).pages.length, 2);
});
const places = (rows, options) => {
  const page = paginateBodyRows(rows, setting, flows, options);
  assert.equal(page.state, 'paginated', JSON.stringify(page));
  return {
    page,
    places: page.rows.map((row) => [
      row.paragraph,
      row.pageOrdinal,
      Math.round(row.y - page.pages[row.pageOrdinal].page.y),
    ]),
  };
};

test('a table that does not fit begins the next page, and the text goes on where it stood', () => {
  const table = {
    kind: 'gap',
    section: 0,
    paragraph: 1,
    height: 60,
    tableIndex: 0,
    bandOrdinal: 0,
    deferral: { line: { kind: 'gap', section: 0, paragraph: 1, height: 16, pageFitHeight: 10 } },
  };
  const rows = [line(0, 48), table, line(2), line(3), line(4)];
  assert.deepEqual(places(rows).places, [
    [0, 0, 0],
    [1, 0, 48],
    [2, 0, 64],
    [3, 0, 80],
    [1, 1, 0],
    [4, 1, 60],
  ]);
  // With nothing after it the table takes a page of its own. The last line stays last.
  assert.deepEqual(places(rows.slice(0, 3)).places, [
    [0, 0, 0],
    [1, 0, 48],
    [1, 1, 0],
    [2, 0, 64],
  ]);
  const { deferral: _, ...cut } = table;
  assert.deepEqual(places([rows[0], cut, line(2)]).places.at(-1), [2, 1, 60]);
});

test('only a table that keeps to the body and is not cut waits for the next page', () => {
  const measure = () => ({ width: 0, height: 16 });
  const host = { section: 0, paragraph: 3, text: '\ufffc' };
  const table = (position = {}, page_break = 'none', vertical_offset = 0) => ({
    pagination: { page_break },
    sourceGeometry: {
      geometry: { treat_as_character: false, vertical_offset },
      text_wrap: 1,
      flow_with_text: true,
      allow_overlap: true,
      vertical_relative: 2,
      vertical_alignment: 0,
      ...position,
    },
  });
  assert.deepEqual(tableDeferral(host, table(), measure), { line: null }, 'the line is below');
  assert.equal(tableDeferral(host, table({}, 'none', 60), measure).line.paragraph, 3);
  assert.equal(tableDeferral(host, table({}, 'cell'), measure), null);
  assert.equal(tableDeferral(host, table({ flow_with_text: false }), measure), null);
  assert.equal(tableDeferral(host, table({ text_wrap: 0 }), measure), null);
});

test('an object that does not fit moves to the next page alone', () => {
  const boxes = (ordinal) => {
    const box = { x: 0, y: ordinal * 120, width: 500, height: 100 };
    return { ordinal, paper: box, page: box, columns: [box] };
  };
  const component = {
    section: 0,
    node: 7,
    paragraph: 2,
    anchorUnit: 0,
    source: {
      flow: { text_wrap: 1, text_flow: 0, outside_margins: [0, 0, 0, 0] },
      position: { flags: [false, true, false], relations: [2, 3, 0, 0] },
    },
  };
  const resolve = (y, pages) =>
    resolveComponentWrapReservations(
      [component],
      [],
      { pages },
      { state: 'collected', footprints: [] },
      () => ({
        state: 'placed',
        pageOrdinal: 0,
        rectangle: { x: 10, y, width: 50, height: 40 },
        referenceBoxes: { page: boxes(0).page },
      }),
      'placeholder',
    ).reservations[0];
  const near = resolve(50, [boxes(0), boxes(1)]);
  assert.deepEqual([near.pageOrdinal, near.rectangle.y, near.deferred], [0, 50, undefined]);
  const far = resolve(70, [boxes(0), boxes(1)]);
  assert.deepEqual([far.pageOrdinal, far.rectangle.y, far.deferred], [1, 120, true]);
  assert.equal(resolve(70, [boxes(0)]).deferred, undefined, 'no page to go to');
});

test('셀 안에서 나뉘는 한 열 표의 제목 각주는 마지막 셀의 끝줄에서 예약한다', () => {
  const note = Object.freeze({
    kind: 'footnote',
    section: 0,
    noteNode: 8,
    hostParagraph: 1,
    anchorUnit: 1,
    width: 500,
    height: 10,
    rows: [line(9, 10, 0)],
  });
  const table = {
    section: 0,
    hostParagraph: 1,
    tableNode: 4,
    columns: 1,
    rows: 2,
    pagination: { page_break: 'cell' },
    sourceGeometry: {
      geometry: { treat_as_character: false },
      text_wrap: 1,
      vertical_relative: 2,
      flow_with_text: true,
      allow_overlap: false,
    },
    cells: [0, 1].map((row) => ({
      row,
      column: 0,
      rowSpan: 1,
      columnSpan: 1,
      listNode: 5 + row,
      paragraphs: [row + 2],
    })),
  };
  const title = { ...line(1), text: '표\uFFFC', endUnit: 2, pageOrdinal: 0, columnOrdinal: 0 };
  const last = {
    ...line(3),
    tableCell: { tableNode: 4, listNode: 6 },
    pageOrdinal: 1,
    columnOrdinal: 0,
  };
  const content = { tables: [table], paragraphs: [title, last] };
  const policy = {
    state: 'selected',
    kind: 'footnote',
    section: 0,
    aboveLine: 4,
    belowLine: 2,
    betweenNotes: 3,
  };
  for (const text of ['', '두줄']) {
    const end = { ...last, text, startUnit: Math.max(0, text.length - 1), endUnit: text.length };
    const notes = tableHostFootnotes({ ...content, paragraphs: [title, end] }, [note]);
    const reserve = createFootnoteColumnReservation(notes, policy, 0, { split: true });
    const first = [title, ...(text ? [{ ...last, pageOrdinal: 0 }] : [])];
    const final = {
      kind: 'gap',
      section: 0,
      cellFragment: 1,
      cellTableNode: 4,
      cellReferenceRows: [end],
    };
    const before = {
      column: { x: 0, y: 0, width: 500, height: 100 },
      pageOrdinal: 0,
      columnOrdinal: 0,
      placedRows: first,
    };
    assert.equal(reserve.columnBottom({ kind: 'gap' }, before), 100);
    assert.equal(reserve.columnBottom(final, { ...before, pageOrdinal: 1 }), 84);
    const rows = [...first, end];
    assert.deepEqual(reserve.areaFor(rows, 0).placed, []);
    assert.deepEqual(
      reserve.areaFor(rows, 1).placed.map((n) => n.noteNode),
      [8],
    );
    assert.equal(note.hostParagraph, 1);
  }
  const prior = { ...note, hostParagraph: 0 };
  assert.equal(tableHostFootnotes(content, [prior])[0], prior);
  for (const tables of [
    [table, table],
    [{ ...table, columns: 2 }],
    [{ ...table, parentTableNode: 0 }],
    [{ ...table, cells: [table.cells[0], { ...table.cells[1], sourceMargin: { header: true } }] }],
    [{ ...table, cells: [table.cells[0], { ...table.cells[1], rowSpan: 2 }] }],
    [{ ...table, pagination: { page_break: 'none' } }],
    [{ ...table, sourceGeometry: {} }],
  ])
    assert.equal(tableHostFootnotes({ ...content, tables }, [note])[0], note);
  assert.equal(tableHostFootnotes({ ...content, paragraphs: [title] }, [note])[0], note);
});

test('a line stays where it is although its note goes on at the foot of the next page', () => {
  const note = {
    kind: 'footnote',
    section: 0,
    noteNode: 9,
    hostParagraph: 1,
    anchorUnit: 0,
    width: 500,
    height: 46,
    rows: [line(8, 16, 0), line(8, 16, 16), line(8, 14, 32)],
  };
  const policy = {
    state: 'selected',
    kind: 'footnote',
    section: 0,
    aboveLine: 4,
    belowLine: 2,
    betweenNotes: 3,
  };
  const reserve = (split) => createFootnoteColumnReservation([note], policy, 0, { split });
  const rows = [line(0, 60), line(1), line(2), line(3)];
  const kept = reserve(true),
    { page, places: kepts } = places(rows, { columnBottom: kept.columnBottom });
  assert.deepEqual(kepts, [
    [0, 0, 0],
    [1, 0, 60],
    [2, 1, 0],
    [3, 1, 16],
  ]);
  const first = kept.areaFor(page.rows, 0),
    second = kept.areaFor(page.rows, 1);
  // 30 pixels are left below the letters of the line: the space above the notes and one line.
  assert.deepEqual(
    first.placed.map(({ height, rows: lines }) => [height, lines.length]),
    [[10, 1]],
  );
  assert.deepEqual(
    second.placed.map(({ height, continuation, rows: lines }) => [
      height,
      continuation,
      lines.map((row) => row.y),
    ]),
    [[30, true, [0, 16]]],
  );
  assert.deepEqual(second.rest.length, 0);
  // Where notes are not cut the line goes along with its note.
  assert.deepEqual(
    places(rows, { columnBottom: reserve(false).columnBottom }).places[1],
    [1, 1, 0],
  );
});

test('the number of a note is a letter of its line at the foot of a page', () => {
  const paragraph = {
    automaticNumbers: [{ unit: 1, kind: 'note-reference' }],
  };
  const row = {
    ...line(0),
    text: '가\ufffc',
    endUnit: 2,
    boundaries: [
      { unit: 0, x: 0 },
      { unit: 1, x: 10 },
      { unit: 2, x: 16 },
    ],
  };
  assert.equal(documentTextPageFitHeight(row), null);
  assert.deepEqual(numberMarks(paragraph, 0, 1), {});
  assert.equal(documentTextPageFitHeight({ ...row, ...numberMarks(paragraph, 0, 2) }), 10);
});

test('the room of a line is counted in steps of 4 units', () => {
  assert.equal(lineRoom(48190 / 75) * 75, 48188);
  assert.equal(Math.round(lineRoom(48188 / 75) * 75), 48188);
  assert.equal(Math.round(lineRoom(1) * 75), 1440);
});

test('an equation takes the box of the file however wide it is, and none is drawn in a sliver', () => {
  const layout = {
    box: { width: 100, ascent: 80, descent: 20 },
    glyphs: [{ request: 0, x: 50, baseline: 0 }],
    rules: [],
  };
  const wide = fitEquationFrame(layout, { width: 170, ascent: 60, height: 80 });
  assert.equal(wide.box.width, 170);
  // Stretched by a third, and what is left on both sides of it.
  assert.ok(Math.abs(wide.glyphs[0].x - (50 * (4 / 3) + (170 - 400 / 3) / 2)) < 1e-9);
  const sliver = fitEquationFrame(layout, { width: 1291, ascent: 0.3, height: 0.4 });
  assert.equal(sliver.hidden, true);
  assert.deepEqual([sliver.box.width, sliver.box.ascent], [1291, 0.3]);
});

test('본문을 개체 둘레에 다시 놓을 때 검증된 빈 줄만 쪽 끝에 숨긴다', () => {
  const source = {
    ...line(1),
    text: '',
    endUnit: 0,
    paragraphSource: { section: 0, paragraph: 1, text: '' },
  };
  const place = (hide, override = {}, eligible = true) =>
    paginateBodyRows(
      [line(0, 95), source, line(2)],
      { ...setting, hide_first_empty_line: hide },
      flows.map((f) => ({ ...f, empty_line_eligible: eligible && f.paragraph === 1 })),
      {
        measurePositionedRow: (original, row) =>
          original.paragraph !== 1
            ? row
            : {
                ...row,
                positionedFragments: [
                  {
                    ...line(1),
                    text: '',
                    endUnit: 0,
                    width: 300,
                    paragraphX: 7,
                    boundaries: [{ unit: 0, x: 0 }],
                    ...override,
                  },
                ],
              },
      },
    );
  const hidden = place(true);
  assert.equal(hidden.state, 'paginated');
  assert.deepEqual(
    hidden.rows.map((r) => [r.pageOrdinal, r.height]),
    [
      [0, 95],
      [0, 0],
      [1, 16],
    ],
  );
  assert.equal(hidden.rows[1].hiddenEmptyLine, true);
  assert.equal(hidden.rows[1].paragraphX, 7);
  assert.deepEqual(hidden.rows[1].boundaries, [{ unit: 0, x: 0 }]);
  assert.equal(hidden.spatialRows, true);
  for (const kept of [
    place(false),
    place(true, {}, false),
    place(true, { sourceObjectAnchor: true }),
  ]) {
    assert.equal(kept.rows[1].pageOrdinal, 1);
    assert.equal(kept.rows[1].height, 16);
  }
  assert.equal(place(true, { boundaries: [] }).error, 'InvalidPositionedRowFragments');
  assert.equal(place(true, { paragraph: 2 }).error, 'InvalidPositionedRowFragments');
});

test('the space below a paragraph ends with its page, and an empty line is hidden with its space', () => {
  const gap = (paragraph, height) => ({ kind: 'gap', text: '', section: 0, paragraph, height });
  const lines = places([line(0, 50), line(1, 40), gap(1, 20), gap(2, 5), line(2), line(3)]);
  assert.deepEqual(
    lines.places.filter(([paragraph]) => paragraph > 1),
    [
      [2, 1, 0],
      [2, 1, 5],
      [3, 1, 21],
    ],
  );
  const empty = { ...line(2), text: '', endUnit: 0, boundaries: [{ unit: 0, x: 0 }] };
  const hiding = paginateBodyRows(
    [line(0, 50), line(1, 40), gap(2, 5), empty, line(3)],
    { ...setting, hide_first_empty_line: true },
    flows.map((item) => ({ ...item, empty_line_eligible: true })),
  );
  assert.deepEqual(
    hiding.rows.map((row) => [row.paragraph, row.pageOrdinal, row.hiddenEmptyLine === true]),
    [
      [0, 0, false],
      [1, 0, false],
      [2, 0, true],
      [3, 1, false],
    ],
  );
});

test('각주가 든 단의 마지막 글자 뒤 간격과 숨긴 빈 줄은 각주 자리를 차지하지 않는다', () => {
  const note = {
    kind: 'footnote',
    section: 0,
    hostParagraph: 1,
    anchorUnit: 0,
    noteNode: 9,
    width: 500,
    height: 10,
    rows: [line(8, 10, 0)],
  };
  const columnBottom = noteColumnBottom([{ note, top: 1, unit: 0 }], () => ({
    overhead: 5,
    between: 3,
  }));
  const empty = { ...line(2), text: '', endUnit: 0, boundaries: [{ unit: 0, x: 0 }] };
  const rows = [line(0, 70), line(1, 35), empty, line(3)];
  const run = (bottom) =>
    paginateBodyRows(
      rows,
      { ...setting, hide_first_empty_line: true },
      flows.map((item) => ({ ...item, empty_line_eligible: true })),
      { columnBottom: bottom },
    );
  const result = run(columnBottom);
  assert.equal(result.state, 'paginated', result.error);
  assert.deepEqual(
    result.rows.map((r) => [r.pageOrdinal, r.hiddenEmptyLine === true]),
    [
      [0, false],
      [0, false],
      [0, true],
      [1, false],
    ],
  );
  const page = result.pages[0];
  assert.equal(bodyPageOccupiedBottom(result, page).shown - page.page.y, 80);
  const column = result.pages[1].columns[0];
  assert.equal(
    columnBottom(line(4), { column, pageOrdinal: 1, columnOrdinal: 0, placedRows: result.rows }),
    column.y + column.height,
  );
  const shift = (row, { column }) => column.y + column.height - (row.hiddenEmptyLine ? 25 : 0);
  assert.equal(run(shift).error, 'PageColumnReservationOverflow');
  const invalid = (row, { column }) => (row.hiddenEmptyLine ? NaN : column.y + column.height);
  assert.equal(run(invalid).error, 'InvalidPageColumnBottom');
});

test('HWPX 그림 묶음을 피하는 본문에도 각주가 예약한 단 아래쪽을 적용한다', () => {
  const paragraphs = Array.from({ length: 4 }, (_, paragraph) => ({
    section: 0,
    paragraph,
    text: paragraph === 0 ? '\ufffc가' : '나',
  }));
  const source = {
    container_node: 7,
    group_context: null,
    has_caption: false,
    caption: null,
    geometry: {
      width: 3000,
      height: 1500,
      width_relative: 4,
      height_relative: 2,
      treat_as_character: false,
      horizontal_offset: 0,
      vertical_offset: 0,
    },
    position: { relations: [0, 0, 0, 0], flags: [false, false, true, false] },
    flow: { text_wrap: 1, text_flow: 0, z_order: 1, outside_margins: [0, 0, 0, 0] },
    shape_children: [{ node: 9, kind: 'rectangle' }],
  };
  const anchor = { section: 0, hostParagraph: 0, anchorUnit: 0 };
  const content = {
    format: 'hwpx',
    pageSettings: [{ ...setting, height: 8400, section_ordinal: 0 }],
    paragraphs,
    paragraphFlows: paragraphs.map((p) => ({
      ...flow(p.paragraph),
      host: 'body',
      column_declaration: null,
    })),
    pictures: [],
    containers: [{ ...anchor, containerNode: 7, source }],
    rectangles: [
      {
        ...anchor,
        drawingNode: 9,
        source: {
          stroke: { style: 0 },
          paint: { shadow_type: 0, shadow: null },
          group_context: { parent_container: 7, root_anchor: 7, depth: 1 },
          rendering_corners: [
            [0, 0],
            [3000, 0],
            [3000, 1500],
            [0, 1500],
          ],
        },
      },
    ],
  };
  const run = (columnBottom) =>
    layoutPageContent(content, (text) => ({ width: text.length * 10, height: 20 }), 200, {
      columnBottom,
    });
  const note = {
    kind: 'footnote',
    section: 0,
    hostParagraph: 0,
    anchorUnit: 1,
    height: 18,
    width: 500,
    noteNode: 11,
    rows: [line(8, 18, 0)],
  };
  const reserve = createFootnoteColumnReservation(
    [note],
    {
      state: 'selected',
      kind: 'footnote',
      section: 0,
      aboveLine: 0,
      belowLine: 0,
      betweenNotes: 0,
    },
    0,
  );
  const layout = run(reserve.columnBottom);
  assert.equal(layout.state, 'paginated', layout.error);
  assert.deepEqual(
    layout.rows.map((row) => row.pageOrdinal),
    [0, 0, 1, 1],
  );
  assert.equal(layout.placedContainers[0].pageOrdinal, 0);
  assert.deepEqual(
    run().rows.map((row) => row.pageOrdinal),
    [0, 0, 0, 1],
  );
  assert.equal(run(() => 100).error, 'UnsupportedFloatingGroupReservations');
});

test('the space given up for a deferred table returns only to its preceding line', () => {
  const table = {
    kind: 'gap',
    section: 0,
    paragraph: 1,
    height: 60,
    tableIndex: 0,
    bandOrdinal: 0,
    deferral: { line: null, restoreSpacing: 3 },
  };
  const before = line(1, 13);
  const after = line(1);
  const result = places([line(0, 48), before, table, after, line(2)]);
  assert.deepEqual(result.places, [
    [0, 0, 0],
    [1, 0, 48],
    [1, 0, 64],
    [1, 1, 0],
    [2, 0, 80],
  ]);
  assert.equal(result.page.rows[1].height, 16);
  assert.equal(before.height, 13);
  assert.equal(places([line(0, 48), table, after]).places.at(-1)[2], 48);
  assert.equal(places([before, table, after]).page.rows[0].height, 13);
});
