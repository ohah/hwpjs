import { drawingCellCollisionScope } from '../../web/preview/drawing-cell-collision-scope.mjs';
import { restrictDrawingLayout } from '../../web/preview/drawing-restricted-layout.mjs';
import { paperTextboxOverlay } from '../../web/preview/paper-textbox-overlay.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { decodeTableGeometry } from '../../js/hwpx-table-geometry.mjs';
import { measureTableCells } from '../../web/preview/table-cell-measurement.mjs';
import { projectPaperTablePage } from '../../web/preview/paper-table-page-projection.mjs';
import { rowPageClipContains } from '../../web/preview/row-page-clip.mjs';

const area = { x: 20, y: 20, width: 500, height: 600 };
const page = { ordinal: 0, section: 0, paper: area, page: area, columns: [area] };
function documentTable(flag, changed = false) {
  const source = {
    geometry: {
      width: 7200,
      height: 4500,
      width_relative: 4,
      height_relative: 2,
      horizontal_offset: 1500,
      vertical_offset: 3000,
      treat_as_character: false,
    },
    vertical_relative: 0,
    horizontal_relative: 0,
    vertical_alignment: 0,
    horizontal_alignment: 0,
    text_wrap: 1,
    text_flow: 0,
    flow_with_text: true,
    hold_anchor: false,
    allow_overlap: false,
    affect_line_spacing: false,
    in_margin: [0, 0, 0, 0],
    out_margin: [0, 0, 0, 0],
    size_protected: flag,
  };
  return {
    section: 0,
    tableNode: 8,
    rows: 2,
    columns: 1,
    pagination: { page_break: 'cell', repeat_header: false },
    sourceGeometry: decodeTableGeometry(new TextEncoder().encode(JSON.stringify(source))),
    stated: { height: 60, number: () => (changed ? null : 42) },
    cells: [0, 1].map((i) => ({
      row: i,
      column: 0,
      rowSpan: 1,
      columnSpan: 1,
      listNode: 9 + i,
      width: 7200,
      height: i ? 3000 : 1500,
      paragraphs: [i],
      sourceMargin: { has_margin: false },
      sourceVerticalAlignment: 1,
    })),
  };
}
const paragraphs = ['긴 문장은 여러 줄로 표시하고 다음 행을 밀어내지 않는다.', '끝'].map(
  (text, paragraph) => ({
    section: 0,
    paragraph,
    text,
    editable: true,
    tableCell: { tableNode: 8, listNode: 9 + paragraph },
  }),
);
function project(table) {
  const measured = measureTableCells(
    table,
    paragraphs,
    (text) => ({ width: text.length * 10, height: 16 }),
    { origin: { x: 0, y: 0 }, padding: 'source' },
  );
  assert.equal(measured.state, 'measured', measured.error);
  const result = projectPaperTablePage(table, measured, page);
  assert.equal(result.state, 'paper-projected', result.error);
  return { result, measured };
}

test('용지에 크기를 고정한 표는 셀 높이 안에서만 그리되 모든 글줄을 보존한다', () => {
  const table = documentTable(true);
  const { result, measured } = project(table);
  assert.ok(measured.grid.height > 60);
  assert.equal(result.footprint.height, 60);
  assert.equal(result.boxes[1].y, result.boxes[0].y + 20);
  const first = result.rows.filter((row) => row.listNode === 9);
  assert.ok(first.length > 1);
  assert.equal(first.length, measured.flows.get(9).rows.length);
  assert.equal(first.at(-1).endUnit, paragraphs[0].text.length);
  assert.equal(first.map((row) => row.text).join(''), paragraphs[0].text);
  const { x, y, width, height } = result.boxes[0];
  for (const row of first) assert.deepEqual(row.pageClip, { x, y, width, height });
  assert.ok(rowPageClipContains(first[0], x + 1, y + 1));
  assert.equal(rowPageClipContains(first.at(-1), x + 1, y + height + 1), false);
  assert.equal(result.rows.find((row) => row.listNode === 10).pageClip, undefined);
  assert.equal(table.cells[0].height, 1500);
});

