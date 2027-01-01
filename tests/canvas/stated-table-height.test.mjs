import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  settleStatedHeight,
  withOpenedTables,
  withStatedTables,
} from '../../web/preview/stated-table-height.mjs';

const UNIT = 96 / 7200;
const contentOf = (text = '가나다', height = 3000) => ({
  paragraphs: [{ section: 0, paragraph: 1, text, paraShapeId: 0, characterRanges: [] }],
  tables: [
    {
      section: 0,
      tableNode: 5,
      sourceGeometry: { geometry: { width: 9000, height } },
      cells: [{ row: 0, column: 0, rowSpan: 1, columnSpan: 1, listNode: 7, paragraphs: [1] }],
    },
  ],
});
// A line holds ten letters of ten pixels, and is twenty pixels high.
const measure = (text) => ({ width: text.length * 10 });
const flowOf = (text) => (_, use) => {
  const lines = Math.ceil(use(text, null, 0, 'text').width / 100);
  return { height: lines * 20, rows: Array.from({ length: lines }, () => ({})) };
};
function settle(content, text) {
  const [table] = withStatedTables(content).tables,
    read = flowOf(text),
    flows = new Map([[7, read(7, measure)]]),
    total = () => flows.get(7).height;
  return [settleStatedHeight(table, flows, total(), total, measure, read), total()];
}

test('그대로인 표는 파일에 적힌 높이가 되도록 줄 수를 맞춘다', () => {
  const text = '가'.repeat(41),
    editor = {},
    content = withOpenedTables(editor, contentOf(text, 80 / UNIT));
  assert.deepEqual(settle(content, text), [true, 80]);
  // The same answer comes again without a search.
  assert.deepEqual(settle(withOpenedTables(editor, contentOf(text, 80 / UNIT)), text), [true, 80]);
});

test('고친 표와 맞출 수 없는 높이는 잰 그대로 둔다', () => {
  const text = '가'.repeat(41),
    editor = {};
  withOpenedTables(editor, contentOf(text, 80 / UNIT));
  const edited = withOpenedTables(editor, contentOf(text + '나', 80 / UNIT));
  assert.deepEqual(settle(edited, text + '나'), [false, 100]);
  const other = withOpenedTables({}, contentOf(text, 90 / UNIT));
  assert.deepEqual(settle(other, text), [false, 100]);
});

test('고쳐 저장한 표의 옛 높이는 믿지 않는다', () => {
  const text = '가'.repeat(41);
  const saved = (stored_lines) => ({
    ...contentOf(text, 80 / UNIT),
    paragraphFlows: [{ section: 0, paragraph: 1, stored_lines }],
  });
  assert.deepEqual(settle(withOpenedTables({}, saved(false)), text), [false, 100]);
  assert.deepEqual(settle(withOpenedTables({}, saved(true)), text), [true, 80]);
});

test('창으로 읽은 문서와 표가 없는 문서에는 기억을 두지 않는다', () => {
  assert.equal(withOpenedTables({}, { ...contentOf(), window: {} }).openedTables, undefined);
  assert.equal(withOpenedTables({}, { paragraphs: [], tables: [] }).openedTables, undefined);
});

test('셀 단위로 나눌 수 있는 인라인 표는 큰 높이 차이를 글자 폭으로 메우지 않는다', () => {
  // Five lines would have to lose one to reach the recorded height.
  const text = '가'.repeat(41);
  const content = contentOf(text, 80 / UNIT);
  const table = content.tables[0];
  table.sourceGeometry.geometry.treat_as_character = true;
  table.pagination = { page_break: 'cell' };
  assert.deepEqual(settle(withOpenedTables({}, content), text), [false, 100]);
  table.pagination.page_break = 'none';
  assert.deepEqual(settle(withOpenedTables({}, content), text), [true, 80]);
});

