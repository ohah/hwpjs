import { checkedHwpxPictureDeletionTarget } from '../../js/hwpx-picture-deletion.mjs';

export function createHwpxPictureDeletionCommands(current, available) {
  let held;
  function requireEditor() {
    const editor = current();
    if (!editor || !available()) throw Error('HwpxPictureDeletionUnavailable');
    return editor;
  }
  function discard({ editor, leaseKey }) {
    try {
      editor.releaseHwpxPictureDeletion(leaseKey);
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
      const target = checkedHwpxPictureDeletionTarget(input);
      const revision = editor.historyRevision();
      if (held?.editor === editor) discard(held);
      held = undefined;
      const lease = editor.captureHwpxPictureDeletion(target);
      held = { editor, leaseKey: lease.leaseKey, revision };
      return { lease, target, captureRevision: revision };
    },
    apply(key) {
      const editor = requireEditor();
      if (!held || held.editor !== editor || held.leaseKey !== key)
        throw Error('StaleHwpxPictureDeletionCapture');
      const owned = held;
      held = undefined;
      try {
        if (owned.revision !== editor.historyRevision())
          throw Error('StaleHwpxPictureDeletionCapture');
        return editor.deleteHwpxPicture(key);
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
