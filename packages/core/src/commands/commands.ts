import type {
  CreateNamedFieldPayload,
  RenameNamedFieldPayload,
  SetNamedFieldParametersPayload,
  SetNamedFieldValuePayload,
} from '../editor/named-fields.ts';
import type { StateToken } from '../state/editor-state.ts';
import type { CreatedCellSplicePayload } from './created-cell-text.ts';
export interface EditorCommand<T> {
  readonly name: string;
  readonly id: symbol;
  readonly __payload?: T;
}
export function createCommand<T>(name: string): EditorCommand<T> {
  if (!name) throw Error('InvalidCommand');
  return Object.freeze({ name, id: Symbol(name) });
}
export interface SelectionTarget extends StateToken {
  readonly coordinateSpace: 'display';
  readonly format: 'hwp5' | 'hwpx';
  readonly owner: string;
  readonly section: number;
  readonly paragraph: number;
  readonly startUnit: number;
  readonly endUnit: number;
  readonly affinity: 'forward' | 'backward';
}
export interface SourceSpliceTextPayload {
  readonly target: SelectionTarget;
  readonly text: string;
  /** Optional exact selection observation fence for asynchronous clipboard operations. */ readonly selectionVersion?: number;
}
export type SpliceTextPayload = SourceSpliceTextPayload | CreatedCellSplicePayload;
export interface HistoryPayload {
  readonly token: StateToken;
}
export const SET_NAMED_FIELD_PARAMETERS_COMMAND = createCommand<SetNamedFieldParametersPayload>(
  'set-named-field-parameters',
);
import type { EditParagraphBulletDefinitionPayload } from './paragraph-bullet-definition.ts';
export const EDIT_PARAGRAPH_BULLET_DEFINITION_COMMAND =
  createCommand<EditParagraphBulletDefinitionPayload>('edit-paragraph-bullet-definition');
export const CREATE_NAMED_FIELD_COMMAND =
  createCommand<CreateNamedFieldPayload>('create-named-field');
export const RENAME_NAMED_FIELD_COMMAND =
  createCommand<RenameNamedFieldPayload>('rename-named-field');
export const SET_NAMED_FIELD_VALUE_COMMAND =
  createCommand<SetNamedFieldValuePayload>('set-named-field-value');
export const INSERT_PAGE_BREAK_COMMAND = createCommand<{ readonly target: SelectionTarget }>(
  'insert-page-break',
);
export const INSERT_COLUMN_BREAK_COMMAND = createCommand<{ readonly target: SelectionTarget }>(
  'insert-column-break',
);
export const SPLICE_TEXT_COMMAND = createCommand<SpliceTextPayload>('splice-text');
export const UNDO_COMMAND = createCommand<HistoryPayload>('undo');
export const REDO_COMMAND = createCommand<HistoryPayload>('redo');

import type { InsertTablePayload } from './table-insert.ts';
export const INSERT_TABLE_COMMAND = createCommand<InsertTablePayload>('insert-table');

import type { SplitSourceTableCellsPayload } from './source-table-cell-split.ts';
export const SPLIT_SOURCE_TABLE_CELLS_COMMAND =
  createCommand<SplitSourceTableCellsPayload>('source-table-cell-split');
import type { SourceTableCellMergeTarget } from './source-table-cell-merge.ts';
export const MERGE_SOURCE_TABLE_CELLS_COMMAND =
  createCommand<SourceTableCellMergeTarget>('source-table-cell-merge');
import type { SourceTableCellWidthTarget } from './source-table-cell-width.ts';
export const EQUALIZE_SOURCE_TABLE_CELL_WIDTH_COMMAND =
  createCommand<SourceTableCellWidthTarget>('source-table-cell-width');
import type { SourceTableCellHeightTarget } from './source-table-cell-height.ts';
export const EQUALIZE_SOURCE_TABLE_CELL_HEIGHT_COMMAND = createCommand<SourceTableCellHeightTarget>(
  'source-table-cell-height',
);
import type { EditSourceTableGridPayload } from './source-table-grid.ts';
export const EDIT_SOURCE_TABLE_GRID_COMMAND =
  createCommand<EditSourceTableGridPayload>('source-table-grid');

