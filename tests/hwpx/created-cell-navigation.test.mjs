import test from 'node:test';
import assert from 'node:assert/strict';
import {
  adjacentCell,
  tableCellPlace,
  tableCellPoint,
} from '../../web/preview/table-navigation.mjs';
import { attachCreatedTableFlow } from '../../web/preview/created-table-flow.mjs';
test('generated Tab navigation retains table identity and refuses missing geometry and table edges', () => {
  const table = {
    section: 0,
    identity: '9007199254740993',
    hostParagraph: 0,
    anchorUnit: 0,
    rows: 2,
    columns: 2,
    resources: { character: 1 },
    cells: [0, 1, 2, 3].map((index) => ({
      row: Math.floor(index / 2),
      column: index % 2,
      width: 7200,
      height: 1000,
      text: '',
    })),
  };
  const content = { paragraphs: [], createdTables: [table] };
  const base = {
    height: 28,
    boxes: [],
    rows: [{ section: 0, paragraph: 0, kind: 'text', y: 0, height: 28, width: 200 }],
  };
  const layout = attachCreatedTableFlow(content, base, () => ({ width: 8, height: 16 }));
  const target = (row, column) => ({
    section: 0,
    createdCell: { identity: table.identity, row, column },
  });
  assert.deepEqual(
    adjacentCell(content, layout, target(0, 1)).createdCell,
    target(1, 0).createdCell,
  );
  assert.deepEqual(
    adjacentCell(content, layout, target(1, 0), true).createdCell,
    target(0, 1).createdCell,
  );
  assert.equal(adjacentCell(content, layout, target(0, 0), true), null);
  assert.equal(adjacentCell(content, layout, target(1, 1)), null);
  assert.equal(adjacentCell(content, { rows: [] }, target(0, 0)), null);
  assert.equal(
    adjacentCell(content, layout, {
      ...target(0, 0),
      createdCell: { ...target(0, 0).createdCell, identity: '2' },
    }),
    null,
  );
  const place = tableCellPlace(content, target(1, 0));
  assert.deepEqual(tableCellPoint(content, layout, place).createdCell, target(1, 0).createdCell);
  assert.deepEqual(
    tableCellPoint(content, layout, { ...place, row: 5, column: 1 }).createdCell,
    target(1, 1).createdCell,
    'a table that got shorter keeps its last row',
  );
  assert.equal(tableCellPoint(content, layout, { ...place, identity: '2' }), null);
});

test('the place of a cell finds it again after an edit numbered the nodes anew', () => {
  // Two tables; the second has a cell that covers two columns.
  const document = (first, tableNode, extraRow) => {
    const paragraphs = [],
      row = (node, cells) =>
        cells.map(([row, column, columnSpan = 1]) => {
          const paragraph = paragraphs.length,
            listNode = node + 1 + paragraph;
          paragraphs.push({
            section: 0,
            paragraph,
            text: 'ab',
            editable: true,
            tableCell: { tableNode: node, listNode },
          });
          return { row, column, rowSpan: 1, columnSpan, listNode, paragraphs: [paragraph] };
        });
    const tables = [
      { section: 0, tableNode: first, rows: 1, columns: 1, cells: row(first, [[0, 0]]) },
    ];
    const cells = [
      [0, 0, 2],
      [1, 0],
      [1, 1],
      ...(extraRow
        ? [
            [2, 0],
            [2, 1],
          ]
        : []),
    ];
    tables.unshift({
      section: 0,
      tableNode,
      rows: extraRow ? 3 : 2,
      columns: 2,
      cells: row(tableNode, cells),
    });
    const rows = paragraphs.map((p, index) => ({
      section: 0,
      paragraph: p.paragraph,
      startUnit: 0,
      endUnit: 2,
      text: 'ab',
      editable: true,
      y: index * 20,
      height: 20,
      boundaries: [0, 1, 2].map((unit) => ({ unit, x: unit * 8 })),
    }));
    return { content: { paragraphs, tables }, layout: { rows } };
  };
  const before = document(3, 20, false),
    after = document(2, 18, true);
  const place = tableCellPlace(before.content, { section: 0, paragraph: 3 });
  assert.deepEqual(place, { section: 0, table: 1, row: 1, column: 1, rowSpan: 1, columnSpan: 1 });
  const at = (change) => tableCellPoint(after.content, after.layout, { ...place, ...change });
  assert.equal(at({}).paragraph, 3);
  assert.equal(at({ row: 2 }).paragraph, 5, 'the row that was added');
  assert.equal(at({ row: 0 }).paragraph, 1, 'the cell that covers the column');
  assert.equal(at({ row: 9, column: 9 }).paragraph, 5);
  assert.equal(at({ table: 2 }), null);
  assert.equal(tableCellPlace(before.content, { section: 0, paragraph: 9 }), null);
  after.content.paragraphs[5].clipped = true;
  assert.equal(at({ row: 2 }), null, 'a cell that is not shown takes no caret');
});
