// Objects that once made a document give up its pages: tables that no page can hold, groups and
// ellipses that stand in a line beside tables, and notes at the foot of such pages.
import assert from 'node:assert/strict';
import test from 'node:test';
import { layoutPageContent } from '../../web/preview/page-content-layout.mjs';
import { withTouchingCells } from '../../web/preview/spaced-cells.mjs';
import { sourceTableCellInsetUnits } from '../../web/preview/table-source-insets.mjs';
import { inlineTableHostFixture } from '../helpers/inline-table-host-source-fixture.mjs';

// The paper spans y 20..220 and its text area y 30..210. Every line is 16px high.
const measure = (text) => ({ width: [...text].length * 8, height: 16 });
const run = (content, options = {}) =>
  layoutPageContent(content, measure, 1000, { wideTables: true, ...options });
const lines = (layout, paragraph) =>
  layout.rows.filter((row) => row.kind === 'text' && row.paragraph === paragraph);

function fixture({ height = 3000, inline = true, pageBreak = 'none' } = {}) {
  const content = inlineTableHostFixture('hwpx', 4500);
  const [table] = content.tables;
  const { sourceGeometry } = table;
  table.pagination.page_break = pageBreak;
  sourceGeometry.geometry.height = height;
  sourceGeometry.geometry.treat_as_character = inline;
  Object.assign(sourceGeometry, { text_wrap: 1, allow_overlap: false });
  for (const cell of table.cells) cell.height = height;
  const declaration = {
    count: 1,
    gap: 0,
    same_size: true,
    direction: 'left',
    kind: 'newspaper',
    ambiguous: false,
    sizes: [],
  };
  for (const flow of content.paragraphFlows)
    if (flow.top_level) flow.column_declaration = declaration;
  return content;
}

for (const inline of [true, false])
  for (const [height, clipped] of [
    [14000, false],
    [16000, true],
  ])
    test(`a table of ${height} units, ${inline ? 'in a line' : 'floating'}, takes a page of its own`, () => {
      const content = fixture({ height, inline });
      const layout = run(content);
      assert.equal(layout.state, 'paginated', layout.error);
      const [box] = layout.boxes;
      const { page, paper } = box.referenceBoxes;
      assert.equal(layout.pages.length, 3);
      assert.deepEqual([box.pageOrdinal, box.y], [1, page.y]);
      assert.ok(box.y + box.height > page.y + page.height);
      assert.equal(lines(layout, 0)[0].pageOrdinal, 0);
      assert.equal(lines(layout, 4)[0].pageOrdinal, 2);
      // What is below the paper is hidden, and the text in the cells stays where it is.
      assert.equal(Boolean(box.pageClip), clipped);
      if (clipped) assert.equal(box.pageClip.y + box.pageClip.height, paper.y + paper.height);
      assert.equal(lines(layout, 2)[0].y, page.y);
    });

test('a floating table may allow others over it and may store no height', () => {
  const content = fixture({ inline: false });
  const expected = run(content);
  assert.equal(expected.state, 'paginated', expected.error);
  const { sourceGeometry } = content.tables[0];
  sourceGeometry.allow_overlap = true;
  assert.deepEqual(run(content).boxes, expected.boxes);
  sourceGeometry.allow_overlap = undefined;
  assert.equal(run(content).error, 'UnsupportedTablePageAnchor');
  sourceGeometry.allow_overlap = false;
  sourceGeometry.geometry.height = 0;
  assert.deepEqual(run(content).boxes, expected.boxes);
});

test('a table at the foot of the page leaves the line of its paragraph in place', () => {
  const content = fixture({ inline: false });
  content.paragraphs[1].text = '\ufffc결재';
  const { sourceGeometry } = content.tables[0];
  Object.assign(sourceGeometry, { vertical_relative: 1, vertical_alignment: 2 });
  const layout = run(content);
  assert.equal(layout.state, 'paginated', layout.error);
  const [line] = lines(layout, 1);
  const [box] = layout.boxes;
  const { page } = box.referenceBoxes;
  assert.equal(line.pageOrdinal, 0);
  assert.equal(line.y, lines(layout, 0)[0].y + lines(layout, 0)[0].height);
  assert.deepEqual([box.pageOrdinal, box.y + box.height], [0, page.y + page.height]);
});

