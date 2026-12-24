import type { EditorState } from '@hwpjs/core';

/** A reachable undo entry is not a dirty flag: the saved revision decides. */
export const isUnsaved = (state: EditorState) =>
  Boolean(state.documentId) && state.operationRevision !== state.savedOperationRevision;

/** The browser asks before it closes or leaves a page whose document is not saved. */
export function askBeforeLeaving(view: EventTarget, unsaved: () => boolean, signal: AbortSignal) {
  view.addEventListener(
    'beforeunload',
    (event) => {
      if (unsaved()) event.preventDefault();
    },
    { signal },
  );
}