test('표의 기록 높이에 맞추려고 숫자나 부호가 있는 금액의 글자 폭을 줄이지 않는다', () => {
  for (const text of [
    '1859',
    '123,753',
    '-123,753',
    '-123456',
    '-123.753',
    '   (100.0)',
    '(17) ',
    '(△12,428.3)',
    '(△17)',
    '(△12,42.3)',
    '2025-01',
    '123,45',
  ]) {
    const numeric = !['2025-01', '123,45', '(△12,42.3)'].includes(text);
    const read = (_, use) => {
      const width = [...text].reduce(
        (sum, digit, i) => sum + use(digit, { text }, i, 'text').width,
        0,
      );
      const lines = width > text.length * 431 ? 2 : 1;
      return { height: lines * 10, rows: Array.from({ length: lines }, () => ({})) };
    };
    const original = () => ({ width: 440 }),
      flows = new Map([[7, read(7, original)]]);
    const total = () => 100 + flows.get(7).height;
    const [table] = withStatedTables(withOpenedTables({}, contentOf(text, 110 / UNIT))).tables;
    assert.equal(settleStatedHeight(table, flows, total(), total, original, read), !numeric, text);
    assert.equal(total(), numeric ? 120 : 110, text);
  }
});

test('본문에 제한되지 않는 한 칸짜리 표의 빈 조각으로 다음 쪽을 만들지 않는다', async () => {
  const { blockTable } = await import('../../web/preview/block-table-source.mjs');
  const { tableGrid } = await import('../../web/preview/table-grid.mjs');
  const table = {
    rows: 1,
    columns: 1,
    cells: [{ row: 0, column: 0, rowSpan: 1, columnSpan: 1, width: 47907, height: 69812 }],
    pagination: { page_break: 'cell' },
    stated: { height: 69017 * UNIT, number: () => 1 },
    sourceGeometry: {
      geometry: { treat_as_character: false, vertical_offset: 0, height: 69017 },
      vertical_relative: 2,
      vertical_alignment: 0,
      text_wrap: 1,
      flow_with_text: false,
    },
  };
  const original = structuredClone({ ...table, stated: null });
  const size = (source, height) =>
    Math.round(
      tableGrid(blockTable(source), { contentSize: () => ({ width: 0, height: height * UNIT }) })
        .height / UNIT,
    );
  assert.equal(size(table, 68770), 69017);
  assert.equal(size(table, 70500), 70500);
  assert.equal(
    size({ ...table, stated: { height: 69017 * UNIT, number: () => null } }, 68770),
    69812,
  );
  assert.equal(
    size({ ...table, sourceGeometry: { ...table.sourceGeometry, flow_with_text: true } }, 68770),
    69812,
  );
  assert.deepEqual({ ...table, stated: null }, original);
});

test('앞에 글이나 개체가 있는 본문 인라인 표의 셀 줄을 기록 높이에 맞춰 줄이지 않는다', () => {
  // At 101 letters, removing a single line changes the height by less than a tenth.
  const text = '가'.repeat(101);
  const height = 200 / UNIT;
  function laidOut(anchorUnit, pageBreak = 'cell', inline = true, parent = null) {
    const content = contentOf(text, height);
    const table = content.tables[0];
    table.sourceGeometry.geometry.treat_as_character = inline;
    table.pagination = { page_break: pageBreak };
    table.anchorUnit = anchorUnit;
    table.parentTableNode = parent;
    return settle(withOpenedTables({}, content), text);
  }
  assert.deepEqual(laidOut(0), [true, 200]);
  assert.deepEqual(laidOut(1), [false, 220]);
  assert.deepEqual(laidOut(1, 'none'), [true, 200]);
  assert.deepEqual(laidOut(1, 'cell', false), [true, 200]);
  assert.deepEqual(laidOut(1, 'cell', true, 0), [true, 200]);
});

