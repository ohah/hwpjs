import assert from 'node:assert/strict';
import test from 'node:test';
import { placeAfterRemoval, staysInPlace } from '../../web/preview/object-drop-place.mjs';
import { createTypingHistory } from '../../web/preview/typing-history.mjs';

const paragraphs = (...texts) => texts.map((text, paragraph) => ({ section: 0, paragraph, text }));
const at = (paragraph, unit) => ({ section: 0, paragraph, unit });

test('a place behind the object in its own paragraph comes one unit nearer', () => {
  const change = {
    before: paragraphs('가\ufffc나다', '라마'),
    after: paragraphs('가나다', '라마'),
    from: at(0, 1),
  };
  assert.deepEqual(placeAfterRemoval({ ...change, to: at(0, 3) }), at(0, 2));
  assert.deepEqual(placeAfterRemoval({ ...change, to: at(0, 0) }), at(0, 0));
  assert.deepEqual(placeAfterRemoval({ ...change, to: at(1, 1) }), at(1, 1));
  assert.equal(staysInPlace(at(0, 1), at(0, 2)), true);
  assert.equal(staysInPlace(at(0, 1), at(0, 3)), false);
});

test('the paragraphs of a text box go with it, and nothing can be dropped into them', () => {
  const change = {
    before: paragraphs('\ufffc', '상자', '글', '라마'),
    after: paragraphs('', '라마'),
    from: at(0, 0),
    inner: ({ paragraph }) => paragraph === 1 || paragraph === 2,
  };
  assert.deepEqual(placeAfterRemoval({ ...change, to: at(3, 1) }), at(1, 1));
  assert.equal(placeAfterRemoval({ ...change, to: at(2, 0) }), null);
  // Another change came in between.
  assert.equal(placeAfterRemoval({ ...change, after: paragraphs('', '라바'), to: at(3, 1) }), null);
});

test('undo and redo take both halves of a move together', () => {
  const past = [0, 1, 2, 3],
    future = [];
  const editor = {
    historyRevision: () => past.at(-1),
    undo: () => past.length > 1 && !!future.push(past.pop()),
    redo: () => future.length > 0 && !!past.push(future.pop()),
  };
  const history = createTypingHistory();
  history.join(2, 3);
  history.step(editor, 'undo');
  assert.equal(editor.historyRevision(), 1);
  history.step(editor, 'redo');
  assert.equal(editor.historyRevision(), 3);
});
