import { createCommand, type SelectionTarget } from './commands.ts';
import {
  captureInlineObjectCreateTarget,
  admitInlineObjectCreateTarget,
  type InlineObjectCreateTarget,
} from './inline-object-owner.ts';
import type { EditorState } from '../state/editor-state.ts';
import { inlineInsertRecord } from '../../../../js/hwpx-inline-object-record.mjs';
import { checkedNoteInsertOptions } from '../../../../js/hwpx-note-create.mjs';
import { checkedHwp5NoteInsertOptions } from '../../../../js/hwp5-note-insert.mjs';
import { currentInlineObjectInsertCaret } from './inline-object-insert.ts';
import { selectionMessage } from './selection.ts';
import type {
  NoteInsertOptions,
  Hwp5NoteInsertOptions,
  NoteKind,
  NoteInsertMessage,
} from './note-insert-dto.ts';
export type {
  NoteInsertOptions,
  Hwp5NoteInsertOptions,
  NoteFormat,
  NotePolicyShape,
  NoteKind,
} from './note-insert-dto.ts';
export type InsertNotePayload =
  | {
      readonly target: InlineObjectCreateTarget;
      readonly selectionVersion: number;
      readonly options: NoteInsertOptions;
    }
  | {
      readonly target: SelectionTarget;
      readonly selectionVersion: number;
      readonly options: Hwp5NoteInsertOptions;
    };
export const INSERT_FOOTNOTE_COMMAND = createCommand<InsertNotePayload>('insert-footnote');
export const INSERT_ENDNOTE_COMMAND = createCommand<InsertNotePayload>('insert-endnote');
export function captureNoteInsertPayload(input: unknown): InsertNotePayload {
  const p = inlineInsertRecord(input, ['target', 'selectionVersion', 'options']);
  if (
    typeof p.selectionVersion !== 'number' ||
    !Number.isSafeInteger(p.selectionVersion) ||
    p.selectionVersion < 0
  )
    throw Error('InvalidNoteSelectionVersion');
  if (
    p.target &&
    typeof p.target === 'object' &&
    Object.getOwnPropertyDescriptor(p.target, 'format')?.value === 'hwp5'
  ) {
    const target = captureHwp5NoteSelection(p.target);
    return {
      target,
      selectionVersion: p.selectionVersion,
      options: checkedHwp5NoteInsertOptions(p.options),
    };
  }
  return {
    target: captureInlineObjectCreateTarget(p.target),
    selectionVersion: p.selectionVersion,
    options: checkedNoteInsertOptions(p.options),
  };
}
export function captureHwp5NoteSelection(input: unknown): SelectionTarget {
  return inlineInsertRecord(input, [
    'editorId',
    'documentId',
    'generation',
    'operationRevision',
    'viewRevision',
    'coordinateSpace',
    'format',
    'owner',
    'section',
    'paragraph',
    'startUnit',
    'endUnit',
    'affinity',
  ]) as unknown as SelectionTarget;
}
export function getNoteInsertAvailability(state: EditorState): {
  enabled: boolean;
  reason?: string;
} {
  const c = state.content as any;
  if (state.status !== 'ready') return { enabled: false, reason: 'EditorNotReady' };
  if (state.historyRecoveryRequired) return { enabled: false, reason: 'HistoryRecoveryRequired' };
  if (c?.readOnly || (state.capabilities as any)?.readOnly)
    return { enabled: false, reason: 'ReadOnlyDocument' };
  if (
    (c?.format !== 'hwpx' && c?.format !== 'hwp5') ||
    c?.noteCreationAvailable !== true ||
    (c.format === 'hwpx' && c.inlineObjectPlacementVersion !== 1)
  )
    return { enabled: false, reason: 'NoteCreationUnavailable' };
  if (c?.limited || c?.window) return { enabled: false, reason: 'NoteRequiresFullDocument' };
  if (
    state.nativeHistoryStats?.protocolVersion !== 2 ||
    !Number.isSafeInteger(state.nativeHistoryRevision)
  )
    return { enabled: false, reason: 'HistoryV2Required' };
  if (c.format === 'hwp5') {
    try {
      const selection = state.selection as SelectionTarget;
      if (selection?.format !== 'hwp5') throw Error('UnsupportedNoteInsertOwner');
      currentInlineObjectInsertCaret(state, selection, state.stateVersion, 'note');
    } catch (error) {
      return { enabled: false, reason: (error as Error).message };
    }
  }
  return { enabled: true };
}
export function noteInsertMessage(
  p: InsertNotePayload,
  state: EditorState,
  kind: NoteKind,
): NoteInsertMessage {
  const available = getNoteInsertAvailability(state);
  if (!available.enabled) throw Error(available.reason);
  const messageKind = kind === 'foot' ? 'insert-footnote' : 'insert-endnote';
  if (p.target.coordinateSpace !== 'inline-object') {
    if (p.target.format !== 'hwp5' || (state.content as any)?.format !== 'hwp5')
      throw Error('UnsupportedNoteInsertOwner');
    currentInlineObjectInsertCaret(state, p.target, p.selectionVersion, 'note');
    const mapped = selectionMessage(p.target, state);
    if (!mapped.reference) throw Error('InvalidCurrentNoteReference');
    return {
      kind: messageKind,
      request: {
        reference: mapped.reference,
        start: mapped.startUnit,
        kind: kind === 'foot' ? 'footnote' : 'endnote',
        ...checkedHwp5NoteInsertOptions(p.options),
      },
    };
  }
  const target = admitInlineObjectCreateTarget(state, p.target, p.selectionVersion);
  return {
    kind: messageKind,
    request: { target, kind, ...checkedNoteInsertOptions(p.options) },
  };
}
