import test from 'node:test';
import { projectFloatingObjectPage } from '../../web/preview/ole-page-projection.mjs';
import assert from 'node:assert/strict';
import { inlineEllipseLabels } from '../../web/preview/inline-ellipse-labels.mjs';
import { updatePageLayoutStatus } from '../../web/preview/page-layout-status.mjs';
import { projectCellPageCuts } from '../../web/preview/table-cell-page-projection.mjs';
import { planPageableCellCuts } from '../../web/preview/pageable-cell-cuts.mjs';
import { planCellPageCuts } from '../../web/preview/table-cell-page-cuts.mjs';
import { planMeasuredCellCuts } from '../../web/preview/table-measured-cell-cuts.mjs';
import { nestedItemPageSlice } from '../../web/preview/nested-item-page-slice.mjs';
import { sourceTableRowHorizontals } from '../../web/preview/source-table-row-horizontals.mjs';
import { captionedPictureFrames } from '../../web/preview/captioned-picture-frames.mjs';
import { inlinePictureIndex } from '../../web/preview/picture-inline.mjs';
import { inlinePictureRowPlacement } from '../../web/preview/inline-picture-row-placement.mjs';
import { layoutPlacedObjectText } from '../../web/preview/placeholder-text-layout.mjs';
import {
  alignCellsToObjects,
  tablesWithObjectRoom,
} from '../../web/preview/cell-object-alignment.mjs';
import { runsPastPage } from '../../web/preview/page-row-extents.mjs';

const options = { origin: { x: 0, y: 0 }, padding: { left: 0, right: 0, top: 0, bottom: 0 } };
const line = (listNode, paragraph, y, height) => ({
  kind: 'text',
  section: 0,
  tableNode: 1,
  listNode,
  paragraph,
  text: '가',
  startUnit: 0,
  endUnit: 1,
  y,
  height,
  textTop: 0,
  textHeight: height,
});
// Two cells of one row whose lines never end at the same height.
const staggered = () => {
  const cells = [2, 3].map((listNode, column) => ({
    listNode,
    row: 0,
    column,
    rowSpan: 1,
    columnSpan: 1,
    paragraphs: [listNode * 10],
  }));
  const flow = (listNode, first) => {
    const rows = [line(listNode, listNode * 10, 0, first)];
    while (rows.at(-1).y + rows.at(-1).height < 200)
      rows.push(line(listNode, listNode * 10, rows.at(-1).y + rows.at(-1).height, 20));
    return { rows, height: rows.at(-1).y + rows.at(-1).height };
  };
  const flows = new Map([
    [2, flow(2, 20)],
    [3, flow(3, 30)],
  ]);
  const height = Math.max(...[...flows.values()].map((item) => item.height));
  return {
    table: { section: 0, tableNode: 1, rows: 1, columns: 2, cells },
    measured: {
      state: 'measured',
      flows,
      grid: {
        width: 200,
        height,
        rows: [height],
        cells: cells.map((cell, index) => ({
          listNode: cell.listNode,
          x: index * 100,
          y: 0,
          width: 100,
          height,
        })),
      },
    },
  };
};

test('cells whose lines do not line up each move their own next line to the page', () => {
  const { table, measured } = staggered();
  assert.equal(planMeasuredCellCuts(table, measured, 100, options).error, 'TableCellLineTooTall');
  const plan = planPageableCellCuts(table, measured, 100, options);
  assert.equal(plan.state, 'planned');
  assert.ok(plan.fragments.every((fragment) => fragment.height <= 100));
  assert.ok(plan.measured.grid.height > measured.grid.height);
  assert.equal(plan.measured.grid.rows[0], plan.measured.grid.height);
  for (const { start } of plan.fragments)
    for (const flow of plan.measured.flows.values())
      for (const row of flow.rows) assert.ok(row.y >= start || row.y + row.height <= start + 1e-9);
  // The measurement that came in stays as it was.
  assert.equal(measured.flows.get(3).rows[4].y, 90);
});

test('a table that ordinary cuts divide keeps its measurement', () => {
  const { table, measured } = staggered();
  measured.flows.set(3, measured.flows.get(2) && { ...measured.flows.get(3), rows: [], height: 0 });
  const plan = planPageableCellCuts(table, measured, 100, options);
  assert.equal(plan.state, 'planned');
  assert.equal(plan.measured, undefined);
});

