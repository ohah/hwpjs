import test from 'node:test';
import assert from 'node:assert/strict';
import { rowsOfParagraph } from '../../web/preview/paragraph-row-index.mjs';
import { validateNestedTableOwnership } from '../../web/preview/nested-table-ownership.mjs';

const row = (section, paragraph, extra = {}) => ({ section, paragraph, ...extra });

test('the index answers like a scan, duplicates and gaps included', () => {
  const rows = [row(0, 1), row(0, 2), row(1, 1), row(0, 1, { second: true }), null];
  for (const [section, paragraph] of [
    [0, 1],
    [0, 2],
    [1, 1],
    [1, 2],
  ])
    assert.deepEqual(
      rowsOfParagraph(rows, section, paragraph),
      rows.filter((r) => r?.section === section && r.paragraph === paragraph),
    );
});

test('rows are read once for many lookups', () => {
  let reads = 0;
  const rows = Array.from({ length: 200 }, (_, paragraph) => ({
    section: 0,
    get paragraph() {
      reads++;
      return paragraph;
    },
  }));
  for (let paragraph = 0; paragraph < 200; paragraph++)
    assert.equal(rowsOfParagraph(rows, 0, paragraph).length, 1);
  assert.ok(reads < 200 * 5, String(reads));
});

test('an array changed in place is indexed again', () => {
  const rows = [row(0, 1), row(0, 2)];
  assert.equal(rowsOfParagraph(rows, 0, 2).length, 1);
  rows[1] = row(0, 3);
  assert.deepEqual(rowsOfParagraph(rows, 0, 2), []);
  assert.equal(rowsOfParagraph(rows, 0, 3)[0], rows[1]);
  rows.push(row(0, 3));
  assert.equal(rowsOfParagraph(rows, 0, 3).length, 2);
});

test('table ownership is checked once per document state', () => {
  const content = {
    paragraphs: [row(0, 0), row(0, 1, { tableCell: { tableNode: 5, listNode: 6 } })],
    tables: [
      {
        section: 0,
        tableNode: 5,
        hostParagraph: 0,
        cells: [{ listNode: 6, paragraphs: [1] }],
      },
    ],
  };
  const first = validateNestedTableOwnership(content);
  assert.equal(validateNestedTableOwnership({ ...content }), first);
  const broken = { ...content, tables: [{ ...content.tables[0], cells: [] }] };
  assert.throws(() => validateNestedTableOwnership(broken), /InvalidNestedTableFlow/);
  assert.throws(() => validateNestedTableOwnership(broken), /InvalidNestedTableFlow/);
});
