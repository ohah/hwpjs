import { checkedHwpxPictureDeletionTarget } from '../../js/hwpx-picture-deletion.mjs';

export function createHwpxPictureDeletionCommands(current, available, format = 'hwpx') {
  return createStandaloneObjectDeletionCommands(
    current,
    available,
    format,
    'Picture',
    checkedHwpxPictureDeletionTarget,
  );
}

export function createStandaloneObjectDeletionCommands(
  current,
  available,
  format,
  object,
  checkedTarget,
) {
  const label = format === 'hwp5' ? 'Hwp5' : 'Hwpx';
  const method = label + object;
  const diagnosis = (object === 'Drawing' ? label : 'Hwpx') + object + 'Deletion';
  let held;
  function requireEditor() {
    const editor = current();
    if (!editor || !available()) throw Error(diagnosis + 'Unavailable');
    return editor;
  }
  function discard({ editor, leaseKey }) {
    try {
      editor['release' + method + 'Deletion'](leaseKey);
    } catch {
      /* Retired lease. */
    }
  }
  return {
    reset() {
      held = undefined;
    },
    capture(input) {
      const editor = requireEditor();
      const target = checkedTarget(input);
      const revision = editor.historyRevision();
      if (held?.editor === editor) discard(held);
      held = undefined;
      const lease = editor['capture' + method + 'Deletion'](target);
      held = { editor, leaseKey: lease.leaseKey, revision };
      return { lease, target, captureRevision: revision };
    },
    apply(key) {
      const editor = requireEditor();
      if (!held || held.editor !== editor || held.leaseKey !== key)
        throw Error('Stale' + diagnosis + 'Capture');
      const owned = held;
      held = undefined;
      try {
        if (owned.revision !== editor.historyRevision())
          throw Error('Stale' + diagnosis + 'Capture');
        return editor['delete' + method](key);
      } catch (error) {
        discard(owned);
        throw error;
      }
    },
    release(key) {
      if (!held || held.editor !== current() || held.leaseKey !== key) return;
      const owned = held;
      held = undefined;
      discard(owned);
    },
  };
}
