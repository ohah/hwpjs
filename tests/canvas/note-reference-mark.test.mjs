import assert from 'node:assert/strict';
import test from 'node:test';
import { isNoteReference } from '../../web/preview/automatic-number-text.mjs';

test('only the number of a note in the text around it is small and raised', () => {
  const numbered = (kind) => ({ text: 'a\ufffc', automaticNumbers: [{ unit: 1, kind }] });
  for (const kind of ['note-reference', 'hwp5-note-reference']) {
    assert.equal(isNoteReference(numbered(kind), 1), true, kind);
    assert.equal(isNoteReference(numbered(kind), 0), false, kind);
    assert.equal(isNoteReference(numbered(kind), 1, 'number-prefix'), false, kind);
  }
  assert.equal(isNoteReference(numbered(undefined), 1), false);
  assert.equal(isNoteReference({ text: 'a' }, 0), false);
});
