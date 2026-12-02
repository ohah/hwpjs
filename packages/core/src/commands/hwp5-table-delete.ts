import { ownObjectGeometryRecord as record } from '../../../../js/object-geometry-edit.mjs';
import { createCommand } from './commands.ts';
import type { OriginalCellSelectionTarget } from './original-cell-vertical-alignment.ts';

export interface DeleteHwp5TablePayload {
  readonly selection: OriginalCellSelectionTarget;
}

export const DELETE_HWP5_TABLE_COMMAND = createCommand<DeleteHwp5TablePayload>('delete-hwp5-table');

export function captureDeleteHwp5TablePayload(input: unknown): DeleteHwp5TablePayload {
  const { selection } = record(input, ['selection']);
  if (!selection || typeof selection !== 'object') throw Error('ForeignOriginalCellSelection');
  return Object.freeze({ selection: selection as OriginalCellSelectionTarget });
}
