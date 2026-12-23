import test from 'node:test';
import assert from 'node:assert/strict';
import {
  documentBlockRange,
  followingOwnerParagraph,
  ownerBlockRange,
  ownerSelectionRanges,
  selectionHoldsObject,
  paragraphSelectionRanges,
  paragraphSelectionOwner,
  paragraphSelectionText,
} from '../../web/preview/paragraph-selection.mjs';
import { selectionRects } from '../../web/preview/text-geometry.mjs';

const paragraphs = [
  { section: 0, paragraph: 3, text: 'A😀B', owner: 'body' },
  { section: 0, paragraph: 4, text: '', owner: 'body' },
  { section: 0, paragraph: 5, text: 'XY', owner: 'body', sourceOffsets: [{ at: 0, source: 8 }] },
];
const ownerOf = (row) => row.owner;
const anchor = { section: 0, paragraph: 3, unit: 1 };
const focus = { section: 0, paragraph: 5, unit: 1 };

test('multi paragraph clipboard preserves empty paragraphs scalar text and boundary-only selection', () => {
  assert.equal(paragraphSelectionText(paragraphs, anchor, focus, ownerOf), '😀B\n\nX');
  assert.equal(paragraphSelectionText(paragraphs, focus, anchor, ownerOf), '😀B\n\nX');
  assert.equal(
    paragraphSelectionText(paragraphs, { ...anchor, unit: 4 }, { ...focus, unit: 0 }, ownerOf),
    '\n\n',
  );
  assert.equal(paragraphSelectionText(paragraphs, anchor, anchor, ownerOf), '');
  assert.equal(
    paragraphSelectionText(paragraphs, anchor, focus, () => null),
    null,
  );
});

test('select all takes the whole body from a body point and one cell from a cell point', () => {
  const row = (paragraph, text, tableCell) => ({
    section: 0,
    paragraph,
    text,
    selectionOwner: 'section:0:body',
    ...(tableCell ? { tableCell } : {}),
  });
  const cell = { tableNode: 7, listNode: 9 };
  const rows = [
    row(0, '제목'),
    row(1, 'A1', cell),
    row(2, '둘째', cell),
    row(3, 'B1', { tableNode: 7, listNode: 10 }),
    row(4, '끝'),
  ];
  const content = { paragraphs: rows, totalParagraphs: rows.length };
  const body = {
    anchor: { section: 0, paragraph: 0, unit: 0 },
    focus: { section: 0, paragraph: 4, unit: 1 },
  };
  assert.deepEqual(ownerBlockRange(content, { section: 0, paragraph: 4, unit: 0 }), body);
  assert.deepEqual(documentBlockRange(content, { section: 0, paragraph: 0, unit: 1 }), body);
  const inCell = ownerBlockRange(content, { section: 0, paragraph: 2, unit: 1 });
  assert.deepEqual(inCell, {
    anchor: { section: 0, paragraph: 1, unit: 0 },
    focus: { section: 0, paragraph: 2, unit: 2 },
  });
  assert.equal(documentBlockRange(content, { section: 0, paragraph: 2, unit: 1 }), null);
  assert.equal(selectionHoldsObject(rows, body.anchor, body.focus), true);
  assert.equal(selectionHoldsObject(rows, inCell.focus, inCell.anchor), false);
  // A replacement takes the paragraphs of the body, and the table goes with the first of them.
  assert.deepEqual(
    ownerSelectionRanges(rows, body.focus, body.anchor).map((range) => [
      range.paragraph,
      range.startUnit,
      range.endUnit,
    ]),
    [
      [0, 0, 2],
      [4, 0, 1],
    ],
  );
  assert.equal(ownerSelectionRanges(rows, inCell.anchor, inCell.focus).length, 2);
  assert.equal(ownerSelectionRanges(rows, body.anchor, inCell.focus), null);
  assert.deepEqual(followingOwnerParagraph(rows, body.anchor, 1), { section: 0, paragraph: 4 });
  assert.deepEqual(followingOwnerParagraph(rows, inCell.anchor, 1), { section: 0, paragraph: 2 });
  assert.equal(followingOwnerParagraph(rows, body.anchor, 2), null);
  // Every row between body ends is part of the selection; ends in two owners are refused.
  assert.equal(paragraphSelectionText(rows, body.anchor, body.focus), '제목\nA1\n둘째\nB1\n끝');
  assert.equal(paragraphSelectionRanges(rows, body.anchor, inCell.focus), null);
  // Without every paragraph the whole body cannot be named.
  assert.equal(ownerBlockRange({ ...content, totalParagraphs: 9 }, body.anchor), null);
  assert.equal(ownerBlockRange({ ...content, limited: true }, body.anchor), null);
});

