import { objectGeometryPatchRefusal } from '../../js/object-geometry-edit.mjs';

function perform(editor, format, edit) {
  if (edit.action === 'geometry') {
    const { selector, owner, frame, historyRevision, binding } = editor.objectGeometry(
      edit.selector,
    );
    return editor.setObjectGeometry({
      selector,
      owner,
      expected: frame,
      historyRevision,
      binding,
      patch: edit.patch,
    });
  }
  if (edit.action === 'order')
    return editor.setObjectOrder({
      section: edit.section,
      node: edit.node,
      place: edit.place,
      past: edit.past,
      historyRevision: editor.historyRevision(),
    });
  if (edit.action === 'picture-size') {
    const { section, node, width, height } = edit;
    editor.resizePicture({ section, pictureNode: node, width, height });
  } else if (edit.action === 'remove') {
    const { section, paragraph, startUnit, endUnit } = edit;
    editor.replaceObjectRanges({
      ranges: [{ section, paragraph: paragraph + (format === 'hwpx' ? 1 : 0), startUnit, endUnit }],
      text: '',
    });
  } else throw Error('InvalidObjectEdit');
  return { application: 'applied' };
}

/** An edit that finds its objects again after the edits before it, which can change their nodes. */
function stable(editor, edit) {
  const follow = (section, node) => {
    if (typeof editor.objectOrdinal !== 'function') return () => node;
    const place = editor.objectOrdinal(section, node);
    return () => editor.objectNode(section, place);
  };
  if (edit.action === 'geometry') {
    // A refusal is better known before the first edit, as an edit taken back can be redone.
    const refusal = objectGeometryPatchRefusal(editor.objectGeometry(edit.selector), edit.patch);
    if (refusal) throw Error(refusal);
    const node = follow(edit.selector.section, edit.selector.node);
    return () => ({ ...edit, selector: { ...edit.selector, node: node() } });
  }
  if (edit.action === 'order' || edit.action === 'picture-size') {
    const node = follow(edit.section, edit.node);
    const past = Number.isInteger(edit.past) ? follow(edit.section, edit.past) : () => null;
    return () => ({ ...edit, node: node(), ...(edit.action === 'order' && { past: past() }) });
  }
  return edit;
}

/**
 * Edits of one or more objects that undo and redo take together. `join(from, to)` links two
 * revisions of the history. The document stays as it was when one of the edits is refused.
 */
export function applyObjectEdits(editor, format, { edits, undoWithPrevious }, join) {
  const own = edits.length > 1 ? edits.map((edit) => stable(editor, edit)) : edits;
  let steps = 0;
  const undo = () => {
    while (steps > 0 && editor.undo()) steps--;
  };
  for (const edit of own) {
    const before = editor.historyRevision();
    let outcome;
    try {
      outcome = perform(editor, format, typeof edit === 'function' ? edit() : edit);
      if (outcome.application === 'unknown') return outcome;
      if (outcome.error || outcome.cleanupError) throw Error(outcome.error || outcome.cleanupError);
    } catch (error) {
      undo();
      throw error;
    }
    const after = editor.historyRevision();
    if (after === before) continue;
    if (steps++ || undoWithPrevious) join(before, after);
  }
  return { application: steps ? 'applied' : 'unapplied', changed: steps > 0 };
}