test('the next column of a page with one column is the next page', () => {
  const content = fixture();
  const before = run(content);
  flowOf(content, 4).column_break = true;
  const layout = run(content);
  assert.equal(layout.state, 'paginated', layout.error);
  assert.equal(lines(before, 4)[0].pageOrdinal, 0);
  assert.equal(lines(layout, 4)[0].pageOrdinal, 1);
  assert.equal(lines(layout, 4)[0].y, lines(layout, 4)[0].referenceBoxes.page.y);
});

test('a table over the text stands where it is anchored, whatever its cells may split', () => {
  const content = fixture({ inline: false });
  const { sourceGeometry, pagination } = content.tables[0];
  Object.assign(sourceGeometry, { text_wrap: 3, z_order: 1 });
  const expected = run(content);
  assert.equal(expected.state, 'paginated', expected.error);
  assert.equal(lines(expected, 4)[0].pageOrdinal, 0);
  for (const [page_break, allow_overlap] of [
    ['cell', false],
    ['table', true],
  ]) {
    Object.assign(pagination, { page_break });
    Object.assign(sourceGeometry, { allow_overlap });
    assert.deepEqual(run(content).boxes, expected.boxes);
  }
});

test('a side of a cell without a margin of its own counts as none', () => {
  const [table] = fixture().tables;
  table.sourceGeometry.in_margin = [28, 56, 141, 141];
  const units = (has_margin, margin) =>
    sourceTableCellInsetUnits(table, { sourceMargin: { has_margin, margin } });
  const unset = 0xffffffff;
  assert.deepEqual(units(true, [unset, 85, unset, unset]), [0, 85, 0, 0]);
  assert.deepEqual(units(false, [unset, unset, unset, unset]), [28, 56, 141, 141]);
  assert.deepEqual(units(true, [-1, 85, -1, unset]), [0, 85, 0, 0]);
  assert.equal(units(true, [-2, 0, 0, 0]), null);
  assert.equal(units(true, [null, 0, 0, 0]), null);
  assert.equal(units(null, [-1, 0, 0, 0]), null);
  table.sourceGeometry.in_margin = [-1, 0, 0, 0];
  assert.equal(units(false, [1, 1, 1, 1]), null);
});

test('signed cell margins keep page layout and resolve before splitting cell spacing', () => {
  const content = fixture();
  const table = content.tables[0];
  const cell = table.cells[0];
  const unset = [283, 283, -1, -1];
  const assigned = (margin) => {
    cell.sourceMargin = { ...cell.sourceMargin, has_margin: true, margin };
    return run(content);
  };
  const zero = assigned([283, 283, 0, 0]);
  assert.equal(zero.state, 'paginated');
  assert.deepEqual(assigned(unset), zero);
  assert.deepEqual(cell.sourceMargin.margin, unset);
  table.pagination.cell_spacing = 20;
  const project = () => withTouchingCells(content).content.tables[0].cells[0].sourceMargin.margin;
  assert.deepEqual(project(), [293, 293, 10, 10]);
  assert.deepEqual(cell.sourceMargin.margin, unset);
  cell.sourceMargin.margin = [0xffffffff, -1, 0, 15];
  assert.deepEqual(project(), [10, 10, 10, 25]);
  cell.sourceMargin.margin = [0, -2, 0, 0];
  assert.equal(project(), null);
});

const flowOf = (content, paragraph) =>
  content.paragraphFlows.find((row) => row.paragraph === paragraph);

