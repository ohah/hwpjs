import type { EditorState } from '@hwpjs/core';

// Documents that came from another example page with changes that were never saved to a file.
const carried = new Set<string>();

/** A reachable undo entry is not a dirty flag: the saved revision decides. */
export const isUnsaved = (state: EditorState) =>
  Boolean(state.documentId) &&
  (state.operationRevision !== state.savedOperationRevision ||
    carried.has(state.documentId as string));

export const carryUnsaved = (documentId: string | null) => {
  if (documentId) carried.add(documentId);
};
/** The file has the changes now. */
export const settleUnsaved = (documentId: string | null) => {
  if (documentId) carried.delete(documentId);
};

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
