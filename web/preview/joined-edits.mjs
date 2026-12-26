/**
 * Runs edits of the engine as one step of undo: `join(from, to)` links two revisions of the
 * history. A refusal takes back the edits before it.
 */
export function joinedEdits(editor, edits, join) {
  let steps = 0;
  try {
    for (const edit of edits) {
      const before = editor.historyRevision();
      edit();
      const after = editor.historyRevision();
      if (after !== before && steps++) join(before, after);
    }
  } catch (error) {
    while (steps > 0 && editor.undo()) steps--;
    throw error;
  }
}
