import assert from 'node:assert/strict';
import test from 'node:test';
import { partitionPageAreaOwnership } from '../../web/preview/page-area-ownership.mjs';
import { projectHwp5ColumnFlow } from '../../web/preview/hwp5-column-flow.mjs';
import { inlineObjectAnchorIndex } from '../../web/preview/inline-object-anchor-index.mjs';

test('resolving many cell paragraphs visits each table once per projection', () => {
  let reads = 0;
  const cells = Array.from({ length: 300 }, (_, index) => ({
    get listNode() {
      reads++;
      return index + 10;
    },
    paragraphs: [index + 1],
    layoutSource: {},
  }));
  const paragraphs = cells.map((_, i) => ({
    section: 0,
    paragraph: i + 1,
    text: '가',
    tableCell: { tableNode: 7, listNode: i + 10 },
  }));
  const content = {
    paragraphs: [{ section: 0, paragraph: 0, text: '\ufffc' }, ...paragraphs],
    tables: [{ section: 0, hostParagraph: 0, tableNode: 7, cells }],
  };
  const area = partitionPageAreaOwnership(content);
  assert.equal(area.state, 'partitioned');
  assert.deepEqual(area.body.paragraphs, content.paragraphs);
  assert.ok(reads <= 3 * cells.length, String(reads));
  reads = 0;
  const flows = projectHwp5ColumnFlow(
    {
      ...content,
      paragraphs,
      currentParagraphFlows: paragraphs.map(({ section, paragraph, tableCell }) => ({
        section,
        paragraph,
        list_node: tableCell.listNode,
        host: 'table_cell',
        break_flags: 0,
      })),
    },
    { tableCells: true },
  );
  assert.equal(flows.length, cells.length);
  assert.ok(reads <= 3 * cells.length, String(reads));
  cells[5].paragraphs = [];
  assert.equal(partitionPageAreaOwnership(content).error, 'InvalidPageAreaCellOwnership');
});

test('each list and paragraph must identify exactly one cell in its own table', () => {
  const cell = { listNode: 7, paragraphs: [1, 1, 2] };
  const table = { section: 0, hostParagraph: 0, tableNode: 3, cells: [cell] };
  const content = {
    paragraphs: [
      { section: 0, paragraph: 0 },
      { section: 0, paragraph: 1, tableCell: { tableNode: 3, listNode: 7 } },
    ],
    tables: [table],
  };
  const check = () => partitionPageAreaOwnership(content);
  assert.equal(check().state, 'partitioned');
  table.cells.push({ listNode: 7, paragraphs: [3] });
  assert.equal(check().state, 'partitioned');
  table.cells.push(cell);
  assert.equal(check().error, 'InvalidPageAreaCellOwnership');
  table.cells = [
    { listNode: 7, paragraphs: [2] },
    { listNode: 9, paragraphs: [1] },
  ];
  assert.equal(check().error, 'InvalidPageAreaCellOwnership');
});

test('inline anchor owners are matched once by section and paragraph, including deferred anchors', () => {
  let reads = 0;
  const paragraphs = Array.from({ length: 300 }, (_, i) => ({
    get section() {
      reads++;
      return 0;
    },
    paragraph: i,
    text: '\ufffc',
  }));
  const inlineObjectAnchors = paragraphs.map(({ paragraph }) => ({
    section: 0,
    paragraph,
    node: paragraph + 1,
    anchorUnit: 0,
  }));
  const lookup = () => inlineObjectAnchorIndex({ paragraphs, inlineObjectAnchors });
  assert.equal(lookup().index.size, 300);
  assert.ok(reads <= 3 * paragraphs.length, String(reads));
  inlineObjectAnchors.push({ section: 1, paragraph: 0, node: 1, anchorUnit: 0, placedLater: true });
  assert.equal(lookup().index.size, 300);
  paragraphs.push({ section: 1, paragraph: 0, text: '\ufffc' });
  assert.equal(lookup().index.size, 301);
  paragraphs.push(paragraphs.at(-1));
  assert.equal(lookup().error, 'InvalidInlineObjectAnchors');
});
