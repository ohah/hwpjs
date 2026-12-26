import type {
  CreatedTableDeletionSelection,
  CreatedTableDeletionSelector,
} from './commands/created-table-delete.ts';
import type {
  OriginalTableDefaultInsetsSelection,
  OriginalTableDefaultInsetsSelector,
} from './commands/original-table-default-insets.ts';
import type {
  CreatedTableDefaultInsetsSelection,
  CreatedTableDefaultInsetsSelector,
} from './commands/created-table-default-insets.ts';
import type { OriginalCellAlignmentBlockSelection } from './commands/original-cell-vertical-alignment-batch.ts';
import type {
  OriginalCellSelectionTarget,
  OriginalCellSelector,
} from './commands/original-cell-vertical-alignment.ts';
import type { SourceTableCellSplitCapture } from './commands/source-table-cell-split.ts';
import type {
  SourceTableCellHeightTarget,
  SourceTableCellHeightMinimum,
} from './commands/source-table-cell-height.ts';
import type { SourceTableCellWidthTarget } from './commands/source-table-cell-width.ts';
import type { RuntimeMessage, RuntimeReply } from './contracts.ts';
import type { EditorState, StateToken } from './state/editor-state.ts';
import type { CommandResult } from './editor/create-editor.ts';
import type {
  SourceTableCellBlockWitness,
  SourceTableCellMergeTarget,
} from './commands/source-table-cell-merge.ts';
import type { SelectionTarget } from './commands/commands.ts';

export type CompositionSettlement = 'committed' | 'unchanged' | 'blocked';
export interface InputSurfaceHooks {
  commitComposition(
    operation?: 'picture-delete' | 'drawing-delete' | 'equation-delete',
  ): CompositionSettlement | Promise<CompositionSettlement>;
  isOutputInputSettled?(): boolean;
  cancelComposition(reason: 'detach' | 'load' | 'external-replace' | 'dispose'): void;
  /** An edit that does not come from the surface has been taken in. It ends with the promise. */
  editStarted?(edit: Promise<unknown>): void;
}
export interface SurfaceRequestOptions {
  token: StateToken;
  /** The existing input controller has already converted display offsets. Never convert again. */
  coordinates: 'legacy-native';
}
export interface InputSurfaceLease {
  readonly id: string;
  readonly generation: number;
  isActive(): boolean;
  request(
    message: RuntimeMessage,
    options: SurfaceRequestOptions,
  ): Promise<CommandResult | RuntimeReply>;
  captureOriginalCellAlignmentBlock?(
    witness: SourceTableCellBlockWitness,
    current: () => boolean,
  ): OriginalCellAlignmentBlockSelection | null;
  captureOriginalTableDefaultInsets?(
    selector: OriginalTableDefaultInsetsSelector,
    current: () => boolean,
  ): OriginalTableDefaultInsetsSelection | null;
  captureCreatedTableDeletion?(
    selector: CreatedTableDeletionSelector,
    current: () => boolean,
  ): CreatedTableDeletionSelection | null;
  captureCreatedTableDefaultInsets?(
    selector: CreatedTableDefaultInsetsSelector,
    current: () => boolean,
  ): CreatedTableDefaultInsetsSelection | null;
  captureOriginalCellProperties?(
    selector: OriginalCellSelector,
    current: () => boolean,
  ): OriginalCellSelectionTarget | null;
  captureOriginalCellVerticalAlignment?(
    selector: OriginalCellSelector,
    current: () => boolean,
  ): OriginalCellSelectionTarget | null;
  captureSourceTableCellSplit?(
    witness: SourceTableCellBlockWitness,
    current: () => boolean,
  ): SourceTableCellSplitCapture | null;
  captureSourceTableCellMerge?(
    witness: SourceTableCellBlockWitness,
    current: () => boolean,
  ): SourceTableCellMergeTarget | null;
  captureSourceTableCellWidth?(
    witness: SourceTableCellBlockWitness,
    current: () => boolean,
  ): SourceTableCellWidthTarget | null;
  captureSourceTableCellHeight?(
    witness: SourceTableCellBlockWitness,
    minimums: readonly SourceTableCellHeightMinimum[],
    current: () => boolean,
  ): SourceTableCellHeightTarget | null;
  publishSelection(target: SelectionTarget | null): Promise<EditorState>;
  release(): void;
}
