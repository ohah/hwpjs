import type { EditorState } from './editor-state.ts';
import type { SelectionTarget } from '../commands/commands.ts';
import {
  validateSelection,
  selectionMessage,
  replacementMessage,
  replacesObjects,
} from '../commands/selection.ts';

export interface SelectionClipboard {
  readonly target: SelectionTarget | null;
  readonly text: string | null;
  readonly copyReason: string | null;
  readonly editReason: string | null;
  /** Why other text cannot take the place of the selection, objects included. */
  readonly replaceReason: string | null;
  readonly stateVersion: number;
}
/** Plain text from a validated public selection; Native still owns mutation permission. */
export function getSelectionClipboard(state: EditorState): SelectionClipboard {
  const unavailable = (reason: string): SelectionClipboard =>
    Object.freeze({
      target: null,
      text: null,
      copyReason: reason,
      editReason: reason,
      replaceReason: reason,
      stateVersion: state.stateVersion,
    });
  if (!state.documentId || state.status === 'empty') return unavailable('NoDocument');
  if (state.status !== 'ready')
    return unavailable(state.status === 'refresh-required' ? 'RefreshRequired' : 'EditorNotReady');
  if (state.selection == null) return unavailable('MissingSelection');
  try {
    const selected = state.selection as SelectionTarget;
    const row = validateSelection(selected, state);
    const target: SelectionTarget = Object.freeze({
      ...state.token,
      coordinateSpace: selected.coordinateSpace,
      format: selected.format,
      owner: selected.owner,
      section: selected.section,
      paragraph: selected.paragraph,
      startUnit: selected.startUnit,
      endUnit: selected.endUnit,
      affinity: selected.affinity,
    });
    const selectedText = row.text.slice(target.startUnit, target.endUnit);
    // An object has no plain text. Copying takes the words around it; cutting would lose it.
    const text = selectedText.replaceAll('\ufffc', '');
    const holdsObject = text.length !== selectedText.length;
    const objectReason = holdsObject ? 'ClipboardObjectSelectionUnsupported' : null;
    const refusal = (check: () => unknown) => {
      try {
        check();
        return null;
      } catch (error) {
        return error instanceof Error ? error.message : String(error);
      }
    };
    return Object.freeze({
      target,
      text: text || !holdsObject ? text : null,
      copyReason: text ? null : (objectReason ?? 'EmptyClipboardSelection'),
      editReason: objectReason ?? refusal(() => selectionMessage(target, state)),
      replaceReason: replacesObjects(state)
        ? refusal(() => replacementMessage(target, state))
        : (objectReason ?? refusal(() => selectionMessage(target, state))),
      stateVersion: state.stateVersion,
    });
  } catch (error) {
    return unavailable(error instanceof Error ? error.message : String(error));
  }
}