test('a shared row edge does not paint another cell on either side of a page cut', () => {
  const project = (delta) => {
    const { table, measured } = staggered();
    const cut = 0.3;
    table.rows = 2;
    table.columns = 1;
    measured.grid.height = 1;
    measured.grid.rows = [cut, 1 - cut];
    for (const [i, cell] of table.cells.entries()) {
      Object.assign(cell, { column: 0, row: i });
      measured.flows.set(cell.listNode, { height: 0, rows: [] });
      const y = i ? cut - delta : 0;
      Object.assign(measured.grid.cells[i], { x: 0, y, height: i ? 1 - y : cut + delta });
    }
    const fragments = [
      { start: 0, end: cut, height: cut },
      { start: cut, end: 1, height: 1 - cut },
    ];
    const placements = [0, 1].map((pageOrdinal) => ({
      x: 0,
      y: 0,
      pageOrdinal,
      cutInsets: { top: 2, bottom: 3 },
    }));
    const result = projectCellPageCuts(
      table,
      measured,
      { state: 'planned', fragments },
      placements,
      options,
    );
    assert.equal(result.state, 'placed', result.error);
    return result.boxes.map(
      ({ listNode, pageOrdinal, continuesBefore, continuesAfter, height }) => [
        listNode,
        pageOrdinal,
        continuesBefore,
        continuesAfter,
        height,
      ],
    );
  };
  const step = 0.1 + 0.2 - 0.3;
  assert.deepEqual(project(step), project(0));
  const split = project(1 / 75);
  assert.equal(split.length, 4);
  assert.deepEqual(split[1].slice(0, 4), [3, 0, false, true]);
  assert.deepEqual(split[2].slice(0, 4), [2, 1, true, false]);
});

function outerCell(rows, boxes, height = 160) {
  const cell = { listNode: 2, row: 0, column: 0, rowSpan: 1, columnSpan: 1, paragraphs: [20, 21] };
  const table = { section: 0, tableNode: 1, rows: 1, columns: 1, cells: [cell] };
  const measured = {
    state: 'measured',
    flows: new Map([[2, { rows, boxes, height }]]),
    grid: {
      width: 100,
      height,
      rows: [height],
      cells: [{ ...cell, x: 0, y: 0, width: 100, height }],
    },
  };
  return { table, measured };
}

const inside = (y, height, listNode = 4) => ({
  section: 0,
  tableNode: 3,
  listNode,
  x: 0,
  y,
  width: 100,
  height,
});
const margins = { ...options, repeatedMargins: { top: 0, bottom: 0, lineMargins: 0 } };

test('중첩 표를 가진 셀에서 다음 문단 위 간격은 해당 첫 줄과 함께 넘긴다', () => {
  const gap = { ...line(2, 21, 80, 15), kind: 'gap', paragraphBefore: true };
  const text = line(2, 21, 95, 15);
  const cut = (first, space = gap, capacity = 100) => {
    const { table, measured } = outerCell([line(2, 20, 0, 80), space, first], [inside(130, 20)]);
    const result = planMeasuredCellCuts(table, measured, capacity, margins);
    assert.equal(result.state, 'planned', result.error);
    return result.fragments[0].end;
  };
  assert.equal(cut(text), 80);
  // Allow space for the seam below the row.
  assert.ok(cut(text, gap, 112) >= 110);
  assert.equal(cut({ ...text, startUnit: 2 }), 95);
  assert.equal(cut(text, { ...gap, paragraph: 20 }), 95);
  assert.equal(cut(text, { ...gap, paragraphBefore: false }), 95);
});

test('한 쪽에 들어가는 인라인 표는 안쪽 행 경계에서 나누지 않는다', () => {
  const host = {
    ...line(2, 21, 70, 60),
    text: '\ufffc',
    textHeight: 10,
    inlineTables: [{ tableNode: 3, unit: 0 }],
  };
  const { table, measured } = outerCell(
    [line(2, 20, 0, 70), host],
    [inside(70, 30), inside(100, 30, 5)],
  );
  const result = planMeasuredCellCuts(table, measured, 110, margins);
  assert.equal(result.state, 'planned', result.error);
  assert.deepEqual(
    result.fragments.map((v) => [v.start, v.end]),
    [
      [0, 70],
      [70, 160],
    ],
  );
});

