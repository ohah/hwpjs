import type { CommandResult, HeadlessEditor } from '@hwpjs/core';

type StepEditor = Pick<HeadlessEditor, 'getEditorState' | 'undo'>;
const revisionOf = (editor: StepEditor) => {
  const { documentId, generation, nativeHistoryRevision } = editor.getEditorState();
  return `${documentId}:${generation}:${nativeHistoryRevision}`;
};

/**
 * Sends an edit again when the page has only moved the caret since the edit was made. An edit right
 * behind another one meets that, as the page puts its caret in place a little later.
 */
export async function sendFresh(
  editor: StepEditor,
  send: () => Promise<CommandResult>,
): Promise<CommandResult> {
  for (let turn = 0; ; turn++) {
    const before = revisionOf(editor);
    const result = await send();
    if (
      turn === 4 ||
      result.status !== 'rejected-unapplied' ||
      !String(result.error ?? '').startsWith('Stale') ||
      revisionOf(editor) !== before
    )
      return result;
  }
}

/**
 * For a command made of several edits. Called right behind one of them, it gives what takes that
 * edit back when a later one is refused. An edit of someone else in between stays as it is.
 */
export function takesBack(editor: StepEditor): () => Promise<boolean> {
  const made = revisionOf(editor);
  return async () => {
    if (revisionOf(editor) !== made) return false;
    const { status } = await editor.undo();
    return status === 'committed-with-snapshot';
  };
}