test('selection ownership separates native cell lists sections and unknown nested paragraphs', () => {
  const row = {
    section: 0,
    selectionOwner: 'section:0:body',
    tableCell: { tableNode: 7, listNode: 9 },
  };
  assert.equal(paragraphSelectionOwner(row), 'section:0:table:7:list:9');
  assert.notEqual(
    paragraphSelectionOwner(row),
    paragraphSelectionOwner({ ...row, tableCell: { tableNode: 7, listNode: 10 } }),
  );
  assert.notEqual(paragraphSelectionOwner(row), paragraphSelectionOwner({ ...row, section: 1 }));
  assert.equal(paragraphSelectionOwner({ section: 0, selectionOwner: null }), null);
  assert.equal(paragraphSelectionOwner({ ...row, tableCell: {} }), null);
});

test('multi paragraph selection maps reverse ranges empty paragraphs and retained source offsets', () => {
  const expected = [
    { section: 0, paragraph: 3, startUnit: 1, endUnit: 4 },
    { section: 0, paragraph: 5, startUnit: 8, endUnit: 9 },
  ];
  assert.deepEqual(paragraphSelectionRanges(paragraphs, anchor, focus, ownerOf), expected);
  assert.deepEqual(paragraphSelectionRanges(paragraphs, focus, anchor, ownerOf), expected);
  assert.deepEqual(paragraphSelectionRanges(paragraphs, anchor, anchor, ownerOf), []);
});

test('multi paragraph selection paint uses display positions rather than retained source units', () => {
  const ranges = paragraphSelectionRanges(paragraphs, anchor, focus, ownerOf, {
    sourcePositions: false,
  });
  assert.equal(ranges[1].startUnit, 0);
  assert.equal(ranges[1].endUnit, 1);
  const rows = paragraphs
    .filter((row) => row.text.length)
    .map((row, index) => ({
      ...row,
      editable: true,
      startUnit: 0,
      endUnit: row.text.length,
      y: index * 40,
      height: 40,
      textHeight: 20,
      boundaries: Array.from({ length: row.text.length + 1 }, (_, unit) => ({
        unit,
        x: unit * 10,
      })),
    }));
  const rects = selectionRects({ rows }, anchor, focus, ranges);
  assert.equal(rects.length, 2);
  assert.deepEqual(
    rects.map((row) => row.width),
    [30, 10],
  );
  assert.deepEqual(selectionRects({ rows }, anchor, focus, []), []);
});

test('multi paragraph selection rejects owner crossings missing endpoints clipping and surrogate halves', () => {
  assert.equal(
    paragraphSelectionRanges(
      paragraphs.map((row, i) => (i === 1 ? { ...row, clipped: true } : row)),
      anchor,
      focus,
      ownerOf,
    ),
    null,
  );
  for (const point of [
    { ...focus, section: 1 },
    { ...focus, paragraph: 99 },
    { ...anchor, unit: 2 },
    { ...focus, unit: 9 },
  ])
    assert.equal(paragraphSelectionRanges(paragraphs, anchor, point, ownerOf), null);
  assert.equal(
    paragraphSelectionRanges(paragraphs, anchor, focus, () => null),
    null,
  );
  for (const malformed of [
    null,
    [null],
    [...paragraphs, paragraphs[0]],
    paragraphs.map((row, i) => (i === 1 ? { ...row, text: null } : row)),
  ]) {
    assert.equal(paragraphSelectionRanges(malformed, anchor, focus, ownerOf), null);
  }
});

test('drawing text and captions keep distinct validated list owners without inheriting body ownership', () => {
  const base = { section: 0, paragraph: 1, text: 'AB', selectionOwner: 'section:0:body' };
  const text = { ...base, drawingText: { drawingNode: 7, listNode: 9 } };
  const caption = { ...base, drawingCaption: { drawingNode: 7, captionNode: 8, listNode: 9 } };
  assert.equal(paragraphSelectionOwner(text), 'section:0:drawing:7:text:list:9');
  assert.equal(paragraphSelectionOwner(caption), 'section:0:drawing:7:caption:list:9');
  for (const field of ['section', 'drawingNode', 'listNode'])
    for (const value of [-1, 0.5, 0x100000000, NaN, '7', null]) {
      const row =
        field === 'section'
          ? { ...text, section: value }
          : { ...text, drawingText: { ...text.drawingText, [field]: value } };
      assert.equal(paragraphSelectionOwner(row), null);
    }
  assert.equal(paragraphSelectionOwner({ ...text, drawingCaption: caption.drawingCaption }), null);
  assert.equal(
    paragraphSelectionOwner({ ...text, tableCell: { tableNode: 4, listNode: 5 } }),
    null,
  );
  assert.equal(
    paragraphSelectionRanges(
      [text, { ...caption, paragraph: 2 }],
      { section: 0, paragraph: 1, unit: 0 },
      { section: 0, paragraph: 2, unit: 1 },
    ),
    null,
  );
  assert.equal(
    paragraphSelectionRanges(
      [text, { ...text, paragraph: 2, drawingText: { drawingNode: 8, listNode: 9 } }],
      { section: 0, paragraph: 1, unit: 0 },
      { section: 0, paragraph: 2, unit: 1 },
    ),
    null,
  );
});