test('중첩 표 테두리의 누적 오차만 허용하고 실제로 잘리는 셀은 거절한다', () => {
  const end = 99.99999999999999;
  const project = (height) => {
    const { table, measured } = outerCell([], [inside(70, height)]);
    const fragments = [
      { start: 0, end, height: end },
      { start: end, end: 160, height: 160 - end },
    ];
    return projectCellPageCuts(
      table,
      measured,
      { state: 'planned', fragments },
      fragments.map((_, pageOrdinal) => ({ x: 0, y: 0, pageOrdinal })),
      options,
    );
  };
  const value = project(30);
  assert.equal(value.state, 'placed', value.error);
  assert.deepEqual(
    value.boxes.filter((v) => v.tableNode === 3).map((v) => v.pageOrdinal),
    [0],
  );
  assert.equal(project(30 + 1 / 75).error, 'SplitNestedCellContent');
});

test('a page shows its part of a nested box and a line appears once', () => {
  const box = { y: 0, height: 300 };
  assert.deepEqual(nestedItemPageSlice(box, 0, 100, 200), {
    y: 100,
    height: 100,
    continuesBefore: true,
    continuesAfter: true,
  });
  assert.equal(nestedItemPageSlice(box, 0, 300, 400), null);
  const host = { ...line(2, 20, 0, 300), text: '\ufffc', textHeight: 300 };
  assert.equal(nestedItemPageSlice(host, 0, 0, 100).height, 100);
  assert.equal(nestedItemPageSlice(host, 0, 100, 200), null);
  // Text beside the table stands at the end of the line, on the last page.
  const mixed = { ...host, text: '글\ufffc', textTop: 280, textHeight: 20 };
  assert.equal(nestedItemPageSlice(mixed, 0, 0, 100), null);
  assert.equal(nestedItemPageSlice(mixed, 0, 200, 300).textTop, 80);
});

test('the first row of a spanning cell decides where it stands', () => {
  const cell = (listNode, row, column, width, rowSpan = 1) => ({
    listNode,
    row,
    column,
    rowSpan,
    columnSpan: 1,
    width,
  });
  const table = {
    rows: 2,
    columns: 3,
    cells: [
      cell(1, 0, 0, 1000),
      cell(2, 0, 1, 1000, 2),
      cell(3, 0, 2, 1000),
      cell(4, 1, 0, 900),
      cell(5, 1, 2, 1100),
    ],
  };
  assert.equal(sourceTableRowHorizontals(table).error, 'ConflictingSourceSpanningCellPosition');
  const settled = sourceTableRowHorizontals(table, { settleSpans: true });
  assert.deepEqual(
    settled.cells.map((item) => item.x),
    [0, 1000, 2000, 0, 2000],
  );
});

const picture = (side) => ({
  section: 0,
  pictureNode: 9,
  paragraph: 0,
  anchorUnit: 0,
  state: 'located',
  owner: { paragraph: 0, anchorNode: 9, anchorUnit: 0 },
  geometry: {
    width: 7500,
    height: 3750,
    widthRelative: 4,
    heightRelative: 2,
    treatAsCharacter: true,
    horizontalOffset: 0,
    verticalOffset: 0,
  },
  flow: { textWrap: 1, textFlow: 0, zOrder: 0, outsideMargins: [0, 0, 0, 0] },
  crop: { clip: [0, 0, 7500, 3750] },
  transform: { identity: true },
  caption: {
    caption_node: 10,
    list_node: 11,
    side,
    full_size: false,
    width: 8504,
    gap: 750,
    last_width: 7500,
    text_direction: 0,
    line_wrap: 0,
    vertical_alignment: 0,
  },
});
const captioned = (side) => ({
  format: 'hwpx',
  paragraphs: [
    { section: 0, paragraph: 0, text: '\ufffc' },
    {
      section: 0,
      paragraph: 1,
      text: '그림 1',
      drawingCaption: { drawingNode: 9, captionNode: 10, listNode: 11 },
    },
  ],
  paragraphFlows: [0, 1].map((paragraph) => ({ section: 0, paragraph })),
  pictures: [picture(side)],
});
const measure = (text) => ({ width: text.length * 8, height: 16 });