test('보호가 없거나 편집된 표와 원본 높이가 맞지 않는 표는 글에 맞게 늘어난다', () => {
  const mismatch = documentTable(true);
  mismatch.cells[1].height += 75;
  for (const table of [
    documentTable(false),
    documentTable(null),
    documentTable(undefined),
    documentTable(true, true),
    mismatch,
  ]) {
    const { result, measured } = project(table);
    assert.ok(result.footprint.height > 60);
    assert.equal(result.footprint.height, measured.grid.height);
    assert.ok(result.rows.every((row) => row.pageClip === undefined));
  }
  assert.throws(() => documentTable('1'), /InvalidTableGeometry/);
});

function overlay() {
  const drawing = {
    section: 0,
    drawingNode: 3,
    hostParagraph: 4,
    anchorUnit: 0,
    source: {
      group_context: null,
      caption: null,
      text: { list_node: 11 },
      geometry: {
        width: 3000,
        height: 1500,
        horizontal_offset: 2250,
        vertical_offset: 4500,
        treat_as_character: false,
        width_relative: 4,
        height_relative: 2,
      },
      position: { relations: [0, 0, 0, 0], flags: [false, true, false, false] },
      flow: { text_wrap: 1, text_flow: 0, outside_margins: [0, 0, 0, 0], z_order: 1 },
    },
  };
  const table = documentTable(false);
  delete table.stated;
  table.hostParagraph = 4;
  table.anchorUnit = 2;
  table.sourceGeometry.z_order = 3;
  const content = { tables: [table], paragraphs: paragraphs.map((p) => ({ ...p, text: '' })) };
  const layout = {
    paperTableScenes: [{ section: 0, tableNode: 8 }],
    boxes: [0, 1].map((i) => ({
      section: 0,
      tableNode: 8,
      pageOrdinal: 0,
      listNode: 9 + i,
      x: 40,
      y: 60 + i * 25,
      width: 96,
      height: 25,
    })),
  };
  const inventory = {
    footprints: [
      {
        kind: 'drawing',
        node: 3,
        section: 0,
        pageOrdinal: 0,
        rectangle: { x: 50, y: 80, width: 40, height: 20 },
      },
      {
        kind: 'table',
        node: 8,
        section: 0,
        pageOrdinal: 0,
        rectangle: { x: 40, y: 60, width: 96, height: 50 },
      },
    ],
  };
  return { drawing, content, layout, inventory };
}
const match = ({ drawing, content, layout, inventory }) =>
  paperTextboxOverlay(drawing, content, layout, inventory, page);

test('용지에 고정한 글상자와 같은 문단의 뒤 표에서 걸친 칸이 모두 비어야 자리를 공유한다', () => {
  const sample = overlay(),
    before = structuredClone(sample);
  assert.equal(match(sample), sample.inventory.footprints[1]);
  assert.deepEqual(sample, before);
  for (const mutate of [
    ({ content }) => (content.paragraphs[0].text = '셀'),
    ({ content }) => (content.paragraphs[1].text = '\ufffc'),
    ({ content }) => content.tables[0].hostParagraph++,
    ({ content }) => (content.tables[0].sourceGeometry.z_order = 1),
    ({ content }) => (content.tables[0].anchorUnit = 0),
    ({ content }) => (content.tables[0].sourceGeometry.vertical_relative = 1),
    ({ layout }) => layout.boxes[1].y++,
    ({ layout }) => (layout.boxes[1].width = 25),
    ({ layout }) => (layout.paperTableScenes.length = 0),
    ({ drawing }) => (drawing.source.position.relations[0] = 1),
    ({ drawing }) => (drawing.source.flow.outside_margins[2] = 75),
    ({ inventory }) => inventory.footprints[0].rectangle.y++,
    ({ inventory }) => inventory.footprints.push({ ...inventory.footprints[0], node: 123 }),
  ]) {
    const other = overlay();
    mutate(other);
    assert.equal(match(other), null, String(mutate));
  }
});

