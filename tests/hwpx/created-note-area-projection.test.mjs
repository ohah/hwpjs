import test from 'node:test';
import assert from 'node:assert/strict';
import { placeFootnoteArea } from '../../web/preview/footnote-area-placement.mjs';
import { bodyPageOccupiedBottom } from '../../web/preview/body-footnote-projection.mjs';

const policy = {
  state: 'selected',
  section: 0,
  kind: 'footnote',
  aboveLine: 2,
  belowLine: 3,
  betweenNotes: 4,
  beneathText: false,
};
const column = { x: 10, y: 20, width: 100, height: 200 };
function note() {
  return {
    section: 0,
    noteNode: 1,
    kind: 'footnote',
    width: 100,
    height: 30,
    rows: [
      {
        kind: 'text',
        x: 11,
        y: 6,
        height: 16,
        createdCell: { identity: '1', row: 0, column: 0 },
        pageClip: { x: 5, y: 0, width: 50, height: 30 },
      },
    ],
    boxes: [
      { x: 5, y: 0, width: 50, height: 30, createdCell: { identity: '1', row: 0, column: 0 } },
    ],
    numberPrefixes: [
      { x: 0, y: 0, height: 20, numberPrefix: { text: '1)', width: 8, height: 16 } },
    ],
  };
}

test('footnote area translates generated boxes clips and prefixes once without mutation', () => {
  const input = note(),
    before = structuredClone(input);
  const result = placeFootnoteArea([input], policy, column, 40, 1, 2);
  assert.equal(result.state, 'placed', result.error);
  assert.equal(result.boxes.length, 1);
  assert.equal(result.numberPrefixes.length, 1);
  assert.equal(result.rows[0].pageClip.x, result.boxes[0].x);
  assert.equal(result.rows[0].pageClip.y, result.boxes[0].y);
  assert.equal(result.rows[0].x - result.boxes[0].x, 6);
  assert.equal(result.rows[0].y - result.boxes[0].y, 6);
  assert.equal(result.numberPrefixes[0].y, result.boxes[0].y);
  assert.deepEqual(input, before);
});

test('the space below the last line of the body gives way to the notes', () => {
  const paragraphShape = {
    spacingFormat: 'hwpx',
    modernSpacing: { attributes: 0, value: 160 },
  };
  const line = (y) => ({
    kind: 'text',
    text: '글',
    pageOrdinal: 0,
    y,
    height: 32,
    textTop: 0,
    textHeight: 20,
    paragraphShape,
  });
  const page = { ordinal: 0, page: column };
  const ends = (y) => bodyPageOccupiedBottom({ rows: [line(y)] }, page);
  assert.deepEqual(ends(100), { state: 'measured', shown: 120, bottom: 132 });
  // Nothing goes below the page, so a line at its end does not make the page longer.
  assert.deepEqual(ends(195), { state: 'measured', shown: 215, bottom: 220 });
  // The notes take 36 of the 200 units, from 184 on.
  const place = (y, beneathText) => {
    const { shown, bottom } = ends(y);
    return placeFootnoteArea([note()], { ...policy, beneathText }, column, shown, 1, 100, bottom);
  };
  assert.equal(place(164, false).area.y, 184);
  assert.equal(place(165, false).error, 'FootnoteAreaOverflow');
  assert.equal(place(100, true).area.y, 132);
  assert.equal(place(160, true).area.y, 184, 'only as much of the space as there is');
  assert.equal(place(165, true).error, 'FootnoteAreaOverflow');
});

test('footnote projection budgets include earlier prefixes and reject invalid boxes', () => {
  const second = {
    ...note(),
    noteNode: 2,
    numberPrefixes: [],
    boxes: [],
    rows: [
      { x: 0, y: 0, height: 10 },
      { x: 0, y: 10, height: 10 },
    ],
  };
  assert.equal(
    placeFootnoteArea([note(), second], policy, column, 40, 1, 3).error,
    'FootnoteAreaLimit',
  );
  const wide = note();
  wide.boxes[0].width = 101;
  assert.equal(placeFootnoteArea([wide], policy, column, 40, 1).error, 'InvalidFootnoteArea');
  const missing = note();
  delete missing.boxes[0].width;
  assert.equal(placeFootnoteArea([missing], policy, column, 40, 1).error, 'InvalidFootnoteArea');
});

test('a note fits a distant page even when its computed bottom rounds up', () => {
  const page = { ...column, y: 12000 + 1 / 75, height: 950 };
  const bottom = page.y + page.height;
  const input = { ...note(), height: 515.04 };
  const height = input.height + 6;
  assert.ok(bottom - height + height > bottom);
  for (const beneathText of [false, true]) {
    const place = (occupied) =>
      placeFootnoteArea([input], { ...policy, beneathText }, page, occupied, 1, 100, bottom);
    const fit = place(page.y + 1);
    assert.equal(fit.state, 'placed', fit.error);
    assert.equal(fit.area.height, height);
    assert.ok(fit.area.y + height <= bottom);
    assert.equal(fit.bodyBottom, fit.area.y);
    assert.equal(place(fit.area.y).state, 'placed');
    assert.equal(place(fit.area.y + 0.01).error, 'FootnoteAreaOverflow');
  }
});
