import { createCommand, type SelectionTarget } from './commands.ts';
import { inlineInsertRecord } from '../../../../js/hwpx-inline-object-record.mjs';
import { FIELD_REMOVE_KINDS } from '../../../../js/field-remove.mjs';
import type { EditorState } from '../state/editor-state.ts';
import type { ParagraphSelectionOptions } from '../state/paragraph-selection.ts';
import type { FieldPlace, FieldRemoveMessage, RemovableFieldKind } from './field-remove-dto.ts';
import { captureHwp5NoteSelection } from './note-insert.ts';
import { selectionMessage } from './selection.ts';
// @ts-ignore Existing source module is bundled by the package build; no DOM dependencies.
import { displayUnit } from '../../../../web/preview/text-offsets.mjs';

export type { RemovableFieldKind } from './field-remove-dto.ts';

export interface RemoveFieldPayload {
  readonly kind: RemovableFieldKind;
  /** A place in the memo, header or footer itself, or in the text of the link. */
  readonly target: SelectionTarget;
  readonly selectionVersion: number;
}
/** Take a memo or a link away and keep the text it was about, or take a header or footer away. */
export const REMOVE_FIELD_COMMAND = createCommand<RemoveFieldPayload>('remove-field');

export function captureFieldRemovePayload(input: unknown): RemoveFieldPayload {
  const { kind, target, selectionVersion } = inlineInsertRecord(input, [
    'kind',
    'target',
    'selectionVersion',
  ]);
  if (!FIELD_REMOVE_KINDS.includes(kind as RemovableFieldKind))
    throw Error('InvalidFieldRemovalKind');
  if (
    typeof selectionVersion !== 'number' ||
    !Number.isSafeInteger(selectionVersion) ||
    selectionVersion < 0
  )
    throw Error('InvalidFieldRemovalSelectionVersion');
  return {
    kind: kind as RemovableFieldKind,
    target: captureHwp5NoteSelection(target),
    selectionVersion,
  };
}

/** Whether something can go. Only the engine knows if a link stands at the selection. */
export function getFieldRemoveAvailability(state: EditorState): {
  enabled: boolean;
  reason?: string;
} {
  const refuse = (reason: string) => ({ enabled: false, reason });
  const c = state.content as Record<string, unknown> | undefined;
  if (state.status !== 'ready') return refuse('EditorNotReady');
  if (state.historyRecoveryRequired) return refuse('HistoryRecoveryRequired');
  if (c?.readOnly || (state.capabilities as Record<string, unknown> | undefined)?.readOnly)
    return refuse('ReadOnlyDocument');
  if (c?.fieldRemovalAvailable !== true) return refuse('FieldRemovalUnavailable');
  if (c.limited || c.window) return refuse('FieldRemovalRequiresFullDocument');
  if (
    state.nativeHistoryStats?.protocolVersion !== 2 ||
    !Number.isSafeInteger(state.nativeHistoryRevision)
  )
    return refuse('HistoryV2Required');
  return { enabled: true };
}

/** Whether this selection stands in the text of a memo. */
export const selectsMemo = (target: Pick<SelectionTarget, 'owner'> | null | undefined): boolean =>
  /^section:\d+:memo:/.test(target?.owner ?? '');

/** Whether this selection stands in the text of a header or a footer. */
export const selectsPageArea = (
  target: Pick<SelectionTarget, 'owner'> | null | undefined,
): boolean => /^section:\d+:(?:header|footer):/.test(target?.owner ?? '');

export function fieldRemoveMessage(p: RemoveFieldPayload, state: EditorState): FieldRemoveMessage {
  const available = getFieldRemoveAvailability(state);
  if (!available.enabled) throw Error(available.reason);
  if (p.selectionVersion !== state.stateVersion) throw Error('StaleFieldRemovalSelection');
  if (
    (p.kind === 'memo') !== selectsMemo(p.target) ||
    (p.kind === 'page-area') !== selectsPageArea(p.target)
  )
    throw Error('UnsupportedFieldRemovalOwner');
  const { section, paragraph, startUnit, endUnit, reference } = selectionMessage(
    p.target,
    state,
    true,
  );
  if (p.target.format === 'hwpx')
    return {
      kind: 'remove-field',
      request: { kind: p.kind, section, paragraph, start: startUnit, end: endUnit },
    };
  if (!reference) throw Error('UnsupportedFieldRemovalOwner');
  return { kind: 'remove-field', request: { kind: p.kind, reference, start: startUnit } };
}

/** The caret for the place where the field began, in the units of the new content. */
export function fieldPlaceSelection(
  place: FieldPlace,
  state: Pick<EditorState, 'content'>,
): ParagraphSelectionOptions {
  const { paragraphs } = state.content as {
    paragraphs: { section: number; paragraph: number; sourceOffsets?: unknown }[];
  };
  const row = paragraphs.find(
    (p) => p.section === place.section && p.paragraph === place.paragraph,
  );
  return {
    section: place.section,
    paragraph: place.paragraph,
    startUnit: displayUnit(place.unit, row?.sourceOffsets),
  };
}
