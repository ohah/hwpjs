import assert from 'node:assert/strict';
import test from 'node:test';
import { decodeTableBorderSources } from '../../js/hwpx-table-border-sources.mjs';
import { attachHwpxTableBorders } from '../../web/preview/hwpx-table-border-content.mjs';

const cell = (table_node, cell_node) => ({
  table_node,
  cell_node,
  list_node: cell_node + 1,
  border_fill_id: null,
  style_index: null,
});
const table = (tableNode, ...lists) => ({
  section: 0,
  tableNode,
  cells: lists.map((listNode) => ({ listNode })),
});

test('cell sources keep the order of the document when tables are listed in display order', () => {
  // A floating table comes after the tables of the body, and a nested table after its owner.
  const cells = [cell(10, 12), cell(10, 40), cell(20, 22), cell(50, 52)];
  const editor = { tableBorderSources: () => ({ cells, styles: [] }) };
  const content = attachHwpxTableBorders(
    editor,
    { tables: [table(50, 53), table(10, 13, 41), table(20, 23)] },
    true,
  );
  assert.deepEqual(content.tableBorderSourceErrors, []);
  const [report] = content.tableBorderSources;
  assert.deepEqual(
    report.cells.map((entry) => entry.cell_node),
    [12, 22, 40, 52],
  );
  assert.doesNotThrow(() =>
    decodeTableBorderSources(new TextEncoder().encode(JSON.stringify(report))),
  );
});
