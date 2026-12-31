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

test('다음 문단과 함께 두는 제목의 마지막 글줄과 양쪽 문단 간격을 함께 옮긴다', () => {
  for (const spacingFormat of ['hwp5', 'hwpx']) {
    const flows = [0, 1].map((paragraph) => ({ section: 0, paragraph, top_level: true }));
    const line = (paragraph, text, breakSettings) => ({
      kind: 'text',
      text,
      startUnit: 0,
      height: 20,
      section: 0,
      paragraph,
      paragraphShape: { spacingFormat, breakSettings },
    });
    const gap = (paragraph) => ({ kind: 'gap', text: '', height: 5, section: 0, paragraph });
    const before = {
      ...gap(0),
      paragraphBefore: true,
      ...(spacingFormat === 'hwp5' && { keepNextHeight: 20 }),
    };
    const title = line(0, '제목', { keep_with_next: true });
    const body = line(1, '본문', { keep_lines: true });
    const rows = [before, title, gap(0), { ...gap(1), paragraphBefore: true }, body, body];
    const keeps = (input, area = 75, flow = flows) =>
      paragraphKeepRows(input, flow, area).map((r) => r.keepNextHeight);
    assert.deepEqual(keeps(rows), [70, 50, 45, 40, 20, undefined]);
    // A trailing paragraph gap may fall below the page. The gap between
    // the heading and the body still participates in the reservation.
    assert.deepEqual(keeps([...rows, gap(1)]), [70, 50, 45, 40, 20, undefined, undefined]);
    assert.deepEqual(keeps([body, body, gap(1)], 40), [20, undefined, undefined]);
    assert.deepEqual(keeps([body, body, gap(1)], 39), [undefined, undefined, undefined]);
    assert.equal(title.keepNextHeight, undefined);
    assert.equal(before.keepNextHeight, spacingFormat === 'hwp5' ? 20 : undefined);
    // Too tall for the page or a forced break. Preserve the body on its own.
    for (const heights of [
      keeps(rows, 69),
      keeps(rows, 75, [flows[0], { ...flows[1], page_break: true }]),
      keeps(rows, 75, [flows[0], { ...flows[1], column_break: true }]),
      keeps([{ ...before, keepNextHeight: 17 }, ...rows.slice(1)]),
    ]) {
      assert.equal(heights[1], undefined);
      assert.equal(heights[2], undefined);
      assert.equal(heights[4], 20);
    }
    const multi = keeps([title, { ...title, text: '끝' }, ...rows.slice(2)]);
    assert.equal(multi[0], undefined);
    assert.equal(multi[1], 50);
  }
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
