/** Typing enters the history one splice at a time. This remembers which splices belong to one
 * word or one run of deletions, so that undo and redo take them together. Revisions are unique
 * within an editor's history and any other edit starts a new revision, which ends the run. */
export function createTypingHistory() {
  const before = new Map(),
    after = new Map();
  let run = null;
  return {
    /** An edit typed at the caret moved the history from one revision to the next. */
    record({ section, paragraph, identity, row, column, startUnit, endUnit, text }, from, to) {
      if (from === to || typeof text !== 'string') return;
      const owner = JSON.stringify([section, paragraph, identity, row, column]);
      const deletion = text === '' && endUnit > startUnit;
      const continues =
        run?.revision === from &&
        run.owner === owner &&
        run.deletion === deletion &&
        (deletion
          ? endUnit === run.at || startUnit === run.at
          : startUnit === endUnit && startUnit === run.at && !(run.spaced && /^\S/.test(text)));
      if (continues) {
        before.set(to, from);
        after.set(from, to);
      }
      run = {
        revision: to,
        owner,
        deletion,
        at: startUnit + text.length,
        spaced: /\s$/.test(text),
      };
    },
    /** The edit that led to `to` finishes the one that led to `from`. */
    join(from, to) {
      if (from === to) return;
      before.set(to, from);
      after.set(from, to);
      run = null;
    },
    /** Undoes or redoes once, then again while the next step belongs to the same run. */
    step(editor, kind) {
      const linked = kind === 'undo' ? before : after;
      const joined = () => linked.size > 0 && linked.has(editor.historyRevision());
      let changed = false,
        again;
      do {
        // An undo asks about the edit it removes, a redo about the one after it.
        if (kind === 'undo') again = joined();
        if (!editor[kind]()) break;
        changed = true;
        if (kind === 'redo') again = joined();
      } while (again);
      return changed;
    },
  };
}
