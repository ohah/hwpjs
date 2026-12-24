import test from 'node:test';
import assert from 'node:assert/strict';
import { repeatsParagraph, rowsOfParagraph } from '../../web/preview/paragraph-row-index.mjs';
import { anchorUnitLookup, measureWithoutAnchors } from '../../web/preview/anchor-unit-lookup.mjs';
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

test('a paragraph that is not there is looked for without building the index again', () => {
  let keys = 0;
  const rows = Array.from({ length: 50 }, (_, paragraph) => ({
    get section() {
      keys++;
      return 0;
    },
    paragraph,
  }));
  rowsOfParagraph(rows, 0, 0);
  keys = 0;
  for (let missing = 0; missing < 10; missing++)
    assert.deepEqual(rowsOfParagraph(rows, 0, 100 + missing), []);
  assert.equal(keys, 50 * 10);
});

test('repeated paragraph rows are reported for the whole array', () => {
  assert.equal(repeatsParagraph([row(0, 1), row(0, 2), row(1, 1)]), false);
  const rows = [row(0, 1), row(0, 2)];
  assert.equal(repeatsParagraph(rows), false);
  rows.push(row(0, 1));
  assert.equal(repeatsParagraph(rows), true);
});

test('anchored units answer like a scan of every object', () => {
  const anchors = [
    { section: 0, paragraph: 3, anchorUnit: 2 },
    { section: 0, paragraph: 3, anchorUnit: 5 },
    { section: 1, paragraph: 3, anchorUnit: 7 },
    { section: 0, paragraph: 4, anchorUnit: 0 },
  ];
  const anchored = anchorUnitLookup(anchors);
  for (let section = 0; section < 2; section++)
    for (let paragraph = 2; paragraph < 6; paragraph++)
      for (let unit = 0; unit < 9; unit++)
        assert.equal(
          anchored(row(section, paragraph), unit),
          anchors.some(
            (a) => a.section === section && a.paragraph === paragraph && a.anchorUnit === unit,
          ),
        );
  const measure = measureWithoutAnchors(
    (text) => ({ width: 10 * text.length, height: 12 }),
    anchors,
    (text) => ({ width: 7 * text.length, height: 9 }),
  );
  assert.deepEqual(measure('\ufffc', row(0, 3), 2, 'text'), { width: 0, height: 12 });
  assert.deepEqual(measure('\ufffc', row(0, 3), 2, 'label'), { width: 7, height: 9 });
  assert.deepEqual(measure('a', row(0, 3), 3, 'text'), { width: 7, height: 9 });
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