test('a picture on a line shares one box with the caption above or below it', () => {
  for (const [side, offset] of [
    [2, 26],
    [3, undefined],
  ]) {
    const content = captioned(side),
      frames = captionedPictureFrames(content, measure, 100);
    assert.deepEqual(
      frames.content.paragraphs.map((row) => row.paragraph),
      [0],
    );
    assert.equal(frames.content.paragraphFlows.length, 1);
    const [framed] = inlinePictureIndex(frames.content).values();
    assert.equal(framed.height, 50 + 26);
    const row = {
      kind: 'text',
      section: 0,
      paragraph: 0,
      text: '\ufffc',
      startUnit: 0,
      endUnit: 1,
      x: 20,
      y: 100,
      height: 76,
      textTop: 0,
      textHeight: 76,
      pageOrdinal: 0,
      columnOrdinal: 0,
      boundaries: [
        { unit: 0, x: 0 },
        { unit: 1, x: 100 },
      ],
    };
    const done = frames.complete({ rows: [row] });
    assert.equal(done.rows[0].inlineObjectOffsets?.[0], offset);
    const [item] = inlinePictureIndex(content).values();
    assert.equal(inlinePictureRowPlacement(item, done.rows[0], 0).origin.y, 100 + (offset ?? 0));
    const caption = done.rows.find((entry) => entry.pictureNode === 9);
    assert.equal(caption.text, '그림 1');
    assert.equal(caption.y, side === 2 ? 100 : 160);
  }
  assert.equal(captionedPictureFrames({ ...captioned(2), pictures: [] }, measure, 100), null);
});

const boxed = (text) => ({
  paragraphs: [
    { section: 0, paragraph: 0, text: '\ufffc' },
    {
      section: 0,
      paragraph: 1,
      text,
      drawingText: { drawingNode: 40, textNode: 41, listNode: 42 },
    },
  ],
  paragraphFlows: [
    {
      section: 0,
      paragraph: 1,
      host: 'drawing',
      top_level: false,
      column_declaration: null,
    },
  ],
});

test('the text of an object goes into the place the page gave it', () => {
  const shape = {
    section: 0,
    drawingNode: 40,
    hostParagraph: 0,
    anchorUnit: 0,
    source: {
      group_context: null,
      paint: {},
      text: {
        list_node: 42,
        margin_present: true,
        margins: [0, 0, 0, 0],
        text_direction: 0,
        line_wrap: 0,
        vertical_alignment: 0,
      },
    },
  };
  const object = {
    id: '0:40',
    section: 0,
    node: 40,
    kind: 'drawings',
    paragraph: 0,
    anchorUnit: 0,
    source: { geometry: { treat_as_character: false }, flow: { text_wrap: 3, z_order: 1 } },
    texts: [shape],
  };
  const layout = {
    rows: [
      {
        kind: 'text',
        section: 0,
        paragraph: 0,
        startUnit: 0,
        endUnit: 1,
        text: '\ufffc',
        referenceBoxes: { paper: {} },
      },
    ],
  };
  const place = {
    object,
    rectangle: { x: 50, y: 60, width: 100, height: 40 },
    pageOrdinal: 2,
  };
  const done = layoutPlacedObjectText(boxed('글'), [place], layout, measure, 100);
  assert.equal(done.missing.size, 0);
  const row = done.layout.rows.find((item) => item.drawingNode === 40);
  assert.deepEqual([row.text, row.x, row.y, row.pageOrdinal], ['글', 50, 60, 2]);
  assert.deepEqual(done.layout.placedDrawings[0].rectangle, place.rectangle);
  const lost = layoutPlacedObjectText(
    boxed('글'),
    [{ object, rectangle: null }],
    layout,
    measure,
    100,
  );
  assert.deepEqual([...lost.missing], ['0:40']);
});

