import assert from 'node:assert/strict';
import test from 'node:test';
import {
  deletedObjectPlace,
  deletesObject,
  objectAnchorUnit,
  placeBehindObject,
} from '../../src/state/deleted-object-caret.ts';

const O = '\ufffc';
const view = (...texts: string[]) => ({
  paragraphs: texts.map((text, paragraph) => ({ section: 0, paragraph, text })),
});

test('the caret goes where the deleted object stood', () => {
  assert.deepEqual(deletedObjectPlace(view('one', `ab${O}cd`), view('one', 'abcd')), {
    section: 0,
    paragraph: 1,
    startUnit: 2,
  });
  assert.equal(deletedObjectPlace(view(O), view(''))?.startUnit, 0);
  assert.equal(deletedObjectPlace(view(`ab${O}`), view('ab'))?.startUnit, 2);
});

test('objects side by side read the same, so the source names the deleted one', () => {
  const before = view(`a${O}${O}${O}b`),
    after = view(`a${O}${O}b`);
  assert.equal(deletedObjectPlace(before, after)?.startUnit, 3);
  assert.equal(deletedObjectPlace(before, after, 1)?.startUnit, 1);
  assert.equal(deletedObjectPlace(before, after, 2)?.startUnit, 2);
  // An answer from outside the row of objects is not used.
  assert.equal(deletedObjectPlace(before, after, 0)?.startUnit, 3);
});

test('paragraphs inside the deleted object do not hide its place', () => {
  const before = view('one', `a${O}`, 'inside', 'also inside', 'last');
  assert.equal(deletedObjectPlace(before, view('one', 'a', 'last'))?.paragraph, 1);
});

test('any other change leaves the selection to the caller', () => {
  assert.equal(deletedObjectPlace(view('abc'), view('ab')), null);
  assert.equal(deletedObjectPlace(view(`a${O}${O}`), view('a')), null);
  assert.equal(deletedObjectPlace(view('same'), view('same')), null);
  assert.equal(deletedObjectPlace(view(`a${O}`), view('b')), null);
  assert.equal(deletedObjectPlace(undefined, undefined), null);
});

test('one current source row gives the anchor and two different ones give none', () => {
  const content = {
    pictures: [{ section: 0, pictureNode: 7, anchorUnit: 4 }],
    chartTargets: [{ section: 0, wrapper: 3, anchorUnit: 1 }],
    drawings: [{ section: 0, drawingNode: 5, anchorUnit: 2 }],
    rectangles: [{ section: 0, drawingNode: 5, anchorUnit: 2 }],
    paragraphs: [{ section: 0, paragraph: 0, equations: [{ node: 9, unit: 6 }] }],
  };
  assert.equal(objectAnchorUnit(content, 'picture', 0, 7), 4);
  assert.equal(objectAnchorUnit(content, 'chart', 0, 3), 1);
  assert.equal(objectAnchorUnit(content, 'drawing', 0, 5), 2);
  assert.equal(objectAnchorUnit(content, 'equation', 0, 9), 6);
  assert.equal(objectAnchorUnit(content, 'picture', 1, 7), undefined);
  content.rectangles[0].anchorUnit = 3;
  assert.equal(objectAnchorUnit(content, 'drawing', 0, 5), undefined);
});

test('typing goes on behind a new object, also when the number of a note turns into a mark', () => {
  const at = { section: 0, paragraph: 1, unit: 2 };
  const place = (before: string, after: string) =>
    placeBehindObject(view('', before), view('', after), at)?.startUnit;
  assert.equal(place('가나다', `가나${O}다`), 3);
  assert.equal(place(' 가다', `${O} 가${O}다`), 4);
  assert.equal(place('가나다', `가${O}나다`), undefined);
  assert.equal(place('가나다', '가나다'), undefined);
});

test('only edits that remove a whole object place a caret this way', () => {
  for (const kind of [
    'delete-chart-object',
    'hwp5-table-delete',
    'hwpx-picture-delete-apply',
    'hwp5-equation-delete-apply',
  ])
    assert.equal(deletesObject(kind), true);
  for (const kind of ['splice', 'delete-note', 'hwpx-picture-delete-capture'])
    assert.equal(deletesObject(kind), false);
});
