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
  if (edit.action === 'rewrite') {
    const { action: _action, change, ...request } = edit;
    return editor.rewriteSection({
      ...request,
      action: change,
      historyRevision: editor.historyRevision(),
    });
  }
  if (edit.action === 'insert') return insertControl(editor, format, edit);
  if (edit.action === 'picture-size') {
    const { section, node, width, height } = edit;
    editor.resizePicture({ section, pictureNode: node, width, height });
  } else if (edit.action === 'remove' || edit.action === 'text') {
    const { section, paragraph, startUnit, endUnit } = edit;
    editor.replaceObjectRanges({
      ranges: [{ section, paragraph: paragraph + (format === 'hwpx' ? 1 : 0), startUnit, endUnit }],
      text: edit.text ?? '',
    });
  } else if (edit.action === 'cell-sizes') editor.setCellSizes(edit.cells);
  else throw Error('InvalidObjectEdit');
  return { application: 'applied' };
}

function insertControl(editor, format, { section, paragraph, unit, options }) {
  if (format === 'hwpx') {
    const { schemaVersion: _schema, ...target } = editor.inlineObjectOwner({
      section,
      paragraph: paragraph + 1,
    });
    return editor.insertControl({ target: { ...target, unit }, ...options });
  }
  const [reference] = editor.currentReferences(section, { first: paragraph, count: 1 }).references;
  return editor.insertControl({ reference, start: unit, ...options });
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
  if (edit.action === 'rewrite' && !edit.members) {
    const node = follow(edit.section, edit.node);
    // Edits of one object of a group change nothing in front of it but what moves the group too.
    const within = edit.inside - edit.node;
    return () => {
      const now = node();
      return { ...edit, node: now, ...(edit.inside !== undefined && { inside: now + within }) };
    };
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
  // A turned object gives up the saved lines of its paragraph, which stand behind it in the source.
  const ordered = edits.every((edit) => edit.action === 'rewrite')
    ? edits.toSorted((left, right) => right.node - left.node)
    : edits;
  const own = ordered.length > 1 ? ordered.map((edit) => stable(editor, edit)) : ordered;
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