test('실측한 영문과 단위 표제, 목록 기호가 있는 셀을 원래 표 높이에 맞추려고 줄이지 않는다', () => {
  for (const [fixedChar, text, protect] of [
    ['W', '가'.repeat(10) + 'W', true],
    ['*', '*'.repeat(20), true],
    ['∙', '∙' + '가'.repeat(10), true],
    ['세', '65세 이상', true],
    ['무', '근무형태와 근로시간', false],
  ]) {
    const [table] = withStatedTables(withOpenedTables({}, contentOf(text, 20 / UNIT))).tables;
    const read = (_, use) => {
      const width = Array.from(text, (ch, i) => use(ch, { text }, i, 'text').width).reduce(
        (a, b) => a + b,
      );
      const wraps = width > text.length * 9;
      return { height: wraps ? 40 : 20, rows: wraps ? [{}, {}] : [{}] };
    };
    for (const fixed of [false, true]) {
      const run = (ch) =>
        ch === fixedChar ? { width: 10, advance: 9, fitGlyph: fixed } : { width: 9.5 };
      const flows = new Map([[7, read(7, run)]]);
      const total = () => flows.get(7).height;
      assert.equal(
        settleStatedHeight(table, flows, total(), total, run, read),
        !(fixed && protect),
      );
      assert.equal(total(), fixed && protect ? 40 : 20);
    }
  }
});

test('측정한 글자 폭을 늘려서 저장 시점의 추가 줄을 만들지 않는다', () => {
  const text = '전면에 보호 구조물이 없는 경우';
  const [table] = withStatedTables(withOpenedTables({}, contentOf(text, 40 / UNIT))).tables;
  const read = (_, use) => {
    const width = use('전', { text }, 0, 'text').width;
    return width > 11.65 ? { height: 40, rows: [{}, {}] } : { height: 20, rows: [{}] };
  };
  for (const preventWidening of [false, true]) {
    const measure = () => ({ width: 11.64, preventWidening });
    const flows = new Map([[7, read(7, measure)]]);
    const total = () => flows.get(7).height;
    assert.equal(settleStatedHeight(table, flows, total(), total, measure, read), !preventWidening);
    assert.equal(total(), preventWidening ? 20 : 40);
  }
});

test('그림과 나란히 놓인 병합 셀의 새 줄을 표 높이에 맞춰 없애지 않는다', () => {
  const text = '가'.repeat(101);
  function layout(top, picture, merged = true, parent = null) {
    const content = contentOf(text, 200 / UNIT);
    const table = content.tables[0];
    table.rows = table.columns = 2;
    table.parentTableNode = parent;
    table.pagination = { page_break: 'cell' };
    table.sourceGeometry.geometry.treat_as_character = true;
    if (merged) table.cells[0][top ? 'columnSpan' : 'rowSpan'] = 2;
    table.cells.push({
      row: top ? 1 : 0,
      column: top ? 0 : 1,
      rowSpan: 1,
      columnSpan: 1,
      listNode: 8,
    });
    const other = {
      rows: [
        {
          kind: 'text',
          text: '\ufffc',
          textHeight: picture && !top ? 40 : 12,
          spacingBasisHeight: 12,
        },
      ],
      flowPictures: picture && top ? [{}] : [],
      height: 40,
    };
    const [opened] = withStatedTables(withOpenedTables({}, content)).tables;
    const read = (id, use) => (id === 7 ? flowOf(text)(id, use) : other);
    const original = read(7, measure);
    original.rows[0] = { kind: 'text', text: '가' };
    const flows = new Map([
      [7, original],
      [8, other],
    ]);
    const total = () => flows.get(7).height;
    return [settleStatedHeight(opened, flows, total(), total, measure, read), total()];
  }
  for (const top of [false, true]) {
    assert.deepEqual(layout(top, false), [true, 200]);
    assert.deepEqual(layout(top, true), [false, 220]);
    assert.deepEqual(layout(top, true, false), [true, 200]);
    assert.deepEqual(layout(top, true, true, 0), [true, 200]);
  }
});