test('a centred cell makes room for an object and centres both together', () => {
  const page = { x: 0, y: 0, width: 500, height: 700 };
  const content = {
    paragraphs: [
      { section: 0, paragraph: 1, text: '\ufffc', tableCell: { tableNode: 1, listNode: 2 } },
    ],
    tables: [
      {
        section: 0,
        tableNode: 1,
        cells: [
          {
            listNode: 2,
            height: 1500,
            sourceVerticalAlignment: 1,
            sourceMargin: { has_margin: true, margin: [0, 0, 150, 150] },
          },
        ],
        sourceGeometry: { in_margin: [0, 0, 150, 150] },
      },
    ],
  };
  const object = {
    section: 0,
    node: 7,
    paragraph: 1,
    anchorUnit: 0,
    inCell: true,
    source: {
      geometry: {
        width: 3000,
        height: 3000,
        width_relative: 4,
        height_relative: 2,
        treat_as_character: false,
        horizontal_offset: 0,
        vertical_offset: 0,
      },
      position: { flags: [false, true, false, false], relations: [2, 3, 0, 0] },
      flow: { text_wrap: 3, text_flow: 0, z_order: 0, outside_margins: [0, 0, 0, 0] },
    },
  };
  const layout = (height) => ({
    state: 'paginated',
    pages: [{ ordinal: 0, section: 0, paper: page, page }],
    boxes: [{ section: 0, tableNode: 1, listNode: 2, x: 10, y: 100, width: 200, height }],
    rows: [
      {
        ...line(2, 1, 100 + (height - 10) / 2, 10),
        text: '\ufffc',
        x: 10,
        width: 200,
        pageOrdinal: 0,
        columnOrdinal: 0,
        boundaries: [
          { unit: 0, x: 0 },
          { unit: 1, x: 0 },
        ],
        referenceBoxes: { paper: page, page, column: page },
      },
    ],
  });
  const indented = layout(44);
  indented.rows[0].paragraphReferenceX = 4;
  const place = (cellColumnLeft) =>
    projectFloatingObjectPage(
      {
        ...object,
        state: 'located',
        source: {
          ...object.source,
          cellColumnLeft,
          geometry: { ...object.source.geometry, horizontal_offset: 0xffffffb5 },
        },
      },
      content.paragraphs,
      indented,
    ).rectangle;
  assert.deepEqual(place(true), { x: 9, y: 117, width: 40, height: 40 });
  assert.deepEqual(place(false), { x: 13, y: 117, width: 40, height: 40 });
  const tables = tablesWithObjectRoom(content, [object], layout(20));
  assert.equal(tables[0].cells[0].height, 3300);
  assert.equal(tablesWithObjectRoom(content, [object], layout(44)), null);
  const aligned = alignCellsToObjects(content, [object], layout(44));
  assert.equal(aligned.rows[0].y, 102);
  assert.equal(content.tables[0].cells[0].height, 1500);
  // One that keeps the text off its lines pushes what follows below it and its margin.
  content.paragraphs.push({ ...content.paragraphs[0], paragraph: 2, text: '글' });
  const flow = { ...object.source.flow, text_wrap: 1, outside_margins: [0, 0, 0, 75] };
  const block = { ...object, source: { ...object.source, flow } };
  const two = layout(54);
  two.rows.push({ ...two.rows[0], paragraph: 2, text: '글', y: two.rows[0].y + 10 });
  const pushed = alignCellsToObjects(content, [block], two);
  assert.deepEqual(
    pushed.rows.map((row) => row.y),
    [106.5, 147.5],
  );
});

test('a line with an object may run past a page that lets tables do so', () => {
  const boxes = { page: { height: 100 }, paper: { wideTables: true } };
  const row = { kind: 'text', height: 200, textHeight: 200, textTop: 0 };
  assert.equal(runsPastPage({ ...row, text: '\ufffc' }, boxes), true);
  assert.equal(runsPastPage({ ...row, text: '글' }, boxes), false);
  assert.equal(runsPastPage({ ...row, text: '\ufffc' }, { ...boxes, paper: {} }), false);
});

