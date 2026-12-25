import { createCommand, type SelectionTarget } from './commands.ts';
import {
  captureInlineObjectCreateTarget,
  admitInlineObjectCreateTarget,
  type InlineObjectCreateTarget,
} from './inline-object-owner.ts';
import { inlineInsertRecord } from '../../../../js/hwpx-inline-object-record.mjs';
import { checkedNoteDeleteRequest } from '../../../../js/hwpx-note-delete.mjs';
import type { EditorState } from '../state/editor-state.ts';
import type { NoteDeleteMessage } from './note-delete-dto.ts';
import { captureHwp5NoteSelection } from './note-insert.ts';
import { currentInlineObjectInsertCaret } from './inline-object-insert.ts';
import { selectionMessage } from './selection.ts';
export interface DeleteNotePayload {
  readonly target: InlineObjectCreateTarget | SelectionTarget;
  readonly selectionVersion: number;
}
export const DELETE_NOTE_COMMAND = createCommand<DeleteNotePayload>('delete-note');
export function captureNoteDeletePayload(input: unknown): DeleteNotePayload {
  const p = inlineInsertRecord(input, ['target', 'selectionVersion']);
  if (
    typeof p.selectionVersion !== 'number' ||
    !Number.isSafeInteger(p.selectionVersion) ||
    p.selectionVersion < 0 ||
    Object.is(p.selectionVersion, -0)
  )
    throw Error('InvalidNoteSelectionVersion');
  if (
    p.target &&
    typeof p.target === 'object' &&
    Object.getOwnPropertyDescriptor(p.target, 'format')?.value === 'hwp5'
  )
    return { target: captureHwp5NoteSelection(p.target), selectionVersion: p.selectionVersion };
  const target = captureInlineObjectCreateTarget(p.target);
  checkedNoteDeleteRequest({ target: target.address });
  return { target, selectionVersion: p.selectionVersion };
}
export function getNoteDeleteAvailability(state: EditorState): {
  enabled: boolean;
  reason?: string;
} {
  const c = state.content as Record<string, unknown> | undefined;
  if (state.status !== 'ready') return { enabled: false, reason: 'EditorNotReady' };
  if (state.historyRecoveryRequired) return { enabled: false, reason: 'HistoryRecoveryRequired' };
  if (c?.readOnly || (state.capabilities as Record<string, unknown>)?.readOnly)
    return { enabled: false, reason: 'ReadOnlyDocument' };
  if (
    (c?.format !== 'hwpx' && c?.format !== 'hwp5') ||
    c?.noteDeletionAvailable !== true ||
    (c.format === 'hwpx' && c.inlineObjectPlacementVersion !== 1)
  )
    return { enabled: false, reason: 'NoteDeletionUnavailable' };
  if (c?.limited || c?.window) return { enabled: false, reason: 'NoteRequiresFullDocument' };
  if (
    state.nativeHistoryStats?.protocolVersion !== 2 ||
    !Number.isSafeInteger(state.nativeHistoryRevision)
  )
    return { enabled: false, reason: 'HistoryV2Required' };
  if (c.format === 'hwp5') {
    try {
      selectedHwp5Note(state, state.selection as SelectionTarget, state.stateVersion);
    } catch (error) {
      return { enabled: false, reason: (error as Error).message };
    }
  }
  return { enabled: true };
}
export function noteDeleteMessage(p: DeleteNotePayload, state: EditorState): NoteDeleteMessage {
  const available = getNoteDeleteAvailability(state);
  if (!available.enabled) throw Error(available.reason);
  if (p.target.coordinateSpace !== 'inline-object') {
    const mapped = selectedHwp5Note(state, p.target, p.selectionVersion);
    return {
      kind: 'delete-note',
      request: { reference: mapped.reference, start: mapped.startUnit },
    };
  }
  const target = admitInlineObjectCreateTarget(state, p.target, p.selectionVersion);
  return { kind: 'delete-note', request: checkedNoteDeleteRequest({ target }) };
}

function selectedHwp5Note(state: EditorState, target: SelectionTarget, version: number) {
  const content = state.content as {
    format?: string;
    hwp5Notes?: readonly {
      section: number;
      hostParagraph: number;
      anchorUnit: number;
    }[];
  };
  if (target?.format !== 'hwp5' || content?.format !== 'hwp5')
    throw Error('UnsupportedNoteDeleteOwner');
  const row = currentInlineObjectInsertCaret(state, target, version, 'note');
  if (row.text[target.startUnit] !== '\ufffc') throw Error('InvalidNoteDeleteAnchor');
  let found = false;
  for (const note of content.hwp5Notes ?? []) {
    if (
      note.section !== target.section ||
      note.hostParagraph !== target.paragraph ||
      note.anchorUnit !== target.startUnit
    )
      continue;
    if (found) throw Error('InvalidNoteDeleteAnchor');
    found = true;
  }
  if (!found) throw Error('InvalidNoteDeleteAnchor');
  const mapped = selectionMessage(target, state);
  if (!mapped.reference) throw Error('InvalidCurrentNoteReference');
  return mapped;
}