test('용지 기준 HWP5 표의 원본 크기와 양쪽 위치가 맞을 때만 인쇄 영역을 고정한다', () => {
  const raw = {
    object_flags: 0x083a2000,
    object_extra_bytes: 0,
    table_record_node: 8,
    width: 7200,
    height: 4500,
    offset_x: 1500,
    offset_y: 3000,
  };
  const table = { ...documentTable(false), layoutSource: raw };
  const { result, measured } = project(table);
  assert.equal(table.sourceGeometry.size_protected, false);
  assert(measured.grid.height > 60);
  assert.equal(result.footprint.height, 60);
  assert(result.rows.some((r) => r.pageClip));
  for (const patch of [
    { object_flags: 0x082a2000 },
    { object_extra_bytes: 2 },
    { table_record_node: 99 },
    { width: 7201 },
    { height: 4499 },
    { offset_x: 0 },
    { offset_y: 0 },
  ]) {
    const q = project({ ...table, layoutSource: { ...raw, ...patch } }).result;
    assert(q.footprint.height > 60);
    assert(q.rows.every((r) => !r.pageClip));
  }
  assert(
    project({ ...documentTable(false, true), layoutSource: raw }).result.footprint.height > 60,
  );
});

test('a paragraph picture and its unfilled HWP5 outline stay together inside the page', () => {
  const overlap = () => ({ relations: [2, 2, 0, 0], flags: [false, true, true, null] });
  const drawing = {
    section: 0,
    drawingNode: 6,
    hostParagraph: 2,
    anchorUnit: 1,
    fillPlan: { state: 'none' },
    source: {
      geometry: { treat_as_character: false, width: 2400, height: 2400 },
      flow: { text_wrap: 3, z_order: 5, outside_margins: [0, 0, 0, 0] },
      position: overlap(),
      text: null,
      caption: null,
      group_context: null,
      round_rate: 0,
      stroke: { style: 1, width: 150 },
      paint: { shadow_type: 0 },
      rendering: { matrix: [1, 0, 0, 0, 1, 0], angle: 0, flip: [false, false], reverse: null },
      rendering_corners: [
        [0, 0],
        [2400, 0],
        [2400, 2400],
        [0, 2400],
      ],
    },
  };
  const picture = {
    section: 0,
    pictureNode: 3,
    paragraph: 2,
    owner: { anchorNode: 3 },
    position: overlap(),
    geometry: { treatAsCharacter: false },
    transform: { identity: true },
    flow: { textWrap: 0, zOrder: 1, outsideMargins: [0, 0, 0, 0] },
  };
  const host = { section: 0, paragraph: 2, text: '\ufffc\ufffc' };
  const content = { format: 'hwp5', pictures: [picture], paragraphs: [host] };
  const layout = {
    pages: [page],
    rows: [{ ...host, ...area, kind: 'text', startUnit: 0, endUnit: 2, pageOrdinal: 0 }],
  };
  const item = (node, kind, x, w) => ({
    section: 0,
    pageOrdinal: 0,
    node,
    kind,
    rectangle: { x, y: x, width: w, height: w },
  });
  const own = item(6, 'drawing', 30, 32);
  const photo = item(3, 'picture', 31, 30);
  const extra = item(7, 'table', 200, 60);
  const inventory = { state: 'collected', footprints: [own, photo, extra] };
  const scope = () => drawingCellCollisionScope(drawing, content, layout, inventory).inventory;
  assert.deepEqual(scope().footprints, [own, extra]);
  const prepared = { state: 'placed', pageOrdinal: 0, rows: [], rectangle: own.rectangle };
  const place = () => restrictDrawingLayout(drawing, prepared, scope(), area).rectangle.y;
  assert.equal(place(), 30);
  for (const [target, key, value] of [
    [picture.position.flags, 2, false],
    [drawing.source.position.flags, 2, false],
    [picture, 'paragraph', 0],
    [picture.flow, 'zOrder', 10],
    [drawing.fillPlan, 'state', 'solid'],
    [photo.rectangle, 'x', 29],
    [drawing.source.stroke, 'width', 75],
    [content, 'format', 'hwpx'],
    [inventory, 'footprints', [own, photo, item(4, 'picture', 31, 30)]],
  ]) {
    const old = target[key];
    target[key] = value;
    assert.equal(place(), 61, String(key));
    target[key] = old;
  }
  assert.deepEqual(inventory.footprints, [own, photo, extra]);
});