import type { EditCreatedTableGridPayload } from './created-table-grid.ts';
export const EDIT_CREATED_TABLE_GRID_COMMAND =
  createCommand<EditCreatedTableGridPayload>('created-table-grid');

export interface CharacterProperties {
  readonly size?: number | null;
  readonly bold?: boolean | null;
  readonly italic?: boolean | null;
}
export interface SetCharacterPropertiesPayload {
  readonly target: SelectionTarget;
  readonly properties: CharacterProperties;
}
export interface SetParagraphAlignmentPayload {
  readonly target: SelectionTarget;
  readonly alignment: string;
}
export const SET_CHARACTER_PROPERTIES_COMMAND = createCommand<SetCharacterPropertiesPayload>(
  'set-character-properties',
);
export const SET_PARAGRAPH_ALIGNMENT_COMMAND =
  createCommand<SetParagraphAlignmentPayload>('set-paragraph-alignment');
export type CharacterUnderlineKind = 'none' | 'bottom' | 'center' | 'top';
export interface SetCharacterUnderlinePayload {
  readonly target: SelectionTarget;
  readonly kind: CharacterUnderlineKind;
}
export const SET_CHARACTER_UNDERLINE_COMMAND =
  createCommand<SetCharacterUnderlinePayload>('set-character-underline');

export interface SetCharacterStrikePayload {
  readonly target: SelectionTarget;
  readonly enabled: boolean;
}
export const SET_CHARACTER_STRIKE_COMMAND =
  createCommand<SetCharacterStrikePayload>('set-character-strike');

export interface SetCharacterTextColorPayload {
  readonly target: SelectionTarget;
  readonly color: string;
}
export const SET_CHARACTER_TEXT_COLOR_COMMAND = createCommand<SetCharacterTextColorPayload>(
  'set-character-text-color',
);

export type CharacterFontLanguage =
  | 'hangul'
  | 'latin'
  | 'hanja'
  | 'japanese'
  | 'other'
  | 'symbol'
  | 'user';
export interface SetCharacterFontNamePayload {
  readonly target: SelectionTarget;
  readonly language: CharacterFontLanguage;
  readonly name: string;
}
export const SET_CHARACTER_FONT_NAME_COMMAND =
  createCommand<SetCharacterFontNamePayload>('set-character-font-name');

import type { ApplyFormattingPatchPayload } from './formatting-patch.ts';
export const APPLY_FORMATTING_PATCH_COMMAND =
  createCommand<ApplyFormattingPatchPayload>('apply-formatting-patch');

import type { ReplaceAllPlanRequest, ReplaceTextRangesRequest } from './replace-all.ts';
export const REPLACE_ALL_COMMAND = createCommand<ReplaceAllPlanRequest>('replace-all');
/** Changes the text of several paragraphs with one undo step. */
export const REPLACE_TEXT_RANGES_COMMAND =
  createCommand<ReplaceTextRangesRequest>('replace-text-ranges');

import type { FormatTextRangesRequest } from './format-text-ranges.ts';
/** Formats several paragraphs, such as the cells of a block, with one undo step. */
export const FORMAT_TEXT_RANGES_COMMAND =
  createCommand<FormatTextRangesRequest>('format-text-ranges');

import type { InsertDocumentPayload } from './document-insert.ts';
export const INSERT_DOCUMENT_COMMAND = createCommand<InsertDocumentPayload>('insert-document');

import type { EditHwp5EquationScriptPayload } from './hwp5-equation-script-dto.ts';
export const EDIT_HWP5_EQUATION_SCRIPT_COMMAND = createCommand<EditHwp5EquationScriptPayload>(
  'hwp5-equation-script-edit',
);

import type { EditPageRestartPayload } from './page-restart.ts';
export const EDIT_PAGE_RESTART_COMMAND = createCommand<EditPageRestartPayload>('edit-page-restart');

import type { EditPageSettingsPayload } from './page-settings.ts';
export const EDIT_PAGE_SETTINGS_COMMAND =
  createCommand<EditPageSettingsPayload>('write-page-settings');

import type { CreatedCellPropertiesPayload } from './created-cell-properties.ts';
export const EDIT_CREATED_CELL_PROPERTIES_COMMAND =
  createCommand<CreatedCellPropertiesPayload>('created-cell-properties');
