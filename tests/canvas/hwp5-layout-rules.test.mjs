import assert from 'node:assert/strict';
import test from 'node:test';
import { combinedRowPage, combinedRowY } from '../../web/preview/combined-row-places.mjs';
import { hwp5ObjectFlags } from '../../web/preview/hwp5-object-flags.mjs';
import { hwp5ParagraphGeometry } from '../../web/preview/hwp5-paragraph-geometry.mjs';
import { measureInlineObjectParagraph } from '../../web/preview/inline-object-paragraph-measurement.mjs';
import { ownLineBelowTables } from '../../web/preview/own-line-below-table.mjs';
import { paragraphKeepRows } from '../../web/preview/paragraph-keep-rows.mjs';
import { measureTableCellColumns } from '../../web/preview/table-cell-column-measurement.mjs';

const marks = ['section', 'column'].map((kind, unit) => ({
  kind,
  unit,
  paragraph: 0,
  control_node: 4 + unit,
}));

test('an object of HWP5 that keeps to the body still says whether it may overlap others', () => {
  // The picture of sample-5017.hwp, and a table of table2.hwp.
  assert.equal(hwp5ObjectFlags(0x42a6210).allow_overlap, true);
  assert.equal(hwp5ObjectFlags(0x82a2210).allow_overlap, false);
});

test('the marks of a section beside the tables are nothing that shows', () => {
  const measure = () => ({ width: 0, height: 16 });
  const table = {
    sourceGeometry: {
      geometry: { treat_as_character: false, vertical_offset: 0 },
      text_wrap: 1,
      vertical_relative: 2,
    },
  };
  const host = { section: 0, paragraph: 0, text: '\ufffc'.repeat(4), structuralAnchors: marks };
  const entries = [table, table].map((table) => ({ table, height: 500 }));
  assert.ok(ownLineBelowTables(host, entries, measure).height >= 16);
  assert.equal(ownLineBelowTables(host, entries.slice(1), measure), null);
});

test('the lines of an HWP5 paragraph stay together as its shape says', () => {
  const paragraphShape = hwp5ParagraphGeometry({ attributes: 1 << 18 });
  assert.deepEqual(paragraphShape.breakSettings, {
    widow_orphan: false,
    keep_with_next: false,
    keep_lines: true,
    page_break_before: false,
  });
  const row = { kind: 'text', text: '가', section: 0, paragraph: 0, height: 20, paragraphShape };
  const kept = paragraphKeepRows(
    [row, row, row],
    [{ section: 0, paragraph: 0, top_level: true }],
    90,
  );
  assert.deepEqual(
    kept.map(({ keepNextHeight }) => keepNextHeight),
    [40, 20, undefined],
  );
});

test('the space below the last line of a column adds nothing to its cell', () => {
  const paragraph = {
    section: 0,
    paragraph: 0,
    text: '가\n나',
    paragraphShape: { spacingFormat: 'hwpx', legacySpacingKind: 0, legacySpacing: 160 },
  };
  const columns = { count: 2, same_size: true, gap: 0, direction: 'left', kind: 'newspaper' };
  const measured = measureTableCellColumns(
    [paragraph],
    { ...columns, ambiguous: false },
    200,
    0,
    (text) => ({ width: text ? 10 : 0, height: 40 / 3 }),
    10,
  );
  assert.deepEqual(
    measured.rows.map(({ columnOrdinal, y }) => [columnOrdinal, y]),
    [
      [0, 0],
      [1, 0],
    ],
  );
  assert.ok(Math.abs(measured.height - 40 / 3) < 1e-6);
});

test('the mark that ends the paragraph raises the line of a lower object', () => {
  const paragraph = {
    section: 0,
    paragraph: 0,
    text: '\ufffc',
    paragraphShape: { spacingFormat: 'hwpx', legacySpacingKind: 0, legacySpacing: 100 },
  };
  const height = (end) =>
    measureInlineObjectParagraph(
      paragraph,
      [{ objectNode: 1, unit: 0, width: 50, height: 60 }],
      200,
      (text, row, unit) => ({ width: 0, height: unit === 1 ? end : 10 }),
      { maxRows: 5 },
    ).rows[0].height;
  assert.equal(height(96), 96);
  assert.equal(height(20), 60);
});

test('a row goes on until no object of either kind stands in its way', () => {
  const below =
    (top, bottom) =>
    (row, { y }) =>
      y >= top && y < bottom ? bottom : y;
  const place = combinedRowY(below(20, 40), below(40, 60));
  assert.equal(place({}, { y: 25 }), 60);
  assert.equal(place({}, { y: 5 }), 5);
  assert.equal(combinedRowY(undefined, undefined), undefined);
  assert.equal(
    combinedRowPage(
      () => 2,
      () => 1,
    )({}),
    2,
  );
});
