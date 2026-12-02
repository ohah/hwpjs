import { createCommand } from './commands.ts';
import type { EditorState } from '../state/editor-state.ts';
import { originalCellPropertiesSelector } from './original-cell-owner.ts';
import { ownObjectGeometryRecord as record } from '../../../../js/object-geometry-edit.mjs';
import {
  checkedOriginalTableDefaultInsetsPatch,
  checkedOriginalTableDefaultInsetsSelector,
} from '../../../../js/original-table-default-insets.mjs';
import type {
  OriginalTableDefaultInsetsPatch,
  OriginalTableDefaultInsetsSelector,
  OriginalTableDefaultInsetsValue,
} from './original-table-default-insets-dto.ts';

export type {
  OriginalTableDefaultInsetsPatch,
  OriginalTableDefaultInsetsSelector,
  OriginalTableDefaultInsetsValue,
};
declare const selectionBrand: unique symbol;
declare const targetBrand: unique symbol;
export interface OriginalTableDefaultInsetsSelection {
  readonly [selectionBrand]: true;
}
export interface OriginalTableDefaultInsetsTarget {
  readonly [targetBrand]: true;
}
export type OriginalTableDefaultInsetsRead =
  | Readonly<{ state: 'unavailable'; reason: string }>
  | Readonly<{
      state: 'readonly';
      reason: string;
      selector: OriginalTableDefaultInsetsSelector;
      observation: OriginalTableDefaultInsetsValue;
    }>
  | Readonly<{
      state: 'available';
      target: OriginalTableDefaultInsetsTarget;
      selector: OriginalTableDefaultInsetsSelector;
      observation: OriginalTableDefaultInsetsValue;
    }>;
export interface SetOriginalTableDefaultInsetsPayload {
  target: OriginalTableDefaultInsetsTarget;
  patch: OriginalTableDefaultInsetsPatch;
}
export const SET_ORIGINAL_TABLE_DEFAULT_INSETS_COMMAND =
  createCommand<SetOriginalTableDefaultInsetsPayload>('set-original-table-default-insets');

export function captureOriginalTableDefaultInsetsPayload(
  input: unknown,
): SetOriginalTableDefaultInsetsPayload {
  const value = record(input, ['target', 'patch']);
  if (!value.target || typeof value.target !== 'object')
    throw Error('ForeignOriginalTableDefaultInsetsTarget');
  return Object.freeze({
    target: value.target as OriginalTableDefaultInsetsTarget,
    patch: checkedOriginalTableDefaultInsetsPatch(value.patch),
  });
}

export function originalTableDefaultInsetsOwner(
  state: EditorState,
  input: unknown,
): OriginalTableDefaultInsetsSelector {
  const selector = checkedOriginalTableDefaultInsetsSelector(input);
  const content = state.content as
    | {
        paragraphs?: readonly {
          section: number;
          paragraph: number;
          tableCell?: { listNode: number };
        }[];
        tables?: readonly { section: number; tableNode: number; rows: number; columns: number }[];
      }
    | undefined;
  const rows = content?.paragraphs?.filter(
    (row) => row.section === selector.section && row.paragraph === selector.paragraph,
  );
  const tables = content?.tables?.filter(
    (row) => row.section === selector.section && row.tableNode === selector.tableNode,
  );
  if (
    rows?.length !== 1 ||
    !rows[0].tableCell ||
    tables?.length !== 1 ||
    tables[0].rows !== selector.rows ||
    tables[0].columns !== selector.columns
  )
    throw Error('OriginalTableDefaultInsetsOwnerMismatch');
  originalCellPropertiesSelector(state, {
    section: selector.section,
    paragraph: selector.paragraph,
    tableNode: selector.tableNode,
    listNode: rows[0].tableCell.listNode,
  });
  return selector;
}