test('a line ending at the accumulated height stays in its cell and real overflow is refused', () => {
  const height = 255.59999999999997;
  const band = Object.freeze({ start: 230.04, end: 255.6 });
  const result = planCellPageCuts(height, [band], height);
  assert.equal(result.state, 'planned', result.error);
  assert.equal(result.fragments[0].end, height);
  for (const bad of [
    { start: height, end: 255.6 },
    { ...band, end: height + 1 / 75 },
  ])
    assert.equal(planCellPageCuts(height, [bad], height).error, 'InvalidTableCellCuts');
  const { table, measured } = staggered();
  for (const [id, flow] of measured.flows) {
    flow.rows = [line(id, id * 10, 230.04, 25.56)];
    flow.height = 255.6;
  }
  measured.grid.height = height;
  measured.grid.rows = [height];
  for (const cell of measured.grid.cells) cell.height = height;
  const projected = projectCellPageCuts(
    table,
    measured,
    result,
    [{ x: 0, y: 0, pageOrdinal: 0 }],
    options,
  );
  assert.equal(projected.state, 'placed', projected.error);
  assert.deepEqual(
    projected.rows.map((row) => row.paragraph),
    [20, 30],
  );
});

test('a large table indexes overlapping fragments in source order within the inspection limit', () => {
  const cells = Array.from({ length: 64 }, (_, id) => ({
    row: (id * 13) % 64,
    column: 0,
    rowSpan: 1,
    columnSpan: 1,
    listNode: id + 1,
    paragraphs: [],
  }));
  cells.push({ row: 0, column: 1, rowSpan: 64, columnSpan: 1, listNode: 65, paragraphs: [] });
  const table = { section: 0, tableNode: 1, rows: 64, columns: 2, cells };
  const measured = {
    state: 'measured',
    flows: new Map(cells.map((c) => [c.listNode, { height: 0, rows: [] }])),
    grid: {
      width: 100,
      height: 640,
      rows: Array(64).fill(10),
      cells: cells.map((c) => ({
        x: 50 * c.column,
        y: 10 * c.row,
        width: 50,
        height: 10 * c.rowSpan,
        listNode: c.listNode,
      })),
    },
  };
  const fragments = Array.from({ length: 64 }, (_, i) => ({
    start: i * 10,
    end: (i + 1) * 10,
    height: 10,
  }));
  const placements = fragments.map((_, pageOrdinal) => ({
    x: 0,
    y: pageOrdinal * 20,
    pageOrdinal,
  }));
  const project = (maxInspections) =>
    projectCellPageCuts(table, measured, { state: 'planned', fragments }, placements, {
      ...options,
      maxInspections,
    });
  const scan = project(20000);
  assert.equal(scan.state, 'placed', scan.error);
  assert.equal(scan.boxes.length, 128);
  assert.deepEqual(project(1200), scan);
  assert.equal(project(20).error, 'CellPageProjectionLimit');
});

