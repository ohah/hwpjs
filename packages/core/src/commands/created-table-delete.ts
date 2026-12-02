import { ownObjectGeometryRecord as record } from '../../../../js/object-geometry-edit.mjs';
import type { EditorState } from '../state/editor-state.ts';
import { createCommand } from './commands.ts';
import type { CreatedTableDefaultInsetsSelector } from './created-table-default-insets.ts';

export type CreatedTableDeletionSelector = CreatedTableDefaultInsetsSelector;
declare const selectionBrand: unique symbol;
export interface CreatedTableDeletionSelection {
  readonly [selectionBrand]: true;
}
export interface DeleteCreatedTablePayload {
  readonly selection: CreatedTableDeletionSelection;
}
export const DELETE_CREATED_TABLE_COMMAND =
  createCommand<DeleteCreatedTablePayload>('delete-created-table');

export function captureDeleteCreatedTablePayload(input: unknown): DeleteCreatedTablePayload {
  const { selection } = record(input, ['selection']);
  if (!selection || typeof selection !== 'object')
    throw Error('ForeignCreatedTableDeletionSelection');
  return Object.freeze({ selection: selection as CreatedTableDeletionSelection });
}

export function createdTableDeletionAvailable(state: EditorState): boolean {
  const content = state.content as { createdTableDeletionAvailable?: boolean } | undefined;
  return (
    content?.createdTableDeletionAvailable === true &&
    state.nativeHistoryStats?.poisoned !== true &&
    Number.isSafeInteger(state.nativeHistoryRevision)
  );
}
