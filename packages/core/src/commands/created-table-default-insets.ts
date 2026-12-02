import { createCommand } from './commands.ts';
import type { EditorState } from '../state/editor-state.ts';
import { ownObjectGeometryRecord as record } from '../../../../js/object-geometry-edit.mjs';
import {
  checkedCreatedTableDefaultInsetsPatch,
  checkedCreatedTableDefaultInsetsSelector,
} from '../../../../js/created-table-default-insets.mjs';
import type {
  CreatedTableDefaultInsetsPatch,
  CreatedTableDefaultInsetsTable,
  CreatedTableDefaultInsetsValue,
} from './created-table-default-insets-dto.ts';

export type { CreatedTableDefaultInsetsPatch, CreatedTableDefaultInsetsValue };
export interface CreatedTableDefaultInsetsSelector extends CreatedTableDefaultInsetsTable {
  readonly row: number;
  readonly column: number;
}
declare const selectionBrand: unique symbol;
declare const targetBrand: unique symbol;
export interface CreatedTableDefaultInsetsSelection {
  readonly [selectionBrand]: true;
}
export interface CreatedTableDefaultInsetsTarget {
  readonly [targetBrand]: true;
}
export type CreatedTableDefaultInsetsRead =
  | Readonly<{ state: 'unavailable'; reason: string }>
  | Readonly<{
      state: 'available';
      target: CreatedTableDefaultInsetsTarget;
      selector: CreatedTableDefaultInsetsSelector;
      observation: CreatedTableDefaultInsetsValue;
    }>;
export interface SetCreatedTableDefaultInsetsPayload {
  target: CreatedTableDefaultInsetsTarget;
  patch: CreatedTableDefaultInsetsPatch;
}
export const SET_CREATED_TABLE_DEFAULT_INSETS_COMMAND =
  createCommand<SetCreatedTableDefaultInsetsPayload>('set-created-table-default-insets');

export function captureCreatedTableDefaultInsetsPayload(
  input: unknown,
): SetCreatedTableDefaultInsetsPayload {
  const value = record(input, ['target', 'patch']);
  if (!value.target || typeof value.target !== 'object')
    throw Error('ForeignCreatedTableDefaultInsetsTarget');
  return Object.freeze({
    target: value.target as CreatedTableDefaultInsetsTarget,
    patch: checkedCreatedTableDefaultInsetsPatch(value.patch),
  });
}

export function createdTableDefaultInsetsOwner(
  state: EditorState,
  input: unknown,
): Readonly<CreatedTableDefaultInsetsSelector> {
  const { row, column, ...table } = record(input, [
    'section',
    'identity',
    'row',
    'column',
    'rows',
    'columns',
  ]);
  const selector = checkedCreatedTableDefaultInsetsSelector(table);
  const content = state.content as
    | {
        format?: string;
        limited?: boolean;
        window?: unknown;
        viewKind?: unknown;
        readOnly?: boolean;
        createdTables?: readonly (CreatedTableDefaultInsetsTable & {
          partial?: boolean;
          cells?: readonly { row: number; column: number }[];
        })[];
      }
    | undefined;
  if (
    state.status !== 'ready' ||
    state.historyRecoveryRequired ||
    state.nativeHistoryStats?.protocolVersion !== 2 ||
    (state.capabilities as { readOnly?: boolean } | undefined)?.readOnly === true ||
    (content?.format !== 'hwpx' && content?.format !== 'hwp5') ||
    content?.readOnly === true ||
    content.limited !== false ||
    content.window ||
    content.viewKind
  )
    throw Error('CreatedTableDefaultInsetsUnavailable');
  if (
    typeof row !== 'number' ||
    !Number.isInteger(row) ||
    Object.is(row, -0) ||
    row < 0 ||
    row >= selector.rows ||
    typeof column !== 'number' ||
    !Number.isInteger(column) ||
    Object.is(column, -0) ||
    column < 0 ||
    column >= selector.columns
  )
    throw Error('InvalidCreatedTableDefaultInsetsCell');
  const tables = content.createdTables?.filter(
    (entry) => entry.section === selector.section && entry.identity === selector.identity,
  );
  if (
    tables?.length !== 1 ||
    tables[0].partial ||
    tables[0].rows !== selector.rows ||
    tables[0].columns !== selector.columns ||
    tables[0].cells?.filter((cell) => cell.row === row && cell.column === column).length !== 1
  )
    throw Error('CreatedTableDefaultInsetsOwnerMismatch');
  return Object.freeze({ ...selector, row, column });
}
