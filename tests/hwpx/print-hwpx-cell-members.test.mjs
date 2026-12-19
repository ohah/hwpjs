import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  hwpxInlineCellOwner,
  verifyInlineCellPicture,
} from '../../web/preview/print-inline-cell-picture.mjs';

test('inline picture in a later cell paragraph needs every wrapped fragment in source order', () => {
  const identity = { section: 0, tableNode: 8, listNode: 21 };
  const address = { ...identity, row: 1, column: 0, rowSpan: 1, columnSpan: 1 };
  const cell = {
    ...address,
    paragraphs: [5, 6],
    sourceMargin: { has_margin: true, margin: [0, 0, 0, 0] },
  };
  const before = { section: 0, paragraph: 5, tableCell: address, text: 'xyz' };
  const host = { ...before, paragraph: 6, text: 'ab\ufffc' };
  const anchor = { section: 0, tableNode: 8, hostParagraph: 0, anchorUnit: 0 };
  const content = {
    format: 'hwpx',
    paragraphs: [before, host],
    tables: [{ ...anchor, cells: [cell] }],
  };
  const picture = {
    section: 0,
    pictureNode: 36,
    paragraph: 6,
    anchorUnit: 2,
    owner: { anchorNode: 36, paragraph: 6, anchorUnit: 2 },
    geometry: { width: 1200, height: 900 },
  };
  const source = () =>
    hwpxInlineCellOwner(content, picture, { find: () => ({ first: host, count: 1 }) });
  const owner = source();
  const box = { ...identity, pageOrdinal: 0, x: 0, y: 0, width: 125, height: 110 };
  const part = (p, startUnit, endUnit) => ({
    ...identity,
    kind: 'text',
    paragraph: p.paragraph,
    startUnit,
    endUnit,
    text: p.text.slice(startUnit, endUnit),
    pageOrdinal: 0,
  });
  const marker = part(host, 2, 3);
  const rows = [part(before, 0, 1), part(before, 1, 3), part(host, 0, 2), marker];
  const frame = { x: 12, y: 65, width: 16, height: 12 };
  const check = (parts, row = marker, receipt = new Map()) =>
    verifyInlineCellPicture(
      owner,
      picture,
      { boxes: [box], rows: parts, tableAnchors: [anchor] },
      { ordinal: 0 },
      row,
      frame,
      receipt,
    );
  const receipt = new Map();
  assert.ok(check(rows, marker, receipt));
  assert.deepEqual(
    [...receipt].map(([row, info]) => [row.paragraph, info.markerUnits]),
    [
      [5, 0],
      [5, 0],
      [6, 0],
      [6, 1],
    ],
  );
  assert.equal(check(rows, rows[2]), false);
  for (const parts of [rows.slice(1), rows.slice(0, 3), [rows[0], ...rows], rows.toReversed()])
    assert.equal(check(parts), false);
  for (const [row, k, v] of [
    [rows[0], 'pageOrdinal', 1],
    [rows[1], 'text', ''],
    [rows[1], 'pageClip', {}],
    [rows[2], 'paragraph', 5],
    [marker, 'endUnit', 10],
    [marker, 'startUnit', 1],
  ]) {
    const old = row[k];
    row[k] = v;
    assert.equal(check(rows), false);
    row[k] = old;
  }
  for (const [k, v] of [
    ['clipped', true],
    ['text', 'abc\ufffc'],
    ['paragraph', 7],
    ['tableCell', { ...address, rowSpan: 2 }],
  ]) {
    const old = before[k];
    before[k] = v;
    assert.throws(source, /PrintPicturePaintIncomplete/);
    before[k] = old;
  }
});
