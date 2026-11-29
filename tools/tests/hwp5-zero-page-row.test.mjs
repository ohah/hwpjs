import assert from 'node:assert/strict';
import test from 'node:test';
import { pageRowRequiredHeight } from '../../web/preview/page-row-extents.mjs';
import { paginateBodyRows } from '../../web/preview/page-row-flow.mjs';

const setting = {
  width: 7200,
  height: 7200,
  orientation: 'widely',
  gutter_type: 'left_only',
  duplicate_margins: 0,
  margin: { left: 0, right: 0, top: 0, bottom: 0, gutter: 0, header: 0, footer: 0 },
};
const flow = { section: 0, paragraph: 0, top_level: true, page_break: false, column_break: false };
const row = {
  kind: 'text',
  section: 0,
  paragraph: 0,
  text: 'A',
  height: 0,
  textHeight: 20,
  textTop: 0,
  startUnit: 0,
  endUnit: 1,
  paragraphShape: { spacingFormat: 'hwp5', legacySpacingKind: 0, legacySpacing: 0 },
};
test('HWP5 zero percent text fits by ink but does not advance the page cursor', () => {
  const result = paginateBodyRows([row, { ...row, text: 'B', startUnit: 1, endUnit: 2 }], setting, [
    flow,
  ]);
  assert.equal(result.state, 'paginated', result.error);
  assert.equal(result.rows.length, 2);
  assert.equal(result.rows[0].y, result.rows[1].y);
  assert.equal(result.pages.length, 1);
  assert.equal(pageRowRequiredHeight(row, 2), 20);
  const pageBreak = paginateBodyRows([row, { ...row, paragraph: 1 }], setting, [
    flow,
    { ...flow, paragraph: 1, page_break: true },
  ]);
  assert.equal(pageBreak.state, 'paginated', pageBreak.error);
  assert.deepEqual(
    pageBreak.rows.map(({ pageOrdinal }) => pageOrdinal),
    [0, 1],
  );
  for (const change of [
    { textHeight: 101 },
    { paragraphShape: { ...row.paragraphShape, spacingFormat: 'hwpx' } },
    { tableNode: 1 },
    { paragraphShape: { ...row.paragraphShape, legacySpacing: 100 } },
  ]) {
    assert.equal(
      paginateBodyRows([{ ...row, ...change }], setting, [flow]).error,
      'UnsupportedPageRow',
    );
  }
});

test('HWP5 zero percent accepts only the zero-width section and column marker prefix', () => {
  const prefixed = {
    ...row,
    text: '￼￼A',
    endUnit: 3,
    boundaries: [
      { unit: 0, x: 0 },
      { unit: 1, x: 0 },
      { unit: 2, x: 0 },
      { unit: 3, x: 10 },
    ],
  };
  assert.equal(paginateBodyRows([prefixed], setting, [flow]).state, 'paginated');
  for (const bad of [
    { ...prefixed, text: 'A￼' },
    {
      ...prefixed,
      boundaries: [
        { unit: 0, x: 0 },
        { unit: 1, x: 2 },
        { unit: 2, x: 2 },
      ],
    },
    { ...prefixed, inlineTables: [{}] },
  ])
    assert.equal(paginateBodyRows([bad], setting, [flow]).error, 'UnsupportedPageRow');
});