test('a cell ring and its single-letter ellipse retain a visible label and a placement warning', () => {
  const rectangle = { x: 20, y: 30, width: 20, height: 20 };
  const paragraph = {
    section: 0,
    paragraph: 0,
    text: '\ufffc',
    tableCell: { tableNode: 1, listNode: 2 },
  };
  const label = {
    section: 0,
    paragraph: 1,
    text: '가',
    drawingText: { drawingNode: 30, textNode: 31, listNode: 32 },
    paragraphShape: { spacingFormat: 'hwpx', alignment: 0 },
  };
  const root = {
    section: 0,
    containerNode: 10,
    source: {
      container_node: 10,
      group_context: null,
      geometry: {
        width: 1500,
        height: 1500,
        width_relative: 4,
        height_relative: 2,
        treat_as_character: true,
      },
      flow: { text_wrap: 1, z_order: 1 },
    },
  };
  const ellipse = (node, style) => ({
    section: 0,
    source: {
      node,
      sourceOnly: true,
      owner: { paragraph: 1, anchor_node: 10, anchor_unit: 0 },
      common: {
        group_context: { depth: 1, parent_container: 10, root_anchor: 10 },
        flow: { z_order: 0 },
        rendering: {
          matrix: [1, 0, 0, 0, 1, 0],
          angle: 0,
          flip: [false, false],
          reverse: null,
          matrix_error: null,
        },
        paint: { fill_node: null, shadow_type: 0, shadow: null },
        stroke: { style, width: 40, color: 0 },
        stroke_style: style,
        stroke_error: null,
      },
      geometry: {
        has_arc_properties: '0',
        arc_type: 'NORMAL',
        points: [
          { x: 750, y: 750 },
          { x: 1500, y: 750 },
          { x: 750, y: 0 },
        ],
      },
    },
  });
  const content = {
    format: 'hwpx',
    paragraphs: [paragraph, label],
    containers: [root],
    ellipses: [ellipse(20, 1), ellipse(30, 0)],
    drawingTextSnapshotErrors: [
      { section: 0, drawingNode: 30, error: 'UnsupportedDrawingTextAnchor' },
    ],
  };
  const layout = {
    state: 'paginated',
    pages: [{}],
    rows: [
      {
        ...paragraph,
        ...rectangle,
        kind: 'text',
        startUnit: 0,
        endUnit: 1,
        pageOrdinal: 0,
        inlineGroupPlacements: [
          { section: 0, paragraph: 0, objectNode: 10, unit: 0, pageOrdinal: 0, rectangle },
        ],
      },
    ],
    objectPlaceholders: [
      {
        section: 0,
        paragraph: 0,
        node: 10,
        nodes: [10, 20, 30],
        kind: 'containers',
        inCell: true,
        pageOrdinal: 0,
        anchorUnit: 0,
        rectangle,
      },
    ],
  };
  const before = structuredClone({ content, layout });
  const measure = () => ({ width: 10, height: 12 });
  const hwp5 = {
    ...content,
    format: 'hwp5',
    hwp5EllipseLabels: [
      { section: 0, paragraph: 1, group: 10, ring: ellipse(20, 1), drawingNode: 30, listNode: 32 },
    ],
  };
  const h5result = inlineEllipseLabels(hwp5, layout, measure);
  assert.deepEqual(
    h5result.rows.map((r) => r.text),
    ['\ufffc', '가'],
  );
  assert.equal(h5result.placedEllipses[0].node, 20);
  assert.equal(h5result.rows.at(-1).approximateEllipseLabel, true);
  assert.deepEqual(inlineEllipseLabels(hwp5, h5result, measure), h5result);
  assert.deepEqual(inlineEllipseLabels(hwp5, layout, measure, 1).rows, layout.rows);
  const repeated = {
    ...layout,
    objectPlaceholders: layout.objectPlaceholders.concat(layout.objectPlaceholders),
  };
  assert.deepEqual(inlineEllipseLabels(hwp5, repeated, measure).rows, layout.rows);
  const result = inlineEllipseLabels(content, layout, measure);
  assert.equal(result.placedEllipses?.[0]?.node, 20);
  const row = result.rows.at(-1);
  assert.deepEqual(
    [row.text, row.drawingNode, row.x, row.y, row.pageOrdinal, row.approximateEllipseLabel],
    ['가', 30, 25, 34, 0, true],
  );
  const notice = {};
  updatePageLayoutStatus(notice, result);
  assert.match(notice.textContent, /타원 글자 1개/);
  assert.deepEqual({ content, layout }, before);
  assert.equal(inlineEllipseLabels(content, result, measure), result);
  assert.equal(inlineEllipseLabels(content, layout, measure, 1), layout);
  assert.equal(
    inlineEllipseLabels(content, layout, () => ({ width: 40, height: 12 })),
    layout,
  );
  for (const change of [
    (c) => (c.paragraphs[1].text += '나'),
    (c) => (c.paragraphs[1].clipped = true),
    (c) => (c.drawingTextSnapshotErrors[0].error = 'MissingSource'),
    (c) => (c.ellipses[0].source.owner.anchor_unit = 1),
    (c) => (c.ellipses[0].source.common.rendering.matrix[2] = 600),
    (c) => c.paragraphs.push({ ...label, paragraph: 2 }),
    (c) => c.ellipses.pop(),
    (c) => c.containers.push(root),
  ]) {
    const sample = structuredClone(content);
    change(sample);
    assert.equal(inlineEllipseLabels(sample, layout, measure), layout, String(change));
  }
});
