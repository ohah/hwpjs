import test from 'node:test';
import assert from 'node:assert/strict';
import { layoutPageContent } from '../../web/preview/page-content-layout.mjs';
import { hideBeyondPaper } from '../../web/preview/wide-table-paper.mjs';
import { inlineTableRowFitsPaper } from '../../web/preview/inline-table-row-fit.mjs';
import { rowAtPoint } from '../../web/preview/row-geometry.mjs';
import { tableBoundaryFrames } from '../../web/preview/table-boundary-geometry.mjs';
import { inlineTableHostFixture as fixture } from '../helpers/inline-table-host-source-fixture.mjs';

// The paper spans x 20..120. A 9000 unit table is 120px wide and starts at x 30.
const measure = (text) => ({ width: [...text].length * 8, height: 16 });
const run = (content, options = { wideTables: true }) =>
  layoutPageContent(content, measure, 1000, options);
const paperOf = (item) => {
  const { x, y, width, height } = item.referenceBoxes.paper;
  return { x, y, width, height };
};
const plain = (value) =>
  JSON.parse(JSON.stringify(value, (key, item) => (key === 'wideTables' ? undefined : item)));

for (const format of ['hwp5', 'hwpx'])
  test(`${format}: a table wider than the paper keeps its page, size and editing`, () => {
    const content = fixture(format),
      before = structuredClone(content);
    assert.equal(run(content, {}).error, 'InlineTablePaperOverflow');
    const result = run(content);
    assert.equal(result.state, 'paginated', result.error);
    assert.deepEqual(content, before);
    assert.notEqual(result.sourceCoverage, 'incomplete');
    assert.deepEqual(
      result.boxes.map((box) => [box.x, box.width]),
      [
        [30, 60],
        [90, 60],
      ],
    );
    const cells = result.rows.filter((row) => row.tableNode === 7);
    assert.deepEqual([...new Set(cells.map((row) => row.paragraph))], [2, 3]);
    assert(cells.every((row) => row.editable));
    // Only what crosses the paper edge is clipped, and exactly at that edge.
    for (const item of [...result.boxes, ...cells])
      assert.deepEqual(
        item.pageClip && plain(item.pageClip),
        item.listNode === 9 ? paperOf(item) : undefined,
      );
    assert.equal(tableBoundaryFrames(result).length, 1);
  });

test('body text around the table is placed as it is around a narrow table', () => {
  const rows = (width) =>
    plain(run(fixture('hwp5', width)).rows.filter((row) => [0, 4].includes(row.paragraph)));
  assert.deepEqual(rows(9000), rows(4500));
});

test('a table that reaches the paper edge exactly is not clipped', () => {
  for (const width of [4500, 6750]) {
    const strict = run(fixture('hwp5', width), {}),
      result = run(fixture('hwp5', width));
    assert.equal(strict.state, 'paginated', strict.error);
    assert.deepEqual(plain(result), plain(strict));
  }
  assert(run(fixture('hwp5', 6760)).boxes.some((box) => box.pageClip));
});

test('the pointer reaches the visible part of a cut cell and nothing past the paper', () => {
  const result = run(fixture()),
    row = result.rows.find((item) => item.paragraph === 3),
    y = row.y + row.height / 2;
  assert.equal(result.rows[rowAtPoint(result, 100, y)]?.paragraph, 3);
  for (const x of [121, 140]) assert.notEqual(result.rows[rowAtPoint(result, x, y)]?.paragraph, 3);
});

test('a table beside text and a table in columns keep their page too', () => {
  const mixed = fixture();
  mixed.paragraphs[1].text += '문자';
  assert.equal(run(mixed, {}).state, 'unavailable');
  assert.equal(run(mixed).state, 'paginated', run(mixed).error);

  const columns = fixture();
  const declaration = {
    count: 2,
    gap: 0,
    same_size: true,
    direction: 'left',
    kind: 'newspaper',
    ambiguous: false,
  };
  for (const flow of columns.paragraphFlows.filter((item) => item.top_level))
    Object.assign(flow, {
      single_column: false,
      column_declaration: declaration,
      column_start_declaration: declaration,
    });
  assert.equal(run(columns, {}).state, 'unavailable');
  assert.equal(run(columns).state, 'paginated', run(columns).error);
});

test('a row moves on while another column can hold it, and stays when none can', () => {
  const shape = { alignment: 1, left: 0, right: 0, indent: 0, before: 0, after: 0 };
  const row = (width) => ({ kind: 'gap', inlineTableFit: { width, paragraphShape: shape } });
  const page = { x: 30, y: 30, width: 80, height: 180 },
    columns = [
      { ...page, width: 40 },
      { ...page, x: 70, width: 40 },
    ];
  const context = (paper, column) => ({
    page,
    columns,
    column,
    columnCount: 2,
    columnOrdinal: columns.indexOf(column),
    paper: { x: 20, y: 20, width: 100, height: 200, ...paper },
  });
  const wide = { wideTables: true };
  assert.equal(inlineTableRowFitsPaper(row(70), context(wide, columns[0])), true);
  assert.equal(inlineTableRowFitsPaper(row(70), context(wide, columns[1])), false);
  assert.equal(inlineTableRowFitsPaper(row(120), context(wide, columns[0])), true);
  assert.equal(inlineTableRowFitsPaper(row(120), context(wide, columns[1])), true);
  assert.equal(inlineTableRowFitsPaper(row(120), context({}, columns[0])), false);
});

test('clipping keeps a narrower clip, empties what is fully outside, and leaves the rest', () => {
  const paper = { x: 20, y: 20, width: 100, height: 200, wideTables: true },
    referenceBoxes = { paper };
  const inside = { x: 30, y: 30, width: 50, height: 10, referenceBoxes };
  const layout = {
    state: 'paginated',
    boxes: [inside, { ...inside, width: 120 }],
    rows: [
      { ...inside, width: 120, pageClip: { x: 40, y: 30, width: 200, height: 10 } },
      { ...inside, x: 130 },
      { ...inside, x: 130, transform: [1, 0, 0, 1, 0, 0] },
      { ...inside, x: 130, pageClip: { x: 125, y: 30, width: 10, height: 10 } },
    ],
    flowPictures: [{ rectangle: { x: 100, y: 30, width: 40, height: 10 }, referenceBoxes }],
  };
  const result = hideBeyondPaper(layout);
  assert.equal(result.boxes[0], inside);
  assert.deepEqual(plain(result.boxes[1].pageClip), paperOf(inside));
  assert.deepEqual(plain(result.rows[0].pageClip), { x: 40, y: 30, width: 80, height: 10 });
  assert.deepEqual(plain(result.rows[1].pageClip), paperOf(inside));
  assert.equal(result.rows[2], layout.rows[2]);
  assert.equal(result.rows[3].pageClip.width, 0);
  assert.deepEqual(plain(result.flowPictures[0].pageClip), paperOf(inside));
  const narrow = { ...layout, boxes: [inside] };
  assert.equal(hideBeyondPaper(narrow), narrow);
});

test('the policy is a strict boolean', () => {
  for (const wideTables of [null, 0, 1, 'true', {}, []])
    assert.equal(run(fixture(), { wideTables }).error, 'InvalidWideTablePolicy');
});
