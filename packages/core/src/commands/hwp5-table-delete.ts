import type { EditorState } from '../state/editor-state.ts';
import { ownObjectGeometryRecord as record } from '../../../../js/object-geometry-edit.mjs';
import { createCommand } from './commands.ts';
import type { OriginalCellSelectionTarget } from './original-cell-vertical-alignment.ts';

export interface DeleteHwp5TablePayload {
  readonly selection: OriginalCellSelectionTarget;
}

export type DeleteOriginalTablePayload = DeleteHwp5TablePayload;

export const DELETE_ORIGINAL_TABLE_COMMAND =
  createCommand<DeleteOriginalTablePayload>('delete-original-table');

export const DELETE_HWP5_TABLE_COMMAND = createCommand<DeleteHwp5TablePayload>('delete-hwp5-table');

export function captureDeleteOriginalTablePayload(input: unknown): DeleteOriginalTablePayload {
  const { selection } = record(input, ['selection']);
  if (!selection || typeof selection !== 'object') throw Error('ForeignOriginalCellSelection');
  return Object.freeze({ selection: selection as OriginalCellSelectionTarget });
}

export function originalTableDeletionAvailable(state: EditorState, hwp5Only: boolean): boolean {
  const content = state.content as
    | {
        format?: string;
        hwp5TableDeletionAvailable?: boolean;
        originalTableDeletionAvailable?: boolean;
      }
    | undefined;
  return hwp5Only
    ? content?.format === 'hwp5' && content.hwp5TableDeletionAvailable === true
    : (content?.format === 'hwp5' || content?.format === 'hwpx') &&
        content.originalTableDeletionAvailable === true;
}
