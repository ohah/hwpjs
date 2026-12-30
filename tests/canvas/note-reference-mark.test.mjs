import assert from 'node:assert/strict';
import test from 'node:test';
import { attachHwp5NoteReferenceDisplay } from '../../web/preview/hwp5-note-reference-display.mjs';
import { automaticNumberText, isNoteReference } from '../../web/preview/automatic-number-text.mjs';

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

test('각주 문단에 자동 번호가 없어도 원본의 각주 번호와 구역 서식이 일치하면 본문에만 표시한다', () => {
  const host = { section: 0, paragraph: 0, text: '내용\ufffc', automaticNumbers: [] };
  const body = { section: 0, paragraph: 1, text: '', automaticNumbers: [] };
  const source = {
    kind: 'footnote',
    paragraph: 0,
    control_node: 10,
    list_node: 11,
    paragraph_count: 1,
    number: 41,
    number_shape: 0,
    prefix: 0,
    suffix: 41,
  };
  const note = {
    section: 0,
    kind: 'footnote',
    hostParagraph: 0,
    controlNode: 10,
    listNode: 11,
    anchorUnit: 2,
    paragraphs: [1],
    source,
  };
  const shape = { kind: 'footnote', flags: 0, user_char: 0, prefix: 0, suffix: 41 };
  const content = {
    paragraphs: [host, body],
    hwp5Notes: [note],
    hwp5NoteShapes: [{ section: 0, shapes: [shape] }],
  };
  for (const mutate of [
    (c) => (c.hwp5Notes[0].source.number = 0),
    (c) => (c.hwp5Notes[0].source.number_shape = 2),
    (c) => (c.hwp5Notes[0].source.list_node = 15),
    (c) => (c.hwp5NoteShapes[0].shapes[0].suffix = 46),
    (c) => (c.hwp5NoteShapes[0].shapes[0].flags = 1),
    (c) => c.hwp5NoteShapes[0].shapes.push(shape),
    (c) => c.hwp5Notes.push(note),
    (c) => c.paragraphs.pop(),
    (c) => (c.automaticNumberErrors = [{ section: 0 }]),
    (c) => c.paragraphs[1].automaticNumbers.push({ hwp5Source: { kind: 2 } }),
  ]) {
    const copy = structuredClone(content);
    mutate(copy);
    attachHwp5NoteReferenceDisplay(copy);
    assert.equal(automaticNumberText(copy.paragraphs[0], 2), null);
  }
  attachHwp5NoteReferenceDisplay(content);
  attachHwp5NoteReferenceDisplay(content);
  assert.equal(automaticNumberText(host, 2), '41)');
  assert.equal(isNoteReference(host, 2), true);
  assert.deepEqual(host.automaticNumbers[0].numberNodes, []);
  assert.deepEqual(body.automaticNumbers, []);
});
