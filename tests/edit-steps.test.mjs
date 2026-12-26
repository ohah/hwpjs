import assert from 'node:assert/strict';
import test from 'node:test';
import { sendFresh, takesBack } from '../apps/demo/src/edit-steps.ts';

const editorAt = (revision) => {
  const calls = [];
  const state = {
    token: { documentId: 'one', generation: 1 },
    nativeHistoryRevision: revision,
  };
  return {
    calls,
    state,
    getEditorState: () => state,
    undo: async () => (calls.push('undo'), { status: 'committed-with-snapshot' }),
  };
};
const stale = { status: 'rejected-unapplied', error: 'StaleControlInsertSelection' };

test('커서만 옮겨져 거절된 편집은 다시 보내고, 그 밖의 거절은 그대로 알린다', async () => {
  const editor = editorAt(3);
  const answers = [stale, stale, { status: 'committed-with-snapshot' }];
  assert.equal(
    (await sendFresh(editor, async () => answers.shift())).status,
    'committed-with-snapshot',
  );
  let sent = 0;
  const refused = { status: 'rejected-unapplied', error: 'UnsupportedSectionBreakMemo' };
  assert.equal(await sendFresh(editor, async () => (sent++, refused)), refused);
  assert.equal(sent, 1);
  assert.equal(
    await sendFresh(editor, async () => (editor.state.nativeHistoryRevision++, stale)),
    stale,
  );
});

test('뒤 편집이 거절되면 앞 편집을 되돌리고, 다른 편집이 끼면 두고 간다', async () => {
  const editor = editorAt(3);
  assert.equal(await takesBack(editor)(), true);
  assert.deepEqual(editor.calls, ['undo']);
  const undo = takesBack(editor);
  editor.state.nativeHistoryRevision++;
  assert.equal(await undo(), false);
  assert.deepEqual(editor.calls, ['undo']);
});
