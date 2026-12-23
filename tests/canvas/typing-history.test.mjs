import test from 'node:test';
import assert from 'node:assert/strict';
import { createTypingHistory } from '../../web/preview/typing-history.mjs';

/** An editor whose text is its only state; revisions are never reused. */
function editorWith(text) {
  const past = [{ revision: 0, text }],
    future = [];
  let revisions = 0;
  return {
    get text() {
      return past.at(-1).text;
    },
    historyRevision: () => past.at(-1).revision,
    undo() {
      if (past.length === 1) return false;
      future.push(past.pop());
      return true;
    },
    redo() {
      if (!future.length) return false;
      past.push(future.pop());
      return true;
    },
    splice(startUnit, endUnit, inserted) {
      const { text } = past.at(-1);
      future.length = 0;
      past.push({
        revision: ++revisions,
        text: text.slice(0, startUnit) + inserted + text.slice(endUnit),
      });
    },
  };
}
function typist(text) {
  const editor = editorWith(text),
    history = createTypingHistory();
  const type = (startUnit, endUnit, inserted, owner = { section: 0, paragraph: 0 }) => {
    const from = editor.historyRevision();
    editor.splice(startUnit, endUnit, inserted);
    history.record(
      { ...owner, startUnit, endUnit, text: inserted },
      from,
      editor.historyRevision(),
    );
  };
  const keys = (at, word) => [...word].forEach((key, i) => type(at + i, at + i, key));
  const steps = (kind) => {
    const seen = [];
    while (history.step(editor, kind)) seen.push(editor.text);
    return seen;
  };
  return { editor, history, type, keys, steps };
}

test('undo and redo take typing back a word at a time', () => {
  const t = typist('');
  t.keys(0, '새 문서 작성');
  assert.equal(t.editor.text, '새 문서 작성');
  assert.deepEqual(t.steps('undo'), ['새 문서 ', '새 ', '']);
  assert.deepEqual(t.steps('redo'), ['새 ', '새 문서 ', '새 문서 작성']);
  assert.equal(t.history.step(t.editor, 'redo'), false);
});

test('a run of deletions is one step in either direction', () => {
  const t = typist('가나다라마');
  t.type(4, 5, '');
  t.type(3, 4, '');
  t.type(0, 1, '');
  t.type(0, 1, '');
  assert.equal(t.editor.text, '다');
  assert.deepEqual(t.steps('undo'), ['가나다', '가나다라마']);
  assert.deepEqual(t.steps('redo'), ['가나다', '다']);
});

test('a moved caret another paragraph and any other edit end the run', () => {
  const t = typist('--');
  t.keys(0, '가');
  t.keys(3, '나'); // elsewhere in the paragraph
  t.type(4, 4, '다', { section: 0, paragraph: 1 });
  t.type(5, 5, '라', { section: 0, paragraph: 1 });
  t.editor.splice(0, 0, '<'); // not typed: a command
  t.type(7, 7, '마', { section: 0, paragraph: 1 });
  assert.deepEqual(t.steps('undo'), ['<가--나다라', '가--나다라', '가--나', '가--', '--']);
});

test('typing after an undo starts a new step and leaves no way back to the old one', () => {
  const t = typist('');
  t.keys(0, '가나');
  assert.equal(t.history.step(t.editor, 'undo'), true);
  assert.equal(t.editor.text, '');
  t.keys(0, '다라');
  assert.deepEqual(t.steps('undo'), ['']);
  assert.deepEqual(t.steps('redo'), ['다라']);
});

test('replacing a selection starts a word and a splice that changed nothing is ignored', () => {
  const t = typist('제목');
  t.type(0, 2, '새');
  t.type(1, 1, '글');
  t.history.record({ section: 0, paragraph: 0, startUnit: 2, endUnit: 2, text: '' }, 2, 2);
  t.type(2, 2, '꼴');
  assert.deepEqual(t.steps('undo'), ['제목']);
});
