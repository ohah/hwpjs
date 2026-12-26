const axes = { 'delete-row': ['row', 'rowSpan'], 'delete-column': ['column', 'columnSpan'] };

/** The memos about the text of the cells that a deleted row or column takes with it. */
export function memosOfLine(content, table, { action, index }) {
  const [at, span] = axes[action] ?? [];
  const going = new Set(
    (at ? table.cells : [])
      .filter((cell) => cell[at] === index && cell[span] === 1)
      .flatMap(({ paragraphs }) => paragraphs),
  );
  return (content.hwp5Memos ?? []).filter(
    (memo) => memo.section === table.section && going.has(memo.anchorParagraph),
  );
}

/**
 * HWP5 keeps the text of a memo behind the body, and the engine takes no cell away that leaves one
 * there. So the memos go first. `join(from, to)` links two revisions of the history, and one undo
 * brings all of it back. The document stays as it was when one of the edits is refused.
 */
export async function deleteLineWithMemos({ editor, message, content, remove, join }) {
  try {
    remove(message);
    return;
  } catch (error) {
    if (error?.message !== 'UnsupportedSourceTableGrid') throw error;
    let steps = 0,
      place;
    const step = (run) => {
      const before = editor.historyRevision();
      run();
      if (steps++ || message.undoWithPrevious) join(before, editor.historyRevision());
    };
    try {
      for (;;) {
        const now = await content();
        // A table gets another node when a memo in it goes. Its place in the text stays.
        const table = now.tables?.find((row) =>
          place
            ? row.section === place.section &&
              row.hostParagraph === place.hostParagraph &&
              row.anchorUnit === place.anchorUnit
            : row.section === message.section && row.tableNode === message.tableNode,
        );
        const [memo] = table ? memosOfLine(now, table, message) : [];
        if (!memo) {
          if (!steps) throw error;
          step(() => remove({ ...message, tableNode: table.tableNode }));
          return;
        }
        place ??= table;
        const own = now.paragraphs.find(
          (row) => row.section === memo.section && row.paragraph === memo.paragraphs[0],
        );
        step(() => {
          const gone = editor.removeField({
            kind: 'memo',
            reference: own.currentReference,
            start: 0,
          });
          if (gone.application === 'unknown') throw Error('HistoryMutationUncertain');
          if (gone.application !== 'applied') throw Error(gone.error || 'FieldNotFound');
        });
      }
    } catch (cause) {
      if (cause?.message === 'HistoryMutationUncertain') throw cause;
      while (steps > 0 && editor.undo()) steps--;
      throw error;
    }
  }
}
