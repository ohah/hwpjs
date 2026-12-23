import test from 'node:test';
import assert from 'node:assert/strict';
import {
  paragraphSelectionOwner,
  paragraphSelectionRanges,
} from '../../web/preview/paragraph-selection.mjs';
import {
  captureFormattingRangeBinding,
  formattingRangeBindingMatches,
  formattingRangeSelectors,
} from '../../web/preview/range-formatting-binding.mjs';

const reference = (kind, id) => ({
  epoch: '2',
  scope: '1',
  kind,
  section: 0,
  id: String(id),
  row: 0,
  column: 0,
});
const body = { selectionOwner: 'section:0:body' };
const rows = () =>
  [
    ['앞 문단', body],
    ['캡션', { tableCaption: { tableNode: 9, captionNode: 7, listNode: 7 } }],
    ['셀', { tableCell: { tableNode: 9, listNode: 12, row: 0, column: 0 } }],
    ['나눈 문단', body],
    ['뒤 문단', body],
  ].map(([text, owner], paragraph) => ({
    section: 0,
    paragraph,
    text,
    editable: true,
    selectionOwner: null,
    currentReference: reference(paragraph === 3 ? 'generated' : 'original', paragraph + 1),
    ...owner,
  }));
const point = (paragraph, unit) => ({ section: 0, paragraph, unit });
const state = (paragraphs) => ({
  status: 'ready',
  documentId: 'd',
  generation: 1,
  content: { format: 'hwp5', paragraphs },
});
const selection = { anchor: point(0, 1), focus: point(4, 1) };

test('a table caption is one place to select in, apart from the cells of the table', () => {
  const [, caption, cell] = rows();
  assert.equal(paragraphSelectionOwner(caption), 'section:0:table:9:caption:list:7');
  assert.equal(paragraphSelectionOwner(cell), 'section:0:table:9:list:12');
  assert.equal(paragraphSelectionOwner({ ...cell, tableCaption: caption.tableCaption }), null);
});

test('formatting leaves out the paragraphs of a table between the two ends', () => {
  const places = (options) =>
    paragraphSelectionRanges(rows(), selection.anchor, selection.focus, undefined, options).map(
      (range) => range.paragraph,
    );
  assert.deepEqual(places(), [0, 1, 2, 3, 4]);
  assert.deepEqual(places({ nested: false }), [0, 3, 4]);
});

test('a blank paragraph takes paragraph formatting but no character range', () => {
  const blank = rows();
  blank[3].text = '';
  const binding = captureFormattingRangeBinding(state(blank), selection);
  const targets = (...scope) =>
    formattingRangeSelectors(binding, ...scope).map((row) => [row.paragraph, !!row.ranges]);
  assert.deepEqual(targets(true), [
    [0, true],
    [4, true],
  ]);
  assert.deepEqual(targets(false), [
    [0, false],
    [3, false],
    [4, false],
  ]);
  assert.deepEqual(targets(true, true), [
    [0, true],
    [3, false],
    [4, true],
  ]);
  for (const row of blank) row.text = '';
  const empty = captureFormattingRangeBinding(state(blank), {
    anchor: point(0, 0),
    focus: point(4, 0),
  });
  assert.throws(() => formattingRangeSelectors(empty, true, true), /EmptyCharacterSelection/);
});

test('the result of a formatting request is matched over paragraphs made by a split', () => {
  const binding = captureFormattingRangeBinding(state(rows()), selection);
  assert.deepEqual(
    formattingRangeSelectors(binding, true).map(({ paragraph, ranges }) => [paragraph, ranges[0]]),
    [
      [0, { startUnit: 1, endUnit: 4 }],
      [3, { startUnit: 0, endUnit: 5 }],
      [4, { startUnit: 0, endUnit: 1 }],
    ],
  );
  const later = rows();
  for (const row of later) row.currentReference.epoch = '3';
  assert.equal(formattingRangeBindingMatches(binding, state(later), selection), true);
  for (const change of [
    { id: '77' },
    { kind: 'original' },
    { kind: 'unknown' },
    { id: '4294967296' },
  ]) {
    const other = rows();
    Object.assign(other[3].currentReference, change);
    assert.equal(formattingRangeBindingMatches(binding, state(other), selection), false);
  }
});
