import assert from 'node:assert/strict';
import test from 'node:test';
import {
  cellBlockHtml,
  cellBlockMatrix,
  clearedCells,
  filledCells,
  parseTabbedText,
  tabbedText,
} from '../web/preview/cell-block-text.mjs';

const cell = (row, column, paragraphs, rowSpan = 1, columnSpan = 1) => ({
  row,
  column,
  rowSpan,
  columnSpan,
  paragraphs,
});
const table = {
  section: 0,
  cells: [
    cell(0, 0, [1], 2),
    cell(0, 1, [2]),
    cell(0, 2, [3, 4]),
    cell(1, 1, [5]),
    cell(1, 2, [6]),
  ],
};
const texts = ['본문', '이름', '가<나', '첫 줄', '둘째 줄', '\ufffc그림 옆\ufffc', ''];
const content = {
  paragraphs: texts.map((text, paragraph) => ({ section: 0, paragraph, text })),
};
const applied = (edits) => {
  const next = [...texts];
  for (const { paragraph, startUnit, endUnit, text } of [...edits].reverse())
    next[paragraph] = next[paragraph].slice(0, startUnit) + text + next[paragraph].slice(endUnit);
  return next;
};

test('셀 블록은 탭으로 나눈 글과 표로 복사된다', () => {
  const matrix = cellBlockMatrix(content, table, table.cells);
  assert.deepEqual(matrix, [
    ['이름', '가<나', '첫 줄\n둘째 줄'],
    ['', '그림 옆', ''],
  ]);
  assert.equal(tabbedText(matrix), '이름\t가<나\t첫 줄 둘째 줄\n\t그림 옆\t');
  assert.equal(
    cellBlockHtml(content, table, table.cells),
    '<table><tr><td rowspan="2">이름</td><td>가&lt;나</td><td>첫 줄<br>둘째 줄</td></tr>' +
      '<tr><td>그림 옆</td><td></td></tr></table>',
  );
});

test('복사한 표는 칸의 크기와 글의 세로 자리를 함께 싣는다', () => {
  const cells = [{ ...table.cells[1], width: 3779, height: 7086, sourceVerticalAlignment: 2 }];
  assert.equal(
    cellBlockHtml(content, table, cells),
    '<table><tr style="height:70.86pt"><td style="width:37.79pt;vertical-align:bottom">가&lt;나</td></tr></table>',
  );
});

test('지우기는 고른 셀의 글만 비우고 그림은 남긴다', () => {
  const { edits, objects } = clearedCells(content, table, [table.cells[0], table.cells[3]]);
  assert.equal(objects, true);
  assert.deepEqual(applied(edits), ['본문', '', '가<나', '첫 줄', '둘째 줄', '\ufffc\ufffc', '']);
  assert.equal(clearedCells(content, table, [table.cells[1]]).objects, false);
});

test('지운 셀에는 빈 문단 하나만 남기고, 그림이 있는 셀의 문단은 그대로 둔다', () => {
  const several = table.cells.filter(({ paragraphs }) => paragraphs.length > 1);
  const plain = several.filter(({ paragraphs }) =>
    paragraphs.every((at) => !content.paragraphs[at].text.includes('\ufffc')),
  );
  assert.ok(plain.length > 0);
  assert.deepEqual(
    clearedCells(content, table, table.cells).joined,
    plain.map(({ paragraphs }) => ({
      section: 0,
      first: paragraphs[0],
      last: paragraphs.at(-1),
    })),
  );
});

test('붙이기는 블록 첫 칸부터 채우고 남는 글은 센다', () => {
  assert.deepEqual(parseTabbedText('가\t"나\t""다""\n라"\r\n마\t"바\r\n'), [
    ['가', '나\t"다"\n라'],
    ['마', '"바'],
  ]);
  const { edits, left } = filledCells(
    content,
    table,
    [table.cells[1]],
    [
      ['A', 'B', '넘침'],
      ['C', 'D'],
    ],
  );
  assert.equal(left, 1);
  assert.deepEqual(applied(edits), ['본문', '이름', 'A', 'B', '', '\ufffcC\ufffc', 'D']);
  assert.deepEqual(
    applied(filledCells(content, table, [table.cells[1], table.cells[4]], [['값']]).edits),
    ['본문', '이름', '값', '첫 줄', '둘째 줄', '\ufffc그림 옆\ufffc', '값'],
  );
});

test('복사한 표는 칸의 테두리와 배경을 함께 싣는다', () => {
  const [own] = table.cells;
  const edge = (style, width, color) => ({ style, width, color });
  const style = {
    unknown_children: 0,
    unknown_attributes: 0,
    fill_node: null,
    three_d: '0',
    shadow: '0',
    diagonal: null,
    edges: [
      edge('SOLID', '0.4 mm', '#ff0000'),
      edge('NONE', '0.1 mm', '#000000'),
      edge('DASH', '0.12 mm', '#0000ff'),
      edge('DOUBLE_SLIM', '0.5 mm', '#000000'),
    ],
  };
  const report = {
    section: 0,
    sourceOnly: true,
    cells: [{ table_node: 3, list_node: 4, style_index: 0 }],
    styles: [style],
  };
  const html = cellBlockHtml(
    { ...content, tables: [], tableBorderSources: [report] },
    { ...table, tableNode: 3 },
    [{ ...own, listNode: 4 }],
  );
  assert.match(
    html,
    /border-left:0\.4mm solid #ff0000;border-right:none;border-top:0\.12mm dashed #0000ff;border-bottom:0\.5mm double #000000/,
  );
});
