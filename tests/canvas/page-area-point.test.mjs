import assert from 'node:assert/strict';
import test from 'node:test';
import { automaticNumberText } from '../../web/preview/automatic-number-text.mjs';
import { caretGeometry, pageAreaPoint } from '../../web/preview/text-geometry.mjs';

const paper = (y) => ({ paper: { x: 20, y, width: 600, height: 900 } });
const header = (pageOrdinal, y) => ({
  kind: 'text',
  section: 0,
  paragraph: 4,
  text: '머리말',
  startUnit: 0,
  endUnit: 3,
  boundaries: [0, 1, 2, 3].map((unit) => ({ unit, x: unit * 10 })),
  editable: true,
  selectable: true,
  pageArea: 'header',
  pageOrdinal,
  x: 100,
  y,
  width: 400,
  height: 20,
});
const layout = {
  pages: [paper(20), paper(940), paper(1860)],
  rows: [header(0, 60), header(1, 980), header(2, 1900), { ...header(1, 1100), paragraph: 9 }],
};
delete layout.rows[3].pageArea;

test('a place in a repeated header is on the page in view', () => {
  const point = { section: 0, paragraph: 4, unit: 1 };
  for (const [y, pageOrdinal] of [
    [-500, 0],
    [500, 0],
    [1300, 1],
    [5000, 2],
  ]) {
    const placed = pageAreaPoint(layout, point, y);
    assert.deepEqual(placed, { ...point, pageArea: 'header', pageOrdinal });
    assert.equal(caretGeometry(layout, placed).row, pageOrdinal);
  }
});

test('a place that names its page, or that is in the body, stays as it is', () => {
  const chosen = { section: 0, paragraph: 4, unit: 0, pageArea: 'header', pageOrdinal: 2 };
  assert.equal(pageAreaPoint(layout, chosen, 100), chosen);
  const body = { section: 0, paragraph: 9, unit: 0 };
  assert.equal(pageAreaPoint(layout, body, 100), body);
  assert.equal(pageAreaPoint(layout, null, 100), null);
  assert.equal(pageAreaPoint(layout, { ...chosen, pageArea: undefined }, NaN).pageArea, undefined);
});

test('a page number of a HWPX header follows the page, and other numbers stay as stored', () => {
  const paragraph = (type) => ({
    text: '\ufffc',
    automaticNumbers: [
      {
        unit: 0,
        source: {
          values: { num: 1, type_known: true, raw: ['1', type] },
          format: { type_known: true, supscript: false, raw: ['DIGIT', '', '- ', ' -', '0'] },
        },
      },
    ],
  });
  assert.equal(automaticNumberText(paragraph('PAGE'), 0, 3), '- 3 -');
  assert.equal(automaticNumberText(paragraph('PAGE'), 0), '- 1 -');
  assert.equal(automaticNumberText(paragraph('PICTURE'), 0, 3), '- 1 -');
});

test('a PAGE field without autoNumFormat uses digits on its actual page only', () => {
  const source = { values: { num: 1, raw: ['1', 'PAGE'], type_known: true }, format: null };
  const p = { text: '\ufffc', automaticNumbers: [{ unit: 0, source }] };
  assert.equal(automaticNumberText(p, 0, 12), '12');
  assert.equal(automaticNumberText(p, 0), null);
  assert.equal(automaticNumberText(p, 0, 0), null);
  assert.equal(source.values.num, 1);
  source.format = { type_known: false };
  assert.equal(automaticNumberText(p, 0, 2), null);
  source.format = null;
  source.values.raw[1] = 'PICTURE';
  assert.equal(automaticNumberText(p, 0, 2), null);
});
