/** What the mark of an object takes in the text of the source. */
export const objectUnits = (format) => (format === 'hwp5' ? 8 : 1);

/**
 * Puts one object after another into a paragraph. `insert(object, unit)` puts one in, and
 * `join(from, to)` links two revisions of the history, so that undo takes them all back.
 * The document stays as it was when one of them is refused.
 */
export function insertObjectSet(editor, format, objects, unit, insert, join) {
  let steps = 0,
    first;
  const undo = () => {
    while (steps > 0 && editor.undo()) steps--;
  };
  for (const [index, object] of objects.entries()) {
    const before = editor.historyRevision();
    try {
      const outcome = insert(object, unit + index * objectUnits(format), index);
      if (outcome.application === 'unknown') return outcome;
      if (outcome.application !== 'applied')
        throw Error(outcome.error || outcome.cleanupError || 'ObjectPasteUnavailable');
      first ??= outcome;
    } catch (error) {
      undo();
      throw error;
    }
    if (steps++) join(before, editor.historyRevision());
  }
  return first;
}