test('실측한 한글 표제는 한 칸 인라인 표에서 줄을 지키고 일반 셀은 조정할 수 있다', () => {
  const text = '글'.repeat(11);
  const run = () => ({ width: 10, advance: 9, fitGlyph: true });
  const read = (_, use) => {
    const width = Array.from(text, (ch, i) => use(ch, { text }, i, 'text').width).reduce(
      (a, b) => a + b,
    );
    return { height: width > 109 ? 40 : 20, rows: width > 109 ? [{}, {}] : [{}] };
  };
  function height(inline, columns, parent = null) {
    const content = contentOf(text, 20 / UNIT);
    const source = content.tables[0];
    source.sourceGeometry.geometry.treat_as_character = inline;
    source.parentTableNode = parent;
    source.rows = 1;
    source.columns = columns;
    source.cells[0].columnSpan = columns;
    const [table] = withStatedTables(withOpenedTables({}, content)).tables;
    const flows = new Map([[7, read(7, run)]]);
    const total = () => flows.get(7).height;
    settleStatedHeight(table, flows, total(), total, run, read);
    return total();
  }
  assert.equal(height(false, 1), 20);
  assert.equal(height(true, 1), 40);
  assert.equal(height(true, 2), 20);
  assert.equal(height(true, 1, 8), 20);
});

test('대체 글꼴로 용지를 넘긴 단독 인라인 표만 마지막 셀 한글 폭을 필요한 만큼 조정한다', () => {
  const face = { language: 'hangul', id: 0, name: '한컴 윤고딕 230' };
  const content = {
    format: 'hwp5',
    fontFaces: [face],
    fontFaceMetadata: [
      { ...face, attributes: 0x41, typeInfo: [2, 0, 6, 3, 2, 1, 1, 2, 1, 1], substitute: null },
    ],
    characterFontReferences: [{ id: 7, fontIds: Array(7).fill(0) }],
  };
  const p = {
    text: '문1',
    tableCell: { tableNode: 1, listNode: 4 },
    characterRanges: [{ start: 0, end: 2, charShapeId: 7 }],
  };
  const table = {
    sourceGeometry: { geometry: { treat_as_character: true } },
    pagination: { page_break: 'cell' },
    rows: 2,
    columns: 2,
    anchorUnit: 0,
    stated: { height: 100, number: () => 123 },
    cells: [{ row: 1, column: 0, columnSpan: 2, rowSpan: 1, listNode: 4 }],
  };
  const prior = { height: 110, rows: [{ text: p.text }] };
  const fit = (current, paper, flow = prior) => {
    const flows = new Map([[4, flow]]);
    const total = () => 20 + flows.get(4).height;
    const measure = () => ({ width: 100, advance: 90 });
    const again = (id, read) => {
      const g = read('문', p, 0, 'text');
      assert.ok(Math.abs(g.width * 0.9 - g.advance) < 1e-7);
      assert.deepEqual(read('1', p, 1, 'text'), measure());
      return { ...prior, width: g.width, height: g.width <= 96 ? 90 : 105 };
    };
    const result = settleStatedHeight(current, flows, total(), total, measure, again, paper);
    if (!result) assert.equal(flows.get(4), flow);
    return flows.get(4).width;
  };
  const paper = { height: 115, content };
  assert.equal(fit(table, paper), 96);
  assert.equal(fit(table, { height: 109, content }), undefined);
  assert.equal(fit(table, { height: 130, content }), undefined);
  assert.equal(fit(table, paper, { ...prior, flowPictures: [{}] }), undefined);
  assert.equal(
    fit({ ...table, stated: { ...table.stated, number: () => null } }, paper),
    undefined,
  );
  assert.equal(fit({ ...table, sourceCaption: {} }, paper), undefined);
  assert.equal(fit({ ...table, cells: [{ ...table.cells[0], columnSpan: 1 }] }, paper), undefined);
  assert.equal(fit(table, { ...paper, content: { ...content, fontFaceMetadata: [] } }), undefined);
});