/** A group of 20 x 30px after the first letter of the last paragraph. */
function withGroup(content) {
  const last = content.paragraphs.at(-1);
  last.text = '가\ufffc나';
  const source = {
    container_node: 20,
    group_context: null,
    geometry: {
      width: 1500,
      height: 2250,
      width_relative: 4,
      height_relative: 2,
      treat_as_character: true,
      horizontal_offset: 0,
      vertical_offset: 0,
    },
    flow: { text_wrap: 1, text_flow: 0, z_order: 1, outside_margins: [0, 0, 0, 0] },
    children: [],
  };
  content.containers = [
    { section: 0, containerNode: 20, hostParagraph: last.paragraph, anchorUnit: 1, source },
  ];
  return content;
}

for (const inline of [true, false])
  test(`a group in a line keeps its place beside a ${inline ? '' : 'floating '}table`, () => {
    const content = withGroup(fixture({ inline }));
    const before = structuredClone(content);
    const layout = run(content);
    assert.equal(layout.state, 'paginated', layout.error);
    assert.deepEqual(content, before);
    const [line] = lines(layout, 4);
    assert.equal(line.text, '가\ufffc나');
    assert.deepEqual(
      layout.placedContainers.map((row) => [
        row.containerNode,
        row.rectangle.x,
        row.rectangle.width,
      ]),
      [[20, line.x + (line.paragraphX ?? 0) + 8, 20]],
    );
    assert.equal(line.height >= 30, true);
    assert.equal(layout.boxes.length, 2);
    for (const { paragraph, text } of content.paragraphs.filter(
      (row) => inline || row.paragraph !== 1,
    ))
      assert.equal(
        lines(layout, paragraph)
          .map((row) => row.text)
          .join(''),
        text,
      );
  });

test('an ellipse in a line of text is as wide as a letter of its size', () => {
  const content = fixture();
  const last = content.paragraphs.at(-1);
  last.text = '가\ufffc나';
  const node = 30;
  content.ellipses = [
    {
      section: 0,
      source: {
        node,
        sourceOnly: true,
        owner: { anchor_node: node, paragraph: last.paragraph + 1, anchor_unit: 1 },
        geometry: {
          has_arc_properties: '0',
          arc_type: 'NORMAL',
          points: [
            { x: 375, y: 375 },
            { x: 750, y: 375 },
            { x: 375, y: 0 },
          ],
        },
        common: {
          geometry: {
            width: 750,
            height: 750,
            width_relative: 4,
            height_relative: 2,
            treat_as_character: true,
          },
          flow: { text_wrap: 1, z_order: 0, outside_margins: [75, 75, 0, 0] },
          group_context: null,
          rendering: {
            matrix_error: null,
            matrix: [1, 0, 0, 0, 1, 0],
            angle: 0,
            reverse: null,
            flip: [false, false],
          },
        },
      },
    },
  ];
  const layout = run(content);
  assert.equal(layout.state, 'paginated', layout.error);
  const [line] = lines(layout, last.paragraph);
  const start = line.x + (line.paragraphX ?? 0);
  assert.deepEqual(
    line.boundaries.map(({ x }) => x),
    [0, 8, 20, 28],
  );
  const [ellipse] = layout.placedEllipses;
  assert.deepEqual([ellipse.bounds.x, ellipse.bounds.width], [start + 9, 10]);
  assert.ok(ellipse.bounds.y >= line.y && ellipse.bounds.y + 10 <= line.y + line.height);
});

test('notes keep their room at the foot of a page with a group and a table', () => {
  const content = withGroup(fixture());
  const room = 100;
  const layout = run(content, {
    columnBottom: (row, { column }) => column.y + column.height - room,
  });
  assert.equal(layout.state, 'paginated', layout.error);
  for (const row of layout.rows)
    assert.ok(row.y + row.height <= row.referenceBoxes.page.y + 180 - room + 1e-6);
  assert.ok(layout.pages.length > run(content).pages.length);
  assert.equal(flowOf(content, 4).top_level, true);
});
