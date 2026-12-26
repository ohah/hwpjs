import assert from 'node:assert/strict';
import test from 'node:test';
import { measureVerticalCellFlow } from '../web/preview/vertical-cell-flow.mjs';

const measure = (text) => ({ width: text.length * 10, height: 12 });
const paragraph = (text, index = 0) => ({
  section: 0,
  paragraph: index,
  text,
  characterRanges: [],
});
const cell = { sourceTextDirection: 1, sourceVerticalAlignment: 0 };
const flow = (texts, size) =>
  measureVerticalCellFlow(cell, texts.map(paragraph), { ...size, measure, maxRows: 100 });

test('a low cell keeps the lines that stand side by side across it', () => {
  const low = flow(['가나', '다라', '마바', '사아'], { width: 300, height: 30 });
  assert.equal(low.turned, true);
  assert.equal(low.height, 30);
  assert.ok(low.rows.every((row) => row.y + row.height <= 30));
  // The whole way across is there again once the lines turn.
  const across = low.rows.map((row) => row.y + row.turnedCell.across);
  const step = across[1] - across[0];
  assert.ok(step >= 12);
  assert.deepEqual(
    across.map((y) => Math.round(y - across[0])),
    [0, 1, 2, 3].map((index) => Math.round(index * step)),
  );
});

test('a narrow cell gets higher until its lines find room', () => {
  const text = '가나다라마바사아자차';
  const narrow = flow([text], { width: 40, height: 20 });
  assert.ok(narrow.height > 20 && narrow.height <= 100);
  assert.ok(narrow.rows.length <= 3);
  assert.equal(narrow.rows.map((row) => row.text).join(''), text);
});
