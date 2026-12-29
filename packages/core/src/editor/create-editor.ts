import {
  checkedDrawingOutlineStyleCapture,
  checkedDrawingOutlineStyleChange,
  drawingOutlineStyleForDisplayId,
  checkedDrawingOutlineWidthCapture,
  checkedDrawingOutlineWidthChange,
  checkedHwpxDrawingOutlineColorCapture,
  checkedHwpxDrawingOutlineColorChange,
} from '../../../../js/hwpx-drawing-outline-color.mjs';
import {
  isDrawingStrokeEditAvailable,
  type DrawingStrokePart,
  type DrawingOutlineStyleCapture,
  type DrawingOutlineStyleChange,
  type DrawingOutlineWidthCapture,
  type DrawingOutlineWidthChange,
  projectedHwp5DrawingOutlineColor,
  type Hwp5DrawingOutlineColorProjection,
  projectedHwpxDrawingOutlineColor,
  projectedHwpxDrawingFillColor,
  projectedHwp5DrawingFillColor,
  type Hwp5DrawingFillColorProjection,
  type HwpxDrawingFillColorProjection,
  type HwpxDrawingOutlineColorProjection,
  type HwpxDrawingOutlineColorCapture,
  type HwpxDrawingOutlineColorChange,
  type HwpxDrawingOutlineColorTarget,
} from '../commands/hwpx-drawing-outline-color.ts';
import {
  checkedHwpxTableCaptionSideTarget,
  checkedHwpxTableCaptionSideCapture,
  checkedHwpxTableCaptionLateralCapture,
  checkedHwpxTableCaptionSideChange,
  checkedHwpxTableCaptionLateralChange,
} from '../../../../js/hwpx-table-caption-side.mjs';
import {
  isTableCaptionSideAvailable,
  projectedHwpxTableCaption,
  projectedTableCaptionLateral,
  type TableCaptionLateralCapture,
  type TableCaptionLateralChange,
  type HwpxTableCaptionSideProjection,
  type HwpxTableCaptionSideCapture,
  type HwpxTableCaptionSideChange,
  type HwpxTableCaptionSideTarget,
} from '../commands/hwpx-table-caption-side.ts';
import {
  checkedHwp5EquationColorCapture,
  checkedHwpxEquationColorCapture,
  checkedHwp5EquationColorChange,
} from '../../../../js/hwp5-equation-color.mjs';
import {
  isEquationColorAvailable,
  type Hwp5EquationColorCapture,
  type Hwp5EquationColorChange,
  type Hwp5EquationColorTarget,
} from '../commands/hwp5-equation-color.ts';
import {
  checkedHwpxTextboxInnerInsetsCapture,
  checkedHwpxTextboxInnerInsetsChange,
} from '../../../../js/hwpx-textbox-inner-insets.mjs';
import {
  isTextboxInnerInsetsAvailable,
  matchesHwp5TextboxInnerInsetsProjection,
  type Hwp5TextboxInnerInsetsProjection,
  matchesHwpxTextboxInnerInsetsProjection,
  type HwpxTextboxInnerInsetsCapture,
  type HwpxTextboxInnerInsetsChange,
  type HwpxTextboxInnerInsetsProjection,
  type HwpxTextboxInnerInsetsTarget,
} from '../commands/hwpx-textbox-inner-insets.ts';
import { checkedHwpxEquationDeletionTarget } from '../../../../js/hwpx-equation-deletion.mjs';
import {
  isHwpxEquationDeletionAvailable,
  isHwp5EquationDeletionAvailable,
  matchesHwpxEquationDeletionProjection,
  type HwpxEquationDeletionProjection,
  type HwpxEquationDeletionTarget,
  type HwpxEquationDeletionCapture,
} from '../commands/hwpx-equation-deletion.ts';
import { checkedHwpxDrawingDeletionTarget } from '../../../../js/hwpx-drawing-deletion.mjs';
import { groupedBareDrawingSolidFill } from '../../../../web/preview/drawing-solid-fill.mjs';
import { createDrawingSelectionObservationQuery } from '../../../../web/preview/drawing-observation.mjs';
import {
  isHwpxDrawingDeletionAvailable,
  isHwp5DrawingDeletionAvailable,
  matchesHwp5DrawingDeletionProjection,
  type Hwp5DrawingProjectionRow,
  type Hwp5DrawingDeletionProjection,
  type Hwp5DrawingRootRow,
  matchesHwpxDrawingDeletionProjection,
  type HwpxDrawingDeletionProjection,
  type HwpxDrawingDeletionCapture,
  type HwpxDrawingDeletionTarget,
} from '../commands/hwpx-drawing-deletion.ts';
import {
  checkedHwpxPictureDeletionLease,
  checkedHwpxPictureDeletionTarget,
} from '../../../../js/hwpx-picture-deletion.mjs';
import {
  isPictureDeletionAvailable,
  matchesHwp5PictureDeletionProjection,
  type HwpxPictureDeletionCapture,
  type HwpxPictureDeletionTarget,
} from '../commands/hwpx-picture-deletion.ts';
import {
  DELETE_CREATED_TABLE_COMMAND,
  captureDeleteCreatedTablePayload,
  createdTableDeletionAvailable,
  type CreatedTableDeletionSelection,
  type CreatedTableDeletionSelector,
  type DeleteCreatedTablePayload,
} from '../commands/created-table-delete.ts';
import {
  SET_ORIGINAL_TABLE_DEFAULT_INSETS_COMMAND,
  captureOriginalTableDefaultInsetsPayload,
  originalTableDefaultInsetsOwner,
  type SetOriginalTableDefaultInsetsPayload,
  type OriginalTableDefaultInsetsSelector,
  type OriginalTableDefaultInsetsSelection,
  type OriginalTableDefaultInsetsTarget,
  type OriginalTableDefaultInsetsRead,
} from '../commands/original-table-default-insets.ts';
import {
  checkedOriginalTableDefaultInsetsObservation,
  checkedOriginalTableDefaultInsetsRequest,
  type OriginalTableDefaultInsetsObservation,
} from '../../../../js/original-table-default-insets.mjs';
import {
  SET_CREATED_TABLE_DEFAULT_INSETS_COMMAND,
  captureCreatedTableDefaultInsetsPayload,
  createdTableDefaultInsetsOwner,
  type SetCreatedTableDefaultInsetsPayload,
  type CreatedTableDefaultInsetsSelector,
  type CreatedTableDefaultInsetsSelection,
  type CreatedTableDefaultInsetsTarget,
  type CreatedTableDefaultInsetsRead,
} from '../commands/created-table-default-insets.ts';
import {
  checkedCreatedTableDefaultInsetsObservation,
  checkedCreatedTableDefaultInsetsRequest,
  type CreatedTableDefaultInsetsObservation,
} from '../../../../js/created-table-default-insets.mjs';
import {
  captureHyperlinkOption,
  captureHyperlinkSelection,
  checkedHyperlinkLabel,
  checkedHyperlinkUrl,
  hyperlinkSelector,
  type HyperlinkEditTarget,
  type HyperlinkOption,
  type HyperlinkTarget,
} from '../commands/hyperlink-options.ts';
import { selectsBodyOrCell } from '../commands/text-owner.ts';
import { SET_PICTURE_CROP_COMMAND, capturePictureCropPayload } from '../commands/picture-crop.ts';
import type { ConversionLoss } from '../conversion-losses.ts';
import type {
  PictureCropSelector,
  PictureCropRead,
  PictureCropTarget,
  PictureCropObservation,
  SetPictureCropPayload,
} from '../commands/picture-crop.ts';
import {
  checkedPictureCropLease,
  checkedPictureCropSelector,
  checkedPictureCropCapture,
  checkedPictureCropRect,
  pictureCropObservation,
} from '../../../../js/picture-crop-edit.mjs';
import { originalCellPropertiesSelector } from '../commands/original-cell-owner.ts';
import {
  DELETE_HWP5_TABLE_COMMAND,
  DELETE_ORIGINAL_TABLE_COMMAND,
  captureDeleteOriginalTablePayload,
  originalTableDeletionAvailable,
  type DeleteOriginalTablePayload,
} from '../commands/hwp5-table-delete.ts';
import {
  SET_ORIGINAL_CELL_INSETS_COMMAND,
  captureOriginalCellInsetsPayload,
  type SetOriginalCellInsetsPayload,
  type OriginalCellInsetsRead,
  type OriginalCellInsetsTarget,
} from '../commands/original-cell-insets.ts';
import {
  checkedCellInsetsObservation,
  checkedCellInsetsRequest,
  type CellInsetsObservation,
} from '../../../../js/original-cell-insets.mjs';
import {
  RESIZE_PICTURE_ANCHORED_COMMAND,
  captureResizePictureAnchoredPayload,
  type PictureAnchoredResizeTarget,
  type ResizePictureAnchoredPayload,
  type PictureAnchoredResizeRead,
  type PictureAnchoredResizeSelector,
} from '../commands/picture-anchored-resize.ts';
import {
  checkedPictureResizeSelector,
  checkedPictureResizeBefore,
  pictureResizeObservation,
  type NativePictureResizeBefore,
} from '../../../../js/picture-anchored-resize-transport.mjs';
import {
  SET_ORIGINAL_CELL_ALIGNMENT_BLOCK_COMMAND,
  captureOriginalCellAlignmentBlockPayload,
  observeOriginalCellAlignmentBlock,
  originalCellAlignmentBlockWitness,
  type OriginalCellAlignmentBlockSelection,
  type OriginalCellAlignmentBlockTarget,
  type SetOriginalCellAlignmentBlockPayload,
} from '../commands/original-cell-vertical-alignment-batch.ts';
import {
  SET_ORIGINAL_CELL_VERTICAL_ALIGNMENT_COMMAND,
  captureOriginalCellAlignmentPayload,
  originalCellVerticalAlignmentSelector,
  type OriginalCellSelectionTarget,
  type OriginalCellVerticalAlignmentTarget,
  type OriginalCellVerticalAlignmentRead,
  type SetOriginalCellVerticalAlignmentPayload,
  type OriginalCellSelector,
} from '../commands/original-cell-vertical-alignment.ts';
import {
  checkedOriginalCellObservation,
  checkedOriginalCellRequest,
} from '../../../../js/original-cell-vertical-alignment.mjs';
import type { OriginalCellObservation } from '../../../../js/original-cell-vertical-alignment.mjs';
import {
  SET_HWP5_VERTICAL_MARGINS_COMMAND,
  captureHwp5VerticalMarginsPayload,
  hwp5VerticalMarginsMessage,
} from '../commands/hwp5-vertical-margins.ts';
import type {
  Hwp5VerticalMarginsTarget,
  SetHwp5VerticalMarginsPayload,
  Hwp5VerticalMarginsRead,
  Hwp5VerticalMarginsSelector,
  Hwp5VerticalMarginsObservation,
} from '../commands/hwp5-vertical-margins-dto.ts';
import { checkedHwp5VerticalMarginsObservation } from '../../../../js/hwp5-vertical-outer-margins.mjs';
import { checkedHwp5OuterMarginsSelector } from '../../../../js/hwp5-object-outer-margins.mjs';
import {
  checkedOuterMarginsSelector,
  checkedOuterMarginsObservation,
  outerMarginsIdentity,
} from '../commands/object-outer-margins.ts';
import {
  SET_OBJECT_BODY_FLOW_COMMAND,
  captureObjectBodyFlowPayload,
  objectBodyFlowMessage,
  type SetObjectBodyFlowPayload,
  type ObjectBodyFlowTarget,
  type ObjectBodyFlowSelector,
  type ObjectBodyFlowRead,
} from '../commands/object-body-flow.ts';
import {
  checkedHwp5TextboxBodyFlow,
  checkedHwp5TextboxBodyFlowRequest,
  type Hwp5TextboxBodyFlowWitness,
} from '../../../../js/hwp5-textbox-body-flow.mjs';
import type { ObjectBodyFlowOptions } from '../commands/object-body-flow-dto.ts';
import type { NativeObjectBodyFlowObservation } from '../commands/object-body-flow-dto.ts';
import {
  checkedObjectBodyFlowObservation,
  checkedObjectBodyFlowOptions,
  hwpxObjectBodyFlowOptions,
} from '../../../../js/object-body-flow.mjs';
import {
  SET_OBJECT_OUTER_MARGINS_COMMAND,
  captureObjectOuterMarginsPayload,
  objectOuterMarginsMessage,
  type SetObjectOuterMarginsPayload,
  type ObjectOuterMarginsTarget,
  type ObjectOuterMarginsSelector,
  type ObjectOuterMarginsRead,
} from '../commands/object-outer-margins.ts';
import type { NativeObjectOuterMarginsObservation } from '../commands/object-outer-margins-dto.ts';
import { EDIT_CREATED_CELL_PROPERTIES_COMMAND } from '../commands/commands.ts';
import {
  createdCellPropertiesMessage,
  type CreatedCellPropertiesPayload,
} from '../commands/created-cell-properties.ts';
import {
  INSERT_IMAGE_COMMAND,
  captureImageInsertPayload,
  imageInsertMessage,
  type InsertImagePayload,
} from '../commands/image-insert.ts';
import {
  bindStrictLayoutSaveBridge,
  type StrictLayoutLease,
} from '../internal/strict-layout-save.ts';
import {
  DELETE_NOTE_COMMAND,
  captureNoteDeletePayload,
  noteDeleteMessage,
  type DeleteNotePayload,
} from '../commands/note-delete.ts';
import {
  INSERT_FOOTNOTE_COMMAND,
  INSERT_ENDNOTE_COMMAND,
  captureNoteInsertPayload,
  noteInsertMessage,
  type InsertNotePayload,
} from '../commands/note-insert.ts';
import {
  INSERT_CONTROL_COMMAND,
  captureControlInsertPayload,
  controlInsertCaret,
  controlInsertMessage,
  controlInsertPlace,
  type InsertControlPayload,
} from '../commands/control-insert.ts';
import {
  REMOVE_FIELD_COMMAND,
  captureFieldRemovePayload,
  fieldPlaceSelection,
  fieldRemoveMessage,
  type RemoveFieldPayload,
} from '../commands/field-remove.ts';
import {
  MOVE_PARAGRAPHS_COMMAND,
  captureMoveParagraphsPayload,
  moveParagraphsMessage,
  type MoveParagraphsPayload,
} from '../commands/paragraph-move.ts';
import { checkedMovedParagraph } from '../../../../js/paragraph-move.mjs';
import { checkedControlCaret } from '../../../../js/control-insert.mjs';
import { checkedFieldPlace } from '../../../../js/field-remove.mjs';
import { checkedNoteCaret } from '../../../../js/hwpx-note-create.mjs';
import {
  createParagraphSelection,
  type ParagraphSelectionOptions,
} from '../state/paragraph-selection.ts';
import {
  caretAt,
  deletedObjectPlace,
  deletesObject,
  insertedObjectPlace,
  insertsObject,
  objectAnchorUnit,
  placeBehindObject,
} from '../state/deleted-object-caret.ts';
import {
  checkedInlineObjectSelector,
  matchInlineObjectObservation,
  checkedInlineObjectTarget,
} from '../../../../js/hwpx-inline-object-placement.mjs';
import {
  checkedCreatedCellTextSelector,
  checkedCreatedCellTextRange,
  checkedCreatedCellTextObservation,
  captureCreatedCellSplicePayload,
  type CreatedCellTextTarget,
  type CreatedCellTextSelector,
  type CreatedCellTextRange,
  type CreatedCellTextObservation,
  type CreatedCellSplicePayload,
} from '../commands/created-cell-text.ts';
import type { InlineObjectSelector } from '../commands/inline-object-placement-dto.ts';
import {
  captureInlineObjectCreateTarget,
  type InlineObjectCreateTarget,
} from '../commands/inline-object-owner.ts';
import { reobserveReadViewSelection } from '../state/read-view-selection.ts';
import { consumeNativeReadSourceOrigin } from '../internal/native-read-source-origin.ts';
import type { NativeReadSourceOrigin } from '../internal/native-read-source-origin.ts';
import {
  observeNativeReadSource,
  readNativeReadSourceEvidence,
  inheritNativeReadSource,
} from '../internal/native-read-source-evidence.ts';
import {
  documentTextAnchorRequest,
  documentTextAnchorObservation,
} from '../state/document-text-anchor.ts';
import type { DocumentTextCaretPoint, DocumentTextAnchor } from '../state/document-text-anchor.ts';
import {
  REPLACE_PICTURE_COMMAND,
  captureReplacePicturePayload,
  pictureReplacementMessage,
  type ReplacePicturePayload,
  type PictureReplacementTarget,
  type PictureReplacementSelector,
  type PictureReplacementRead,
} from '../commands/picture-replacement.ts';
import type { PictureReplacementOwner } from '../commands/picture-replacement-dto.ts';
import {
  checkedPictureReplacementSelector,
  checkedPictureReplacementOwner,
} from '../../../../js/live-picture-replacement.mjs';
import {
  EDIT_OBJECTS_COMMAND,
  captureEditObjectsPayload,
  editObjectsMessage,
  type EditObjectsPayload,
} from '../commands/object-edits.ts';
import {
  SET_OBJECT_GEOMETRY_COMMAND,
  captureObjectGeometryPayload,
  type ObjectGeometryTarget,
  type SetObjectGeometryPayload,
  type ObjectGeometryRead,
  type ObjectGeometrySelector,
} from '../commands/object-geometry.ts';
import {
  checkedObjectGeometrySelector,
  checkedObjectGeometryObservation,
  objectGeometryMessage,
  ownObjectGeometryRecord,
} from '../../../../js/object-geometry-edit.mjs';
import {
  INSERT_EQUATION_COMMAND,
  CREATE_CHART_COMMAND,
  inlineObjectInsertMessage,
  captureInlineObjectInsertPayload,
  type InsertEquationPayload,
  type CreateChartPayload,
  type Hwp5ChartCreatePreviewMessage,
} from '../commands/inline-object-insert.ts';
import { EDIT_HWP5_EQUATION_SCRIPT_COMMAND } from '../commands/commands.ts';
import {
  captureHwp5EquationScriptPayload,
  hwp5EquationScriptSelector,
  assertHwp5EquationScriptSelection,
  checkedHwp5EquationScriptCapture,
  hwp5EquationScriptAvailability,
} from '../commands/hwp5-equation-script.ts';
import type {
  Hwp5EquationScriptTarget,
  Hwp5EquationScriptRead,
  Hwp5EquationScriptSelector,
  EditHwp5EquationScriptPayload,
} from '../commands/hwp5-equation-script-dto.ts';
import { EDIT_PAGE_RESTART_COMMAND } from '../commands/commands.ts';
import {
  capturePageRestartPayload,
  checkedPageRestartInventory,
  type EditPageRestartPayload,
  type PageRestartTarget,
  type PageRestartRead,
} from '../commands/page-restart.ts';
import type { PageSettingsCapabilities } from '../commands/page-settings-dto.ts';
import { EDIT_PAGE_SETTINGS_COMMAND } from '../commands/commands.ts';
import { capturePageSettingsPayload } from '../commands/page-settings.ts';
import type {
  EditPageSettingsPayload,
  PageSettingsTarget,
  PageSettingsRead,
} from '../commands/page-settings.ts';
import {
  checkedPageSettingsCapabilities,
  pageSettingsSource,
} from '../../../../js/page-settings-edit.mjs';
// @ts-ignore Shared strict SDK capability decoder.
import { decodeSourceTableCellSplitCapability } from '../../../../js/source-table-cell-split-capability.mjs';
import type { SourceTableCellSplitCapabilities } from '../commands/source-table-cell-split.ts';
// @ts-ignore Shared HWPX metadata boundary validation.
import { checkedNamedFieldParameterValues } from '../../../../js/named-field-parameters.mjs';
import {
  sourceTableCellHeightRequest,
  type SourceTableCellHeightTarget,
  type SourceTableCellHeightMinimum,
} from '../commands/source-table-cell-height.ts';
import {
  sourceTableCellWidthRequest,
  type SourceTableCellWidthTarget,
} from '../commands/source-table-cell-width.ts';
import {
  checkedNamedFieldInventory,
  checkedNamedFieldSelector,
  resolveNamedField,
} from './named-fields.ts';
// @ts-ignore Shared Native DTO validator, with no source reader or state.
import { checkedBulletDefinitionEdit } from '../../../../js/paragraph-bullet-definition-write.mjs';
import type { EditParagraphBulletDefinitionPayload } from '../commands/paragraph-bullet-definition.ts';
import { checkedParagraphBulletDefinitions } from '../../../../js/paragraph-bullet-definitions.mjs';
// @ts-ignore Shared validation of the native rows.
import { checkedBookmarks } from '../../../../js/bookmarks.mjs';
import type { Bookmark } from './bookmarks.ts';
import type {
  ParagraphBulletDefinitions,
  ParagraphBulletDefinitionsOptions,
} from './paragraph-bullet-definitions.ts';
import type {
  NamedFieldInventory,
  NamedFieldNavigation,
  NamedFieldOptions,
  NamedFieldResolution,
  NamedFieldSelector,
  SetNamedFieldValuePayload,
  RenameNamedFieldPayload,
  CreateNamedFieldPayload,
  NamedFieldParameters,
  SetNamedFieldParametersPayload,
  NamedFieldParametersRead,
} from './named-fields.ts';
import {
  captureDocumentInsertPayload,
  checkedDocumentInsertCapability,
  currentDocumentInsertCaret,
  documentInsertMessage,
} from '../commands/document-insert.ts';
import type {
  DocumentInsertionCapabilities,
  DocumentInsertionCapabilityOptions,
  InsertDocumentPayload,
} from '../commands/document-insert.ts';
import {
  planReplaceAll,
  joinedParagraphGroups,
  planReplaceTextRanges,
} from '../commands/replace-all.ts';
import { planTextStretches } from '../commands/text-stretches.ts';
import { planDocumentReplaceAll } from '../commands/document-replace-all.ts';
import { textMatchOptions } from '../state/text-matcher.ts';
import { validateLiteralQuery } from '../state/literal-matches.ts';
import {
  formatTextRangeSelectors,
  type FormatTextRangesRequest,
} from '../commands/format-text-ranges.ts';
import type {
  ReplaceAllPlanRequest,
  ReplaceAllCapabilities,
  ReplaceTextRangesRequest,
} from '../commands/replace-all.ts';
import { createDocumentTextIndex } from '../state/document-text-search.ts';
import type { DocumentTextIndex, DocumentTextMatch } from '../state/document-text-search.ts';
import {
  documentTextSelectionRequest,
  documentTextSelectionObservation,
} from '../state/document-text-selection.ts';
import type { DocumentTextSelectionObservation } from '../state/document-text-selection.ts';
import { mergeExclusiveOwnerWindow, isPlainOwnerBaseline } from '../internal/owner-window-cow.ts';
import {
  hasRuntimeAdmission,
  requestAtRuntimeAdmission,
  RuntimeAdmissionRejected,
} from '../internal/runtime-admission.ts';
import {
  atomicSelector,
  validateFormattingPatch,
  formattingPatchNeedsCharacter,
} from '../commands/atomic-formatting.ts';
import { assertFormattingAdmission } from '../commands/formatting-patch.ts';
import type {
  ApplyFormattingPatchPayload,
  FormattingCapabilities,
  FormattingCapabilityOptions,
  FormattingQueryResult,
  QueryFormattingOptions,
  SelectionAdmissionFence,
} from '../commands/formatting-patch.ts';
import { consumeNativeRuntimeOrigin } from '../internal/native-runtime-origin.ts';
import {
  createGeometryEvidenceController,
  bindGeometryProjectionPort,
} from '../internal/native-geometry-evidence.ts';
import type { NativeRuntimeOrigin } from '../internal/native-runtime-origin.ts';
import type { HistoryOptions } from '../history-options.ts';
import { EditorWritePolicy } from './write-policy.ts';
import type { SynchronousCallback, UpdateCallback } from '../state/synchronous-callback.ts';
import { SelectionHistory } from '../state/selection-history.ts';
import { createNewDocumentSelection } from './new-document-selection.ts';
import { loadSourceOptions } from './load-source-options.ts';
import { isWellFormedText } from '../state/text-scalar.ts';
import type {
  EditorRuntime,
  RuntimeFactory,
  RuntimeMessage,
  RuntimeReply,
  RuntimeRequestContext,
} from '../contracts.ts';
import { EditorState } from '../state/editor-state.ts';
import type { StateData, StateToken } from '../state/editor-state.ts';
import {
  copyOwned,
  discardPromise,
  freezeDTO,
  isPromiseLike,
  isOwnedImmutableObservation,
  ownObservation,
} from '../state/owned.ts';
import type {
  InputSurfaceHooks,
  InputSurfaceLease,
  SurfaceRequestOptions,
} from '../host-contracts.ts';
import { surfaceOperation } from '../commands/surface-protocol.ts';
import { CancellationFence, interruptible } from '../scheduler/cancellation.ts';
import { FifoScheduler } from '../scheduler/fifo.ts';
import { CommandRegistry } from '../commands/registry.ts';
import {
  INSERT_PAGE_BREAK_COMMAND,
  INSERT_COLUMN_BREAK_COMMAND,
  SPLICE_TEXT_COMMAND,
  SET_NAMED_FIELD_VALUE_COMMAND,
  RENAME_NAMED_FIELD_COMMAND,
  EDIT_PARAGRAPH_BULLET_DEFINITION_COMMAND,
  CREATE_NAMED_FIELD_COMMAND,
  SET_NAMED_FIELD_PARAMETERS_COMMAND,
  INSERT_TABLE_COMMAND,
  EDIT_CREATED_TABLE_GRID_COMMAND,
  EDIT_SOURCE_TABLE_GRID_COMMAND,
  MERGE_SOURCE_TABLE_CELLS_COMMAND,
  SPLIT_SOURCE_TABLE_CELLS_COMMAND,
  EQUALIZE_SOURCE_TABLE_CELL_WIDTH_COMMAND,
  EQUALIZE_SOURCE_TABLE_CELL_HEIGHT_COMMAND,
  UNDO_COMMAND,
  REDO_COMMAND,
  SET_CHARACTER_PROPERTIES_COMMAND,
  SET_PARAGRAPH_ALIGNMENT_COMMAND,
  SET_CHARACTER_UNDERLINE_COMMAND,
  SET_CHARACTER_STRIKE_COMMAND,
  SET_CHARACTER_TEXT_COLOR_COMMAND,
  SET_CHARACTER_FONT_NAME_COMMAND,
  APPLY_FORMATTING_PATCH_COMMAND,
  REPLACE_ALL_COMMAND,
  REPLACE_TEXT_RANGES_COMMAND,
  FORMAT_TEXT_RANGES_COMMAND,
  INSERT_DOCUMENT_COMMAND,
} from '../commands/commands.ts';
import type {
  EditorCommand,
  SpliceTextPayload,
  HistoryPayload,
  SelectionTarget,
  SetCharacterPropertiesPayload,
  SetParagraphAlignmentPayload,
  SetCharacterUnderlinePayload,
  SetCharacterStrikePayload,
  SetCharacterTextColorPayload,
  SetCharacterFontNamePayload,
} from '../commands/commands.ts';
import { retryablePasswordReply, PasswordAttemptError } from './unlock-policy.ts';
import { formattingSelection } from '../state/formatting-selection.ts';
import { formattingMessage } from '../commands/formatting.ts';
import { underlineMessage } from '../commands/underline.ts';
import { fontNameMessage } from '../commands/font-name.ts';
import { insertedTableCell, tableInsertMessage } from '../commands/table-insert.ts';
import { captureSourceTableCellSplitPayload } from '../commands/source-table-cell-split.ts';
import type {
  SplitSourceTableCellsPayload,
  SourceTableCellSplitTarget,
} from '../commands/source-table-cell-split.ts';
import {
  sourceTableCellMergePlan,
  sourceTableCellSplitPlan,
} from '../commands/source-table-cell-merge.ts';
import type {
  SourceTableCellBlockWitness,
  SourceTableCellMergeTarget,
} from '../commands/source-table-cell-merge.ts';
import { sourceTableGridMessage } from '../commands/source-table-grid.ts';
import type { EditSourceTableGridPayload } from '../commands/source-table-grid.ts';
// @ts-ignore Preserve strict descriptors before the general payload copier normalizes them.
import { captureSourceTableGridRequest } from '../../../../js/source-table-grid.mjs';
import { createdTableGridMessage } from '../commands/created-table-grid.ts';
import type { EditCreatedTableGridPayload } from '../commands/created-table-grid.ts';
import type { InsertTablePayload } from '../commands/table-insert.ts';
import { textColorMessage } from '../commands/text-color.ts';
import { strikeMessage } from '../commands/strike.ts';
import {
  replacementMessage,
  selectionMessage,
  validateSelection,
  validateToken,
} from '../commands/selection.ts';

export type CommandStatus =
  | 'rejected-unapplied'
  | 'committed-with-snapshot'
  | 'committed-refresh-required'
  | 'known-no-op'
  | 'handled-without-runtime';
export interface CommandResult {
  readonly status: CommandStatus;
  readonly context: RuntimeRequestContext;
  readonly state: EditorState;
  readonly error?: string;
  readonly changed: boolean | null;
  /** How many matches a replace-all command found and replaced. */
  readonly replacements?: number;
  readonly reply?: RuntimeReply;
}
export interface UpdateResult {
  readonly results: readonly CommandResult[];
  readonly stoppedIndex: number | null;
  readonly state: EditorState;
}
export interface EditorError {
  readonly error: unknown;
  readonly context?: RuntimeRequestContext;
  readonly applied: boolean | 'unknown';
  /** The request only read the document, and its caller received this error too. */
  readonly read?: true;
}
export interface LoadOptions {
  readonly format: 'hwp5' | 'hwpx';
  readonly history?: HistoryOptions;
  readonly editable?: boolean;
  readonly password?: string;
  readonly allowObservedChartOleDeviations?: boolean;
  readonly availableSectionCopy?: boolean;
  readonly enableOptions?: Readonly<Record<string, unknown>>;
}
export interface CreateDocumentOptions {
  readonly format?: 'hwp5' | 'hwpx';
  readonly history?: HistoryOptions;
  readonly editable?: boolean;
  readonly enableOptions?: Readonly<Record<string, unknown>>;
}
export interface SaveOptions {
  readonly token?: StateToken;
  /** The format of the document when left out. Choose the other format to convert a copy. */
  readonly format?: 'hwp5' | 'hwpx';
  readonly recovery?: boolean;
  readonly allowStaleLayout?: boolean;
  /** Only for HWPX to HWP export. Keep literal RGB values instead of correcting legacy colors. */
  readonly hwpxColors?: 'xml-rgb';
  readonly allowUnprotectedOutput?: boolean;
}
export interface SelectionOptions {
  readonly stateVersion?: number;
}
export interface SaveResult {
  readonly bytes: Uint8Array;
  readonly documentId: string;
  readonly generation: number;
  readonly operationRevision: number;
  readonly nativeHistoryRevision?: number;
  readonly format: 'hwp5' | 'hwpx';
  readonly staleSnapshot: boolean;
  readonly layoutRequiresReflow?: boolean;
  /** What a copy in the other format leaves out. Not there when the format stays. */
  readonly losses?: readonly ConversionLoss[];
  readonly reply: RuntimeReply;
}
export interface ExperimentalOptions {
  readonly mutation: boolean;
  readonly token: StateToken;
}
export interface UpdateCollector {
  dispatchCommand<T>(command: EditorCommand<T>, payload: T): void;
}
export interface CreateEditorOptions {
  readonly runtimeFactory: RuntimeFactory;
  readonly editorId?: string;
  readonly onError?: (error: EditorError) => void;
}
interface PendingCommand {
  command: EditorCommand<unknown>;
  payload: unknown;
  token: StateToken;
  handlers: ReturnType<CommandRegistry['capture']>;
}
let nextEditorId = 0;
let nextEditorInstance = 0;
const usedRuntimes = new WeakSet<object>();
const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));
const isWellFormed = isWellFormedText;
const isAsyncFunction = (callback: unknown) =>
  Object.prototype.toString.call(callback) === '[object AsyncFunction]';

/** Headless controller. Native sessions remain the sole document/save/history authority. */
export function createEditor(options: CreateEditorOptions) {
  const editorId = options.editorId ?? `hwpjs-editor-${++nextEditorId}`;
  if (nextEditorInstance >= Number.MAX_SAFE_INTEGER) throw Error('EditorIdentityExhausted');
  const instanceId = String(++nextEditorInstance);
  const queue = new FifoScheduler(),
    admission = new FifoScheduler(),
    registry = new CommandRegistry();
  const geometry = createGeometryEvidenceController();
  const takeGeometryOrigin = (
    runtime: EditorRuntime,
    reply: RuntimeReply,
    ctx: RuntimeRequestContext,
  ): NativeRuntimeOrigin | undefined => consumeNativeRuntimeOrigin(runtime, reply, ctx);
  const selectionHistory = new SelectionHistory();
  const writePolicy = new EditorWritePolicy();
  let active: EditorRuntime | undefined,
    locked:
      | {
          runtime: EditorRuntime;
          message: RuntimeMessage;
          context: RuntimeRequestContext;
          editable: boolean;
          enableOptions?: Readonly<Record<string, unknown>>;
          cancelled?: boolean;
        }
      | undefined;
  let terminal = false,
    disposePromise: Promise<void> | undefined,
    requestId = 0,
    nextGeneration = 0,
    revisionClock = 0,
    stateVersion = 0;
  let readDepth = 0,
    collecting = false,
    handling = false;
  const stateListeners = new Set<(state: EditorState) => unknown>(),
    updateListeners = new Set<(state: EditorState) => unknown>(),
    errorListeners = new Set<(event: EditorError) => unknown>();
  const released = new WeakSet<object>();
  const loads = new Set<{ cancelled: boolean; fence: CancellationFence }>();
  let surfaceEpoch = 0;
  type SurfaceRecord = {
    id: string;
    generation: number;
    active: boolean;
    hooks: InputSurfaceHooks;
    fence: CancellationFence;
  };
  let surface: SurfaceRecord | undefined;
  const disposedFence = new CancellationFence();
  const runRead = <T>(callback: (state: EditorState) => T, snapshot: EditorState): T => {
    if (typeof callback !== 'function') throw TypeError('InvalidReadCallback');
    if (isAsyncFunction(callback)) throw Error('AsyncRead');
    readDepth++;
    try {
      const result = callback(snapshot);
      if (isPromiseLike(result)) {
        discardPromise(result);
        throw Error('AsyncRead');
      }
      return result;
    } finally {
      readDepth--;
    }
  };
  let state = new EditorState(
    {
      editorId,
      documentId: null,
      generation: 0,
      operationRevision: 0,
      viewRevision: 0,
      stateVersion: 0,
      status: 'empty',
    },
    runRead,
  );
  function assertPublicMutation() {
    if (readDepth) {
      geometry.invalidate();
      throw Error('ReadMutation');
    }
    if (collecting) {
      geometry.invalidate();
      throw Error('CollectorOnly');
    }
    if (handling) {
      geometry.invalidate();
      throw Error('CommandHandlerMutation');
    }
  }
  function assertLive() {
    if (terminal) throw Error('EditorDisposed');
  }
  function notifyError(
    error: unknown,
    context?: RuntimeRequestContext,
    applied: boolean | 'unknown' = false,
    read = false,
  ) {
    geometry.invalidate();
    if (terminal) return;
    const event: EditorError = Object.freeze({
      error,
      context: context ? Object.freeze({ ...context }) : undefined,
      applied,
      ...(read ? { read: true as const } : {}),
    });
    const final = (cause: unknown) => {
      try {
        const value = options.onError?.(Object.freeze({ ...event, error: cause }));
        discardPromise(value);
      } catch {
        /* terminal sink */
      }
    };
    if (!errorListeners.size) {
      final(error);
      return;
    }
    // oxlint-disable-next-line unicorn/no-useless-spread -- 순회 중 리스너가 등록·해제되어도 접수 시점의 구독 목록을 순회하도록 snapshot을 유지한다.
    for (const listener of [...errorListeners]) {
      if (terminal) break;
      try {
        const result = listener(event);
        if (isPromiseLike(result)) void Promise.resolve(result).catch(final);
      } catch (cause) {
        final(cause);
      }
    }
  }
  function notify(
    listeners: readonly ((state: EditorState) => unknown)[],
    snapshot: EditorState,
    ctx?: RuntimeRequestContext,
    applied = false,
  ) {
    for (const listener of listeners) {
      if (terminal) break;
      try {
        const result = listener(snapshot);
        if (isPromiseLike(result))
          void Promise.resolve(result).catch((error) => notifyError(error, ctx, applied));
      } catch (error) {
        notifyError(error, ctx, applied);
      }
    }
  }
  function install(
    patch: Partial<StateData>,
    mutation = false,
    ctx?: RuntimeRequestContext,
    origin?: NativeRuntimeOrigin,
    transition?: { kind: string; capture?: object },
    readSource?: NativeReadSourceOrigin,
    readSourceCandidate?: RuntimeRequestContext,
    readSourceCommit?: Readonly<{
      context: RuntimeRequestContext;
      operationRevision: number;
      kind: string;
    }>,
  ) {
    if (terminal) return;
    // Capture both sets before any callback changes registrations.
    const states = [...stateListeners],
      updates = mutation ? [...updateListeners] : [];
    const next: StateData = {
      editorId,
      documentId: state.documentId,
      generation: state.generation,
      operationRevision: state.operationRevision,
      viewRevision: state.viewRevision,
      stateVersion: ++stateVersion,
      status: state.status,
      content: state.content,
      capabilities: state.capabilities,
      historyRecoveryRequired: state.historyRecoveryRequired,
      nativeHistoryStats: state.nativeHistoryStats,
      nativeHistoryRevision: state.nativeHistoryRevision,
      nativeHistoryRevisions: state.nativeHistoryRevisions,
      savedOperationRevision: state.savedOperationRevision,
      selection: state.selection,
      ...patch,
    };
    const previousState = state;
    state = new EditorState(next, runRead);
    if (origin) geometry.publish(previousState, state, origin, transition);
    else if (!mutation && Object.keys(patch).length === 1 && Object.hasOwn(patch, 'selection'))
      geometry.inherit(previousState, state);
    else geometry.invalidate();
    if (readSource)
      observeNativeReadSource(state, readSource, readSourceCandidate, readSourceCommit);
    else if (
      !mutation &&
      Object.keys(patch).length === 1 &&
      (Object.hasOwn(patch, 'selection') || Object.hasOwn(patch, 'savedOperationRevision'))
    )
      inheritNativeReadSource(previousState, state);
    selectionHistory.observe(state);
    const snapshot = state;
    notify(states, snapshot, ctx, mutation);
    notify(updates, snapshot, ctx, mutation);
  }
  function context(token: StateToken = state.token): RuntimeRequestContext {
    return {
      editorId,
      documentId: token.documentId,
      generation: token.generation,
      requestId: ++requestId,
      operationRevision: token.operationRevision,
    };
  }
  function verifyReply(reply: RuntimeReply, ctx: RuntimeRequestContext) {
    if (!reply || typeof reply !== 'object' || typeof reply.kind !== 'string')
      throw Error('InvalidRuntimeReply');
    const returned = reply.meta?.context;
    if (
      returned &&
      (['editorId', 'documentId', 'generation', 'requestId', 'operationRevision'] as const).some(
        (key) => returned[key] !== ctx[key],
      )
    )
      throw Error('MismatchedRuntimeReply');
  }
  async function release(runtime: EditorRuntime | undefined) {
    if (!runtime || released.has(runtime)) return;
    released.add(runtime);
    await runtime.dispose();
  }
  function enqueue<T>(task: () => Promise<T>): Promise<T> {
    if (terminal) return Promise.reject(Error('EditorDisposed'));
    return queue.enqueue(async () => {
      assertLive();
      return task();
    });
  }
  function assertSurface(record: SurfaceRecord) {
    assertLive();
    if (!record.active || surface !== record) throw Error('InputSurfaceDetached');
  }
  function cancelComposition(
    record: SurfaceRecord,
    reason: 'detach' | 'load' | 'external-replace' | 'dispose',
  ) {
    try {
      record.hooks.cancelComposition(reason);
    } catch (error) {
      notifyError(error);
      if (reason === 'load' || reason === 'external-replace') throw error;
    }
  }
  /** Admission serializes external work, but never occupies Native's queue while flushing input. */
  function admit<T>(
    task: () => Promise<T>,
    settings: {
      replace?: 'load' | 'external-replace';
      compositionOperation?: 'picture-delete' | 'drawing-delete' | 'equation-delete';
      abort?: CancellationFence;
      guard?: () => void;
    } = {},
  ): Promise<T> {
    if (terminal) return Promise.reject(Error('EditorDisposed'));
    return admission.enqueue(async () => {
      assertLive();
      settings.guard?.();
      const record = surface;
      if (record) {
        assertSurface(record);
        const settlement = Promise.resolve().then(() => {
          assertSurface(record);
          return settings.compositionOperation
            ? record.hooks.commitComposition(settings.compositionOperation)
            : record.hooks.commitComposition();
        });
        const interruptions = [
          { fence: disposedFence, error: 'EditorDisposed' },
          { fence: record.fence, error: 'InputSurfaceDetached' },
        ];
        if (settings.abort) interruptions.push({ fence: settings.abort, error: 'LoadCancelled' });
        const outcome = await interruptible(settlement, interruptions);
        assertLive();
        assertSurface(record);
        settings.guard?.();
        if (outcome !== 'committed' && outcome !== 'unchanged') throw Error('CompositionBlocked');
        if (settings.replace) cancelComposition(record, settings.replace);
      }
      assertLive();
      settings.guard?.();
      return enqueue(async () => {
        if (record) assertSurface(record);
        else if (surface) throw Error('InputSurfaceChanged');
        return task();
      });
    });
  }
  async function newRuntime() {
    const runtime = await options.runtimeFactory();
    if (!runtime || typeof runtime.request !== 'function' || typeof runtime.dispose !== 'function')
      throw Error('InvalidRuntime');
    if (usedRuntimes.has(runtime)) throw Error('RuntimeAlreadyOwned');
    usedRuntimes.add(runtime);
    return runtime;
  }
  function history(reply: RuntimeReply) {
    return Number.isSafeInteger(reply.historyRevision) ? reply.historyRevision : undefined;
  }
  function assembleCapabilities(reply: RuntimeReply, inherit = true): unknown {
    return (
      reply.capabilities ?? {
        ...(inherit && state.documentId !== null ? (state.capabilities as object) : {}),
        ...Object.fromEntries(
          Object.entries(reply).filter(
            ([key]) =>
              ![
                'content',
                'kind',
                'error',
                'applied',
                'bytes',
                'meta',
                'origin',
                'requestId',
                'historyRevision',
                'historyRevisions',
                'historyStats',
                'nativeTextDelta',
                'noteCaret',
                'controlCaret',
                'fieldPlace',
                'historyPoisoned',
              ].includes(key),
          ),
        ),
      }
    );
  }
  function observeCapabilities(value: unknown, editable?: boolean, reuseCurrent = false): unknown {
    const projected = writePolicy.capabilities(value, editable);
    const previousValue = reuseCurrent ? state.capabilities : undefined;
    const plainRecord = (value: unknown): value is Record<string, unknown> => {
      if (value === null || typeof value !== 'object') return false;
      const proto = Object.getPrototypeOf(value);
      return proto === Object.prototype || proto === null;
    };
    if (
      reuseCurrent &&
      isOwnedImmutableObservation(previousValue) &&
      plainRecord(previousValue) &&
      plainRecord(projected)
    ) {
      const previous = Object.getOwnPropertyDescriptors(previousValue);
      const next = Object.getOwnPropertyDescriptors(projected);
      const keys = Reflect.ownKeys(next);
      if (
        keys.length === Reflect.ownKeys(previous).length &&
        keys.every(
          (key) =>
            Object.hasOwn(previous, key) &&
            'value' in previous[key as string] &&
            'value' in next[key as string] &&
            Object.is(previous[key as string].value, next[key as string].value),
        )
      )
        return previousValue;
    }
    return ownObservation(projected)();
  }
  function contentPatch(
    reply: RuntimeReply,
    inherit = true,
    editable?: boolean,
  ): Partial<StateData> {
    if (reply.content === undefined) throw Error('SnapshotMissing');
    const historyRecoveryRequired =
      (inherit && state.historyRecoveryRequired) ||
      reply.historyPoisoned === true ||
      reply.historyStats?.poisoned === true;
    const observedEditable = historyRecoveryRequired ? false : editable;
    const capabilities = assembleCapabilities(reply, inherit);
    return {
      content: ownObservation(writePolicy.observe(reply.content, observedEditable))(),
      capabilities: observeCapabilities(capabilities, observedEditable),
      historyRecoveryRequired,
      nativeHistoryStats: reply.historyStats,
      nativeHistoryRevision: history(reply),
      nativeHistoryRevisions: reply.historyRevisions,
      selection: undefined,
      viewRevision: state.viewRevision + 1,
    };
  }
  async function finishCandidate(
    runtime: EditorRuntime,
    message: RuntimeMessage,
    ctx: RuntimeRequestContext,
    editable: boolean,
    enableOptions?: Readonly<Record<string, unknown>>,
    first?: RuntimeReply,
    guard: () => void = () => {},
    initializeNewDocument = false,
  ): Promise<EditorState> {
    let publicationContext = ctx;
    let reply = first ?? (await runtime.request(message, ctx));
    verifyReply(reply, ctx);
    if (reply.error) throw Error(reply.error);
    if (editable) {
      const enableContext = { ...ctx, requestId: ++requestId };
      publicationContext = enableContext;
      reply = await runtime.request({ ...enableOptions, kind: 'enable' }, enableContext);
      verifyReply(reply, enableContext);
      if (reply.error) throw Error(reply.error);
    }
    if (reply.historyPoisoned === true || reply.historyStats?.poisoned === true)
      throw Error('HistoryReloadRequired');
    const patch = contentPatch(reply, false, editable);
    assertLive();
    guard();
    // Build/copy the public snapshot before giving up the prior session.
    const nextRevision = ++revisionClock;
    const nextData = {
      ...patch,
      documentId: ctx.documentId,
      generation: ctx.generation,
      operationRevision: nextRevision,
      savedOperationRevision: nextRevision,
      status: 'ready' as const,
    };
    const candidateState = new EditorState(
      {
        editorId,
        viewRevision: state.viewRevision + 1,
        stateVersion: stateVersion + 1,
        ...nextData,
      },
      runRead,
    );
    if (initializeNewDocument && editable)
      nextData.selection = createNewDocumentSelection(candidateState);
    const previous = active;
    writePolicy.publish(editable, () => {
      objectDeletionReceipts.clear();
      active = runtime;
      try {
        install(
          nextData,
          true,
          ctx,
          takeGeometryOrigin(runtime, reply, publicationContext),
          undefined,
          consumeNativeReadSourceOrigin(runtime, reply, publicationContext),
          publicationContext,
        );
      } catch (error) {
        active = previous;
        throw error;
      }
    });
    try {
      await release(previous);
    } catch (error) {
      notifyError(error, ctx);
    }
    return state;
  }
  function load(input: Uint8Array | ArrayBuffer, loadOptions: LoadOptions): Promise<EditorState> {
    assertPublicMutation();
    return loadSource(copyOwned(input), loadOptions);
  }
  function createDocument(createOptions: CreateDocumentOptions = {}): Promise<EditorState> {
    assertPublicMutation();
    const owned = copyOwned(createOptions);
    const format = owned.format ?? 'hwpx';
    if (!['hwp5', 'hwpx'].includes(format)) throw Error('InvalidDocumentFormat');
    const producer = options.runtimeFactory.createDocumentBytes;
    if (typeof producer !== 'function') throw Error('NewDocumentUnsupported');
    return loadSource(undefined, { ...owned, format }, () =>
      producer.call(options.runtimeFactory, format),
    );
  }
  function loadSource(
    input: Uint8Array | ArrayBuffer | undefined,
    loadOptions: LoadOptions,
    producer?: () => Promise<Uint8Array>,
  ): Promise<EditorState> {
    assertPublicMutation();
    let bytes = input;
    if (!producer && !(bytes instanceof Uint8Array) && !(bytes instanceof ArrayBuffer))
      throw TypeError('InvalidDocumentBytes');
    const clearBytes = () => {
      if (bytes instanceof Uint8Array) bytes.fill(0);
      else if (bytes instanceof ArrayBuffer) new Uint8Array(bytes).fill(0);
    };
    const owned = copyOwned(loadOptions);
    if (!owned || !['hwp5', 'hwpx'].includes(owned.format)) throw Error('InvalidDocumentFormat');
    if (owned.history !== undefined && Object.hasOwn(owned.enableOptions ?? {}, 'history'))
      throw Error('DuplicateHistoryOptions');
    const enableOptions =
      owned.history === undefined
        ? owned.enableOptions
        : { ...owned.enableOptions, history: owned.history };
    const sourceOptions = loadSourceOptions(owned);
    const cancellation = new CancellationFence();
    const job = { cancelled: false, fence: cancellation };
    loads.add(job);
    const guard = () => {
      if (job.cancelled) throw Error('LoadCancelled');
    };
    const tokenGeneration = ++nextGeneration,
      documentId = `${editorId}:instance:${instanceId}:document:${tokenGeneration}`;
    const message: RuntimeMessage = {
      kind: 'load',
      bytes,
      format: owned.format,
      ...sourceOptions,
      ...(owned.password === undefined ? {} : { password: owned.password }),
      ...(owned.allowObservedChartOleDeviations === undefined
        ? {}
        : { allowObservedChartOleDeviations: owned.allowObservedChartOleDeviations }),
    };
    return admit(
      async () => {
        const previousState = state;
        install({ status: 'loading' });
        let candidate: EditorRuntime | undefined,
          keepLocked = false;
        const ctx: RuntimeRequestContext = {
          editorId,
          documentId,
          generation: tokenGeneration,
          requestId: ++requestId,
          operationRevision: 0,
        };
        try {
          if (locked) {
            const old = locked;
            locked = undefined;
            await release(old.runtime);
          }
          guard();
          if (producer) {
            const producing = Promise.resolve()
              .then(producer)
              .then((result) => {
                if (!(result instanceof Uint8Array)) throw TypeError('InvalidDocumentBytes');
                bytes = result;
                if (job.cancelled || terminal) {
                  result.fill(0);
                  throw Error(terminal ? 'EditorDisposed' : 'LoadCancelled');
                }
                return result;
              });
            bytes = await interruptible(producing, [
              { fence: cancellation, error: 'LoadCancelled' },
              { fence: disposedFence, error: 'EditorDisposed' },
            ]);
            message.bytes = bytes;
            assertLive();
            guard();
          }
          candidate = await newRuntime();
          assertLive();
          guard();
          const reply = await candidate.request(message, ctx);
          verifyReply(reply, ctx);
          assertLive();
          guard();
          if (reply.error) {
            if (reply.passwordRequired === true) {
              locked = {
                runtime: candidate,
                message: { ...message, password: undefined },
                context: ctx,
                editable: owned.editable !== false,
                enableOptions,
              };
              keepLocked = true;
            }
            throw Error(reply.error);
          }
          return await finishCandidate(
            candidate,
            message,
            ctx,
            owned.editable !== false,
            enableOptions,
            reply,
            guard,
            producer !== undefined,
          );
        } catch (error) {
          if (!terminal) install({ status: previousState.status });
          notifyError(error, ctx);
          throw error;
        } finally {
          if (candidate && candidate !== active && !keepLocked) await release(candidate);
          clearBytes();
          delete message.password;
          loads.delete(job);
        }
      },
      { replace: 'load', abort: cancellation, guard },
    ).finally(() => {
      loads.delete(job);
      clearBytes();
      delete message.password;
    });
  }
  function unlock(
    password: string,
    unlockOptions: Readonly<Record<string, unknown>> = {},
  ): Promise<EditorState> {
    assertPublicMutation();
    if (typeof password !== 'string') throw TypeError('InvalidPassword');
    const owned = copyOwned(unlockOptions);
    return admit(
      async () => {
        const candidate = locked;
        if (!candidate) throw Error('NoLockedCandidate');
        const ctx = { ...candidate.context, requestId: ++requestId };
        let retryable = false;
        try {
          const reply = await candidate.runtime.request(
            { ...owned, kind: 'unlock', password },
            ctx,
          );
          verifyReply(reply, ctx);
          if (reply.error) {
            retryable = retryablePasswordReply(reply);
            throw Error(reply.error);
          }
          assertLive();
          const result = await finishCandidate(
            candidate.runtime,
            candidate.message,
            ctx,
            candidate.editable,
            candidate.enableOptions,
            reply,
            () => {
              if (candidate.cancelled) throw Error('LoadCancelled');
            },
          );
          locked = undefined;
          return result;
        } catch (error) {
          if (retryable && locked === candidate && !candidate.cancelled && !terminal) {
            const retry = new PasswordAttemptError(errorText(error));
            notifyError(retry, ctx, false);
            throw retry;
          }
          if (locked === candidate) locked = undefined;
          await release(candidate.runtime);
          notifyError(error, ctx);
          throw error;
        }
      },
      { replace: 'external-replace' },
    );
  }
  function cancelLoad(): Promise<void> {
    assertPublicMutation();
    for (const job of loads) {
      job.cancelled = true;
      job.fence.cancel();
    }
    if (locked) locked.cancelled = true;
    return enqueue(async () => {
      const candidate = locked;
      locked = undefined;
      await release(candidate?.runtime);
    });
  }
  function result(
    status: CommandStatus,
    ctx: RuntimeRequestContext,
    error?: unknown,
    reply?: RuntimeReply,
  ): CommandResult {
    let ownedReply: RuntimeReply | undefined;
    try {
      if (reply !== undefined) ownedReply = freezeDTO(copyOwned(reply, true));
    } catch (metadataError) {
      notifyError(metadataError, ctx, status.startsWith('committed'));
    }
    const answer = {
      status,
      context: Object.freeze({ ...ctx }),
      state,
      error: error === undefined ? undefined : errorText(error),
      changed: reply?.meta?.changed ?? null,
      reply: ownedReply,
    };
    return Object.freeze(answer);
  }
  function reject(ctx: RuntimeRequestContext, error: unknown) {
    notifyError(error, ctx, false);
    return result('rejected-unapplied', ctx, error);
  }
  function requireReady(token: StateToken, view = false) {
    assertLive();
    if (state.historyRecoveryRequired || state.nativeHistoryStats?.poisoned === true)
      throw Error('HistoryReloadRequired');
    if (!active || state.status !== 'ready')
      throw Error(state.status === 'refresh-required' ? 'RefreshRequired' : 'EditorNotReady');
    validateToken(token, state, view);
  }
  async function mutate(
    message: RuntimeMessage,
    token: StateToken,
    preserveFormattingSelection = false,
    admissionGuard?: () => void,
    deletedUnit?: number,
    caret?: ParagraphSelectionOptions,
  ): Promise<CommandResult> {
    const ctx = context(token);
    const beforeMutation = state;
    const beforeReadSource = readNativeReadSourceEvidence(state);
    let reserved: number | undefined, reply: RuntimeReply | undefined;
    try {
      requireReady(token);
      writePolicy.assertWritable();
      if (message.kind === 'source-table-grid') {
        requireReady(token, true);
        if ((state.content as any)?.sourceTableGridAvailable !== true)
          throw Error('SourceTableGridUnavailable');
      }
      admissionGuard?.();
      reserved = ++revisionClock;
      const historyCapture = geometry.captureHistory(state, message.kind);
      const exclusiveCapture = geometry.captureExclusive(state);
      const priorProjection = exclusiveCapture?.projection;
      const historyProjection = geometry.historyWindowHint(state, historyCapture);
      const projectionPreference =
        historyProjection &&
        isPlainOwnerBaseline(
          state.content,
          historyProjection.owner.section,
          historyProjection.owner.paragraph,
        )
          ? historyProjection
          : undefined;
      const projectionRequested =
        ['splice', 'splice-current'].includes(message.kind) &&
        !!priorProjection &&
        !(state.content as any)?.readOnly &&
        !(state.content as any)?.window &&
        isPlainOwnerBaseline(state.content, (message as any).section, (message as any).paragraph);
      // Once request() begins, an exception cannot prove that Native did not apply.
      try {
        reply =
          admissionGuard ||
          ((projectionRequested || projectionPreference) && hasRuntimeAdmission(active!))
            ? await requestAtRuntimeAdmission(
                active!,
                message,
                ctx,
                admissionGuard ?? (() => {}),
                projectionPreference ?? projectionRequested,
              )
            : await active!.request(message, ctx);
        verifyReply(reply, ctx);
        if (
          [
            'hwpx-chart-category-structure-apply',
            'hwpx-chart-xy-point-apply',
            'hwpx-chart-right-axis-bounds-apply',
            'hwpx-chart-kind-apply',
            'hwpx-picture-delete-apply',
            'hwpx-drawing-delete-apply',
            'hwpx-equation-delete-apply',
            'hwpx-textbox-inner-insets-apply',
            'hwp5-textbox-inner-insets-apply',
            'hwp5-equation-delete-apply',
            'hwp5-equation-color-apply',
            'hwpx-equation-color-apply',
            'hwpx-drawing-outline-color-apply',
            'hwpx-drawing-outline-width-apply',
            'hwpx-drawing-outline-style-apply',
            'hwpx-drawing-fill-color-apply',
            'hwp5-drawing-fill-color-apply',
            'hwp5-drawing-outline-color-apply',
            'hwp5-drawing-outline-width-apply',
            'hwp5-drawing-outline-style-apply',
            'hwpx-table-caption-side-apply',
            'hwpx-table-caption-lateral-apply',
            'hwp5-table-caption-side-apply',
            'hwp5-table-caption-lateral-apply',
            'hwp5-drawing-delete-apply',
            'hwp5-picture-delete-apply',
            'hwpx-chart-kind-3d-apply',
            'hwpx-chart-bar-direction-apply',
            'hwpx-chart-bar-grouping-apply',
            'hwpx-chart-line-area-grouping-apply',
            'hwpx-chart-series-structure-apply',
            'hwp5-chart-category-apply',
            'hwp5-chart-point-apply',
            'hwpx-chart-title-apply',
            'picture-crop-set',
            'picture-anchored-resize-set',
            'insert-image',
            'insert-equation',
            'create-chart',
            'delete-note',
            'insert-footnote',
            'insert-endnote',
            'insert-control',
            'remove-field',
            'move-paragraphs',
            'insert-document',
            'source-table-grid',
            'hwp5-table-delete',
            'original-table-delete',
            'created-table-delete',
            'source-table-cell-merge',
            'source-table-cell-split',
            'source-table-cell-width',
            'source-table-cell-height',
          ].includes(message.kind) &&
          reply.kind !== message.kind
        )
          throw Error('MismatchedRuntimeReply');
      } catch (error) {
        if (error instanceof RuntimeAdmissionRejected) return reject(ctx, error);
        install({ operationRevision: reserved, status: 'refresh-required' });
        notifyError(error, ctx, 'unknown');
        return result('committed-refresh-required', ctx, error);
      }
      const application =
        reply.meta?.application ??
        (reply.applied === true
          ? 'applied'
          : reply.error && reply.applied === false
            ? 'unapplied'
            : undefined);
      if (reply.historyPoisoned === true || reply.historyStats?.poisoned === true) {
        install({
          content: ownObservation(writePolicy.observe(state.content, false))(),
          capabilities: ownObservation(writePolicy.capabilities(state.capabilities, false))(),
          operationRevision: application === 'unapplied' ? state.operationRevision : reserved,
          status: 'refresh-required',
          historyRecoveryRequired: true,
          nativeHistoryStats: reply.historyStats,
          nativeHistoryRevision: history(reply),
        });
        const failure = reply.error ?? 'HistoryReloadRequired';
        notifyError(failure, ctx, application === 'unapplied' ? false : 'unknown');
        return result(
          application === 'unapplied' ? 'rejected-unapplied' : 'committed-refresh-required',
          ctx,
          failure,
          reply,
        );
      }
      if (
        beforeReadSource &&
        state === beforeMutation &&
        (application === 'unapplied' ||
          (!reply.error && (reply.meta?.changed === false || reply.changed === false)))
      ) {
        // No history replay or synthetic authority: ask the same qualified
        // adapter for its current Native binding before publishing a new state.
        try {
          const readContext = context(token);
          // Even a rejected inline insert or chart resize can advance the
          // HWP5 read serial. Reobserve the content and its binding together.
          const inlineInsert =
            message.kind === 'insert-image' ||
            message.kind === 'insert-equation' ||
            message.kind === 'create-chart';
          const refreshSource =
            beforeReadSource.format === 'hwp5' &&
            (inlineInsert ||
              (message.kind === 'object-geometry-set' &&
                (message.request as ReturnType<typeof objectGeometryMessage>['request']).selector
                  .kind === 'chart')) &&
            reply.meta?.application === 'unapplied' &&
            !!reply.error;
          const observed = await active!.request(
            { kind: refreshSource ? 'refresh' : 'document-text-read-binding' },
            readContext,
          );
          verifyReply(observed, readContext);
          requireReady(token);
          const source = consumeNativeReadSourceOrigin(active!, observed, readContext);
          if (refreshSource) {
            if (
              state === beforeMutation &&
              !observed.error &&
              source?.kind === 'refresh' &&
              source.binding.format === beforeReadSource.format &&
              source.binding.session === beforeReadSource.session &&
              source.binding.epoch === beforeReadSource.epoch &&
              observed.historyStats?.protocolVersion === 2 &&
              !observed.historyStats.poisoned &&
              !observed.historyPoisoned &&
              history(observed) === state.nativeHistoryRevision &&
              (observed.content as any)?.format === 'hwp5' &&
              !(observed.content as any)?.viewKind
            ) {
              let patch = contentPatch(observed);
              if (inlineInsert) {
                // An unapplied insertion can refresh the Native read serial
                // without moving the caret. Keep its display coordinates only
                // after checking the new owner, text and source offsets. The
                // fresh stateVersion still invalidates outstanding commands.
                const sameView = { ...patch, viewRevision: state.viewRevision };
                const selection = reobserveReadViewSelection(state, sameView);
                if (selection) patch = { ...sameView, selection };
              }
              install(patch, false, readContext, undefined, undefined, source);
            }
          } else if (
            state === beforeMutation &&
            !observed.error &&
            source &&
            (Object.keys(beforeReadSource) as (keyof typeof beforeReadSource)[]).every(
              (key) => beforeReadSource[key] === source.binding[key],
            )
          ) {
            install(
              { selection: state.selection },
              false,
              readContext,
              undefined,
              undefined,
              source,
            );
          }
        } catch {
          // Keep the first command outcome; a failed observation cannot restore authority.
        }
      }
      if (application === 'unapplied') {
        if (
          [
            'formatting-patch',
            'independent-text',
            'replace-document-text',
            'splice-rich-character',
            'insert-image',
            'insert-equation',
            'create-chart',
            'delete-note',
            'insert-footnote',
            'insert-endnote',
            'insert-control',
            'remove-field',
            'move-paragraphs',
            'insert-document',
          ].includes(message.kind) &&
          reply.formattingRefreshRequired === true
        )
          install({ status: 'refresh-required' });
        if (
          [
            'formatting-patch',
            'independent-text',
            'replace-document-text',
            'splice-rich-character',
            'insert-image',
            'insert-equation',
            'create-chart',
            'delete-note',
            'insert-footnote',
            'insert-endnote',
            'insert-control',
            'remove-field',
            'move-paragraphs',
            'insert-document',
          ].includes(message.kind) &&
          reply.formattingNativeCode === 2
        ) {
          if (reply.error) notifyError(reply.error, ctx, false);
          return result('known-no-op', ctx, reply.error, reply);
        }
        if (
          [
            'formatting-patch',
            'independent-text',
            'replace-document-text',
            'splice-rich-character',
            'insert-image',
            'insert-equation',
            'create-chart',
            'delete-note',
            'insert-footnote',
            'insert-endnote',
            'insert-control',
            'remove-field',
            'move-paragraphs',
            'insert-document',
          ].includes(message.kind) &&
          reply.error
        ) {
          notifyError(reply.error, ctx, false);
          return result('rejected-unapplied', ctx, reply.error, reply);
        }
        if (reply.error) return reject(ctx, reply.error);
        return result('known-no-op', ctx, undefined, reply);
      }
      const noOp = !reply.error && (reply.meta?.changed === false || reply.changed === false);
      if (noOp) {
        geometry.invalidate();
        return result('known-no-op', ctx, undefined, reply);
      }
      if (reply.error || reply.content === undefined) {
        install({
          operationRevision: reserved,
          status: 'refresh-required',
          nativeHistoryStats: reply.historyStats,
          nativeHistoryRevision: history(reply),
        });
        notifyError(
          reply.error ?? 'SnapshotMissing',
          ctx,
          application === 'applied' ? true : 'unknown',
        );
        return result('committed-refresh-required', ctx, reply.error ?? 'SnapshotMissing', reply);
      }
      try {
        const mutationReply = reply;
        let origin = takeGeometryOrigin(active!, reply, ctx);
        let merged: any;
        if ((reply.content as any)?.viewKind === 'history-owner-window') {
          requireReady(token);
          merged = geometry.mergeHistoryWindow(state, reply.content, origin, historyCapture, reply);
          if (!merged) {
            geometry.invalidate();
            // The history mutation already ran once. Only read the actual full Native view.
            reply = await active!.request({ kind: 'refresh' }, ctx);
            verifyReply(reply, ctx);
            requireReady(token);
            if (reply.error || !reply.content || (reply.content as any).viewKind)
              throw Error('HistoryWindowFallbackFailed');
            origin = takeGeometryOrigin(active!, reply, ctx);
          }
        }
        if ((reply.content as any)?.viewKind === 'owner-window-patch') {
          requireReady(token);
          if (priorProjection && origin)
            merged = mergeExclusiveOwnerWindow(state, reply.content as any, origin, {
              context: ctx,
              sequence: exclusiveCapture!.sequence + 1,
              revision: state.nativeHistoryRevision,
              epoch: priorProjection.evidence.nativeEpoch,
              referenceScope: priorProjection.evidence.scope.referenceScope,
            });
          if (!merged) {
            reply = await active!.request({ kind: 'refresh' }, ctx);
            verifyReply(reply, ctx);
            requireReady(token);
            if (reply.error || !reply.content || (reply.content as any).viewKind)
              throw Error('OwnerProjectionFallbackFailed');
            origin = takeGeometryOrigin(active!, reply, ctx);
          }
        }
        const patch = merged
          ? {
              content: merged,
              capabilities: observeCapabilities(assembleCapabilities(reply), undefined, true),
              historyRecoveryRequired: false,
              nativeHistoryStats: reply.historyStats,
              nativeHistoryRevision: history(reply),
              nativeHistoryRevisions: reply.historyRevisions,
              selection: undefined,
              viewRevision: state.viewRevision + 1,
            }
          : contentPatch(reply);
        let selection: SelectionTarget | null | undefined = preserveFormattingSelection
          ? formattingSelection(state, patch, reserved)
          : undefined;
        const nextState = () =>
          new EditorState(
            {
              ...state.token,
              ...patch,
              operationRevision: reserved!,
              stateVersion: state.stateVersion + 1,
              status: 'ready',
            },
            runRead,
          );
        if (caret) {
          const behind =
            message.kind === 'insert-control'
              ? placeBehindObject(state.content, patch.content, {
                  ...caret,
                  unit: caret.startUnit - 1,
                })
              : null;
          selection = caretAt(nextState(), behind ?? caret);
        }
        if (
          (message.kind === 'insert-footnote' || message.kind === 'insert-endnote') &&
          (state.content as { format?: string } | undefined)?.format !== 'hwp5'
        ) {
          const caret = checkedNoteCaret({ schemaVersion: 1, caret: reply.noteCaret });
          const provisional = nextState();
          selection = createParagraphSelection(provisional, {
            section: caret.section,
            paragraph: caret.paragraph - 1,
            startUnit: caret.unit,
          });
        }
        if (
          message.kind === 'insert-document' &&
          !message.object &&
          reply.controlCaret !== undefined
        ) {
          // The caret stands behind the text that came in.
          const caret = checkedControlCaret(reply.controlCaret);
          if (caret) selection = createParagraphSelection(nextState(), { ...caret, startUnit: 0 });
        }
        if (message.kind === 'insert-control') {
          const caret = checkedControlCaret(reply.controlCaret);
          if (caret) {
            const next = nextState(); // Typing goes on behind the label and the number of a caption.
            const row =
              (message.request as { kind?: string }).kind === 'caption'
                ? (next.content as { paragraphs?: any[] }).paragraphs?.find(
                    (item) => item.section === caret.section && item.paragraph === caret.paragraph,
                  )
                : undefined;
            // A caption that no line can be typed in leaves the caret where it was.
            selection = caretAt(next, { ...caret, startUnit: row?.text?.length ?? 0 });
          }
        }
        if (message.kind === 'move-paragraphs') {
          // The caret goes along with its text.
          const { section, startUnit, endUnit } = token as SelectionTarget;
          const paragraph = checkedMovedParagraph(reply.movedParagraph);
          selection = createParagraphSelection(nextState(), {
            section,
            paragraph,
            startUnit,
            endUnit,
          });
        }
        if (message.kind === 'remove-field') {
          const next = nextState();
          const place = checkedFieldPlace(reply.fieldPlace);
          selection = createParagraphSelection(next, fieldPlaceSelection(place, next));
        }
        if (
          message.kind === 'split' &&
          (message.breakBefore === 'page' || message.breakBefore === 'column')
        ) {
          const target = reply.splitTarget as { section?: unknown; paragraph?: unknown } | null;
          if (
            target &&
            target.section === message.section &&
            typeof target.section === 'number' &&
            typeof target.paragraph === 'number' &&
            Number.isSafeInteger(target.paragraph) &&
            target.paragraph >= 0
          ) {
            const provisional = nextState();
            const caret = createParagraphSelection(provisional, {
              section: target.section,
              paragraph: target.paragraph,
              startUnit: 0,
            });
            if (caret.owner === `section:${caret.section}:body`) selection = caret;
          }
        }
        if (message.kind === 'insert-table') {
          const cell = insertedTableCell(reply.table, patch.content);
          if (cell) selection = createParagraphSelection(nextState(), { ...cell, startUnit: 0 });
        }
        if (deletesObject(message.kind)) {
          const { section, objectNode } = message as { section?: number; objectNode?: number };
          const place = deletedObjectPlace(
            state.content,
            patch.content,
            message.kind === 'delete-chart-object'
              ? objectAnchorUnit(state.content, 'chart', section!, objectNode!)
              : deletedUnit,
          );
          selection = caretAt(nextState(), place);
          // The selected object itself is not a text location. Undo returns beside it.
          if (place && state.selection == null)
            selectionHistory.remember(state, caretAt(state, place));
        }
        if (insertsObject(message.kind) || (message.kind === 'insert-document' && message.object)) {
          const { address, ...row } = token as Partial<SelectionTarget> & {
            address?: { section: number; paragraph?: number; unit: number };
          };
          const at = {
            section: address?.section ?? row.section ?? -1,
            // Paragraphs of an address count from one.
            paragraph: address ? (address.paragraph ?? 0) - 1 : (row.paragraph ?? -1),
            unit: address?.unit ?? row.startUnit ?? 0,
          };
          selection = caretAt(
            nextState(),
            insertedObjectPlace(state.content, patch.content, at.unit) ??
              placeBehindObject(state.content, patch.content, at),
          );
        }
        if (message.kind === 'undo' || message.kind === 'redo') {
          const provisional = nextState();
          selection = selectionHistory.restore(provisional);
        }
        install(
          { ...patch, selection, operationRevision: reserved, status: 'ready' },
          true,
          ctx,
          origin,
          { kind: message.kind, capture: historyCapture },
          consumeNativeReadSourceOrigin(active!, reply, ctx),
          undefined,
          { context: ctx, operationRevision: reserved, kind: message.kind },
        );
        // Canonical origin was consumed from raw reply once. Compatibility receives full DTO.
        if (
          ['owner-window-patch', 'history-owner-window'].includes(
            (mutationReply.content as any)?.viewKind,
          )
        ) {
          reply = {
            ...mutationReply,
            content: state.content,
            ...(reply.historyStats === undefined ? {} : { historyStats: reply.historyStats }),
            ...(reply.historyRevision === undefined
              ? {}
              : { historyRevision: reply.historyRevision }),
            ...(reply.historyRevisions === undefined
              ? {}
              : { historyRevisions: reply.historyRevisions }),
            ...(reply.historyPoisoned === undefined
              ? {}
              : { historyPoisoned: reply.historyPoisoned }),
          };
        }
      } catch (error) {
        install({ operationRevision: reserved, status: 'refresh-required' });
        notifyError(error, ctx, true);
        return result('committed-refresh-required', ctx, error);
      }
      return result('committed-with-snapshot', ctx, undefined, reply);
    } catch (error) {
      return reject(ctx, error);
    }
  }
  const originalCellBlockSelections = new WeakMap<
    OriginalCellAlignmentBlockSelection,
    { state: EditorState; witness: SourceTableCellBlockWitness; current: () => boolean }
  >();
  const originalCellBlockTargets = new WeakMap<
    OriginalCellAlignmentBlockTarget,
    {
      state: EditorState;
      runtime: EditorRuntime;
      witness: SourceTableCellBlockWitness;
      native: unknown;
      current: () => boolean;
    }
  >();
  const originalCellSelections = new WeakMap<
    OriginalCellSelectionTarget,
    { state: EditorState; selector: Readonly<OriginalCellSelector>; current: () => boolean }
  >();
  const originalTableDefaultInsetsSelections = new WeakMap<
    OriginalTableDefaultInsetsSelection,
    { state: EditorState; selector: OriginalTableDefaultInsetsSelector; current: () => boolean }
  >();
  const originalTableDefaultInsetsTargets = new WeakMap<
    OriginalTableDefaultInsetsTarget,
    {
      state: EditorState;
      runtime: EditorRuntime;
      native: OriginalTableDefaultInsetsObservation;
      current: () => boolean;
    }
  >();
  const createdTableDeletionSelections = new WeakMap<
    CreatedTableDeletionSelection,
    { state: EditorState; selector: CreatedTableDeletionSelector; current: () => boolean }
  >();
  const createdTableDefaultInsetsSelections = new WeakMap<
    CreatedTableDefaultInsetsSelection,
    { state: EditorState; selector: CreatedTableDefaultInsetsSelector; current: () => boolean }
  >();
  const createdTableDefaultInsetsTargets = new WeakMap<
    CreatedTableDefaultInsetsTarget,
    {
      state: EditorState;
      runtime: EditorRuntime;
      selector: CreatedTableDefaultInsetsSelector;
      native: CreatedTableDefaultInsetsObservation;
      current: () => boolean;
    }
  >();
  const originalCellInsetsTargets = new WeakMap<
    OriginalCellInsetsTarget,
    {
      state: EditorState;
      runtime: EditorRuntime;
      native: Readonly<CellInsetsObservation>;
      current: () => boolean;
    }
  >();
  const originalCellTargets = new WeakMap<
    OriginalCellVerticalAlignmentTarget,
    {
      state: EditorState;
      runtime: EditorRuntime;
      native: Readonly<OriginalCellObservation>;
      current: () => boolean;
    }
  >();
  const mergeTargets = new WeakMap<
    object,
    {
      kind: 'merge' | 'split';
      state: EditorState;
      plan: ReturnType<typeof sourceTableCellSplitPlan>;
      current: () => boolean;
    }
  >();
  const widthTargets = new WeakMap<
    SourceTableCellWidthTarget,
    {
      state: EditorState;
      plan: ReturnType<typeof sourceTableCellWidthRequest>;
      current: () => boolean;
    }
  >();
  const heightTargets = new WeakMap<
    SourceTableCellHeightTarget,
    {
      state: EditorState;
      plan: ReturnType<typeof sourceTableCellHeightRequest>;
      current: () => boolean;
    }
  >();
  const verticalMarginsTargets = new WeakMap<
    Hwp5VerticalMarginsTarget,
    { state: EditorState; runtime: EditorRuntime; native: Hwp5VerticalMarginsObservation }
  >();
  const objectOuterMarginsTargets = new WeakMap<
    ObjectOuterMarginsTarget,
    { state: EditorState; runtime: EditorRuntime; native: NativeObjectOuterMarginsObservation }
  >();
  const objectBodyFlowTargets = new WeakMap<
    ObjectBodyFlowTarget,
    { state: EditorState; runtime: EditorRuntime } & (
      | { format: 'hwpx'; native: NativeObjectBodyFlowObservation }
      | { format: 'hwp5'; native: Hwp5TextboxBodyFlowWitness; options: ObjectBodyFlowOptions }
    )
  >();
  const pictureReplacementTargets = new WeakMap<
    PictureReplacementTarget,
    { state: EditorState; runtime: EditorRuntime; native: PictureReplacementOwner }
  >();
  let pictureCropQueryGeneration = 0;
  const pictureCropTargets = new WeakMap<
    PictureCropTarget,
    {
      state: EditorState;
      runtime: EditorRuntime;
      native: PictureCropObservation & { readonly leaseKey: string };
      generation: number;
    }
  >();
  let pictureResizeQueryGeneration = 0;
  const pictureResizeTargets = new WeakMap<
    PictureAnchoredResizeTarget,
    {
      state: EditorState;
      runtime: EditorRuntime;
      native: NativePictureResizeBefore;
      generation: number;
    }
  >();
  const objectGeometryTargets = new WeakMap<
    ObjectGeometryTarget,
    { state: EditorState; native: ReturnType<typeof checkedObjectGeometryObservation> }
  >();
  let activeHwp5EquationTarget: Hwp5EquationScriptTarget | undefined;
  let hwp5EquationCaptureRequest = 0;
  const hwp5EquationTargets = new WeakMap<
    Hwp5EquationScriptTarget,
    { state: EditorState; selector: Hwp5EquationScriptSelector; leaseKey: string }
  >();
  const pageRestartTargets = new WeakMap<
    PageRestartTarget,
    { state: EditorState; leaseKey: string }
  >();
  const pageSettingsTargets = new WeakMap<
    PageSettingsTarget,
    { state: EditorState; native: PageSettingsCapabilities; section: number | null }
  >();
  const createdCellTextTargets = new WeakMap<
    CreatedCellTextTarget,
    { state: EditorState; observation: CreatedCellTextObservation }
  >();
  function capture<T>(
    command: EditorCommand<T>,
    payload: T,
    snapshot: EditorState = state,
  ): PendingCommand {
    if (!command || typeof command.id !== 'symbol') throw Error('InvalidCommand');
    const originalTableDefaultInsets = command.id === SET_ORIGINAL_TABLE_DEFAULT_INSETS_COMMAND.id;
    const createdTableDefaultInsets = command.id === SET_CREATED_TABLE_DEFAULT_INSETS_COMMAND.id;
    const originalCellInsets = command.id === SET_ORIGINAL_CELL_INSETS_COMMAND.id;
    const createdTableDelete = command.id === DELETE_CREATED_TABLE_COMMAND.id;
    const originalTableDelete =
      command.id === DELETE_HWP5_TABLE_COMMAND.id ||
      command.id === DELETE_ORIGINAL_TABLE_COMMAND.id;
    const originalCellAlignment = command.id === SET_ORIGINAL_CELL_VERTICAL_ALIGNMENT_COMMAND.id;
    const originalCellBlock = command.id === SET_ORIGINAL_CELL_ALIGNMENT_BLOCK_COMMAND.id;
    const split = command.id === SPLIT_SOURCE_TABLE_CELLS_COMMAND.id;
    const merge = command.id === MERGE_SOURCE_TABLE_CELLS_COMMAND.id;
    const width = command.id === EQUALIZE_SOURCE_TABLE_CELL_WIDTH_COMMAND.id;
    const height = command.id === EQUALIZE_SOURCE_TABLE_CELL_HEIGHT_COMMAND.id;
    const hwp5EquationScript = command.id === EDIT_HWP5_EQUATION_SCRIPT_COMMAND.id;
    const pageRestart = command.id === EDIT_PAGE_RESTART_COMMAND.id;
    const pageSettings = command.id === EDIT_PAGE_SETTINGS_COMMAND.id;
    const anchoredPicture = command.id === RESIZE_PICTURE_ANCHORED_COMMAND.id;
    const objectGeometry = command.id === SET_OBJECT_GEOMETRY_COMMAND.id;
    const outerMargins = command.id === SET_OBJECT_OUTER_MARGINS_COMMAND.id;
    const verticalMargins = command.id === SET_HWP5_VERTICAL_MARGINS_COMMAND.id;
    const bodyFlow = command.id === SET_OBJECT_BODY_FLOW_COMMAND.id;
    const pictureCrop = command.id === SET_PICTURE_CROP_COMMAND.id;
    const pictureReplacement = command.id === REPLACE_PICTURE_COMMAND.id;
    const tableCell =
      originalTableDefaultInsets ||
      createdTableDefaultInsets ||
      originalCellInsets ||
      originalTableDelete ||
      createdTableDelete ||
      originalCellAlignment ||
      originalCellBlock ||
      merge ||
      split ||
      width ||
      height ||
      pageSettings ||
      pageRestart ||
      hwp5EquationScript ||
      anchoredPicture ||
      objectGeometry ||
      pictureReplacement ||
      pictureCrop ||
      outerMargins ||
      verticalMargins ||
      bodyFlow;
    const inlineKind =
      command.id === INSERT_EQUATION_COMMAND.id
        ? 'equation'
        : command.id === CREATE_CHART_COMMAND.id
          ? 'chart'
          : undefined;
    const logicalSplice =
      command.id === SPLICE_TEXT_COMMAND.id &&
      Object.getOwnPropertyDescriptor(
        Object.getOwnPropertyDescriptor(payload ?? {}, 'target')?.value ?? {},
        'coordinateSpace',
      )?.value === 'created-cell-utf16';
    const noteKind =
      command.id === INSERT_FOOTNOTE_COMMAND.id
        ? 'foot'
        : command.id === INSERT_ENDNOTE_COMMAND.id
          ? 'end'
          : undefined;
    const owned = pictureCrop
      ? capturePictureCropPayload(payload)
      : originalCellInsets ||
          originalTableDefaultInsets ||
          createdTableDefaultInsets ||
          originalTableDelete ||
          createdTableDelete
        ? createdTableDelete
          ? captureDeleteCreatedTablePayload(payload)
          : originalTableDelete
            ? captureDeleteOriginalTablePayload(payload)
            : originalTableDefaultInsets
              ? captureOriginalTableDefaultInsetsPayload(payload)
              : createdTableDefaultInsets
                ? captureCreatedTableDefaultInsetsPayload(payload)
                : captureOriginalCellInsetsPayload(payload)
        : anchoredPicture
          ? captureResizePictureAnchoredPayload(payload)
          : originalCellBlock
            ? captureOriginalCellAlignmentBlockPayload(payload)
            : originalCellAlignment
              ? captureOriginalCellAlignmentPayload(payload)
              : verticalMargins
                ? captureHwp5VerticalMarginsPayload(payload)
                : bodyFlow
                  ? captureObjectBodyFlowPayload(payload)
                  : outerMargins
                    ? captureObjectOuterMarginsPayload(payload)
                    : pictureReplacement
                      ? captureReplacePicturePayload(payload)
                      : command.id === INSERT_IMAGE_COMMAND.id
                        ? captureImageInsertPayload(payload)
                        : command.id === DELETE_NOTE_COMMAND.id
                          ? captureNoteDeletePayload(payload)
                          : noteKind
                            ? captureNoteInsertPayload(payload)
                            : command.id === INSERT_CONTROL_COMMAND.id
                              ? captureControlInsertPayload(payload)
                              : command.id === REMOVE_FIELD_COMMAND.id
                                ? captureFieldRemovePayload(payload)
                                : command.id === MOVE_PARAGRAPHS_COMMAND.id
                                  ? captureMoveParagraphsPayload(payload)
                                  : logicalSplice
                                    ? captureCreatedCellSplicePayload(payload)
                                    : objectGeometry
                                      ? captureObjectGeometryPayload(payload)
                                      : inlineKind
                                        ? captureInlineObjectInsertPayload(
                                            payload,
                                            inlineKind,
                                            createdCellTextTargets,
                                          )
                                        : hwp5EquationScript
                                          ? captureHwp5EquationScriptPayload(payload)
                                          : pageRestart
                                            ? capturePageRestartPayload(payload)
                                            : pageSettings
                                              ? capturePageSettingsPayload(payload)
                                              : split
                                                ? captureSourceTableCellSplitPayload(payload)
                                                : merge || width || height
                                                  ? payload
                                                  : command.id === EDIT_SOURCE_TABLE_GRID_COMMAND.id
                                                    ? captureSourceTableGridRequest(
                                                        payload,
                                                        (snapshot.content as any)?.format,
                                                      )
                                                    : command.id === INSERT_DOCUMENT_COMMAND.id
                                                      ? captureDocumentInsertPayload(payload)
                                                      : command.id === EDIT_OBJECTS_COMMAND.id
                                                        ? captureEditObjectsPayload(payload)
                                                        : copyOwned(payload);
    return {
      command: command as EditorCommand<unknown>,
      payload: owned,
      token: tableCell
        ? snapshot.token
        : ((owned as { target?: StateToken; token?: StateToken })?.target ??
          (owned as { token?: StateToken })?.token ??
          snapshot.token),
      handlers: registry.capture(command),
    };
  }
  async function execute(pending: PendingCommand): Promise<CommandResult> {
    const ctx = context(pending.token);
    try {
      requireReady(pending.token);
      handling = true;
      let handled: boolean;
      try {
        handled = registry.run(pending.handlers, pending.payload, (v) => copyOwned(v));
      } finally {
        handling = false;
      }
      assertLive();
      if (handled) return result('handled-without-runtime', ctx);
      writePolicy.assertWritable();
      if (pending.command.id === INSERT_IMAGE_COMMAND.id) {
        const payload = pending.payload as InsertImagePayload;
        const guard = () => {
          requireReady(payload.target, true);
          imageInsertMessage(payload, state, createdCellTextTargets);
        };
        guard();
        return await mutate(
          imageInsertMessage(payload, state, createdCellTextTargets),
          payload.target,
          false,
          guard,
        );
      }
      if (
        pending.command.id === INSERT_EQUATION_COMMAND.id ||
        pending.command.id === CREATE_CHART_COMMAND.id
      ) {
        const payload = pending.payload as InsertEquationPayload | CreateChartPayload;
        const kind = pending.command.id === INSERT_EQUATION_COMMAND.id ? 'equation' : 'chart';
        const guard = () => {
          requireReady(payload.target, true);
          inlineObjectInsertMessage(payload, state, kind, createdCellTextTargets);
        };
        guard();
        return await mutate(
          inlineObjectInsertMessage(payload, state, kind, createdCellTextTargets),
          payload.target,
          false,
          guard,
        );
      }
      if (pending.command.id === DELETE_NOTE_COMMAND.id) {
        const payload = pending.payload as DeleteNotePayload;
        const guard = () => {
          requireReady(payload.target, true);
          noteDeleteMessage(payload, state);
        };
        guard();
        // Full refresh intentionally clears the deleted reference/body selection.
        return await mutate(noteDeleteMessage(payload, state), payload.target, false, guard);
      }
      if (
        pending.command.id === INSERT_FOOTNOTE_COMMAND.id ||
        pending.command.id === INSERT_ENDNOTE_COMMAND.id
      ) {
        const payload = pending.payload as InsertNotePayload;
        const kind = pending.command.id === INSERT_FOOTNOTE_COMMAND.id ? 'foot' : 'end';
        const guard = () => {
          requireReady(payload.target, true);
          noteInsertMessage(payload, state, kind);
        };
        guard();
        return await mutate(noteInsertMessage(payload, state, kind), payload.target, false, guard);
      }
      if (pending.command.id === MOVE_PARAGRAPHS_COMMAND.id) {
        const payload = pending.payload as MoveParagraphsPayload;
        const guard = () => {
          requireReady(payload.target, true);
          moveParagraphsMessage(payload, state);
        };
        guard();
        return await mutate(moveParagraphsMessage(payload, state), payload.target, false, guard);
      }
      if (pending.command.id === REMOVE_FIELD_COMMAND.id) {
        const payload = pending.payload as RemoveFieldPayload;
        const guard = () => {
          requireReady(payload.target, true);
          fieldRemoveMessage(payload, state);
        };
        guard();
        return await mutate(fieldRemoveMessage(payload, state), payload.target, false, guard);
      }
      if (pending.command.id === INSERT_CONTROL_COMMAND.id) {
        const payload = pending.payload as InsertControlPayload;
        const guard = () => {
          requireReady(payload.target, true);
          controlInsertMessage(payload, state);
        };
        guard();
        // A selected drawing is not a text location.
        const place = state.selection == null && controlInsertPlace(payload);
        if (place) selectionHistory.remember(state, caretAt(state, place));
        return await mutate(
          controlInsertMessage(payload, state),
          payload.target,
          false,
          guard,
          undefined,
          controlInsertCaret(payload),
        );
      }
      if (pending.command.id === SET_ORIGINAL_CELL_ALIGNMENT_BLOCK_COMMAND.id) {
        const payload = pending.payload as SetOriginalCellAlignmentBlockPayload;
        const owned = originalCellBlockTargets.get(payload.target);
        if (!owned) throw Error('ForeignOriginalCellAlignmentBlock');
        const guard = () => {
          requireReady(pending.token, true);
          if (state !== owned.state || active !== owned.runtime || !owned.current())
            throw Error('StaleOriginalCellAlignmentBlock');
          originalCellAlignmentBlockWitness(state, owned.witness);
          if (!hasRuntimeAdmission(active, 'original-cell-vertical-alignment-batch-set'))
            throw Error('UnsupportedOriginalCellRuntime');
        };
        guard();
        originalCellBlockTargets.delete(payload.target);
        return await mutate(
          {
            kind: 'original-cell-vertical-alignment-batch-set',
            request: {
              before: owned.native,
              value: payload.value,
            },
          },
          pending.token,
          false,
          guard,
        );
      }
      if (pending.command.id === SET_ORIGINAL_TABLE_DEFAULT_INSETS_COMMAND.id) {
        const payload = pending.payload as SetOriginalTableDefaultInsetsPayload;
        const owned = originalTableDefaultInsetsTargets.get(payload.target);
        if (!owned) throw Error('ForeignOriginalTableDefaultInsetsTarget');
        const { section, paragraph, tableNode, rows, columns } = owned.native;
        const guard = () => {
          requireReady(pending.token, true);
          if (
            state !== owned.state ||
            active !== owned.runtime ||
            !owned.current() ||
            state.nativeHistoryRevision !== owned.native.historyRevision
          )
            throw Error('StaleOriginalTableDefaultInsetsTarget');
          originalTableDefaultInsetsOwner(state, { section, paragraph, tableNode, rows, columns });
          if (!hasRuntimeAdmission(active, 'original-table-default-insets-set'))
            throw Error('OriginalTableDefaultInsetsUnavailable');
        };
        guard();
        const request = checkedOriginalTableDefaultInsetsRequest({
          before: owned.native,
          patch: payload.patch,
        });
        originalTableDefaultInsetsTargets.delete(payload.target);
        return await mutate(
          { kind: 'original-table-default-insets-set', request },
          pending.token,
          false,
          guard,
        );
      }
      if (pending.command.id === SET_CREATED_TABLE_DEFAULT_INSETS_COMMAND.id) {
        const payload = pending.payload as SetCreatedTableDefaultInsetsPayload;
        const owned = createdTableDefaultInsetsTargets.get(payload.target);
        if (!owned) throw Error('ForeignCreatedTableDefaultInsetsTarget');
        const guard = () => {
          requireReady(pending.token, true);
          if (
            state !== owned.state ||
            active !== owned.runtime ||
            !owned.current() ||
            state.nativeHistoryRevision !== owned.native.historyRevision
          )
            throw Error('StaleCreatedTableDefaultInsetsTarget');
          createdTableDefaultInsetsOwner(state, owned.selector);
          if (!hasRuntimeAdmission(active, 'created-table-default-insets-set'))
            throw Error('CreatedTableDefaultInsetsUnavailable');
        };
        guard();
        const request = checkedCreatedTableDefaultInsetsRequest({
          before: owned.native,
          patch: payload.patch,
        });
        createdTableDefaultInsetsTargets.delete(payload.target);
        return await mutate(
          { kind: 'created-table-default-insets-set', request },
          pending.token,
          false,
          guard,
        );
      }
      if (pending.command.id === SET_ORIGINAL_CELL_INSETS_COMMAND.id) {
        const payload = pending.payload as SetOriginalCellInsetsPayload;
        const owned = originalCellInsetsTargets.get(payload.target);
        if (!owned) throw Error('ForeignOriginalCellTarget');
        const guard = () => {
          requireReady(pending.token, true);
          if (state !== owned.state || active !== owned.runtime || !owned.current())
            throw Error('StaleOriginalCellTarget');
          originalCellPropertiesSelector(state, {
            section: owned.native.section,
            paragraph: owned.native.paragraph,
            tableNode: owned.native.tableNode,
            listNode: owned.native.listNode,
          });
          if (state.nativeHistoryRevision !== owned.native.historyRevision)
            throw Error('StaleOriginalCellBinding');
          if (!hasRuntimeAdmission(active, 'original-cell-insets-set'))
            throw Error('UnsupportedOriginalCellRuntime');
        };
        guard();
        const request = checkedCellInsetsRequest({ before: owned.native, patch: payload.patch });
        originalCellInsetsTargets.delete(payload.target);
        return await mutate(
          { kind: 'original-cell-insets-set', request },
          pending.token,
          false,
          guard,
        );
      }
      if (pending.command.id === SET_ORIGINAL_CELL_VERTICAL_ALIGNMENT_COMMAND.id) {
        const payload = pending.payload as SetOriginalCellVerticalAlignmentPayload;
        const owned = originalCellTargets.get(payload.target);
        if (!owned) throw Error('ForeignOriginalCellTarget');
        const guard = () => {
          requireReady(pending.token, true);
          if (state !== owned.state || active !== owned.runtime || !owned.current())
            throw Error('StaleOriginalCellTarget');
          originalCellVerticalAlignmentSelector(state, {
            section: owned.native.section,
            paragraph: owned.native.paragraph,
            tableNode: owned.native.tableNode,
            listNode: owned.native.listNode,
          });
          if (state.nativeHistoryRevision !== owned.native.historyRevision)
            throw Error('StaleOriginalCellBinding');
          if (!hasRuntimeAdmission(active, 'original-cell-vertical-alignment-set'))
            throw Error('UnsupportedOriginalCellRuntime');
        };
        guard();
        const request = checkedOriginalCellRequest({ before: owned.native, value: payload.value });
        originalCellTargets.delete(payload.target);
        return await mutate(
          { kind: 'original-cell-vertical-alignment-set', request },
          pending.token,
          false,
          guard,
        );
      }
      if (pending.command.id === SET_OBJECT_OUTER_MARGINS_COMMAND.id) {
        const payload = pending.payload as SetObjectOuterMarginsPayload;
        const owned = objectOuterMarginsTargets.get(payload.target);
        if (!owned) throw Error('ForeignObjectOuterMarginsTarget');
        const guard = () => {
          requireReady(pending.token, true);
          if (state !== owned.state || active !== owned.runtime)
            throw Error('StaleObjectOuterMarginsTarget');
          if (state.nativeHistoryRevision !== outerMarginsIdentity(owned.native).historyRevision)
            throw Error('StaleObjectOuterMarginsBinding');
          if (!hasRuntimeAdmission(active, 'object-outer-margins-set'))
            throw Error('UnsupportedObjectOuterMarginsRuntime');
        };
        guard();
        return await mutate(
          objectOuterMarginsMessage(owned.native, payload.margins),
          pending.token,
          false,
          guard,
        );
      }
      if (pending.command.id === SET_HWP5_VERTICAL_MARGINS_COMMAND.id) {
        const payload = pending.payload as SetHwp5VerticalMarginsPayload;
        const owned = verticalMarginsTargets.get(payload.target);
        if (!owned) throw Error('ForeignHwp5VerticalMarginsTarget');
        const guard = () => {
          requireReady(pending.token, true);
          if (state !== owned.state || active !== owned.runtime)
            throw Error('StaleHwp5VerticalMarginsTarget');
          if (state.nativeHistoryRevision !== owned.native.witness.historyRevision)
            throw Error('StaleHwp5VerticalMarginsBinding');
          if (!hasRuntimeAdmission(active, 'hwp5-vertical-object-margins-set'))
            throw Error('UnsupportedHwp5VerticalMarginsRuntime');
        };
        guard();
        return await mutate(
          hwp5VerticalMarginsMessage(owned.native, payload.top, payload.bottom),
          pending.token,
          false,
          guard,
        );
      }
      if (pending.command.id === SET_OBJECT_BODY_FLOW_COMMAND.id) {
        const payload = pending.payload as SetObjectBodyFlowPayload;
        const owned = objectBodyFlowTargets.get(payload.target);
        if (!owned) throw Error('ForeignObjectBodyFlowTarget');
        const guard = () => {
          requireReady(pending.token, true);
          if (state !== owned.state || active !== owned.runtime)
            throw Error('StaleObjectBodyFlowTarget');
          const revision =
            owned.format === 'hwpx'
              ? owned.native.geometry.historyRevision
              : owned.native.historyRevision;
          if (
            state.nativeHistoryRevision !== revision ||
            (state.content as { format?: string } | undefined)?.format !== owned.format
          )
            throw Error('StaleObjectBodyFlowBinding');
          if (!hasRuntimeAdmission(active, 'object-body-flow-set'))
            throw Error('UnsupportedObjectBodyFlowRuntime');
        };
        guard();
        if (owned.format === 'hwp5') {
          if (
            !owned.options.wraps.includes(payload.flow.textWrap) ||
            !owned.options.sides.includes(payload.flow.textFlow)
          )
            throw Error('UnsupportedObjectBodyFlowOption');
          return await mutate(
            {
              kind: 'object-body-flow-set',
              request: checkedHwp5TextboxBodyFlowRequest({
                schemaVersion: 1,
                witness: owned.native,
                flow: payload.flow,
              }),
            },
            pending.token,
            false,
            guard,
          );
        }
        return await mutate(
          objectBodyFlowMessage(owned.native, payload.flow),
          pending.token,
          false,
          guard,
        );
      }
      if (pending.command.id === REPLACE_PICTURE_COMMAND.id) {
        const payload = pending.payload as ReplacePicturePayload;
        const owned = pictureReplacementTargets.get(payload.target);
        if (!owned) throw Error('ForeignPictureReplacementTarget');
        const guard = () => {
          requireReady(pending.token, true);
          if (state !== owned.state || active !== owned.runtime)
            throw Error('StalePictureReplacementTarget');
          if (state.nativeHistoryRevision !== owned.native.historyRevision)
            throw Error('StalePictureReplacementBinding');
          if (!hasRuntimeAdmission(active, 'picture-replace'))
            throw Error('UnsupportedPictureReplacementRuntime');
        };
        guard();
        return await mutate(
          pictureReplacementMessage(owned.native, payload.imageBytes),
          pending.token,
          false,
          guard,
        );
      }
      if (pending.command.id === SET_PICTURE_CROP_COMMAND.id) {
        const payload = pending.payload as SetPictureCropPayload;
        const owned = pictureCropTargets.get(payload.target);
        if (!owned) throw Error('ForeignPictureCropTarget');
        const guard = () => {
          requireReady(pending.token, true);
          if (
            state !== owned.state ||
            active !== owned.runtime ||
            owned.generation !== pictureCropQueryGeneration
          )
            throw Error('StalePictureCropTarget');
          if (state.nativeHistoryRevision !== owned.native.historyRevision)
            throw Error('StalePictureCropBinding');
          if (!hasRuntimeAdmission(active, 'picture-crop-set'))
            throw Error('UnsupportedPictureCropRuntime');
        };
        guard();
        const crop = checkedPictureCropRect(payload.crop, owned.native.bounds);
        pictureCropTargets.delete(payload.target);
        return await mutate(
          { kind: 'picture-crop-set', leaseKey: owned.native.leaseKey, crop },
          pending.token,
          false,
          guard,
        );
      }
      if (pending.command.id === RESIZE_PICTURE_ANCHORED_COMMAND.id) {
        const payload = pending.payload as ResizePictureAnchoredPayload;
        const owned = pictureResizeTargets.get(payload.target);
        if (!owned) throw Error('ForeignAnchoredPictureResizeTarget');
        const guard = () => {
          requireReady(pending.token, true);
          if (
            state !== owned.state ||
            active !== owned.runtime ||
            owned.generation !== pictureResizeQueryGeneration
          )
            throw Error('StaleAnchoredPictureResizeTarget');
          if (!hasRuntimeAdmission(active, 'picture-anchored-resize-set'))
            throw Error('UnsupportedAnchoredPictureResizeRuntime');
          const observation = pictureResizeObservation(
            owned.native,
            (state.content as any)?.format,
          );
          if (observation.historyRevision !== state.nativeHistoryRevision)
            throw Error('StaleAnchoredPictureResizeBinding');
        };
        guard();
        // Consume once even when Native reports no-op or an uncertain/cleanup outcome.
        pictureResizeTargets.delete(payload.target);
        return await mutate(
          {
            kind: 'picture-anchored-resize-set',
            request: {
              before: owned.native,
              width: payload.width,
              height: payload.height,
              anchor: payload.anchor,
            },
          },
          pending.token,
          false,
          guard,
        );
      }
      if (pending.command.id === SET_OBJECT_GEOMETRY_COMMAND.id) {
        const payload = pending.payload as SetObjectGeometryPayload;
        const owned = objectGeometryTargets.get(payload.target);
        if (!owned) throw Error('ForeignObjectGeometryTarget');
        const guard = () => {
          requireReady(pending.token, true);
          if (state !== owned.state) throw Error('StaleObjectGeometryTarget');
          if (state.nativeHistoryRevision !== owned.native.historyRevision)
            throw Error('StaleObjectGeometryBinding');
        };
        guard();
        const message = objectGeometryMessage(owned.native, payload.patch);
        if (
          Object.entries(payload.patch).every(
            ([key, value]) => value === owned.native.frame[key as keyof typeof owned.native.frame],
          )
        )
          return result('known-no-op', ctx);
        return await mutate(message, pending.token, false, guard);
      }
      if (pending.command.id === EDIT_OBJECTS_COMMAND.id) {
        const guard = () => requireReady(pending.token, true);
        guard();
        const message = editObjectsMessage(pending.payload as EditObjectsPayload);
        return await mutate(message, pending.token, false, guard);
      }
      if (pending.command.id === INSERT_DOCUMENT_COMMAND.id) {
        const payload = pending.payload as InsertDocumentPayload;
        const guard = () => {
          requireReady(payload.target, true);
          currentDocumentInsertCaret(state, payload.target, payload.selectionVersion);
        };
        guard();
        const admission = await readDocumentInsertCapability(payload.target, guard);
        if ('reason' in admission) throw Error(admission.reason);
        return await mutate(
          documentInsertMessage(payload, admission, state),
          payload.target,
          false,
          guard,
        );
      }
      if (pending.command.id === FORMAT_TEXT_RANGES_COMMAND.id) {
        const payload = pending.payload as FormatTextRangesRequest;
        const { layoutToken, whenAll } = payload;
        const guard = () => {
          requireReady(layoutToken, true);
          if (state.stateVersion !== payload.stateVersion) throw Error('StaleFormattingSelection');
        };
        guard();
        validateFormattingPatch(payload.patch);
        if (whenAll) validateFormattingPatch(whenAll.patch);
        const selectors = formatTextRangeSelectors(state, payload);
        const capability = await readFormattingCapabilities(layoutToken, guard);
        if (!capability.atomic) throw Error(capability.reason);
        if (selectors.length > capability.limits.targets) throw Error('FormattingTargetLimit');
        const { formatting } = await readRequest(
          { kind: 'query-formatting', selectors, fields: whenAll ? [whenAll.field] : [] },
          layoutToken,
          guard,
          true,
        );
        guard();
        const value = formatting as FormattingQueryResult;
        if (
          value?.binding?.session !== capability.binding.session ||
          value.binding.revision === null ||
          value.targets?.length !== selectors.length
        )
          throw Error('MalformedFormattingQuery');
        const now = whenAll && value.observations.aggregate[whenAll.field];
        const patch =
          now?.state === 'known' && now.value === whenAll!.value ? whenAll!.patch : payload.patch;
        return await mutate(
          {
            kind: 'formatting-patch',
            request: { schemaVersion: 1, binding: value.binding, targets: value.targets, patch },
            ...(payload.undoWithPrevious === true && { undoWithPrevious: true }),
          },
          layoutToken,
          false,
          guard,
        );
      }
      if (pending.command.id === REPLACE_TEXT_RANGES_COMMAND.id) {
        const payload = pending.payload as ReplaceTextRangesRequest;
        const guard = () => {
          requireReady(payload.layoutToken, true);
          if (state.stateVersion !== payload.stateVersion) throw Error('StaleReplaceAllPlan');
        };
        guard();
        if (payload.across) {
          if (payload.edits.length || payload.joined)
            throw Error('InvalidReplaceTextRangesRequest');
          const [last, ...earlier] = planTextStretches(state, payload.across);
          return await mutate(
            { kind: 'replace-paragraph-ranges', ...last, ...(earlier.length && { earlier }) },
            payload.layoutToken,
            false,
            guard,
          );
        }
        const plan = planReplaceTextRanges(state, payload);
        if (payload.joined?.length)
          return await mutate(
            {
              kind: 'empty-paragraph-groups',
              groups: joinedParagraphGroups(state, plan, payload.joined),
            },
            payload.layoutToken,
            false,
            guard,
          );
        const prepared = await readRequest(
          { kind: 'prepare-replace-all', plan },
          payload.layoutToken,
          guard,
          true,
        );
        guard();
        if (plan.status === 'known-no-op') return result('known-no-op', ctx, undefined, prepared);
        if (!prepared.textTransaction) throw Error('MalformedTextTransactionQuery');
        return await mutate(
          { kind: 'independent-text', request: prepared.textTransaction },
          payload.layoutToken,
          false,
          guard,
        );
      }
      if (pending.command.id === REPLACE_ALL_COMMAND.id) {
        const payload = pending.payload as ReplaceAllPlanRequest;
        const guard = () => {
          requireReady(payload.layoutToken, true);
          if (state.stateVersion !== payload.stateVersion) throw Error('StaleReplaceAllPlan');
        };
        guard();
        if (
          payload.schemaVersion !== 1 ||
          Object.keys(payload).some(
            (key) =>
              ![
                'schemaVersion',
                'query',
                'replacement',
                'layoutToken',
                'stateVersion',
                'match',
                'within',
                'limits',
              ].includes(key),
          )
        )
          throw Error('InvalidReplaceAllPlanRequest');
        const match = textMatchOptions(payload.match);
        validateLiteralQuery(payload.query);
        if (typeof payload.replacement !== 'string' || !isWellFormedText(payload.replacement))
          throw Error('InvalidReplacementText');
        const capabilities = await readRequest(
          { kind: 'text-transaction-capabilities' },
          payload.layoutToken,
          guard,
          true,
        );
        guard();
        const capability = capabilities.textTransactionCapabilities as ReplaceAllCapabilities;
        if (
          !capability ||
          typeof capability.available !== 'boolean' ||
          typeof capability.supportsNewlines !== 'boolean' ||
          (capability.documentScope !== undefined && typeof capability.documentScope !== 'boolean')
        )
          throw Error('MalformedTextTransactionCapabilities');
        if (capability.documentScope === true) {
          if (!capability.available)
            throw Error(capability.reason ?? 'DocumentReplaceAllUnavailable');
          const observed = await readRequest(
            { kind: 'document-text-snapshot' },
            payload.layoutToken,
            guard,
            true,
          );
          guard();
          const index = createDocumentTextIndex(state, observed.documentText);
          const plan = planDocumentReplaceAll(state, index, {
            query: payload.query,
            replacement: payload.replacement,
            ...(match && { match }),
            ...(payload.within && { within: payload.within }),
            ...(payload.limits !== undefined ? { limits: payload.limits } : {}),
          });
          // Native derives the complete match set again. A client edit subset,
          // logical read coordinate or read ref never becomes a write grant.
          const replaced = await mutate(
            {
              kind: 'replace-document-text',
              request: {
                schemaVersion: 1,
                scope: plan.scope,
                binding: plan.binding,
                query: plan.query,
                replacement: plan.replacement,
                ...(plan.places
                  ? { edits: plan.places }
                  : {
                      ...(match && { match }),
                      ...(plan.within && { within: plan.within }),
                    }),
              },
            },
            payload.layoutToken,
            false,
            guard,
          );
          return { ...replaced, replacements: plan.matchCount };
        }
        if (match || payload.within) throw Error('DocumentReplaceAllUnavailable');
        const plan = planReplaceAll(state, payload);
        const prepared = await readRequest(
          { kind: 'prepare-replace-all', plan },
          payload.layoutToken,
          guard,
          true,
        );
        guard();
        // Coverage is still verified for zero matches. A no-op must retain redo.
        if (plan.status === 'known-no-op') return result('known-no-op', ctx, undefined, prepared);
        if (!prepared.textTransaction) throw Error('MalformedTextTransactionQuery');
        return await mutate(
          { kind: 'independent-text', request: prepared.textTransaction },
          payload.layoutToken,
          false,
          guard,
        );
      }
      if (pending.command.id === APPLY_FORMATTING_PATCH_COMMAND.id) {
        const payload = pending.payload as ApplyFormattingPatchPayload;
        if (
          !payload ||
          Object.keys(payload).some((key) => !['target', 'patch', 'selectionVersion'].includes(key))
        )
          throw Error('InvalidFormattingPatch');
        validateFormattingPatch(payload.patch);
        const selector = atomicSelector(
          payload.target,
          state,
          true,
          formattingPatchNeedsCharacter(payload.patch),
        );
        const capability = await readFormattingCapabilities(payload.target);
        if (!capability.atomic) throw Error(capability.reason);
        const guard = () => {
          requireReady(payload.target, true);
          assertFormattingAdmission(
            payload,
            state.stateVersion,
            capability.selectionAdmissionFence,
          );
        };
        guard();
        const prepared = await readRequest(
          { kind: 'query-formatting', selector, fields: [] },
          payload.target,
          guard,
          true,
        );
        guard();
        const value = checkedFormattingQuery(prepared.formatting);
        if (value.binding.revision === null) throw Error('InvalidFormattingBinding');
        return await mutate(
          {
            kind: 'formatting-patch',
            request: {
              schemaVersion: 1,
              binding: value.binding,
              targets: value.targets,
              patch: payload.patch,
            },
          },
          payload.target,
          true,
          guard,
        );
      }
      if (pending.command.id === SET_NAMED_FIELD_PARAMETERS_COMMAND.id) {
        const payload = pending.payload as SetNamedFieldParametersPayload;
        if (
          !payload?.token ||
          !Number.isSafeInteger(payload.selectionVersion) ||
          payload.selectionVersion < 0 ||
          typeof payload.direction !== 'string' ||
          typeof payload.memo !== 'string' ||
          !isWellFormedText(payload.direction) ||
          !isWellFormedText(payload.memo)
        )
          throw Error('InvalidNamedFieldParametersCommand');
        const expected = checkedNamedFieldParameterValues(payload.expected);
        const kind = 'set-named-field-parameters';
        if ((state.content as any)?.format !== 'hwpx' || !hasRuntimeAdmission(active, kind))
          throw Error('NamedFieldParametersUnavailable');
        const selector = checkedNamedFieldSelector(payload.selector);
        const guard = () => {
          requireReady(payload.token, true);
          if (state.stateVersion !== payload.selectionVersion)
            throw Error('StaleNamedFieldSelection');
        };
        guard();
        const inventory = await readNamedFieldInventory(payload.token);
        guard();
        const resolved = resolveNamedField(inventory, selector);
        if (resolved.status === 'incomplete') throw Error('IncompleteNamedFieldInventory');
        if (resolved.status === 'ambiguous') throw Error('AmbiguousNamedField');
        if (resolved.status === 'missing') throw Error('NamedFieldMissing');
        const { field } = resolved;
        if (field.protection === 'protected') throw Error('NamedFieldProtected');
        if (!field.canSetValue || !field.target) throw Error('NamedFieldParametersUnavailable');
        validateSelection(field.target, state, true);
        const { section, paragraph, startUnit, endUnit } = field.target;
        return await mutate(
          {
            kind,
            id: field.id,
            name: selector.name,
            occurrence: selector.occurrence,
            section,
            paragraph,
            startUnit,
            endUnit,
            expected,
            direction: payload.direction,
            memo: payload.memo,
          },
          payload.token,
          false,
          guard,
        );
      }
      if (pending.command.id === EDIT_HWP5_EQUATION_SCRIPT_COMMAND.id) {
        const payload = pending.payload as EditHwp5EquationScriptPayload;
        const record = hwp5EquationTargets.get(payload.target);
        if (!record || activeHwp5EquationTarget !== payload.target)
          throw Error('ForeignHwp5EquationScriptTarget');
        const guard = () => {
          requireReady(record.state.token, true);
          if (state !== record.state) throw Error('StaleHwp5EquationScriptTarget');
          assertHwp5EquationScriptSelection(state, record.selector);
        };
        guard();
        if (!hasRuntimeAdmission(active, 'hwp5-equation-script-edit'))
          throw Error('UnsupportedAtomicRuntime');
        hwp5EquationTargets.delete(payload.target);
        activeHwp5EquationTarget = undefined;
        return await mutate(
          { kind: 'hwp5-equation-script-edit', leaseKey: record.leaseKey, script: payload.script },
          record.state.token,
          true,
          guard,
        );
      }
      if (pending.command.id === EDIT_PAGE_RESTART_COMMAND.id) {
        const payload = pending.payload as EditPageRestartPayload;
        const capture = pageRestartTargets.get(payload.target);
        if (!capture) throw Error('ForeignPageRestartTarget');
        const guard = () => {
          requireReady(capture.state.token, true);
          if (state !== capture.state) throw Error('StalePageRestartTarget');
          if (
            state.historyRecoveryRequired ||
            state.nativeHistoryStats?.protocolVersion !== 2 ||
            (state.content as Record<string, unknown> | undefined)?.readOnly ||
            (state.capabilities as Record<string, unknown> | undefined)?.readOnly ||
            (state.content as Record<string, unknown> | undefined)?.limited ||
            (state.content as Record<string, unknown> | undefined)?.window
          )
            throw Error('PageRestartEditUnavailable');
        };
        guard();
        if (!hasRuntimeAdmission(active, 'edit-page-restart'))
          throw Error('UnsupportedAtomicRuntime');
        pageRestartTargets.delete(payload.target);
        return await mutate(
          { kind: 'edit-page-restart', leaseKey: capture.leaseKey, number: payload.number },
          capture.state.token,
          true,
          guard,
        );
      }
      if (pending.command.id === EDIT_PAGE_SETTINGS_COMMAND.id) {
        const payload = pending.payload as EditPageSettingsPayload;
        const capture = pageSettingsTargets.get(payload.target);
        if (!capture) throw Error('ForeignPageSettingsTarget');
        const guard = () => {
          requireReady(capture.state.token, true);
          if (state !== capture.state) throw Error('StalePageSettingsTarget');
        };
        guard();
        if (!hasRuntimeAdmission(active, 'write-page-settings'))
          throw Error('UnsupportedAtomicRuntime');
        const rows = capture.native.sections;
        const selected =
          payload.scope === 'document' ? rows : rows.filter((r) => r.section === capture.section);
        if (selected.length === 0 || selected.some((r) => !r.target))
          throw Error('UnsupportedPageSettingsOwner');
        return await mutate(
          {
            kind: 'write-page-settings',
            request: {
              binding: capture.native.binding,
              scope: payload.scope,
              targets: selected.map((r) => r.target),
              values: payload.values,
            },
            ...(payload.undoWithPrevious && { undoWithPrevious: true }),
          },
          capture.state.token,
          true,
          guard,
        );
      }
      if (pending.command.id === EDIT_PARAGRAPH_BULLET_DEFINITION_COMMAND.id) {
        const payload = pending.payload as EditParagraphBulletDefinitionPayload;
        if (
          !payload?.target ||
          Object.keys(payload).some((k) => !['target', 'selectionVersion', 'edit'].includes(k)) ||
          !Number.isSafeInteger(payload.selectionVersion) ||
          payload.selectionVersion < 0
        )
          throw Error('InvalidBulletDefinitionRequest');
        checkedBulletDefinitionEdit(payload.edit);
        const kind = 'edit-paragraph-bullet-definition';
        if (!hasRuntimeAdmission(active, kind) || !['hwpx', 'hwp5'].includes(payload.target.format))
          throw Error('BulletDefinitionWriteUnavailable');
        const guard = () => {
          requireReady(payload.target, true);
          if (state.stateVersion !== payload.selectionVersion)
            throw Error('StaleBulletDefinitionSelection');
          const row = validateSelection(payload.target, state);
          if (payload.target.owner !== `section:${payload.target.section}:body` || row.createdCell)
            throw Error('UnsupportedBulletOwner');
        };
        guard();
        return await mutate(
          {
            kind,
            section: payload.target.section,
            paragraph: payload.target.paragraph,
            edit: payload.edit,
          },
          payload.target,
          true,
          guard,
        );
      }
      if (pending.command.id === CREATE_NAMED_FIELD_COMMAND.id) {
        const payload = pending.payload as CreateNamedFieldPayload;
        if (
          !payload?.target ||
          !Number.isSafeInteger(payload.selectionVersion) ||
          payload.selectionVersion < 0 ||
          typeof payload.expectedText !== 'string' ||
          !isWellFormedText(payload.expectedText) ||
          [payload.direction, payload.memo].some(
            (value) =>
              value !== undefined && (typeof value !== 'string' || !isWellFormedText(value)),
          )
        )
          throw Error('InvalidNamedFieldCreateCommand');
        if (
          typeof payload.name !== 'string' ||
          !/[^ \t\r\n]/.test(payload.name) ||
          !isWellFormedText(payload.name)
        )
          throw Error('InvalidNamedFieldName');
        const kind = 'create-named-field';
        if (!hasRuntimeAdmission(active, kind) || payload.target.format !== 'hwpx')
          throw Error('NamedFieldCreateUnavailable');
        const { section, paragraph, startUnit, endUnit } = payload.target;
        const guard = () => {
          requireReady(payload.target, true);
          if (state.stateVersion !== payload.selectionVersion)
            throw Error('StaleNamedFieldSelection');
          const row = validateSelection(payload.target, state);
          if (!selectsBodyOrCell(payload.target) || row.createdCell)
            throw Error('UnsupportedNamedFieldCreateOwner');
          if (row.text.slice(startUnit, endUnit) !== payload.expectedText)
            throw Error('NamedFieldValueMismatch');
        };
        guard();
        return await mutate(
          {
            kind,
            section,
            paragraph,
            startUnit,
            endUnit,
            expectedText: payload.expectedText,
            name: payload.name,
            direction: payload.direction,
            memo: payload.memo,
          },
          payload.target,
          false,
          guard,
        );
      }
      if (
        pending.command.id === SET_NAMED_FIELD_VALUE_COMMAND.id ||
        pending.command.id === RENAME_NAMED_FIELD_COMMAND.id
      ) {
        const rename = pending.command.id === RENAME_NAMED_FIELD_COMMAND.id;
        const kind = rename ? 'rename-named-field' : 'set-named-field-value';
        const unavailable = rename ? 'NamedFieldRenameUnavailable' : 'NamedFieldValueUnavailable';
        const payload = pending.payload as SetNamedFieldValuePayload | RenameNamedFieldPayload;
        if (
          !payload ||
          !payload.token ||
          !Number.isSafeInteger(payload.selectionVersion) ||
          payload.selectionVersion < 0
        )
          throw Error(rename ? 'InvalidNamedFieldRenameCommand' : 'InvalidNamedFieldValueCommand');
        const operation = rename
          ? { newName: (payload as RenameNamedFieldPayload).newName }
          : {
              expectedValue: (payload as SetNamedFieldValuePayload).expectedValue,
              text: (payload as SetNamedFieldValuePayload).text,
            };
        if ('newName' in operation) {
          if (
            typeof operation.newName !== 'string' ||
            !operation.newName ||
            !isWellFormedText(operation.newName)
          )
            throw Error('InvalidNamedFieldName');
        } else if (
          typeof operation.expectedValue !== 'string' ||
          !isWellFormedText(operation.expectedValue) ||
          typeof operation.text !== 'string' ||
          !isWellFormedText(operation.text)
        )
          throw Error('InvalidNamedFieldValueCommand');

        if (
          (state.content as { format?: string } | undefined)?.format !== 'hwpx' ||
          !hasRuntimeAdmission(active, kind)
        )
          throw Error(unavailable);
        const selector = checkedNamedFieldSelector(payload.selector);
        const guard = () => {
          requireReady(payload.token, true);
          if (state.stateVersion !== payload.selectionVersion)
            throw Error('StaleNamedFieldSelection');
        };
        guard();
        const inventory = await readNamedFieldInventory(payload.token);
        guard();
        const resolved = resolveNamedField(inventory, selector);
        if (resolved.status === 'incomplete') throw Error('IncompleteNamedFieldInventory');
        if (resolved.status === 'ambiguous') throw Error('AmbiguousNamedField');
        if (resolved.status === 'missing') throw Error('NamedFieldMissing');
        const { field } = resolved;
        if (field.protection === 'protected') throw Error('NamedFieldProtected');
        if (!field.canSetValue || !field.target || field.value.status !== 'available')
          throw Error(unavailable);
        if ('newName' in operation) {
          if (
            operation.newName !== selector.name &&
            inventory.rows.some((row) => row.name === operation.newName)
          )
            throw Error('DuplicateNamedFieldName');
        } else if (field.value.text !== operation.expectedValue) {
          throw Error('NamedFieldValueMismatch');
        }
        validateSelection(field.target, state, true);
        const { section, paragraph, startUnit, endUnit } = field.target;
        return await mutate(
          {
            kind,
            id: field.id,
            name: selector.name,
            occurrence: selector.occurrence,
            section,
            paragraph,
            startUnit,
            endUnit,
            ...operation,
          },
          payload.token,
          false,
          guard,
        );
      }
      if (
        pending.command.id === INSERT_PAGE_BREAK_COMMAND.id ||
        pending.command.id === INSERT_COLUMN_BREAK_COMMAND.id
      ) {
        const { target } = pending.payload as { target: SelectionTarget };
        const guard = () => {
          requireReady(target, true);
          const row = validateSelection(target, state, true);
          if (
            target.owner !== `section:${target.section}:body` ||
            row.tableCell ||
            row.drawingText ||
            row.drawingCaption ||
            row.createdCell
          )
            throw Error('UnsupportedParagraphBreakOwner');
        };
        guard();
        const { section, paragraph, startUnit: atUnit, endUnit } = selectionMessage(target, state);
        return await mutate(
          {
            kind: 'split',
            section,
            paragraph,
            atUnit,
            endUnit,
            breakBefore: pending.command.id === INSERT_PAGE_BREAK_COMMAND.id ? 'page' : 'column',
          },
          target,
          false,
          guard,
        );
      }
      if (pending.command.id === SPLICE_TEXT_COMMAND.id) {
        const payload = pending.payload as SpliceTextPayload;
        if (
          payload.selectionVersion !== undefined &&
          payload.selectionVersion !== state.stateVersion
        )
          throw Error('StaleClipboardSelection');
        if (typeof payload.text !== 'string' || !isWellFormed(payload.text))
          throw Error('InvalidText');
        if (payload.target.coordinateSpace === 'created-cell-utf16') {
          const logical = payload as CreatedCellSplicePayload;
          const found = createdCellTextTargets.get(logical.target);
          if (!found) throw Error('ForeignCreatedCellTextTarget');
          const guard = () => {
            requireReady(logical.target, true);
            if (
              state !== found.state ||
              state.nativeHistoryRevision !== found.observation.binding.revision
            )
              throw Error('StaleCreatedCellTextTarget');
            if (!hasRuntimeAdmission(active, 'created-cell-splice'))
              throw Error('UnsupportedAtomicRuntime');
          };
          guard();
          const { observation } = found;
          return await mutate(
            {
              kind: 'created-cell-splice',
              ...observation.selector,
              startUnit: logical.target.startUnit,
              endUnit: logical.target.endUnit,
              text: logical.text,
              insertion: logical.insertion,
              createdCellTypingScope: observation.scope,
              expectedHistoryRevision: observation.binding.revision,
              headlessBinding: observation.binding,
              expectedText: observation.text,
              ...(observation.reference === undefined ? {} : { reference: observation.reference }),
            },
            logical.target,
            false,
            guard,
          );
        }
        if (Object.hasOwn(payload, 'insertion')) throw Error('SourceSpliceInsertionUnsupported');
        const position = replacementMessage(payload.target, state);
        const { section, paragraph, startUnit } = payload.target as SelectionTarget;
        // An edit of the current selection leaves the caret after the text it put there.
        const caret =
          payload.selectionVersion === undefined
            ? undefined
            : { section, paragraph, startUnit: startUnit + payload.text.length };
        return await mutate(
          { kind: 'splice', ...position, text: payload.text },
          payload.target,
          false,
          undefined,
          undefined,
          caret,
        );
      }
      if (pending.command.id === SPLIT_SOURCE_TABLE_CELLS_COMMAND.id) {
        const payload = pending.payload as SplitSourceTableCellsPayload;
        const target = mergeTargets.get(payload.target);
        if (!target || target.kind !== 'split') throw Error('ForeignSourceTableCellSplitTarget');
        const guard = () => {
          requireReady(pending.token, true);
          if (state !== target.state || !target.current())
            throw Error('StaleSourceTableCellSplitTarget');
        };
        guard();
        if (payload.mode === 'merge-then-split' && target.plan.selectedCells < 2)
          throw Error('InvalidSourceTableSplitMode');
        const admission = await readSourceTableCellSplitCapability(pending.token, guard);
        if ('reason' in admission) throw Error(admission.reason);
        if (
          target.plan.selectedCells > admission.maxSelectedCells ||
          (payload.mode === 'merge-then-split' && !admission.supportsMergeThenSplit)
        )
          throw Error('UnsupportedSourceTableSplitSelection');
        if (!payload.equalizeRows && !admission.supportsPreserveRowHeights)
          throw Error('UnsupportedSourceTableSplitHeights');
        return await mutate(
          {
            kind: 'source-table-cell-split',
            request: {
              ...target.plan,
              splitRows: payload.rows,
              splitColumns: payload.columns,
              mode: payload.mode,
              equalizeRows: payload.equalizeRows,
              binding: admission.binding,
            },
          },
          pending.token,
          false,
          guard,
        );
      }
      if (pending.command.id === EQUALIZE_SOURCE_TABLE_CELL_WIDTH_COMMAND.id) {
        const target = widthTargets.get(pending.payload as SourceTableCellWidthTarget);
        if (!target) throw Error('ForeignSourceTableCellWidthTarget');
        const guard = () => {
          requireReady(pending.token, true);
          if (state !== target.state || target.current() !== true)
            throw Error('StaleSourceTableCellWidthTarget');
        };
        guard();
        return await mutate(
          { kind: 'source-table-cell-width', request: target.plan },
          pending.token,
          false,
          guard,
        );
      }
      if (pending.command.id === EQUALIZE_SOURCE_TABLE_CELL_HEIGHT_COMMAND.id) {
        const target = heightTargets.get(pending.payload as SourceTableCellHeightTarget);
        if (!target) throw Error('ForeignSourceTableCellHeightTarget');
        const guard = () => {
          requireReady(pending.token, true);
          if (state !== target.state || target.current() !== true)
            throw Error('StaleSourceTableCellHeightTarget');
        };
        guard();
        return await mutate(
          { kind: 'source-table-cell-height', request: target.plan },
          pending.token,
          false,
          guard,
        );
      }
      if (pending.command.id === MERGE_SOURCE_TABLE_CELLS_COMMAND.id) {
        const target = mergeTargets.get(pending.payload as SourceTableCellMergeTarget);
        if (!target || target.kind !== 'merge') throw Error('ForeignSourceTableCellMergeTarget');
        const guard = () => {
          requireReady(pending.token, true);
          if (state !== target.state || target.current() !== true)
            throw Error('StaleSourceTableCellMergeTarget');
        };
        guard();
        const admission =
          (state.content as { format?: string })?.format === 'hwp5'
            ? await readSourceTableCellSplitCapability(pending.token, guard)
            : await readDocumentInsertCapability(pending.token, guard);
        if ('reason' in admission) throw Error(admission.reason);
        return await mutate(
          {
            kind: 'source-table-cell-merge',
            request: { ...sourceTableMergeWirePlan(target.plan), binding: admission.binding },
          },
          pending.token,
          false,
          guard,
        );
      }
      if (
        pending.command.id === DELETE_HWP5_TABLE_COMMAND.id ||
        pending.command.id === DELETE_ORIGINAL_TABLE_COMMAND.id
      ) {
        const hwp5Only = pending.command.id === DELETE_HWP5_TABLE_COMMAND.id;
        const kind = hwp5Only ? 'hwp5-table-delete' : 'original-table-delete';
        const { selection } = pending.payload as DeleteOriginalTablePayload;
        const captured = originalCellSelections.get(selection);
        if (!captured) throw Error('ForeignOriginalCellSelection');
        const runtime = active;
        const guard = () => {
          requireReady(pending.token, true);
          if (state !== captured.state || active !== runtime || !captured.current())
            throw Error('StaleOriginalCellSelection');
          if (
            !originalTableDeletionAvailable(state, hwp5Only) ||
            !hasRuntimeAdmission(runtime, kind)
          )
            throw Error(
              hwp5Only ? 'Hwp5TableDeletionUnavailable' : 'OriginalTableDeletionUnavailable',
            );
          originalCellPropertiesSelector(state, captured.selector);
        };
        const { section, tableNode } = captured.selector;
        return await mutate({ kind, section, tableNode }, pending.token, false, guard);
      }
      if (pending.command.id === DELETE_CREATED_TABLE_COMMAND.id) {
        const { selection } = pending.payload as DeleteCreatedTablePayload;
        const captured = createdTableDeletionSelections.get(selection);
        if (!captured) throw Error('ForeignCreatedTableDeletionSelection');
        const runtime = active;
        const kind = 'created-table-delete';
        const guard = () => {
          requireReady(pending.token, true);
          if (state !== captured.state || active !== runtime || !captured.current())
            throw Error('StaleCreatedTableDeletionSelection');
          if (!createdTableDeletionAvailable(state) || !hasRuntimeAdmission(runtime, kind))
            throw Error('CreatedTableDeletionUnavailable');
          createdTableDefaultInsetsOwner(state, captured.selector);
        };
        guard();
        createdTableDeletionSelections.delete(selection);
        const { section, identity } = captured.selector;
        return await mutate({ kind, section, identity }, pending.token, false, guard);
      }
      if (pending.command.id === EDIT_SOURCE_TABLE_GRID_COMMAND.id) {
        requireReady(pending.token, true);
        const message = sourceTableGridMessage(
          pending.payload as EditSourceTableGridPayload,
          state,
        );
        return await mutate(message, pending.token);
      }
      if (pending.command.id === EDIT_CREATED_CELL_PROPERTIES_COMMAND.id) {
        requireReady(pending.token, true);
        return await mutate(
          createdCellPropertiesMessage(pending.payload as CreatedCellPropertiesPayload, state),
          pending.token,
        );
      }
      if (pending.command.id === EDIT_CREATED_TABLE_GRID_COMMAND.id) {
        requireReady(pending.token, true);
        const message = createdTableGridMessage(
          pending.payload as EditCreatedTableGridPayload,
          state,
        );
        return await mutate(message, pending.token);
      }
      if (pending.command.id === INSERT_TABLE_COMMAND.id) {
        const payload = pending.payload as InsertTablePayload;
        return await mutate(tableInsertMessage(payload, state), payload.target);
      }
      if (pending.command.id === SET_CHARACTER_FONT_NAME_COMMAND.id) {
        const payload = pending.payload as SetCharacterFontNamePayload;
        return await mutate(fontNameMessage(payload, state), payload.target, true);
      }
      if (pending.command.id === SET_CHARACTER_TEXT_COLOR_COMMAND.id) {
        const payload = pending.payload as SetCharacterTextColorPayload;
        return await mutate(textColorMessage(payload, state), payload.target, true);
      }
      if (pending.command.id === SET_CHARACTER_STRIKE_COMMAND.id) {
        const payload = pending.payload as SetCharacterStrikePayload;
        return await mutate(strikeMessage(payload, state), payload.target, true);
      }
      if (pending.command.id === SET_CHARACTER_UNDERLINE_COMMAND.id) {
        const payload = pending.payload as SetCharacterUnderlinePayload;
        return await mutate(underlineMessage(payload, state), payload.target, true);
      }
      if (
        pending.command.id === SET_CHARACTER_PROPERTIES_COMMAND.id ||
        pending.command.id === SET_PARAGRAPH_ALIGNMENT_COMMAND.id
      ) {
        const payload = pending.payload as
          | SetCharacterPropertiesPayload
          | SetParagraphAlignmentPayload;
        const message = formattingMessage(
          payload,
          state,
          pending.command.id === SET_CHARACTER_PROPERTIES_COMMAND.id,
        );
        return await mutate(message, payload.target, true);
      }
      if (pending.command.id === UNDO_COMMAND.id || pending.command.id === REDO_COMMAND.id) {
        const payload = pending.payload as HistoryPayload;
        validateToken(payload.token, state);
        return await mutate(
          { kind: pending.command.id === UNDO_COMMAND.id ? 'undo' : 'redo' },
          payload.token,
        );
      }
      return reject(ctx, 'UnsupportedCommand');
    } catch (error) {
      return reject(ctx, error);
    }
  }
  function dispatchCommand<T>(command: EditorCommand<T>, payload: T): Promise<CommandResult> {
    assertPublicMutation();
    const pending = capture(command, payload);
    if (command.id === SET_OBJECT_OUTER_MARGINS_COMMAND.id) {
      const owned = objectOuterMarginsTargets.get(
        (pending.payload as SetObjectOuterMarginsPayload).target,
      );
      if (!owned)
        return Promise.resolve(reject(context(pending.token), 'ForeignObjectOuterMarginsTarget'));
      if (state !== owned.state || active !== owned.runtime)
        return Promise.resolve(reject(context(pending.token), 'StaleObjectOuterMarginsTarget'));
    }
    if (command.id === SET_HWP5_VERTICAL_MARGINS_COMMAND.id) {
      const owned = verticalMarginsTargets.get(
        (pending.payload as SetHwp5VerticalMarginsPayload).target,
      );
      if (!owned)
        return Promise.resolve(reject(context(pending.token), 'ForeignHwp5VerticalMarginsTarget'));
      if (state !== owned.state || active !== owned.runtime)
        return Promise.resolve(reject(context(pending.token), 'StaleHwp5VerticalMarginsTarget'));
    }
    if (command.id === SET_OBJECT_BODY_FLOW_COMMAND.id) {
      const owned = objectBodyFlowTargets.get((pending.payload as SetObjectBodyFlowPayload).target);
      if (!owned)
        return Promise.resolve(reject(context(pending.token), 'ForeignObjectBodyFlowTarget'));
      if (state !== owned.state || active !== owned.runtime)
        return Promise.resolve(reject(context(pending.token), 'StaleObjectBodyFlowTarget'));
    }
    if (command.id === REPLACE_PICTURE_COMMAND.id) {
      const owned = pictureReplacementTargets.get(
        (pending.payload as ReplacePicturePayload).target,
      );
      if (!owned)
        return Promise.resolve(reject(context(pending.token), 'ForeignPictureReplacementTarget'));
      if (state !== owned.state || active !== owned.runtime)
        return Promise.resolve(reject(context(pending.token), 'StalePictureReplacementTarget'));
    }
    if (command.id === SET_PICTURE_CROP_COMMAND.id) {
      const owned = pictureCropTargets.get((pending.payload as SetPictureCropPayload).target);
      if (!owned)
        return Promise.resolve(reject(context(pending.token), 'ForeignPictureCropTarget'));
      if (
        state !== owned.state ||
        active !== owned.runtime ||
        owned.generation !== pictureCropQueryGeneration
      )
        return Promise.resolve(reject(context(pending.token), 'StalePictureCropTarget'));
    }
    if (command.id === RESIZE_PICTURE_ANCHORED_COMMAND.id) {
      const owned = pictureResizeTargets.get(
        (pending.payload as ResizePictureAnchoredPayload).target,
      );
      if (!owned)
        return Promise.resolve(
          reject(context(pending.token), 'ForeignAnchoredPictureResizeTarget'),
        );
      if (
        state !== owned.state ||
        active !== owned.runtime ||
        owned.generation !== pictureResizeQueryGeneration
      )
        return Promise.resolve(reject(context(pending.token), 'StaleAnchoredPictureResizeTarget'));
    }
    if (command.id === SET_OBJECT_GEOMETRY_COMMAND.id) {
      const owned = objectGeometryTargets.get((pending.payload as SetObjectGeometryPayload).target);
      if (!owned)
        return Promise.resolve(reject(context(pending.token), 'ForeignObjectGeometryTarget'));
      if (state !== owned.state)
        return Promise.resolve(reject(context(pending.token), 'StaleObjectGeometryTarget'));
    }
    if (command.id === EDIT_HWP5_EQUATION_SCRIPT_COMMAND.id) {
      const target = (pending.payload as EditHwp5EquationScriptPayload).target;
      const record = hwp5EquationTargets.get(target);
      if (!record || activeHwp5EquationTarget !== target)
        return Promise.resolve(reject(context(pending.token), 'ForeignHwp5EquationScriptTarget'));
      if (state !== record.state)
        return Promise.resolve(reject(context(pending.token), 'StaleHwp5EquationScriptTarget'));
    }
    if (command.id === EDIT_PAGE_RESTART_COMMAND.id) {
      const owned = pageRestartTargets.get((pending.payload as EditPageRestartPayload).target);
      if (!owned)
        return Promise.resolve(reject(context(pending.token), 'ForeignPageRestartTarget'));
      if (state !== owned.state)
        return Promise.resolve(reject(context(pending.token), 'StalePageRestartTarget'));
    }
    if (command.id === EDIT_PAGE_SETTINGS_COMMAND.id) {
      const found = pageSettingsTargets.get((pending.payload as EditPageSettingsPayload).target);
      if (!found)
        return Promise.resolve(reject(context(pending.token), 'ForeignPageSettingsTarget'));
      if (state !== found.state)
        return Promise.resolve(reject(context(pending.token), 'StalePageSettingsTarget'));
    }
    if (command.id === DELETE_CREATED_TABLE_COMMAND.id) {
      const { selection } = pending.payload as DeleteCreatedTablePayload;
      const captured = createdTableDeletionSelections.get(selection);
      if (!captured)
        return Promise.resolve(
          reject(context(pending.token), 'ForeignCreatedTableDeletionSelection'),
        );
      if (state !== captured.state || !captured.current())
        return Promise.resolve(
          reject(context(pending.token), 'StaleCreatedTableDeletionSelection'),
        );
    }
    if (
      command.id === DELETE_HWP5_TABLE_COMMAND.id ||
      command.id === DELETE_ORIGINAL_TABLE_COMMAND.id
    ) {
      const { selection } = pending.payload as DeleteOriginalTablePayload;
      const captured = originalCellSelections.get(selection);
      if (!captured)
        return Promise.resolve(reject(context(pending.token), 'ForeignOriginalCellSelection'));
      if (state !== captured.state || !captured.current())
        return Promise.resolve(reject(context(pending.token), 'StaleOriginalCellSelection'));
    }
    if (command.id === MERGE_SOURCE_TABLE_CELLS_COMMAND.id) {
      const target = mergeTargets.get(pending.payload as SourceTableCellMergeTarget);
      if (!target || target.kind !== 'merge')
        return Promise.resolve(reject(context(pending.token), 'ForeignSourceTableCellMergeTarget'));
      if (state !== target.state || !target.current())
        return Promise.resolve(reject(context(pending.token), 'StaleSourceTableCellMergeTarget'));
    }
    if (command.id === SPLIT_SOURCE_TABLE_CELLS_COMMAND.id) {
      const target = mergeTargets.get((pending.payload as SplitSourceTableCellsPayload).target);
      if (!target || target.kind !== 'split')
        return Promise.resolve(reject(context(pending.token), 'ForeignSourceTableCellSplitTarget'));
      if (state !== target.state || !target.current())
        return Promise.resolve(reject(context(pending.token), 'StaleSourceTableCellSplitTarget'));
    }
    if (command.id === EQUALIZE_SOURCE_TABLE_CELL_WIDTH_COMMAND.id) {
      const target = widthTargets.get(pending.payload as SourceTableCellWidthTarget);
      if (!target)
        return Promise.resolve(reject(context(pending.token), 'ForeignSourceTableCellWidthTarget'));
      if (state !== target.state || !target.current())
        return Promise.resolve(reject(context(pending.token), 'StaleSourceTableCellWidthTarget'));
    }
    if (command.id === EQUALIZE_SOURCE_TABLE_CELL_HEIGHT_COMMAND.id) {
      const target = heightTargets.get(pending.payload as SourceTableCellHeightTarget);
      if (!target)
        return Promise.resolve(
          reject(context(pending.token), 'ForeignSourceTableCellHeightTarget'),
        );
      if (state !== target.state || !target.current())
        return Promise.resolve(reject(context(pending.token), 'StaleSourceTableCellHeightTarget'));
    }
    return announced(admit(() => execute(pending)));
  }
  /** The input surface keeps what is typed meanwhile for the caret that the edit leaves. */
  function announced<T>(edit: Promise<T>): Promise<T> {
    if (surface?.active) surface.hooks.editStarted?.(edit);
    return edit;
  }
  function update<T>(
    callback: UpdateCallback<[UpdateCollector, EditorState], T>,
  ): Promise<UpdateResult> {
    if (readDepth) {
      geometry.invalidate();
      throw Error('ReadMutation');
    }
    if (collecting) throw Error('NestedUpdate');
    if (handling) {
      geometry.invalidate();
      throw Error('CommandHandlerMutation');
    }
    assertLive();
    if (typeof callback !== 'function') throw TypeError('InvalidUpdateCallback');
    if (isAsyncFunction(callback)) throw Error('AsyncUpdate');
    const snapshot = state,
      pending: PendingCommand[] = [];
    let open = true;
    const collector = Object.freeze({
      dispatchCommand<T>(command: EditorCommand<T>, payload: T) {
        if (!open) throw Error('CollectorClosed');
        pending.push(capture(command, payload, snapshot));
      },
    });
    collecting = true;
    try {
      const returned = callback(collector, snapshot);
      if (isPromiseLike(returned)) {
        discardPromise(returned);
        throw Error('AsyncUpdate');
      }
      if (returned !== undefined) throw Error('InvalidUpdateReturn');
    } finally {
      collecting = false;
      open = false;
    }
    const edits = admit(async () => {
      const results: CommandResult[] = [];
      let stoppedIndex: number | null = null;
      for (const [index, command] of pending.entries()) {
        // Coordinates are never rebased. A second command with stale coordinates stops.
        const answer = await execute(command);
        results.push(answer);
        if (
          answer.status === 'rejected-unapplied' ||
          answer.status === 'committed-refresh-required'
        ) {
          stoppedIndex = index;
          break;
        }
      }
      return Object.freeze({ results: Object.freeze(results), stoppedIndex, state });
    });
    return announced(edits);
  }
  function refresh(): Promise<EditorState> {
    assertPublicMutation();
    const token = state.token;
    return enqueue(async () => {
      if (!active || state.status !== 'refresh-required') throw Error('RefreshNotRequired');
      validateToken(token, state);
      const ctx = context(token);
      try {
        const reply = await active.request({ kind: 'refresh' }, ctx);
        verifyReply(reply, ctx);
        if (reply.error) throw Error(reply.error);
        assertLive();
        const poisoned =
          state.historyRecoveryRequired ||
          reply.historyPoisoned === true ||
          reply.historyStats?.poisoned === true;
        install(
          { ...contentPatch(reply), status: poisoned ? 'refresh-required' : 'ready' },
          true,
          ctx,
          undefined,
          undefined,
          consumeNativeReadSourceOrigin(active, reply, ctx),
        );
        if (poisoned) throw Error('HistoryReloadRequired');
        return state;
      } catch (error) {
        notifyError(error, ctx, false);
        throw error;
      }
    });
  }
  /** Capture a read-only document after the same input and Native barriers as save. */
  function captureDocumentOutput(signal?: AbortSignal) {
    assertPublicMutation();
    const abort = new CancellationFence();
    const cancel = () => abort.cancel();
    const check = () => signal?.throwIfAborted();
    signal?.addEventListener('abort', cancel, { once: true });
    return admit(
      async () => {
        check();
        const captured = state;
        const inputSurface = surface;
        const inputSurfaceEpoch = surfaceEpoch;
        const isCurrent = () =>
          !terminal &&
          surface === inputSurface &&
          surfaceEpoch === inputSurfaceEpoch &&
          state.status === 'ready' &&
          !state.historyRecoveryRequired &&
          state.nativeHistoryStats?.poisoned !== true &&
          state.content === captured.content &&
          state.documentId === captured.documentId &&
          state.generation === captured.generation &&
          state.operationRevision === captured.operationRevision &&
          state.viewRevision === captured.viewRevision &&
          (!inputSurface || inputSurface.hooks.isOutputInputSettled?.() === true);
        if (!active || !isCurrent()) throw Error('DocumentOutputInputUnavailable');
        return Object.freeze({
          state: captured,
          isCurrent,
          confirmCurrent: () =>
            enqueue(async () => {
              if (!isCurrent()) throw Error('StalePrintDocument');
            }),
        });
      },
      { abort, guard: check },
    )
      .catch((error) => {
        check();
        throw error;
      })
      .finally(() => signal?.removeEventListener('abort', cancel));
  }
  type OwnedStrictLease = StrictLayoutLease & {
    readonly runtime: EditorRuntime;
    readonly captured: EditorState;
    readonly surface: typeof surface;
    readonly surfaceEpoch: number;
    readonly ticket: string;
    readonly requestId: string;
    readonly allowUnprotectedOutput: boolean;
    readonly signal?: AbortSignal;
    released: boolean;
    published?: boolean;
    result?: SaveResult;
  };
  let strictPending: OwnedStrictLease | undefined;
  let strictSequence = 0;
  function strictAvailable() {
    return (
      !terminal &&
      !!active &&
      state.status === 'ready' &&
      !state.historyRecoveryRequired &&
      state.nativeHistoryStats?.protocolVersion === 2 &&
      state.nativeHistoryStats.poisoned !== true &&
      (state.content as { format?: string; strictMeasuredSaveAvailable?: boolean } | undefined)
        ?.format === 'hwp5' &&
      (state.content as { strictMeasuredSaveAvailable?: boolean }).strictMeasuredSaveAvailable ===
        true
    );
  }
  function strictCheck(lease: StrictLayoutLease): asserts lease is OwnedStrictLease {
    const owned = strictPending;
    if (!owned || owned !== lease) throw Error('StrictLayoutMeasurementExpired');
    owned.signal?.throwIfAborted();
    const captured = owned.captured;
    if (
      !strictAvailable() ||
      active !== owned.runtime ||
      surface !== owned.surface ||
      surfaceEpoch !== owned.surfaceEpoch ||
      state.content !== captured.content ||
      state.documentId !== captured.documentId ||
      state.generation !== captured.generation ||
      state.operationRevision !== captured.operationRevision ||
      state.viewRevision !== captured.viewRevision ||
      (surface && surface.hooks.isOutputInputSettled?.() !== true)
    )
      throw Error('StrictLayoutMeasurementExpired');
  }
  async function strictCancel(lease: StrictLayoutLease) {
    const owned = strictPending;
    if (!owned || owned !== lease || owned.released) return;
    owned.released = true;
    // Retired runtimes release their own pending snapshot during close.
    if (terminal || active !== owned.runtime) return;
    await enqueue(async () => {
      if (active !== owned.runtime) return;
      const ctx = context(owned.captured.token);
      const reply = await owned.runtime.request(
        {
          kind: 'strict-layout-cancel',
          ticket: owned.ticket,
          prepareRequestId: owned.requestId,
        },
        ctx,
      );
      verifyReply(reply, ctx);
      if (reply.error) throw Error(reply.error);
    });
  }
  function strictPrepare(settings: { allowUnprotectedOutput: boolean; signal?: AbortSignal }) {
    assertPublicMutation();
    return admit(async () => {
      settings.signal?.throwIfAborted();
      if (!strictAvailable() || !active) throw Error('StrictMeasuredSaveUnavailable');
      if (strictPending) throw Error('StrictLayoutMeasurementInProgress');
      if (strictSequence >= Number.MAX_SAFE_INTEGER) throw Error('StrictLayoutSequenceExhausted');
      const runtime = active,
        captured = state,
        input = surface,
        inputEpoch = surfaceEpoch;
      const requestId = `strict-core-${++strictSequence}`,
        ctx = context(captured.token);
      let owned: OwnedStrictLease | undefined;
      try {
        const reply = await runtime.request(
          {
            kind: 'strict-layout-prepare',
            requestId,
            allowUnprotectedOutput: settings.allowUnprotectedOutput,
          },
          ctx,
        );
        verifyReply(reply, ctx);
        if (reply.error) throw Error(reply.error);
        if (
          reply.kind !== 'strict-layout-prepare' ||
          typeof reply.ticket !== 'string' ||
          !reply.snapshot ||
          typeof reply.snapshot !== 'object'
        )
          throw Error('InvalidStrictLayoutSnapshot');
        owned = {
          runtime,
          captured,
          surface: input,
          surfaceEpoch: inputEpoch,
          requestId,
          snapshot: freezeDTO(copyOwned(reply.snapshot, true)),
          ticket: reply.ticket,
          allowUnprotectedOutput: settings.allowUnprotectedOutput,
          signal: settings.signal,
          released: false,
        };
        strictPending = owned;
        strictCheck(owned);
        return owned;
      } catch (error) {
        // Keep the first error even if transport cleanup also fails.
        try {
          await runtime.request({ kind: 'strict-layout-cancel', prepareRequestId: requestId }, ctx);
        } catch {
          /* Retirement/dispose also releases the Native snapshot. */
        }
        if (strictPending === owned) strictPending = undefined;
        throw error;
      }
    });
  }
  function strictCommit(lease: StrictLayoutLease, lines: unknown): Promise<SaveResult> {
    assertPublicMutation();
    const ownedLines = copyOwned(lines);
    return admit(async () => {
      strictCheck(lease);
      if (lease.released || lease.result) throw Error('StrictLayoutMeasurementExpired');
      const ctx = context(lease.captured.token);
      const reply = await lease.runtime.request(
        {
          kind: 'strict-layout-commit',
          ticket: lease.ticket,
          lines: ownedLines,
          allowUnprotectedOutput: lease.allowUnprotectedOutput,
        },
        ctx,
      );
      verifyReply(reply, ctx);
      strictCheck(lease);
      if (reply.error) throw Error(reply.error);
      if (
        reply.kind !== 'strict-layout-commit' ||
        !(reply.bytes instanceof Uint8Array) ||
        !reply.bytes.length ||
        reply.format !== 'hwp5' ||
        reply.layoutRequiresReflow !== false
      )
        throw Error('InvalidStrictMeasuredSave');
      const token = lease.captured.token;
      const result: SaveResult = Object.freeze({
        bytes: reply.bytes.slice(),
        documentId: token.documentId!,
        generation: token.generation,
        operationRevision: token.operationRevision,
        nativeHistoryRevision: history(reply) ?? state.nativeHistoryRevision,
        format: 'hwp5',
        staleSnapshot: false,
        layoutRequiresReflow: false,
        reply: freezeDTO(copyOwned(reply, true)),
      });
      lease.result = result;
      return result;
    });
  }
  function strictPublish(
    lease: StrictLayoutLease,
    result: SaveResult,
    publish: (result: SaveResult) => void,
  ) {
    assertPublicMutation();
    strictCheck(lease);
    if (lease.result !== result || !lease.released || lease.published)
      throw Error('InvalidStrictMeasuredSave');
    lease.published = true;
    const returned: unknown = publish(result);
    if (returned && typeof (returned as { then?: unknown }).then === 'function') {
      void Promise.resolve(returned).catch(() => {});
      throw Error('SynchronousStrictPublicationRequired');
    }
    strictCheck(lease);
    install({ savedOperationRevision: lease.captured.operationRevision });
  }
  function save(saveOptions: SaveOptions = {}): Promise<SaveResult> {
    assertPublicMutation();
    const owned = copyOwned(saveOptions);
    return admit(async () => {
      const token = owned.token ?? state.token;
      if (!active || state.documentId === null) throw Error('EditorNotReady');
      validateToken(token, state);
      const stale =
        state.status === 'refresh-required' ||
        state.historyRecoveryRequired ||
        state.nativeHistoryStats?.poisoned === true;
      if (stale && !owned.recovery) throw Error('RecoverySaveRequired');
      if (!stale && state.status !== 'ready') throw Error('EditorNotReady');
      const ctx = context(token);
      const source = (state.content as { format?: unknown })?.format;
      if (source !== 'hwp5' && source !== 'hwpx') throw Error('UnknownDocumentFormat');
      const format = owned.format ?? source;
      if (format !== 'hwp5' && format !== 'hwpx') throw Error('UnsupportedSaveFormat');
      if (
        owned.hwpxColors !== undefined &&
        (owned.hwpxColors !== 'xml-rgb' || source !== 'hwpx' || format !== 'hwp5')
      )
        throw Error('InvalidHwpxColors');
      try {
        const reply = await active.request(
          {
            kind: 'save',
            ...(format !== source && { format }),
            allowStaleLayout: owned.allowStaleLayout ?? false,
            ...(owned.hwpxColors && { hwpxColors: owned.hwpxColors }),
            allowUnprotectedOutput: owned.allowUnprotectedOutput ?? false,
          },
          ctx,
        );
        verifyReply(reply, ctx);
        if (reply.error) throw Error(reply.error);
        if (!(reply.bytes instanceof Uint8Array)) throw Error('SaveBytesMissing');
        // A runtime of before the conversion answers in the format of the document.
        if (format !== source && reply.format !== format) throw Error('UnsupportedSaveFormat');
        if ((reply as { hwpxColors?: unknown }).hwpxColors !== owned.hwpxColors)
          throw Error('HwpxXmlColorsUnsupported');
        const bytes = reply.bytes.slice();
        const losses = (reply as { losses?: readonly ConversionLoss[] }).losses;
        assertLive();
        // A copy that leaves something out does not stand for the document.
        if (!losses?.length) install({ savedOperationRevision: token.operationRevision });
        return Object.freeze({
          bytes,
          documentId: token.documentId!,
          generation: token.generation,
          operationRevision: token.operationRevision,
          nativeHistoryRevision: history(reply) ?? state.nativeHistoryRevision,
          format,
          staleSnapshot: stale,
          layoutRequiresReflow:
            typeof reply.layoutRequiresReflow === 'boolean'
              ? reply.layoutRequiresReflow
              : undefined,
          ...(losses && { losses: freezeDTO(copyOwned(losses)) }),
          reply: freezeDTO(copyOwned(reply, true)),
        });
      } catch (error) {
        notifyError(error, ctx, false);
        throw error;
      }
    });
  }
  function requestExperimental(
    message: RuntimeMessage,
    experimental: ExperimentalOptions,
  ): Promise<CommandResult | RuntimeReply> {
    assertPublicMutation();
    const kind = Object.getOwnPropertyDescriptor(message ?? {}, 'kind')?.value;
    if (
      [
        'original-table-default-insets-query',
        'created-table-default-insets-query',
        'original-table-default-insets-set',
        'created-table-default-insets-set',
        'original-cell-insets-query',
        'original-cell-vertical-alignment-query',
        'original-cell-insets-set',
        'hwp5-table-delete',
        'original-table-delete',
        'created-table-delete',
        'original-cell-vertical-alignment-set',
        'original-cell-vertical-alignment-batch-query',
        'original-cell-vertical-alignment-batch-set',
        'strict-layout-prepare',
        'strict-layout-commit',
        'strict-layout-cancel',
        'insert-image',
        'insert-equation',
        'create-chart',
        'delete-note',
        'insert-footnote',
        'insert-endnote',
        'insert-control',
        'remove-field',
        'move-paragraphs',
        'insert-document',
        'document-insert-capabilities',
        'inline-object-owner',
        'created-cell-text-target',
        'object-outer-margins-query',
        'object-outer-margins-set',
        'hwp5-vertical-object-margins-query',
        'hwp5-vertical-object-margins-set',
        'hwp5-hyperlink-locate',
        'hwpx-hyperlink-locate',
        'hwpx-hyperlink-options',
        'hwp5-hyperlink-retarget',
        'hwp5-hyperlink-insert',
        'hwpx-hyperlink-apply',
        'object-body-flow-query',
        'object-body-flow-set',
        'hwp5-picture-delete-capture',
        'hwp5-picture-delete-apply',
        'hwp5-picture-delete-release',
        'hwp5-drawing-delete-capture',
        'hwp5-drawing-delete-apply',
        'hwp5-drawing-delete-release',
        'hwpx-drawing-delete-capture',
        'hwpx-equation-delete-capture',
        'hwpx-textbox-inner-insets-capture',
        'hwp5-textbox-inner-insets-capture',
        'hwp5-equation-delete-capture',
        'hwp5-equation-color-capture',
        'hwpx-equation-color-capture',
        'hwpx-drawing-outline-color-capture',
        'hwpx-drawing-outline-width-capture',
        'hwpx-drawing-outline-style-capture',
        'hwpx-drawing-fill-color-capture',
        'hwp5-drawing-fill-color-capture',
        'hwp5-drawing-outline-color-capture',
        'hwp5-drawing-outline-width-capture',
        'hwp5-drawing-outline-style-capture',
        'hwpx-table-caption-side-capture',
        'hwpx-table-caption-lateral-capture',
        'hwp5-table-caption-side-capture',
        'hwp5-table-caption-lateral-capture',
        'hwpx-drawing-delete-apply',
        'hwpx-equation-delete-apply',
        'hwpx-textbox-inner-insets-apply',
        'hwp5-textbox-inner-insets-apply',
        'hwp5-equation-delete-apply',
        'hwp5-equation-color-apply',
        'hwpx-equation-color-apply',
        'hwpx-drawing-outline-color-apply',
        'hwpx-drawing-outline-width-apply',
        'hwpx-drawing-outline-style-apply',
        'hwpx-drawing-fill-color-apply',
        'hwp5-drawing-fill-color-apply',
        'hwp5-drawing-outline-color-apply',
        'hwp5-drawing-outline-width-apply',
        'hwp5-drawing-outline-style-apply',
        'hwpx-table-caption-side-apply',
        'hwpx-table-caption-lateral-apply',
        'hwp5-table-caption-side-apply',
        'hwp5-table-caption-lateral-apply',
        'hwpx-drawing-delete-release',
        'hwpx-equation-delete-release',
        'hwpx-textbox-inner-insets-release',
        'hwp5-textbox-inner-insets-release',
        'hwp5-equation-delete-release',
        'hwp5-equation-color-release',
        'hwpx-equation-color-release',
        'hwpx-drawing-outline-color-release',
        'hwpx-drawing-outline-width-release',
        'hwpx-drawing-outline-style-release',
        'hwpx-drawing-fill-color-release',
        'hwp5-drawing-fill-color-release',
        'hwp5-drawing-outline-color-release',
        'hwp5-drawing-outline-width-release',
        'hwp5-drawing-outline-style-release',
        'hwpx-table-caption-side-release',
        'hwpx-table-caption-lateral-release',
        'hwp5-table-caption-side-release',
        'hwp5-table-caption-lateral-release',
        'hwpx-picture-delete-capture',
        'hwpx-picture-delete-apply',
        'hwpx-picture-delete-release',
        'picture-crop-query',
        'picture-crop-set',
        'picture-crop-release',
        'picture-anchored-resize-query',
        'picture-anchored-resize-set',
        'picture-replacement-query',
        'picture-replace',
        'object-geometry-query',
        'object-geometry-set',
        'edit-objects',
        'hwp5-equation-script-capture',
        'hwp5-equation-script-edit',
        'hwp5-equation-script-close',
        'page-restarts-query',
        'edit-page-restart',
        'page-settings-capabilities',
        'write-page-settings',
        'source-table-cell-split',
        'source-table-cell-split-capabilities',
      ].includes(kind)
    )
      throw Error('UseTypedEditorOperation');
    const owned = copyOwned(message),
      settings = copyOwned(experimental);
    if (!owned || typeof owned.kind !== 'string' || typeof settings.mutation !== 'boolean')
      throw Error('InvalidExperimentalRequest');
    if (
      [
        'load',
        'unlock',
        'enable',
        'save',
        'refresh',
        'undo',
        'redo',
        'splice',
        'set-named-field-value',
        'rename-named-field',
        'set-named-field-parameters',
        'edit-paragraph-bullet-definition',
        'create-named-field',
        'source-table-cell-width',
        'source-table-cell-height',
      ].includes(owned.kind)
    )
      throw Error('UseTypedEditorOperation');
    const operation = surfaceOperation(owned.kind);
    if (operation && settings.mutation !== (operation === 'mutation'))
      throw Error('OperationClassificationMismatch');
    if (!settings.mutation && operation !== 'read') throw Error('UnsafeExperimentalQuery');
    return (settings.mutation ? admit : enqueue)(async () => {
      if (settings.mutation) return mutate(owned, settings.token);
      requireReady(settings.token);
      const ctx = context(settings.token);
      try {
        const reply = await active!.request(owned, ctx);
        verifyReply(reply, ctx);
        if (reply.error) throw Error(reply.error);
        return freezeDTO(copyOwned(reply, true));
      } catch (error) {
        notifyError(error, ctx, false);
        throw error;
      }
    });
  }
  function setSelection(
    target: SelectionTarget | null,
    options: SelectionOptions = {},
  ): Promise<EditorState> {
    assertPublicMutation();
    const owned = copyOwned(target),
      settings = copyOwned(options);
    if (
      !settings ||
      typeof settings !== 'object' ||
      Array.isArray(settings) ||
      Object.keys(settings).some((key) => key !== 'stateVersion') ||
      (settings.stateVersion !== undefined &&
        (!Number.isSafeInteger(settings.stateVersion) || settings.stateVersion < 0))
    )
      throw Error('InvalidSelectionOptions');
    const version = settings.stateVersion;
    return admit(async () => {
      requireReady(owned ?? state.token);
      if (version !== undefined && version !== state.stateVersion)
        throw Error('StaleSelectionObservation');
      if (owned) validateSelection(owned, state);
      install({ selection: owned });
      return state;
    });
  }
  async function readNamedFieldInventory(token: StateToken): Promise<NamedFieldInventory> {
    requireReady(token, true);
    const runtime = active!;
    const ctx = context(token);
    try {
      if (!runtime.readNamedFields) throw Error('NamedFieldsUnavailable');
      const source = await runtime.readNamedFields(ctx);
      requireReady(token, true);
      return checkedNamedFieldInventory(source, state);
    } catch (error) {
      notifyError(error, ctx, false);
      throw error;
    }
  }
  function namedFieldToken(options: NamedFieldOptions): StateToken {
    const settings = copyOwned(options);
    if (
      !settings ||
      typeof settings !== 'object' ||
      Array.isArray(settings) ||
      Object.keys(settings).some((key) => key !== 'token') ||
      settings.token === null
    )
      throw Error('InvalidNamedFieldOptions');
    return copyOwned(settings.token ?? state.token);
  }
  /** Native owner query for headless or UI callers. Selector paragraph is the
   * document-global one-based ordinal; generated cells have no paragraph.
   * Affinity selects before/after pending table anchors at the same point. */
  function getCreatedCellTextTarget(
    selector: CreatedCellTextSelector,
    range: CreatedCellTextRange,
    options: { token?: StateToken } = {},
  ): Promise<CreatedCellTextTarget> {
    assertPublicMutation();
    const owned = checkedCreatedCellTextSelector(selector);
    const units = checkedCreatedCellTextRange(range);
    const settings = copyOwned(options);
    if (
      !settings ||
      typeof settings !== 'object' ||
      Array.isArray(settings) ||
      Object.keys(settings).some((k) => k !== 'token')
    )
      throw Error('InvalidCreatedCellTextOptions');
    const token = copyOwned(settings.token ?? state.token);
    return enqueue(async () => {
      requireReady(token, true);
      writePolicy.assertWritable();
      const before = state;
      if (
        (before.content as { readOnly?: unknown })?.readOnly === true ||
        (before.capabilities as { readOnly?: unknown })?.readOnly === true
      )
        throw Error('ReadOnlyDocument');
      const format = (before.content as { format?: unknown })?.format;
      if (format !== 'hwp5' && format !== 'hwpx') throw Error('CreatedCellTypingUnavailable');
      const guard = () => {
        requireReady(token, true);
        if (state !== before) throw Error('StaleCreatedCellTextTarget');
        writePolicy.assertWritable();
      };
      if (!hasRuntimeAdmission(active, 'created-cell-text-target'))
        throw Error('UnsupportedAtomicRuntime');
      const reply = await readRequest(
        { kind: 'created-cell-text-target', selector: owned },
        token,
        guard,
        true,
      );
      guard();
      if (reply.kind !== 'created-cell-text-target') throw Error('MismatchedRuntimeReply');
      const observation = checkedCreatedCellTextObservation(
        reply.createdCellText,
        owned,
        units,
        format,
        before.nativeHistoryRevision,
      );
      const target = Object.freeze({
        ...before.token,
        coordinateSpace: 'created-cell-utf16',
        format,
        text: observation.text,
        ...units,
      }) as CreatedCellTextTarget;
      createdCellTextTargets.set(target, { state: before, observation });
      return target;
    });
  }
  function getInlineObjectInsertTarget(
    selector: InlineObjectSelector,
    unit: number,
    options: { token?: StateToken; affinity?: 'forward' | 'backward' } = {},
  ): Promise<InlineObjectCreateTarget> {
    assertPublicMutation();
    const owned = checkedInlineObjectSelector(selector);
    if (!Number.isSafeInteger(unit) || unit < 0 || unit > 0xffffffff || Object.is(unit, -0))
      throw Error('InvalidInlineObjectInteger');
    const settings = copyOwned(options);
    if (
      !settings ||
      Object.keys(settings).some((k) => !['token', 'affinity'].includes(k)) ||
      settings.token === null ||
      (settings.affinity !== undefined && !['forward', 'backward'].includes(settings.affinity))
    )
      throw Error('InvalidInlineObjectOwner');
    const token = copyOwned(settings.token ?? state.token);
    return enqueue(async () => {
      requireReady(token, true);
      if (
        (state.content as any)?.format !== 'hwpx' ||
        (state.content as any)?.inlineObjectPlacementVersion !== 1
      )
        throw Error('InlineObjectPlacementUnavailable');
      const before = state;
      const guard = () => {
        requireReady(token, true);
        if (state !== before) throw Error('StaleInlineObjectOwner');
      };
      if (!hasRuntimeAdmission(active, 'inline-object-owner'))
        throw Error('UnsupportedAtomicRuntime');
      const reply = await readRequest(
        { kind: 'inline-object-owner', selector: owned },
        token,
        guard,
        true,
      );
      guard();
      const observation = matchInlineObjectObservation(owned, reply.inlineObjectOwner);
      if (observation.owner?.binding.revision !== state.nativeHistoryRevision)
        throw Error('StaleInlineObjectOwner');
      const { schemaVersion: _schemaVersion, ...address } = observation;
      return Object.freeze(
        captureInlineObjectCreateTarget({
          ...state.token,
          coordinateSpace: 'inline-object',
          format: 'hwpx',
          address: checkedInlineObjectTarget({
            ...address,
            unit,
            affinity: settings.affinity ?? 'forward',
          }),
        }),
      );
    });
  }
  function getHwp5VerticalMargins(
    selector: Hwp5VerticalMarginsSelector,
    options: { token?: StateToken } = {},
  ): Promise<Hwp5VerticalMarginsRead> {
    assertPublicMutation();
    const snapshot = state;
    const selected = checkedHwp5OuterMarginsSelector(selector);
    const settings = copyOwned(options);
    if (
      !settings ||
      typeof settings !== 'object' ||
      Array.isArray(settings) ||
      Object.keys(settings).some((key) => key !== 'token') ||
      settings.token === null
    )
      throw Error('InvalidHwp5VerticalMarginsOptions');
    const token = copyOwned(settings.token ?? snapshot.token);
    if (state !== snapshot) throw Error('StaleHwp5VerticalMarginsTarget');
    return enqueue(async () => {
      requireReady(token, true);
      const runtime = active;
      const guard = () => {
        requireReady(token, true);
        if (state !== snapshot || active !== runtime) throw Error('StaleHwp5VerticalMarginsTarget');
      };
      guard();
      const content = snapshot.content as Record<string, unknown> | undefined;
      const caps = snapshot.capabilities as Record<string, unknown> | undefined;
      if (content?.readOnly === true || caps?.readOnly === true)
        return { state: 'unavailable', reason: 'ReadOnlyDocument' };
      if (!content || content.format !== 'hwp5' || content.limited || content.window)
        return { state: 'unavailable', reason: 'Hwp5VerticalMarginsRequiresFullDocument' };
      if (
        snapshot.nativeHistoryStats?.protocolVersion !== 2 ||
        !Number.isSafeInteger(snapshot.nativeHistoryRevision) ||
        snapshot.nativeHistoryRevision! < 0 ||
        snapshot.nativeHistoryRevision! >= 0xffffffff
      )
        return { state: 'unavailable', reason: 'HistoryProtocol2Required' };
      if (!runtime || !hasRuntimeAdmission(runtime, 'hwp5-vertical-object-margins-query'))
        return { state: 'unavailable', reason: 'UnsupportedHwp5VerticalMarginsRuntime' };
      const reply = await readRequest(
        { kind: 'hwp5-vertical-object-margins-query', selector: selected },
        token,
        guard,
        true,
      );
      guard();
      if (reply.verticalMargins === null)
        return {
          state: 'unavailable',
          reason:
            typeof reply.reason === 'string' ? reply.reason : 'Hwp5VerticalMarginsUnavailable',
        };
      const native = checkedHwp5VerticalMarginsObservation(reply.verticalMargins);
      const w = native.witness;
      if (
        w.selector.section !== selected.section ||
        w.selector.node !== selected.node ||
        w.selector.kind !== selected.kind ||
        w.historyRevision !== snapshot.nativeHistoryRevision
      )
        throw Error('Hwp5VerticalMarginsBindingMismatch');
      if (!w.editable)
        return { state: 'unavailable', reason: w.reason ?? 'Hwp5VerticalMarginsUnavailable' };
      guard();
      const target = Object.freeze({}) as Hwp5VerticalMarginsTarget;
      verticalMarginsTargets.set(target, { state: snapshot, runtime, native });
      return Object.freeze({
        state: 'available',
        target,
        observation: Object.freeze({
          format: 'hwp5',
          selector: w.selector,
          left: w.margins.left,
          right: w.margins.right,
          top: w.margins.top,
          bottom: w.margins.bottom,
        }),
      });
    });
  }
  function getOriginalCellAlignmentBlock(selection: OriginalCellAlignmentBlockSelection) {
    assertPublicMutation();
    const captured = originalCellBlockSelections.get(selection);
    if (!captured || captured.state !== state || !captured.current())
      throw Error('ForeignOrStaleOriginalCellAlignmentBlock');
    const snapshot = state,
      token = snapshot.token;
    return enqueue(async () => {
      const runtime = active;
      const guard = () => {
        requireReady(token, true);
        if (state !== snapshot || !captured.current() || active !== runtime)
          throw Error('StaleOriginalCellAlignmentBlock');
      };
      guard();
      if (!runtime || !hasRuntimeAdmission(runtime, 'original-cell-vertical-alignment-batch-query'))
        throw Error('UnsupportedOriginalCellRuntime');
      const witness = originalCellAlignmentBlockWitness(snapshot, captured.witness);
      const reply = await readRequest(
        { kind: 'original-cell-vertical-alignment-batch-query', witness },
        token,
        guard,
        true,
      );
      guard();
      if (reply.originalCellBatch === null)
        return {
          state: 'unavailable' as const,
          reason: String(reply.reason ?? 'OriginalCellAlignmentBlockUnavailable'),
        };
      const observed = observeOriginalCellAlignmentBlock(
        reply.originalCellBatch,
        witness,
        (snapshot.content as { format?: string })?.format,
        snapshot.nativeHistoryRevision,
      );
      if (!observed.editable)
        return { state: 'unavailable' as const, reason: 'OriginalCellAlignmentBlockReadOnly' };
      const target = Object.freeze({}) as OriginalCellAlignmentBlockTarget;
      originalCellBlockTargets.set(target, {
        state: snapshot,
        runtime,
        witness: captured.witness,
        native: observed.native,
        current: captured.current,
      });
      return Object.freeze({
        state: 'available' as const,
        target,
        value: observed.value,
        cellCount: witness.cells.length,
      });
    });
  }
  function getOriginalTableDefaultInsets(
    selection: OriginalTableDefaultInsetsSelection,
  ): Promise<OriginalTableDefaultInsetsRead> {
    assertPublicMutation();
    const captured = originalTableDefaultInsetsSelections.get(selection);
    const snapshot = state;
    if (!captured || captured.state !== snapshot || !captured.current())
      throw Error('ForeignOrStaleOriginalTableDefaultInsetsSelection');
    const token = snapshot.token;
    return enqueue(async () => {
      const runtime = active;
      const guard = () => {
        requireReady(token, true);
        if (state !== snapshot || !captured.current() || active !== runtime)
          throw Error('StaleOriginalTableDefaultInsetsSelection');
        originalTableDefaultInsetsOwner(state, captured.selector);
      };
      guard();
      if (!runtime || !hasRuntimeAdmission(runtime, 'original-table-default-insets-query'))
        throw Error('OriginalTableDefaultInsetsUnavailable');
      const reply = await readRequest(
        { kind: 'original-table-default-insets-query', selector: captured.selector },
        token,
        guard,
        true,
      );
      guard();
      if (reply.tableDefaultInsets === null)
        return Object.freeze({
          state: 'unavailable' as const,
          reason: String(reply.reason ?? 'OriginalTableDefaultInsetsUnavailable'),
        });
      const native = checkedOriginalTableDefaultInsetsObservation(reply.tableDefaultInsets);
      if (
        native.format !== (snapshot.content as { format?: string } | undefined)?.format ||
        native.historyRevision !== snapshot.nativeHistoryRevision ||
        (!native.readOnly && !native.scope) ||
        !Object.entries(captured.selector).every(
          ([key, value]) => native[key as keyof OriginalTableDefaultInsetsSelector] === value,
        )
      )
        throw Error('OriginalTableDefaultInsetsOwnerMismatch');
      const observation = Object.freeze({ margins: native.margins, readOnly: native.readOnly });
      if (native.readOnly)
        return Object.freeze({
          state: 'readonly' as const,
          reason: 'OriginalTableDefaultInsetsReadOnly',
          selector: captured.selector,
          observation,
        });
      const target = Object.freeze({}) as OriginalTableDefaultInsetsTarget;
      originalTableDefaultInsetsTargets.set(target, {
        state: snapshot,
        runtime,
        native,
        current: captured.current,
      });
      return Object.freeze({
        state: 'available' as const,
        target,
        selector: captured.selector,
        observation,
      });
    });
  }
  function getCreatedTableDefaultInsets(
    selection: CreatedTableDefaultInsetsSelection,
  ): Promise<CreatedTableDefaultInsetsRead> {
    assertPublicMutation();
    const captured = createdTableDefaultInsetsSelections.get(selection);
    const snapshot = state;
    if (!captured || captured.state !== snapshot || !captured.current())
      throw Error('ForeignOrStaleCreatedTableDefaultInsetsSelection');
    const token = snapshot.token;
    return enqueue(async () => {
      const runtime = active;
      const guard = () => {
        requireReady(token, true);
        if (state !== snapshot || !captured.current() || active !== runtime)
          throw Error('StaleCreatedTableDefaultInsetsSelection');
        createdTableDefaultInsetsOwner(state, captured.selector);
      };
      guard();
      if (!runtime || !hasRuntimeAdmission(runtime, 'created-table-default-insets-query'))
        throw Error('CreatedTableDefaultInsetsUnavailable');
      const { section, identity, rows, columns } = captured.selector;
      const table = { section, identity, rows, columns };
      const reply = await readRequest(
        { kind: 'created-table-default-insets-query', selector: table },
        token,
        guard,
        true,
      );
      guard();
      if (reply.createdTableDefaultInsets === null)
        return Object.freeze({
          state: 'unavailable' as const,
          reason: String(reply.reason ?? 'CreatedTableDefaultInsetsUnavailable'),
        });
      const native = checkedCreatedTableDefaultInsetsObservation(reply.createdTableDefaultInsets);
      if (
        native.format !== (snapshot.content as { format?: string } | undefined)?.format ||
        native.historyRevision !== snapshot.nativeHistoryRevision ||
        !native.scope ||
        !Object.entries(table).every(([key, value]) => native[key as keyof typeof table] === value)
      )
        throw Error('CreatedTableDefaultInsetsOwnerMismatch');
      const observation = Object.freeze({ margins: native.margins, readOnly: native.readOnly });
      const target = Object.freeze({}) as CreatedTableDefaultInsetsTarget;
      createdTableDefaultInsetsTargets.set(target, {
        state: snapshot,
        runtime,
        selector: captured.selector,
        native,
        current: captured.current,
      });
      return Object.freeze({
        state: 'available' as const,
        target,
        selector: captured.selector,
        observation,
      });
    });
  }
  function getOriginalCellInsets(
    selection: OriginalCellSelectionTarget,
  ): Promise<OriginalCellInsetsRead> {
    assertPublicMutation();
    const captured = originalCellSelections.get(selection);
    if (!captured || captured.state !== state || !captured.current())
      throw Error('ForeignOrStaleOriginalCellSelection');
    const snapshot = state,
      token = snapshot.token;
    return enqueue(async () => {
      const runtime = active;
      const guard = () => {
        requireReady(token, true);
        if (state !== snapshot || !captured.current() || active !== runtime)
          throw Error('StaleOriginalCellSelection');
        originalCellPropertiesSelector(state, captured.selector);
      };
      guard();
      if (!runtime || !hasRuntimeAdmission(runtime, 'original-cell-insets-query'))
        throw Error('UnsupportedOriginalCellRuntime');
      const reply = await readRequest(
        { kind: 'original-cell-insets-query', selector: captured.selector },
        token,
        guard,
        true,
      );
      guard();
      if (reply.cellInsets === null)
        return {
          state: 'unavailable' as const,
          reason: String(reply.reason ?? 'OriginalCellInsetsUnavailable'),
        };
      const native = checkedCellInsetsObservation(reply.cellInsets);
      if (
        native.format !== (snapshot.content as any)?.format ||
        !Object.entries(captured.selector).every(
          ([key, value]) => (native as any)[key] === value,
        ) ||
        native.historyRevision !== snapshot.nativeHistoryRevision ||
        !native.scope
      )
        throw Error('OriginalCellOwnerMismatch');
      const observation = Object.freeze({
        mode: native.mode,
        effective: native.effective,
        tableDefaults: native.tableDefaults,
        frame: native.frame,
      });
      if (!native.editable)
        return {
          state: 'readonly' as const,
          reason: 'OriginalCellInsetsReadOnly',
          observation,
          selector: captured.selector,
        };
      guard();
      const target = Object.freeze({}) as OriginalCellInsetsTarget;
      originalCellInsetsTargets.set(target, {
        state: snapshot,
        runtime,
        native,
        current: captured.current,
      });
      return Object.freeze({
        state: 'available' as const,
        target,
        observation,
        selector: captured.selector,
      });
    });
  }
  function getOriginalCellVerticalAlignment(
    selection: OriginalCellSelectionTarget,
  ): Promise<OriginalCellVerticalAlignmentRead> {
    assertPublicMutation();
    const captured = originalCellSelections.get(selection);
    if (!captured || captured.state !== state || !captured.current())
      throw Error('ForeignOrStaleOriginalCellSelection');
    const snapshot = state,
      token = snapshot.token;
    return enqueue(async () => {
      const runtime = active;
      const guard = () => {
        requireReady(token, true);
        if (state !== snapshot || !captured.current() || active !== runtime)
          throw Error('StaleOriginalCellSelection');
        originalCellVerticalAlignmentSelector(state, captured.selector);
      };
      guard();
      if (!runtime || !hasRuntimeAdmission(runtime, 'original-cell-vertical-alignment-query'))
        throw Error('UnsupportedOriginalCellRuntime');
      const reply = await readRequest(
        { kind: 'original-cell-vertical-alignment-query', selector: captured.selector },
        token,
        guard,
        true,
      );
      guard();
      if (reply.originalCell === null)
        return {
          state: 'unavailable' as const,
          reason: String(reply.reason ?? 'OriginalCellVerticalAlignmentUnavailable'),
        };
      const native = checkedOriginalCellObservation(reply.originalCell);
      if (
        native.format !== (snapshot.content as any)?.format ||
        !Object.entries(captured.selector).every(
          ([key, value]) => (native as any)[key] === value,
        ) ||
        native.historyRevision !== snapshot.nativeHistoryRevision ||
        !native.scope
      )
        throw Error('OriginalCellOwnerMismatch');
      if (!native.editable)
        return { state: 'unavailable' as const, reason: 'OriginalCellVerticalAlignmentReadOnly' };
      guard();
      const target = Object.freeze({}) as OriginalCellVerticalAlignmentTarget;
      originalCellTargets.set(target, {
        state: snapshot,
        runtime,
        native,
        current: captured.current,
      });
      return Object.freeze({
        state: 'available' as const,
        target,
        value: native.value,
        selector: captured.selector,
      });
    });
  }
  function getObjectOuterMargins(
    selector: ObjectOuterMarginsSelector,
    options: { token?: StateToken } = {},
  ): Promise<ObjectOuterMarginsRead> {
    assertPublicMutation();
    const snapshot = state;
    const selected = checkedOuterMarginsSelector(selector);
    const settings = copyOwned(options);
    if (
      !settings ||
      typeof settings !== 'object' ||
      Array.isArray(settings) ||
      Object.keys(settings).some((key) => key !== 'token') ||
      settings.token === null
    )
      throw Error('InvalidObjectOuterMarginsOptions');
    const token = copyOwned(settings.token ?? snapshot.token);
    if (state !== snapshot) throw Error('StaleObjectOuterMarginsTarget');
    return enqueue(async () => {
      requireReady(token, true);
      const runtime = active;
      const guard = () => {
        requireReady(token, true);
        if (state !== snapshot || active !== runtime) throw Error('StaleObjectOuterMarginsTarget');
      };
      guard();
      const content = snapshot.content as Record<string, unknown> | undefined;
      const capabilities = snapshot.capabilities as Record<string, unknown> | undefined;
      if (content?.readOnly === true || capabilities?.readOnly === true)
        return { state: 'unavailable', reason: 'ReadOnlyDocument' };
      if (
        !content ||
        !['hwpx', 'hwp5'].includes(String(content.format)) ||
        content.limited ||
        content.window
      )
        return { state: 'unavailable', reason: 'ObjectOuterMarginsRequiresFullDocument' };
      if ((content.format === 'hwpx') !== (selected.kind === 'drawing'))
        return { state: 'unavailable', reason: 'ObjectOuterMarginsSelectorFormatMismatch' };
      if (
        snapshot.nativeHistoryStats?.protocolVersion !== 2 ||
        !Number.isSafeInteger(snapshot.nativeHistoryRevision) ||
        snapshot.nativeHistoryRevision! < 0 ||
        snapshot.nativeHistoryRevision! >= 0xffffffff
      )
        return { state: 'unavailable', reason: 'HistoryProtocol2Required' };
      if (!runtime || !hasRuntimeAdmission(runtime, 'object-outer-margins-query'))
        return { state: 'unavailable', reason: 'UnsupportedObjectOuterMarginsRuntime' };
      const reply = await readRequest(
        { kind: 'object-outer-margins-query', selector: selected },
        token,
        guard,
        true,
      );
      guard();
      if (reply.outerMargins === null)
        return {
          state: 'unavailable',
          reason: typeof reply.reason === 'string' ? reply.reason : 'ObjectOuterMarginsUnavailable',
        };
      const native = checkedOuterMarginsObservation(reply.outerMargins);
      const identity = outerMarginsIdentity(native);
      if ((identity.format === 'hwpx') !== (selected.kind === 'drawing'))
        throw Error('ObjectOuterMarginsBindingMismatch');
      if ('format' in native && !native.editable)
        return { state: 'unavailable', reason: native.reason ?? 'ObjectOuterMarginsUnavailable' };
      if (
        identity.format !== content.format ||
        identity.selector.section !== selected.section ||
        identity.selector.node !== selected.node ||
        identity.selector.kind !== selected.kind ||
        identity.historyRevision !== snapshot.nativeHistoryRevision
      )
        throw Error('ObjectOuterMarginsBindingMismatch');
      guard();
      const target = Object.freeze({}) as ObjectOuterMarginsTarget;
      objectOuterMarginsTargets.set(target, { state: snapshot, runtime, native });
      return Object.freeze({
        state: 'available',
        target,
        observation: Object.freeze({
          format: identity.format,
          section: identity.selector.section,
          drawingNode: identity.selector.node,
          ...(identity.format === 'hwp5' ? { kind: identity.selector.kind } : {}),
          margins: native.margins,
          ...(!('format' in native) && native.verticalOnly === true
            ? { verticalOnly: true as const }
            : {}),
        }),
      });
    });
  }
  const hyperlinkTargets = new WeakMap<
    HyperlinkEditTarget,
    { snapshot: EditorState; runtime: EditorRuntime; witness: unknown }
  >();
  function canEditHyperlink(option: HyperlinkOption): boolean {
    const content = state.content as
      | { format?: string; hwpxHyperlinkEditVersion?: number }
      | undefined;
    if (
      !active ||
      content?.format !== 'hwpx' ||
      content.hwpxHyperlinkEditVersion !== 1 ||
      !hasRuntimeAdmission(active, 'hwpx-hyperlink-options') ||
      !hasRuntimeAdmission(active, 'hwpx-hyperlink-apply')
    )
      return false;
    try {
      captureHyperlinkOption(state, option);
      return true;
    } catch {
      return false;
    }
  }

  function hwp5HyperlinkInsertBasis(snapshot: EditorState, place: 'text' | 'caret' = 'text') {
    const content = snapshot.content as
      | { format?: string; hwp5HyperlinkInsertAvailable?: boolean }
      | undefined;
    if (
      !active ||
      content?.format !== 'hwp5' ||
      content.hwp5HyperlinkInsertAvailable !== true ||
      !hasRuntimeAdmission(active, 'hwp5-hyperlink-insert')
    )
      throw Error('HyperlinkAbiUnavailable');
    const { basis, text, editReason } = captureHyperlinkSelection(snapshot, place);
    if (editReason) throw Error('UnsupportedHyperlinkInsertionSelection');
    const selected = selectionMessage(basis.selection, snapshot);
    const reference = selected.reference as { kind?: string } | undefined;
    if (!reference || reference.kind === 'cell')
      throw Error('UnsupportedHyperlinkInsertionSelection');
    return { ...selected, reference, revision: basis.revision, label: text };
  }

  function canInsertHwp5Hyperlink(): boolean {
    try {
      hwp5HyperlinkInsertBasis(state);
      return true;
    } catch {
      return false;
    }
  }

  function hwpxHyperlinkCaretBasis(snapshot: EditorState) {
    const content = snapshot.content as
      | { format?: string; hwpxHyperlinkEditVersion?: number }
      | undefined;
    if (
      !active ||
      content?.format !== 'hwpx' ||
      content.hwpxHyperlinkEditVersion !== 1 ||
      !hasRuntimeAdmission(active, 'hwpx-hyperlink-options') ||
      !hasRuntimeAdmission(active, 'hwpx-hyperlink-apply')
    )
      throw Error('HyperlinkAbiUnavailable');
    const { basis, editReason } = captureHyperlinkSelection(snapshot, 'caret');
    if (editReason) throw Error('UnsupportedHyperlinkInsertionSelection');
    const { section, paragraph, startUnit } = basis.selection;
    return {
      revision: basis.revision,
      selector: {
        operation: 'insert',
        section,
        paragraph: paragraph + 1,
        range: { start: startUnit, end: startUnit },
        target: null,
      },
    };
  }

  /** A link at a caret brings its own text. */
  function canInsertHyperlinkText(): boolean {
    try {
      if ((state.content as { format?: string } | undefined)?.format === 'hwp5')
        hwp5HyperlinkInsertBasis(state, 'caret');
      else hwpxHyperlinkCaretBasis(state);
      return true;
    } catch {
      return false;
    }
  }

  function insertHyperlinkText(request: { text: string; url: string }): Promise<CommandResult> {
    assertPublicMutation();
    const { text, url } = copyOwned(request);
    const label = checkedHyperlinkLabel(text);
    const address = checkedHyperlinkUrl(url);
    const snapshot = state;
    const runtime = active;
    const guard = () => {
      requireReady(snapshot.token, true);
      if (state !== snapshot || active !== runtime) throw Error('StaleHyperlinkTarget');
    };
    const { section, paragraph, startUnit } = captureHyperlinkSelection(snapshot, 'caret').basis
      .selection;
    const behind = (marks: number) => ({
      section,
      paragraph,
      startUnit: startUnit + label.length + marks,
    });
    if ((snapshot.content as { format?: string }).format === 'hwp5') {
      const offer = hwp5HyperlinkInsertBasis(snapshot, 'caret');
      return enqueue(async () => {
        guard();
        return mutate(
          { ...offer, label, kind: 'hwp5-hyperlink-insert', address },
          snapshot.token,
          false,
          guard,
          undefined,
          // The two field marks of HWP take a unit each.
          behind(2),
        );
      });
    }
    const { selector, revision } = hwpxHyperlinkCaretBasis(snapshot);
    return enqueue(async () => {
      guard();
      const reply = await readRequest(
        { kind: 'hwpx-hyperlink-options', selector },
        snapshot.token,
        guard,
        true,
      );
      guard();
      const witness = copyOwned(reply.hyperlinkWitness) as
        | { selector?: unknown; historyRevision?: number }
        | undefined;
      if (
        witness?.historyRevision !== revision ||
        JSON.stringify(witness.selector) !== JSON.stringify(selector)
      )
        throw Error('HyperlinkBindingMismatch');
      return mutate(
        { kind: 'hwpx-hyperlink-apply', request: { witness, url: address, label } },
        snapshot.token,
        false,
        guard,
        undefined,
        behind(0),
      );
    });
  }

  /**
   * After a new link the caret stands behind it, `marks` units past the selected text.
   * Another address leaves that text selected.
   */
  function hyperlinkSelection(snapshot: EditorState, marks?: number): ParagraphSelectionOptions {
    const { section, paragraph, startUnit, endUnit } =
      captureHyperlinkSelection(snapshot).basis.selection;
    return marks === undefined
      ? { section, paragraph, startUnit, endUnit }
      : { section, paragraph, startUnit: endUnit + marks };
  }

  function insertHwp5Hyperlink(value: string): Promise<CommandResult> {
    assertPublicMutation();
    const snapshot = state;
    const runtime = active;
    const offer = hwp5HyperlinkInsertBasis(snapshot);
    const address = checkedHyperlinkUrl(value);
    const guard = () => {
      requireReady(snapshot.token, true);
      if (state !== snapshot || active !== runtime) throw Error('StaleHyperlinkTarget');
    };
    return enqueue(async () => {
      guard();
      return mutate(
        { ...offer, kind: 'hwp5-hyperlink-insert', address },
        snapshot.token,
        false,
        guard,
        undefined,
        // The two field marks of HWP take a unit each.
        hyperlinkSelection(snapshot, 2),
      );
    });
  }

  function hwp5HyperlinkDiscoveryBasis(snapshot: EditorState) {
    const { content, basis } = captureHyperlinkSelection(snapshot);
    if (
      !active ||
      content?.format !== 'hwp5' ||
      !content.hwp5HyperlinkDiscoveryAvailable ||
      !hasRuntimeAdmission(active, 'hwp5-hyperlink-locate') ||
      !hasRuntimeAdmission(active, 'hwp5-hyperlink-retarget')
    )
      throw Error('HyperlinkDiscoveryUnavailable');
    const { section, paragraph, startUnit, endUnit } = basis.selection;
    const row = validateSelection(basis.selection, snapshot);
    const reference = row.currentReference as { kind?: string } | undefined;
    if (!reference || reference.kind === 'cell') throw Error('UnsupportedHyperlinkTarget');
    return { section, paragraph, startUnit, endUnit, reference, revision: basis.revision };
  }

  function canDiscoverHyperlink(): boolean {
    try {
      const { content } = captureHyperlinkSelection(state);
      if (content?.format === 'hwp5') return Boolean(hwp5HyperlinkDiscoveryBasis(state));
      return Boolean(
        active &&
        content?.format === 'hwpx' &&
        content.hwpxHyperlinkDiscoveryAvailable &&
        hasRuntimeAdmission(active, 'hwpx-hyperlink-locate') &&
        hasRuntimeAdmission(active, 'hwpx-hyperlink-options') &&
        hasRuntimeAdmission(active, 'hwpx-hyperlink-apply'),
      );
    } catch {
      return false;
    }
  }

  function retargetHwp5Hyperlink(target: HyperlinkTarget, value: string): Promise<CommandResult> {
    assertPublicMutation();
    const snapshot = state;
    const runtime = active;
    const capture = captureHyperlinkOption(snapshot, { operation: 'retarget', target });
    if (capture.operation !== 'retarget' || !('controlNode' in capture.target))
      throw Error('UnsupportedHyperlinkTarget');
    const { controlNode, url } = capture.target;
    const basis = hwp5HyperlinkDiscoveryBasis(snapshot);
    const address = checkedHyperlinkUrl(value);
    const guard = () => {
      requireReady(snapshot.token, true);
      if (state !== snapshot || active !== runtime) throw Error('StaleHyperlinkTarget');
    };
    return enqueue(async () => {
      guard();
      return mutate(
        { kind: 'hwp5-hyperlink-retarget', ...basis, controlNode, expectedAddress: url, address },
        snapshot.token,
        false,
        guard,
        undefined,
        hyperlinkSelection(snapshot),
      );
    });
  }

  function discoverHyperlink(): Promise<HyperlinkTarget | null> {
    assertPublicMutation();
    const snapshot = state;
    const runtime = active;
    if (!canDiscoverHyperlink()) throw Error('HyperlinkDiscoveryUnavailable');
    const {
      basis: {
        selection: { section, paragraph, startUnit, endUnit },
      },
      content,
    } = captureHyperlinkSelection(snapshot);
    const hwp5 = content?.format === 'hwp5' ? hwp5HyperlinkDiscoveryBasis(snapshot) : null;
    return enqueue(async () => {
      const guard = () => {
        requireReady(snapshot.token, true);
        if (state !== snapshot || active !== runtime) throw Error('StaleHyperlinkTarget');
      };
      guard();
      const reply = await readRequest(
        hwp5
          ? { kind: 'hwp5-hyperlink-locate', ...hwp5 }
          : {
              kind: 'hwpx-hyperlink-locate',
              selection: { section, paragraph: paragraph + 1, start: startUnit, end: endUnit },
            },
        snapshot.token,
        guard,
        true,
      );
      guard();
      if (reply.hyperlinkLocation === null) return null;
      const location = reply.hyperlinkLocation as
        | {
            beginElement: number;
            endElement: number;
            beginId: number;
            controlNode: number;
            url: string;
          }
        | undefined;
      if (!location) throw Error('HyperlinkBindingMismatch');
      const result = captureHyperlinkOption(snapshot, {
        operation: 'retarget',
        target: hwp5
          ? { section, paragraph, controlNode: location.controlNode, url: location.url }
          : {
              section,
              paragraph,
              beginNode: location.beginElement,
              endNode: location.endElement,
              beginId: location.beginId,
              url: location.url,
            },
      });
      if (result.operation !== 'retarget') throw Error('HyperlinkBindingMismatch');
      return result.target;
    });
  }

  function getHyperlinkEditTarget(option: HyperlinkOption): Promise<HyperlinkEditTarget> {
    assertPublicMutation();
    const snapshot = state;
    const captured = captureHyperlinkOption(snapshot, copyOwned(option));
    const selector = hyperlinkSelector(captured);
    return enqueue(async () => {
      const runtime = active;
      const guard = () => {
        requireReady(snapshot.token, true);
        if (state !== snapshot || active !== runtime) throw Error('StaleHyperlinkTarget');
        if (!hasRuntimeAdmission(runtime, 'hwpx-hyperlink-options'))
          throw Error('HyperlinkAbiUnavailable');
      };
      guard();
      const reply = await readRequest(
        { kind: 'hwpx-hyperlink-options', selector },
        snapshot.token,
        guard,
        true,
      );
      guard();
      const witness = copyOwned(reply.hyperlinkWitness) as
        | {
            selector?: unknown;
            historyRevision?: number;
            expectedText?: string | null;
            expectedUrl?: string | null;
          }
        | undefined;
      if (
        !runtime ||
        !witness ||
        witness.historyRevision !== captured.revision ||
        JSON.stringify(witness.selector) !== JSON.stringify(selector) ||
        (captured.operation === 'insert'
          ? witness.expectedText !== captured.expectedText
          : witness.expectedUrl !== captured.target.url)
      )
        throw Error('HyperlinkBindingMismatch');
      const target = Object.freeze({}) as HyperlinkEditTarget;
      hyperlinkTargets.set(target, { snapshot, runtime, witness });
      return target;
    });
  }
  function applyHyperlinkEdit(target: HyperlinkEditTarget, value: string): Promise<CommandResult> {
    assertPublicMutation();
    const owned = hyperlinkTargets.get(target);
    if (!owned) throw Error('ForeignHyperlinkTarget');
    if (typeof value !== 'string') throw Error('InvalidHyperlinkUrl');
    const url = checkedHyperlinkUrl(value);
    const { snapshot, runtime, witness } = owned;
    const inserted = (witness as { expectedText?: string | null }).expectedText;
    const guard = () => {
      requireReady(snapshot.token, true);
      if (state !== snapshot || active !== runtime) throw Error('StaleHyperlinkTarget');
      if (!hasRuntimeAdmission(runtime, 'hwpx-hyperlink-apply'))
        throw Error('HyperlinkAbiUnavailable');
    };
    return enqueue(async () => {
      guard();
      return await mutate(
        { kind: 'hwpx-hyperlink-apply', request: { witness, url } },
        snapshot.token,
        false,
        guard,
        undefined,
        hyperlinkSelection(snapshot, typeof inserted === 'string' ? 0 : undefined),
      );
    });
  }

  function getObjectBodyFlow(
    selector: ObjectBodyFlowSelector,
    options: { token?: StateToken } = {},
  ): Promise<ObjectBodyFlowRead> {
    assertPublicMutation();
    const snapshot = state;
    const selected = checkedObjectGeometrySelector(selector);
    if (selected.kind !== 'drawing') throw Error('InvalidObjectBodyFlowSelector');
    const settings = copyOwned(options);
    if (
      !settings ||
      typeof settings !== 'object' ||
      Array.isArray(settings) ||
      Object.keys(settings).some((key) => key !== 'token') ||
      settings.token === null
    )
      throw Error('InvalidObjectBodyFlowOptions');
    const token = copyOwned(settings.token ?? snapshot.token);
    if (state !== snapshot) throw Error('StaleObjectBodyFlowTarget');
    return enqueue(async () => {
      requireReady(token, true);
      const runtime = active;
      const guard = () => {
        requireReady(token, true);
        if (state !== snapshot || active !== runtime) throw Error('StaleObjectBodyFlowTarget');
      };
      guard();
      const content = snapshot.content as Record<string, unknown> | undefined;
      const capabilities = snapshot.capabilities as Record<string, unknown> | undefined;
      if (content?.readOnly === true || capabilities?.readOnly === true)
        return { state: 'unavailable', reason: 'ReadOnlyDocument' };
      if (
        !content ||
        (content.format !== 'hwpx' && content.format !== 'hwp5') ||
        content.limited ||
        content.window
      )
        return { state: 'unavailable', reason: 'ObjectBodyFlowRequiresFullDocument' };
      if (content.format === 'hwp5' && content.hwp5TextboxBodyFlowVersion !== 1)
        return { state: 'unavailable', reason: 'ObjectBodyFlowUnavailable' };
      if (
        snapshot.nativeHistoryStats?.protocolVersion !== 2 ||
        !Number.isSafeInteger(snapshot.nativeHistoryRevision) ||
        snapshot.nativeHistoryRevision! < 0 ||
        snapshot.nativeHistoryRevision! >= 0xffffffff
      )
        return { state: 'unavailable', reason: 'HistoryProtocol2Required' };
      if (!runtime || !hasRuntimeAdmission(runtime, 'object-body-flow-query'))
        return { state: 'unavailable', reason: 'UnsupportedObjectBodyFlowRuntime' };
      const reply = await readRequest(
        { kind: 'object-body-flow-query', selector: selected },
        token,
        guard,
        true,
      );
      guard();
      if (content.format === 'hwp5') {
        if (reply.hwp5BodyFlow === null)
          return {
            state: 'unavailable',
            reason: typeof reply.reason === 'string' ? reply.reason : 'ObjectBodyFlowUnavailable',
          };
        const value = ownObjectGeometryRecord(reply.hwp5BodyFlow, ['witness', 'options']);
        const native = checkedHwp5TextboxBodyFlow(value.witness);
        if (
          !native.editable ||
          !native.flow ||
          native.selector.section !== selected.section ||
          native.selector.node !== selected.node ||
          native.historyRevision !== snapshot.nativeHistoryRevision
        )
          throw Error('ObjectBodyFlowBindingMismatch');
        const options = checkedObjectBodyFlowOptions(value.options, 'hwp5', native.flow);
        guard();
        const target = Object.freeze({}) as ObjectBodyFlowTarget;
        objectBodyFlowTargets.set(target, {
          state: snapshot,
          runtime,
          format: 'hwp5',
          native,
          options,
        });
        return Object.freeze({
          state: 'available',
          target,
          observation: Object.freeze({
            format: 'hwp5',
            section: selected.section,
            drawingNode: selected.node,
            flow: native.flow,
            options,
          }),
        });
      }
      if (reply.bodyFlow === null)
        return {
          state: 'unavailable',
          reason: typeof reply.reason === 'string' ? reply.reason : 'ObjectBodyFlowUnavailable',
        };
      const native = checkedObjectBodyFlowObservation(reply.bodyFlow);
      if (
        native.geometry.format !== content.format ||
        native.geometry.selector.section !== selected.section ||
        native.geometry.selector.node !== selected.node ||
        native.geometry.historyRevision !== snapshot.nativeHistoryRevision
      )
        throw Error('ObjectBodyFlowBindingMismatch');
      guard();
      const target = Object.freeze({}) as ObjectBodyFlowTarget;
      objectBodyFlowTargets.set(target, { state: snapshot, runtime, format: 'hwpx', native });
      return Object.freeze({
        state: 'available',
        target,
        observation: Object.freeze({
          format: native.geometry.format,
          section: native.geometry.selector.section,
          drawingNode: native.geometry.selector.node,
          flow: native.flow,
          options: hwpxObjectBodyFlowOptions,
        }),
      });
    });
  }
  function getPictureReplacement(
    selector: PictureReplacementSelector,
    options: { token?: StateToken } = {},
  ): Promise<PictureReplacementRead> {
    assertPublicMutation();
    const snapshot = state;
    const selected = checkedPictureReplacementSelector(selector);
    const settings = copyOwned(options);
    if (
      !settings ||
      typeof settings !== 'object' ||
      Array.isArray(settings) ||
      Object.keys(settings).some((key) => key !== 'token')
    )
      throw Error('InvalidPictureReplacementOptions');
    const token = copyOwned(settings.token ?? snapshot.token);
    if (state !== snapshot) throw Error('StalePictureReplacementTarget');
    return enqueue(async () => {
      requireReady(token, true);
      const runtime = active;
      const guard = () => {
        requireReady(token, true);
        if (state !== snapshot || active !== runtime) throw Error('StalePictureReplacementTarget');
      };
      guard();
      const content = snapshot.content as Record<string, unknown> | undefined;
      const capabilities = snapshot.capabilities as Record<string, unknown> | undefined;
      if (content?.readOnly === true || capabilities?.readOnly === true)
        return { state: 'unavailable', reason: 'ReadOnlyDocument' };
      if (
        !content ||
        !['hwp5', 'hwpx'].includes(String(content.format)) ||
        content.limited ||
        content.window
      )
        return { state: 'unavailable', reason: 'PictureReplacementRequiresFullDocument' };
      if (
        snapshot.nativeHistoryStats?.protocolVersion !== 2 ||
        !Number.isSafeInteger(snapshot.nativeHistoryRevision) ||
        snapshot.nativeHistoryRevision! < 0 ||
        snapshot.nativeHistoryRevision! >= 0xffffffff
      )
        return { state: 'unavailable', reason: 'HistoryProtocol2Required' };
      if (!runtime || !hasRuntimeAdmission(runtime, 'picture-replacement-query'))
        return { state: 'unavailable', reason: 'UnsupportedPictureReplacementRuntime' };
      const reply = await readRequest(
        { kind: 'picture-replacement-query', selector: selected },
        token,
        guard,
        true,
      );
      guard();
      if (reply.pictureOwner === null)
        return {
          state: 'unavailable',
          reason: typeof reply.reason === 'string' ? reply.reason : 'PictureReplacementUnavailable',
        };
      const native = checkedPictureReplacementOwner(reply.pictureOwner);
      if (
        native.format !== content.format ||
        native.section !== selected.section ||
        native.pictureNode !== selected.pictureNode ||
        native.historyRevision !== snapshot.nativeHistoryRevision
      )
        throw Error('PictureReplacementBindingMismatch');
      guard();
      const target = Object.freeze({}) as PictureReplacementTarget;
      pictureReplacementTargets.set(target, { state: snapshot, runtime, native });
      return Object.freeze({
        state: 'available',
        target,
        observation: Object.freeze({
          format: native.format,
          section: native.section,
          pictureNode: native.pictureNode,
          pictureIdentity: native.pictureIdentity,
          resourceLink: native.resourceLink,
          historyRevision: native.historyRevision,
        }),
      });
    });
  }
  type ObjectDeletionLane =
    | 'hwpx-picture'
    | 'hwp5-picture'
    | 'hwpx-drawing'
    | 'hwp5-drawing'
    | 'hwpx-equation'
    | 'hwp5-equation';
  type ObjectDeletionCapture =
    | HwpxPictureDeletionCapture
    | HwpxDrawingDeletionCapture
    | HwpxEquationDeletionCapture;
  type ObjectDeletionTarget =
    | HwpxPictureDeletionTarget
    | HwpxDrawingDeletionTarget
    | HwpxEquationDeletionTarget;
  const isDrawingDeletion = (lane: ObjectDeletionLane) =>
    lane === 'hwpx-drawing' || lane === 'hwp5-drawing';
  const isEquationDeletion = (lane: ObjectDeletionLane) =>
    lane === 'hwpx-equation' || lane === 'hwp5-equation';
  const isObjectDeletionAvailable = (snapshot: EditorState, lane: ObjectDeletionLane) =>
    lane === 'hwpx-equation'
      ? isHwpxEquationDeletionAvailable(snapshot)
      : lane === 'hwp5-equation'
        ? isHwp5EquationDeletionAvailable(snapshot)
        : lane === 'hwpx-drawing'
          ? isHwpxDrawingDeletionAvailable(snapshot)
          : lane === 'hwp5-drawing'
            ? isHwp5DrawingDeletionAvailable(snapshot)
            : isPictureDeletionAvailable(snapshot, lane === 'hwpx-picture' ? 'hwpx' : 'hwp5');
  const staleObjectDeletion = (lane: ObjectDeletionLane) =>
    Error(
      lane === 'hwpx-equation'
        ? 'StaleHwpxEquationDeletionCapture'
        : lane === 'hwp5-equation'
          ? 'StaleHwp5EquationDeletionCapture'
          : lane === 'hwpx-drawing'
            ? 'StaleHwpxDrawingDeletionCapture'
            : lane === 'hwp5-drawing'
              ? 'StaleHwp5DrawingDeletionCapture'
              : 'StaleHwpxPictureDeletionCapture',
    );
  function checkedObjectDeletionTarget(input: unknown, lane: ObjectDeletionLane) {
    if (isEquationDeletion(lane)) return checkedHwpxEquationDeletionTarget(input);
    return isDrawingDeletion(lane)
      ? checkedHwpxDrawingDeletionTarget(input)
      : checkedHwpxPictureDeletionTarget(input);
  }
  function objectDeletionNode(target: ObjectDeletionTarget) {
    return target.kind === 'equation'
      ? target.equationNode
      : target.kind === 'drawing'
        ? target.drawingNode
        : target.pictureNode;
  }
  type ObjectDeletionReceipt = {
    capture: ObjectDeletionCapture;
    lane: ObjectDeletionLane;
    snapshot: EditorState;
    runtime: EditorRuntime;
    key: string;
    paintedCurrent: () => boolean;
    anchorUnit?: number;
  };
  const objectDeletionReceipts = new Map<ObjectDeletionLane, ObjectDeletionReceipt>();
  function objectDeletionIsCurrent(receipt: ObjectDeletionReceipt): boolean {
    return (
      state === receipt.snapshot &&
      active === receipt.runtime &&
      isObjectDeletionAvailable(state, receipt.lane) &&
      receipt.paintedCurrent() === true
    );
  }
  function isObjectDeletionCurrent(
    lane: ObjectDeletionLane,
    capture: ObjectDeletionCapture,
  ): boolean {
    try {
      const owned = objectDeletionReceipts.get(lane);
      return (
        !!owned &&
        owned.lane === lane &&
        owned.capture === capture &&
        objectDeletionIsCurrent(owned)
      );
    } catch {
      return false;
    }
  }
  async function releaseObjectDeletionKey(
    owned: Pick<ObjectDeletionReceipt, 'snapshot' | 'runtime' | 'key' | 'lane'>,
  ) {
    if (
      active !== owned.runtime ||
      state.documentId !== owned.snapshot.documentId ||
      state.generation !== owned.snapshot.generation
    )
      return false;
    const kind = owned.lane + '-delete-release';
    const reply = await readRequest({ kind, leaseKey: owned.key }, state.token, undefined, true);
    return reply.kind === kind;
  }
  function captureObjectDeletion(
    lane: ObjectDeletionLane,
    input: ObjectDeletionTarget,
    expected: StateToken,
    paintedCurrent: () => boolean,
  ): Promise<ObjectDeletionCapture> {
    assertPublicMutation();
    const target = checkedObjectDeletionTarget(input, lane);
    const token = copyOwned(expected);
    const snapshot = state;
    const runtime = active;
    const content = snapshot.content as
      | (HwpxEquationDeletionProjection &
          HwpxDrawingDeletionProjection &
          Hwp5DrawingDeletionProjection & {
            drawings?: readonly Hwp5DrawingProjectionRow[];
            hwp5Drawings?: readonly Hwp5DrawingRootRow[];
            pictures?: readonly {
              section?: number;
              pictureNode?: number;
              recordNode?: number;
              source?: { picture_node?: number; component_node?: number };
            }[];
          })
      | undefined;
    const matches =
      target.kind === 'equation'
        ? matchesHwpxEquationDeletionProjection(content, target)
        : target.kind === 'drawing'
          ? groupedBareDrawingSolidFill(content, target) !== null ||
            createDrawingSelectionObservationQuery(content).get(target.section, target.drawingNode)
              ?.groupedTextboxInsets === true ||
            (lane === 'hwp5-drawing'
              ? Array.isArray(content?.hwp5Drawings) &&
                matchesHwp5DrawingDeletionProjection(
                  content.drawings,
                  content.hwp5Drawings,
                  target,
                  content,
                )
              : matchesHwpxDrawingDeletionProjection(content, target))
          : Array.isArray(content?.pictures) &&
            (lane === 'hwp5-picture'
              ? matchesHwp5PictureDeletionProjection(content.pictures, target)
              : content.pictures.filter(
                  (row) =>
                    row?.section === target.section && row.pictureNode === target.pictureNode,
                ).length === 1);
    const kind = lane + '-delete-capture';
    const guard = () => {
      requireReady(token, true);
      if (
        state !== snapshot ||
        active !== runtime ||
        !matches ||
        !isObjectDeletionAvailable(state, lane) ||
        !hasRuntimeAdmission(runtime, kind) ||
        typeof paintedCurrent !== 'function' ||
        paintedCurrent() !== true
      )
        throw staleObjectDeletion(lane);
    };
    return enqueue(async () => {
      guard();
      objectDeletionReceipts.delete(lane);
      // Retain the returned key long enough to release it if selection moved during the read.
      const ctx = context(token);
      const reply = await requestAtRuntimeAdmission(runtime!, { kind, target }, ctx, guard);
      verifyReply(reply, ctx);
      if (reply.error) throw Error(reply.error);
      const { leaseKey: key } = checkedHwpxPictureDeletionLease(reply.lease);
      try {
        guard();
        const observed = checkedObjectDeletionTarget(reply.target, lane);
        if (
          reply.kind !== kind ||
          observed.section !== target.section ||
          objectDeletionNode(observed) !== objectDeletionNode(target) ||
          reply.captureRevision !== snapshot.nativeHistoryRevision ||
          reply.historyRevision !== snapshot.nativeHistoryRevision
        )
          throw Error(
            lane === 'hwpx-equation'
              ? 'HwpxEquationDeletionBindingMismatch'
              : lane === 'hwp5-equation'
                ? 'Hwp5EquationDeletionBindingMismatch'
                : lane === 'hwpx-drawing'
                  ? 'HwpxDrawingDeletionBindingMismatch'
                  : 'HwpxPictureDeletionBindingMismatch',
          );
        const capture = Object.freeze({}) as ObjectDeletionCapture;
        objectDeletionReceipts.set(lane, {
          capture,
          lane,
          snapshot,
          runtime: runtime!,
          key,
          paintedCurrent,
          anchorUnit: objectAnchorUnit(
            snapshot.content,
            isEquationDeletion(lane) ? 'equation' : isDrawingDeletion(lane) ? 'drawing' : 'picture',
            target.section,
            objectDeletionNode(target),
          ),
        });
        return capture;
      } catch (error) {
        await releaseObjectDeletionKey({ snapshot, runtime: runtime!, key, lane }).catch(() => {});
        throw error;
      }
    });
  }
  function applyObjectDeletion(
    lane: ObjectDeletionLane,
    capture: ObjectDeletionCapture,
  ): Promise<CommandResult> {
    assertPublicMutation();
    return admit(
      async () => {
        const owned = objectDeletionReceipts.get(lane);
        if (!owned || owned.lane !== lane || owned.capture !== capture)
          throw staleObjectDeletion(lane);
        objectDeletionReceipts.delete(lane);
        const kind = lane + '-delete-apply';
        const guard = () => {
          if (!objectDeletionIsCurrent(owned) || !hasRuntimeAdmission(owned.runtime, kind))
            throw staleObjectDeletion(lane);
        };
        try {
          guard();
          const result = await mutate(
            { kind, leaseKey: owned.key },
            owned.snapshot.token,
            false,
            guard,
            owned.anchorUnit,
          );
          if (result.status === 'rejected-unapplied')
            await releaseObjectDeletionKey(owned).catch(() => {});
          return result;
        } catch (error) {
          await releaseObjectDeletionKey(owned).catch(() => {});
          throw error;
        }
      },
      {
        compositionOperation: isEquationDeletion(lane)
          ? 'equation-delete'
          : isDrawingDeletion(lane)
            ? 'drawing-delete'
            : 'picture-delete',
      },
    );
  }
  function releaseObjectDeletion(
    lane: ObjectDeletionLane,
    capture: ObjectDeletionCapture,
  ): Promise<boolean> {
    assertPublicMutation();
    return enqueue(async () => {
      const owned = objectDeletionReceipts.get(lane);
      if (!owned || owned.lane !== lane || owned.capture !== capture) return false;
      objectDeletionReceipts.delete(lane);
      return releaseObjectDeletionKey(owned);
    });
  }
  function getAnchoredPictureResize(
    selector: PictureAnchoredResizeSelector,
    options: { token?: StateToken } = {},
  ): Promise<PictureAnchoredResizeRead> {
    assertPublicMutation();
    const snapshot = state,
      queryRuntime = active;
    const generation = ++pictureResizeQueryGeneration;
    const selected = checkedPictureResizeSelector(selector);
    const settings = copyOwned(options);
    if (
      !settings ||
      typeof settings !== 'object' ||
      Array.isArray(settings) ||
      Object.keys(settings).some((key) => key !== 'token')
    )
      throw Error('InvalidPictureAnchoredResizeOptions');
    const token = copyOwned(settings.token ?? snapshot.token);
    if (state !== snapshot) throw Error('StalePictureAnchoredResizeTarget');
    return enqueue(async () => {
      requireReady(token, true);
      const runtime = queryRuntime;
      const guard = () => {
        requireReady(token, true);
        if (state !== snapshot || active !== runtime || generation !== pictureResizeQueryGeneration)
          throw Error('StalePictureAnchoredResizeTarget');
      };
      guard();
      const content = snapshot.content as Record<string, unknown> | undefined;
      const capabilities = snapshot.capabilities as Record<string, unknown> | undefined;
      if (content?.readOnly === true || capabilities?.readOnly === true)
        return { state: 'unavailable', reason: 'ReadOnlyDocument' };
      if (
        !content ||
        !['hwp5', 'hwpx'].includes(String(content.format)) ||
        content.limited ||
        content.window
      )
        return { state: 'unavailable', reason: 'PictureAnchoredResizeRequiresFullDocument' };
      if (
        snapshot.nativeHistoryStats?.protocolVersion !== 2 ||
        !Number.isSafeInteger(snapshot.nativeHistoryRevision) ||
        snapshot.nativeHistoryRevision! < 0 ||
        snapshot.nativeHistoryRevision! >= 0xffffffff
      )
        return { state: 'unavailable', reason: 'HistoryProtocol2Required' };
      if (!runtime || !hasRuntimeAdmission(runtime, 'picture-anchored-resize-query'))
        return { state: 'unavailable', reason: 'UnsupportedPictureAnchoredResizeRuntime' };
      const reply = await readRequest(
        { kind: 'picture-anchored-resize-query', selector: selected },
        token,
        guard,
        true,
      );
      guard();
      if (!hasRuntimeAdmission(runtime, 'picture-anchored-resize-query'))
        throw Error('UnsupportedAnchoredPictureResizeRuntime');
      if (reply.kind !== 'picture-anchored-resize-query') throw Error('MismatchedRuntimeReply');
      if (reply.pictureResizeBefore === null)
        return {
          state: 'unavailable',
          reason:
            typeof reply.reason === 'string' ? reply.reason : 'PictureAnchoredResizeUnavailable',
        };
      const native = checkedPictureResizeBefore(reply.pictureResizeBefore, content.format);
      const observation = pictureResizeObservation(native, content.format);
      if (
        observation.format !== content.format ||
        observation.section !== selected.section ||
        observation.pictureNode !== selected.pictureNode ||
        observation.historyRevision !== snapshot.nativeHistoryRevision
      )
        throw Error('PictureAnchoredResizeBindingMismatch');
      guard();
      const target = Object.freeze({}) as PictureAnchoredResizeTarget;
      pictureResizeTargets.set(target, { state: snapshot, runtime, native, generation });
      return Object.freeze({
        state: 'available',
        target,
        observation,
      });
    });
  }
  function getPictureCrop(
    selector: PictureCropSelector,
    options: { token?: StateToken } = {},
  ): Promise<PictureCropRead> {
    assertPublicMutation();
    const snapshot = state,
      queryRuntime = active;
    const selected = checkedPictureCropSelector(selector);
    const settings = copyOwned(options);
    if (
      !settings ||
      typeof settings !== 'object' ||
      Array.isArray(settings) ||
      settings.token === null ||
      Object.keys(settings).some((key) => key !== 'token')
    )
      throw Error('InvalidPictureCropOptions');
    const token = copyOwned(settings.token ?? snapshot.token);
    requireReady(token, true);
    if (state !== snapshot || active !== queryRuntime) throw Error('StalePictureCropTarget');
    if (pictureCropQueryGeneration >= Number.MAX_SAFE_INTEGER)
      throw Error('PictureCropQueryExhausted');
    const generation = ++pictureCropQueryGeneration;
    return enqueue(async () => {
      requireReady(token, true);
      const runtime = queryRuntime;
      const guard = () => {
        requireReady(token, true);
        if (state !== snapshot || active !== runtime || generation !== pictureCropQueryGeneration)
          throw Error('StalePictureCropTarget');
      };
      guard();
      const content = snapshot.content as Record<string, unknown> | undefined;
      const capabilities = snapshot.capabilities as Record<string, unknown> | undefined;
      if (content?.readOnly === true || capabilities?.readOnly === true)
        return { state: 'unavailable', reason: 'ReadOnlyDocument' };
      if (
        !content ||
        !['hwp5', 'hwpx'].includes(String(content.format)) ||
        content.limited ||
        content.window
      )
        return { state: 'unavailable', reason: 'PictureCropRequiresFullDocument' };
      if (
        snapshot.nativeHistoryStats?.protocolVersion !== 2 ||
        !Number.isSafeInteger(snapshot.nativeHistoryRevision) ||
        snapshot.nativeHistoryRevision! < 0 ||
        snapshot.nativeHistoryRevision! >= 0xffffffff
      )
        return { state: 'unavailable', reason: 'HistoryProtocol2Required' };
      if (!runtime || !hasRuntimeAdmission(runtime, 'picture-crop-query'))
        return { state: 'unavailable', reason: 'UnsupportedPictureCropRuntime' };
      const ctx = context(token);
      let reply: RuntimeReply | undefined;
      let replyVerified = false;
      try {
        reply = await requestAtRuntimeAdmission(
          runtime,
          { kind: 'picture-crop-query', selector: selected },
          ctx,
          guard,
        );
        verifyReply(reply, ctx);
        if (reply.error) throw Error(reply.error);
        reply = freezeDTO(copyOwned(reply, true));
        replyVerified = true;
        guard();
        if (!hasRuntimeAdmission(runtime, 'picture-crop-query'))
          throw Error('UnsupportedPictureCropRuntime');
        if (reply.kind !== 'picture-crop-query') throw Error('MismatchedRuntimeReply');
        if (reply.pictureCrop === null)
          return {
            state: 'unavailable',
            reason: typeof reply.reason === 'string' ? reply.reason : 'PictureCropUnavailable',
          };
        const native = checkedPictureCropCapture(reply.pictureCrop);
        const observation = pictureCropObservation(native);
        if (
          observation.format !== content.format ||
          observation.section !== selected.section ||
          observation.pictureNode !== selected.pictureNode ||
          observation.historyRevision !== snapshot.nativeHistoryRevision
        )
          throw Error('PictureCropBindingMismatch');
        guard();
        const target = Object.freeze({}) as PictureCropTarget;
        pictureCropTargets.set(target, { state: snapshot, runtime, native, generation });
        return Object.freeze({
          state: 'available',
          target,
          observation,
        });
      } catch (error) {
        // A newer queued query may retire this publication before Native's reply arrives.
        // Only the exact returned key in this still-owned document/runtime may be released.
        if (replyVerified && reply?.kind === 'picture-crop-query' && reply.pictureCrop !== null) {
          try {
            const key = checkedPictureCropLease(
              Object.getOwnPropertyDescriptor(reply?.pictureCrop ?? {}, 'leaseKey')?.value,
            );
            const cleanupState = state;
            if (
              active === runtime &&
              cleanupState.status === 'ready' &&
              cleanupState.documentId === snapshot.documentId &&
              cleanupState.generation === snapshot.generation &&
              hasRuntimeAdmission(runtime, 'picture-crop-release')
            ) {
              const cleanupToken = cleanupState.token,
                cleanupContext = context(cleanupToken);
              const cleanupGuard = () => {
                requireReady(cleanupToken, true);
                if (state !== cleanupState || active !== runtime)
                  throw Error('StalePictureCropCleanup');
              };
              const cleaned = await requestAtRuntimeAdmission(
                runtime,
                { kind: 'picture-crop-release', leaseKey: key },
                cleanupContext,
                cleanupGuard,
              );
              verifyReply(cleaned, cleanupContext);
              if (cleaned.error) throw Error(cleaned.error);
            }
          } catch (cleanupError) {
            if (error && typeof error === 'object')
              Object.defineProperty(error, 'cropReleaseError', {
                value: String(cleanupError),
                configurable: true,
              });
          }
        }
        notifyError(error, ctx, false);
        throw error;
      }
    });
  }
  function releasePictureCrop(target: PictureCropTarget): Promise<void> {
    const owned = pictureCropTargets.get(target);
    pictureCropTargets.delete(target);
    return enqueue(async () => {
      if (!owned || active !== owned.runtime || state !== owned.state) return;
      const token = state.token;
      const guard = () => {
        requireReady(token, true);
        if (active !== owned.runtime || state !== owned.state)
          throw Error('StalePictureCropTarget');
      };
      if (hasRuntimeAdmission(active, 'picture-crop-release'))
        await readRequest(
          { kind: 'picture-crop-release', leaseKey: owned.native.leaseKey },
          token,
          guard,
          true,
        );
    });
  }
  type TextboxInsetsFormat = 'hwp5' | 'hwpx';
  type TextboxInsetsReceipt = {
    format: TextboxInsetsFormat;
    capture: HwpxTextboxInnerInsetsCapture;
    key: string;
    snapshot: EditorState;
    runtime: EditorRuntime;
    current: () => boolean;
  };
  const staleTextboxInsets = (format: TextboxInsetsFormat) =>
    Error(
      format === 'hwp5'
        ? 'StaleHwp5TextboxInnerInsetsCapture'
        : 'StaleHwpxTextboxInnerInsetsCapture',
    );
  let textboxInsetsReceipt: TextboxInsetsReceipt | undefined;
  const releaseTextboxInsetsKey = async (
    owned: Omit<TextboxInsetsReceipt, 'capture' | 'current'>,
  ) => {
    if (
      active !== owned.runtime ||
      state.documentId !== owned.snapshot.documentId ||
      state.generation !== owned.snapshot.generation
    )
      return false;
    const kind = owned.format + '-textbox-inner-insets-release';
    const reply = await readRequest({ kind, leaseKey: owned.key }, state.token, undefined, true);
    return reply.kind === kind && !reply.error;
  };
  const textboxInsetsCurrent = (owned: TextboxInsetsReceipt) =>
    state === owned.snapshot &&
    active === owned.runtime &&
    isTextboxInnerInsetsAvailable(state, owned.format) &&
    owned.current() === true;
  function isTextboxInnerInsetsCurrent(
    format: TextboxInsetsFormat,
    capture: HwpxTextboxInnerInsetsCapture,
  ) {
    try {
      const owned = textboxInsetsReceipt;
      return owned?.format === format && owned.capture === capture && textboxInsetsCurrent(owned);
    } catch {
      return false;
    }
  }
  function captureTextboxInnerInsets(
    format: TextboxInsetsFormat,
    input: HwpxTextboxInnerInsetsTarget,
    expected: StateToken,
    current: () => boolean,
  ): Promise<HwpxTextboxInnerInsetsCapture> {
    assertPublicMutation();
    const target = checkedHwpxDrawingDeletionTarget(input);
    const snapshot = state,
      runtime = active,
      token = copyOwned(expected);
    const matches =
      format === 'hwp5'
        ? matchesHwp5TextboxInnerInsetsProjection(
            snapshot.content as Hwp5TextboxInnerInsetsProjection | undefined,
            target,
          )
        : matchesHwpxTextboxInnerInsetsProjection(
            snapshot.content as HwpxTextboxInnerInsetsProjection | undefined,
            target,
          );
    const kind = format + '-textbox-inner-insets-capture';
    const guard = () => {
      requireReady(token, true);
      if (
        !matches ||
        state !== snapshot ||
        active !== runtime ||
        !isTextboxInnerInsetsAvailable(state, format) ||
        !hasRuntimeAdmission(runtime, kind) ||
        typeof current !== 'function' ||
        current() !== true
      )
        throw staleTextboxInsets(format);
    };
    return enqueue(async () => {
      guard();
      // A newer capture supersedes the previous selection's lease.
      const previous = textboxInsetsReceipt;
      textboxInsetsReceipt = undefined;
      if (previous) await releaseTextboxInsetsKey(previous).catch(() => {});
      const ctx = context(token);
      const reply = await requestAtRuntimeAdmission(runtime!, { kind, target }, ctx, guard);
      verifyReply(reply, ctx);
      if (reply.error) throw Error(reply.error);
      const raw = reply.capture as { schemaVersion?: unknown; leaseKey?: unknown } | undefined;
      const { leaseKey: key } = checkedHwpxPictureDeletionLease({
        schemaVersion: raw?.schemaVersion,
        leaseKey: raw?.leaseKey,
      });
      try {
        guard();
        const observed = checkedHwpxDrawingDeletionTarget(reply.target);
        if (
          reply.kind !== kind ||
          observed.section !== target.section ||
          observed.drawingNode !== target.drawingNode ||
          reply.captureRevision !== snapshot.nativeHistoryRevision ||
          reply.historyRevision !== snapshot.nativeHistoryRevision
        )
          throw Error(
            format === 'hwp5'
              ? 'Hwp5TextboxInnerInsetsBindingMismatch'
              : 'HwpxTextboxInnerInsetsBindingMismatch',
          );
        const { margins, width, height } = checkedHwpxTextboxInnerInsetsCapture(raw, format);
        const capture = Object.freeze({ margins, width, height }) as HwpxTextboxInnerInsetsCapture;
        textboxInsetsReceipt = { format, capture, key, snapshot, runtime: runtime!, current };
        return capture;
      } catch (error) {
        await releaseTextboxInsetsKey({ format, snapshot, runtime: runtime!, key }).catch(() => {});
        throw error;
      }
    });
  }
  function applyTextboxInnerInsets(
    format: TextboxInsetsFormat,
    capture: HwpxTextboxInnerInsetsCapture,
    input: HwpxTextboxInnerInsetsChange,
  ): Promise<CommandResult> {
    assertPublicMutation();
    const previous = textboxInsetsReceipt;
    if (!previous || previous.format !== format || previous.capture !== capture)
      throw staleTextboxInsets(format);
    const change = checkedHwpxTextboxInnerInsetsChange(input, previous.capture, format);
    return admit(async () => {
      const owned = textboxInsetsReceipt;
      if (!owned || owned.format !== format || owned.capture !== capture)
        throw staleTextboxInsets(format);
      textboxInsetsReceipt = undefined;
      const kind = format + '-textbox-inner-insets-apply';
      const guard = () => {
        if (!textboxInsetsCurrent(owned) || !hasRuntimeAdmission(owned.runtime, kind))
          throw staleTextboxInsets(format);
      };
      try {
        guard();
        const result = await mutate(
          { kind, leaseKey: owned.key, change },
          owned.snapshot.token,
          false,
          guard,
        );
        if (result.status === 'rejected-unapplied')
          await releaseTextboxInsetsKey(owned).catch(() => {});
        return result;
      } catch (error) {
        await releaseTextboxInsetsKey(owned).catch(() => {});
        throw error;
      }
    });
  }
  function releaseTextboxInnerInsets(
    format: TextboxInsetsFormat,
    capture: HwpxTextboxInnerInsetsCapture,
  ): Promise<boolean> {
    assertPublicMutation();
    return enqueue(async () => {
      const owned = textboxInsetsReceipt;
      if (!owned || owned.format !== format || owned.capture !== capture) return false;
      textboxInsetsReceipt = undefined;
      return releaseTextboxInsetsKey(owned);
    });
  }
  type EquationColorFormat = 'hwp5' | 'hwpx';
  type EquationColorReceipt = {
    format: EquationColorFormat;
    capture: Hwp5EquationColorCapture;
    key: string;
    snapshot: EditorState;
    runtime: EditorRuntime;
    current: () => boolean;
  };
  const colorError = (format: EquationColorFormat, prefix: string, suffix: string) =>
    Error(prefix + (format === 'hwp5' ? 'Hwp5' : 'Hwpx') + 'EquationColor' + suffix);
  let equationColorReceipt: EquationColorReceipt | undefined;
  const releaseEquationColorKey = async (
    owned: Omit<EquationColorReceipt, 'capture' | 'current'>,
  ) => {
    if (
      active !== owned.runtime ||
      state.documentId !== owned.snapshot.documentId ||
      state.generation !== owned.snapshot.generation
    )
      return false;
    const kind = owned.format + '-equation-color-release';
    const reply = await readRequest({ kind, leaseKey: owned.key }, state.token, undefined, true);
    return reply.kind === kind && !reply.error;
  };
  const equationColorCurrent = (owned: EquationColorReceipt) =>
    state === owned.snapshot &&
    active === owned.runtime &&
    isEquationColorAvailable(state, owned.format) &&
    owned.current() === true;
  function isEquationColorCurrent(format: EquationColorFormat, capture: Hwp5EquationColorCapture) {
    try {
      const owned = equationColorReceipt;
      return owned?.format === format && owned.capture === capture && equationColorCurrent(owned);
    } catch {
      return false;
    }
  }
  function captureEquationColor(
    format: EquationColorFormat,
    input: Hwp5EquationColorTarget,
    expected: StateToken,
    current: () => boolean,
  ): Promise<Hwp5EquationColorCapture> {
    assertPublicMutation();
    const target = checkedHwpxEquationDeletionTarget(input);
    const snapshot = state,
      runtime = active,
      token = copyOwned(expected);
    const matches = matchesHwpxEquationDeletionProjection(
      snapshot.content as HwpxEquationDeletionProjection | undefined,
      target,
    );
    const kind = format + '-equation-color-capture';
    const guard = () => {
      requireReady(token, true);
      if (
        !matches ||
        state !== snapshot ||
        active !== runtime ||
        !isEquationColorAvailable(state, format) ||
        !hasRuntimeAdmission(runtime, kind) ||
        typeof current !== 'function' ||
        current() !== true
      )
        throw colorError(format, 'Stale', 'Capture');
    };
    return enqueue(async () => {
      guard();
      // A newer capture supersedes the previous selection's lease.
      const previous = equationColorReceipt;
      equationColorReceipt = undefined;
      if (previous) await releaseEquationColorKey(previous).catch(() => {});
      const ctx = context(token);
      const reply = await requestAtRuntimeAdmission(runtime!, { kind, target }, ctx, guard);
      verifyReply(reply, ctx);
      if (reply.error) throw Error(reply.error);
      const raw = reply.capture as { schemaVersion?: unknown; lease?: unknown } | undefined;
      const { leaseKey: key } = checkedHwpxPictureDeletionLease({
        schemaVersion: raw?.schemaVersion,
        leaseKey: raw?.lease,
      });
      try {
        guard();
        const observed = checkedHwpxEquationDeletionTarget(reply.target);
        if (
          reply.kind !== kind ||
          observed.section !== target.section ||
          observed.equationNode !== target.equationNode ||
          reply.captureRevision !== snapshot.nativeHistoryRevision ||
          reply.historyRevision !== snapshot.nativeHistoryRevision
        )
          throw colorError(format, '', 'BindingMismatch');
        const observedColor =
          format === 'hwp5'
            ? checkedHwp5EquationColorCapture(raw)
            : checkedHwpxEquationColorCapture(raw);
        if (
          observedColor.section !== target.section ||
          observedColor.equationNode !== target.equationNode ||
          observedColor.historyRevision !== snapshot.nativeHistoryRevision
        )
          throw colorError(format, '', 'BindingMismatch');
        const capture = Object.freeze({
          colorRgb: observedColor.colorRgb,
        }) as Hwp5EquationColorCapture;
        equationColorReceipt = { format, capture, key, snapshot, runtime: runtime!, current };
        return capture;
      } catch (error) {
        await releaseEquationColorKey({ format, snapshot, runtime: runtime!, key }).catch(() => {});
        throw error;
      }
    });
  }
  function applyEquationColor(
    format: EquationColorFormat,
    capture: Hwp5EquationColorCapture,
    input: Hwp5EquationColorChange,
  ): Promise<CommandResult> {
    assertPublicMutation();
    const previous = equationColorReceipt;
    if (!previous || previous.format !== format || previous.capture !== capture)
      throw colorError(format, 'Stale', 'Capture');
    const change = checkedHwp5EquationColorChange(input, previous.capture, format);
    return admit(async () => {
      const owned = equationColorReceipt;
      if (!owned || owned.format !== format || owned.capture !== capture)
        throw colorError(format, 'Stale', 'Capture');
      equationColorReceipt = undefined;
      const kind = format + '-equation-color-apply';
      const guard = () => {
        if (!equationColorCurrent(owned) || !hasRuntimeAdmission(owned.runtime, kind))
          throw colorError(format, 'Stale', 'Capture');
      };
      try {
        guard();
        const result = await mutate(
          { kind, leaseKey: owned.key, change },
          owned.snapshot.token,
          false,
          guard,
        );
        if (result.status === 'rejected-unapplied')
          await releaseEquationColorKey(owned).catch(() => {});
        return result;
      } catch (error) {
        await releaseEquationColorKey(owned).catch(() => {});
        throw error;
      }
    });
  }
  function releaseEquationColor(
    format: EquationColorFormat,
    capture: Hwp5EquationColorCapture,
  ): Promise<boolean> {
    assertPublicMutation();
    return enqueue(async () => {
      const owned = equationColorReceipt;
      if (!owned || owned.format !== format || owned.capture !== capture) return false;
      equationColorReceipt = undefined;
      return releaseEquationColorKey(owned);
    });
  }
  type DrawingStrokeFormat = 'hwp5' | 'hwpx';
  type DrawingStrokeCapture =
    | HwpxDrawingOutlineColorCapture
    | DrawingOutlineWidthCapture
    | DrawingOutlineStyleCapture;
  type DrawingStrokeReceipt = {
    format: DrawingStrokeFormat;
    part: DrawingStrokePart;
    capture: DrawingStrokeCapture;
    key: string;
    snapshot: EditorState;
    runtime: EditorRuntime;
    current: () => boolean;
  };
  const drawingStrokeLabel = (format: DrawingStrokeFormat, part: DrawingStrokePart) =>
    (format === 'hwp5' ? 'Hwp5' : 'Hwpx') +
    {
      'outline-width': 'DrawingOutlineWidth',
      'outline-style': 'DrawingOutlineStyle',
      'outline-color': 'DrawingOutlineColor',
      'fill-color': 'DrawingFillColor',
    }[part];
  const drawingStrokeReceipts = new Map<DrawingStrokePart, DrawingStrokeReceipt>();
  const drawingStrokeKind = (
    format: DrawingStrokeFormat,
    part: DrawingStrokePart,
    step: 'capture' | 'apply' | 'release',
  ) => format + '-drawing-' + part + '-' + step;
  const releaseDrawingStrokeKey = async (
    owned: Omit<DrawingStrokeReceipt, 'capture' | 'current'>,
  ) => {
    if (
      active !== owned.runtime ||
      state.documentId !== owned.snapshot.documentId ||
      state.generation !== owned.snapshot.generation
    )
      return false;
    const kind = drawingStrokeKind(owned.format, owned.part, 'release');
    const reply = await readRequest({ kind, leaseKey: owned.key }, state.token, undefined, true);
    return reply.kind === kind && !reply.error;
  };
  const drawingStrokeCurrent = (owned: DrawingStrokeReceipt) =>
    state === owned.snapshot &&
    active === owned.runtime &&
    isDrawingStrokeEditAvailable(state, owned.format, owned.part) &&
    owned.current() === true;
  function isDrawingStrokeCurrent(
    format: DrawingStrokeFormat,
    part: DrawingStrokePart,
    capture: DrawingStrokeCapture,
  ) {
    try {
      const owned = drawingStrokeReceipts.get(part);
      return owned?.format === format && owned.capture === capture && drawingStrokeCurrent(owned);
    } catch {
      return false;
    }
  }
  function captureDrawingStroke(
    format: DrawingStrokeFormat,
    part: 'outline-width',
    input: HwpxDrawingOutlineColorTarget,
    expected: StateToken,
    current: () => boolean,
  ): Promise<DrawingOutlineWidthCapture>;
  function captureDrawingStroke(
    format: DrawingStrokeFormat,
    part: 'outline-style',
    input: HwpxDrawingOutlineColorTarget,
    expected: StateToken,
    current: () => boolean,
  ): Promise<DrawingOutlineStyleCapture>;
  function captureDrawingStroke(
    format: DrawingStrokeFormat,
    part: Extract<DrawingStrokePart, 'outline-color' | 'fill-color'>,
    input: HwpxDrawingOutlineColorTarget,
    expected: StateToken,
    current: () => boolean,
  ): Promise<HwpxDrawingOutlineColorCapture>;
  function captureDrawingStroke(
    format: DrawingStrokeFormat,
    part: DrawingStrokePart,
    input: HwpxDrawingOutlineColorTarget,
    expected: StateToken,
    current: () => boolean,
  ): Promise<DrawingStrokeCapture> {
    assertPublicMutation();
    const target = checkedHwpxDrawingDeletionTarget(input);
    const snapshot = state,
      runtime = active,
      token = copyOwned(expected);
    const channel =
      part === 'outline-width' ? 'width' : part === 'outline-style' ? 'style' : 'color';
    const projected =
      part === 'fill-color'
        ? format === 'hwp5'
          ? projectedHwp5DrawingFillColor(
              snapshot.content as Hwp5DrawingFillColorProjection | undefined,
              target,
            )
          : projectedHwpxDrawingFillColor(
              snapshot.content as HwpxDrawingFillColorProjection | undefined,
              target,
            )
        : format === 'hwp5'
          ? projectedHwp5DrawingOutlineColor(
              snapshot.content as Hwp5DrawingOutlineColorProjection | undefined,
              target,
              channel,
            )
          : projectedHwpxDrawingOutlineColor(
              snapshot.content as HwpxDrawingOutlineColorProjection | undefined,
              target,
              channel,
            );
    const kind = drawingStrokeKind(format, part, 'capture');
    const guard = () => {
      requireReady(token, true);
      if (
        projected === null ||
        state !== snapshot ||
        active !== runtime ||
        !isDrawingStrokeEditAvailable(state, format, part) ||
        !hasRuntimeAdmission(runtime, kind) ||
        typeof current !== 'function' ||
        current() !== true
      )
        throw Error('Stale' + drawingStrokeLabel(format, part) + 'Capture');
    };
    return enqueue(async () => {
      guard();
      // A newer capture supersedes the previous selection's lease.
      const previous = drawingStrokeReceipts.get(part);
      drawingStrokeReceipts.delete(part);
      if (previous) await releaseDrawingStrokeKey(previous).catch(() => {});
      const ctx = context(token);
      const reply = await requestAtRuntimeAdmission(runtime!, { kind, target }, ctx, guard);
      verifyReply(reply, ctx);
      if (reply.error) throw Error(reply.error);
      const raw = reply.capture as { schemaVersion?: unknown; lease?: unknown } | undefined;
      const { leaseKey: key } = checkedHwpxPictureDeletionLease({
        schemaVersion: raw?.schemaVersion,
        leaseKey: raw?.lease,
      });
      try {
        guard();
        const observed = checkedHwpxDrawingDeletionTarget(reply.target);
        if (
          reply.kind !== kind ||
          observed.section !== target.section ||
          observed.drawingNode !== target.drawingNode ||
          reply.captureRevision !== snapshot.nativeHistoryRevision ||
          reply.historyRevision !== snapshot.nativeHistoryRevision
        )
          throw Error(drawingStrokeLabel(format, part) + 'BindingMismatch');
        const native =
          part === 'outline-style'
            ? checkedDrawingOutlineStyleCapture(raw)
            : part === 'outline-width'
              ? checkedDrawingOutlineWidthCapture(raw)
              : checkedHwpxDrawingOutlineColorCapture(raw);
        if (
          native.section !== target.section ||
          native.drawingNode !== target.drawingNode ||
          native.historyRevision !== snapshot.nativeHistoryRevision ||
          ('style' in native
            ? native.style !== drawingOutlineStyleForDisplayId(projected)
            : ('width' in native ? native.width : native.colorRgb) !== projected)
        )
          throw Error(drawingStrokeLabel(format, part) + 'BindingMismatch');
        const capture =
          'style' in native
            ? (Object.freeze({ style: native.style }) as DrawingOutlineStyleCapture)
            : 'width' in native
              ? (Object.freeze({
                  width: native.width,
                  maxWidth: native.maxWidth,
                }) as DrawingOutlineWidthCapture)
              : (Object.freeze({ colorRgb: native.colorRgb }) as HwpxDrawingOutlineColorCapture);
        drawingStrokeReceipts.set(part, {
          format,
          part,
          capture,
          key,
          snapshot,
          runtime: runtime!,
          current,
        });
        return capture;
      } catch (error) {
        await releaseDrawingStrokeKey({ format, part, snapshot, runtime: runtime!, key }).catch(
          () => {},
        );
        throw error;
      }
    });
  }
  function applyDrawingStroke(
    format: DrawingStrokeFormat,
    part: DrawingStrokePart,
    capture: DrawingStrokeCapture,
    input: HwpxDrawingOutlineColorChange | DrawingOutlineWidthChange | DrawingOutlineStyleChange,
  ): Promise<CommandResult> {
    assertPublicMutation();
    const previous = drawingStrokeReceipts.get(part);
    if (!previous || previous.format !== format || previous.capture !== capture)
      throw Error('Stale' + drawingStrokeLabel(format, part) + 'Capture');
    const change =
      'style' in previous.capture
        ? checkedDrawingOutlineStyleChange(input, previous.capture)
        : 'width' in previous.capture
          ? checkedDrawingOutlineWidthChange(input, previous.capture)
          : checkedHwpxDrawingOutlineColorChange(input, previous.capture, part === 'fill-color');
    return admit(async () => {
      const owned = drawingStrokeReceipts.get(part);
      if (!owned || owned.format !== format || owned.capture !== capture)
        throw Error('Stale' + drawingStrokeLabel(format, part) + 'Capture');
      drawingStrokeReceipts.delete(part);
      const kind = drawingStrokeKind(format, part, 'apply');
      const guard = () => {
        if (!drawingStrokeCurrent(owned) || !hasRuntimeAdmission(owned.runtime, kind))
          throw Error('Stale' + drawingStrokeLabel(format, part) + 'Capture');
      };
      try {
        guard();
        const result = await mutate(
          { kind, leaseKey: owned.key, change },
          owned.snapshot.token,
          false,
          guard,
        );
        if (result.status === 'rejected-unapplied')
          await releaseDrawingStrokeKey(owned).catch(() => {});
        return result;
      } catch (error) {
        await releaseDrawingStrokeKey(owned).catch(() => {});
        throw error;
      }
    });
  }
  function releaseDrawingStroke(
    format: DrawingStrokeFormat,
    part: DrawingStrokePart,
    capture: DrawingStrokeCapture,
  ): Promise<boolean> {
    assertPublicMutation();
    return enqueue(async () => {
      const owned = drawingStrokeReceipts.get(part);
      if (!owned || owned.format !== format || owned.capture !== capture) return false;
      drawingStrokeReceipts.delete(part);
      return releaseDrawingStrokeKey(owned);
    });
  }
  type TableCaptionSideFormat = 'hwp5' | 'hwpx';
  type TableCaptionSideReceipt = {
    format: TableCaptionSideFormat;
    lateral: boolean;
    capture: HwpxTableCaptionSideCapture | TableCaptionLateralCapture;
    key: string;
    snapshot: EditorState;
    runtime: EditorRuntime;
    current: () => boolean;
  };
  const tableCaptionLabel = (format: TableCaptionSideFormat, lateral: boolean) =>
    (format === 'hwp5' ? 'Hwp5' : 'Hwpx') + (lateral ? 'TableCaptionLateral' : 'TableCaptionSide');
  const staleTableCaptionSide = (format: TableCaptionSideFormat, lateral: boolean) =>
    Error('Stale' + tableCaptionLabel(format, lateral) + 'Capture');
  const tableCaptionReceipts = new Map<boolean, TableCaptionSideReceipt>();
  const captionKind = (
    format: TableCaptionSideFormat,
    lateral: boolean,
    phase: 'capture' | 'apply' | 'release',
  ) => format + '-table-caption-' + (lateral ? 'lateral' : 'side') + '-' + phase;
  const releaseTableCaptionSideKey = async (
    owned: Omit<TableCaptionSideReceipt, 'capture' | 'current'>,
  ) => {
    if (
      active !== owned.runtime ||
      state.documentId !== owned.snapshot.documentId ||
      state.generation !== owned.snapshot.generation
    )
      return false;
    const kind = captionKind(owned.format, owned.lateral, 'release');
    const reply = await readRequest({ kind, leaseKey: owned.key }, state.token, undefined, true);
    return reply.kind === kind && !reply.error;
  };
  const tableCaptionSideCurrent = (owned: TableCaptionSideReceipt) =>
    state === owned.snapshot &&
    active === owned.runtime &&
    isTableCaptionSideAvailable(state, owned.format, owned.lateral) &&
    owned.current() === true;
  function isTableCaptionSideCurrent(
    format: TableCaptionSideFormat,
    lateral: boolean,
    capture: HwpxTableCaptionSideCapture | TableCaptionLateralCapture,
  ) {
    try {
      const owned = tableCaptionReceipts.get(lateral);
      return (
        owned?.format === format && owned.capture === capture && tableCaptionSideCurrent(owned)
      );
    } catch {
      return false;
    }
  }
  function captureTableCaptionSide(
    format: TableCaptionSideFormat,
    lateral: boolean,
    input: HwpxTableCaptionSideTarget,
    expected: StateToken,
    current: () => boolean,
  ): Promise<HwpxTableCaptionSideCapture | TableCaptionLateralCapture> {
    assertPublicMutation();
    const target = checkedHwpxTableCaptionSideTarget(input);
    const snapshot = state,
      runtime = active,
      token = copyOwned(expected);
    const projected = (lateral ? projectedTableCaptionLateral : projectedHwpxTableCaption)(
      snapshot.content as HwpxTableCaptionSideProjection | undefined,
      target,
      format,
    );
    const kind = captionKind(format, lateral, 'capture');
    const guard = () => {
      requireReady(token, true);
      if (
        !projected ||
        state !== snapshot ||
        active !== runtime ||
        !isTableCaptionSideAvailable(state, format, lateral) ||
        !hasRuntimeAdmission(runtime, kind) ||
        typeof current !== 'function' ||
        current() !== true
      )
        throw staleTableCaptionSide(format, lateral);
    };
    return enqueue(async () => {
      guard();
      // A newer capture supersedes the previous selection's lease.
      const previous = tableCaptionReceipts.get(lateral);
      tableCaptionReceipts.delete(lateral);
      if (previous) await releaseTableCaptionSideKey(previous).catch(() => {});
      const ctx = context(token);
      const reply = await requestAtRuntimeAdmission(runtime!, { kind, target }, ctx, guard);
      verifyReply(reply, ctx);
      if (reply.error) throw Error(reply.error);
      const raw = reply.capture as { schemaVersion?: unknown; lease?: unknown } | undefined;
      const { leaseKey: key } = checkedHwpxPictureDeletionLease({
        schemaVersion: raw?.schemaVersion,
        leaseKey: raw?.lease,
      });
      try {
        guard();
        const observed = checkedHwpxTableCaptionSideTarget(reply.target);
        if (
          reply.kind !== kind ||
          observed.section !== target.section ||
          observed.tableNode !== target.tableNode ||
          reply.captureRevision !== snapshot.nativeHistoryRevision ||
          reply.historyRevision !== snapshot.nativeHistoryRevision
        )
          throw Error(tableCaptionLabel(format, lateral) + 'BindingMismatch');
        const native = lateral
          ? checkedHwpxTableCaptionLateralCapture(raw)
          : checkedHwpxTableCaptionSideCapture(raw);
        if (
          native.section !== target.section ||
          native.tableNode !== target.tableNode ||
          native.historyRevision !== snapshot.nativeHistoryRevision ||
          native.captionNode !== projected?.captionNode ||
          native.side !== projected.side
        )
          throw Error(tableCaptionLabel(format, lateral) + 'BindingMismatch');
        const capture = Object.freeze({
          captionNode: native.captionNode,
          side: native.side,
        }) as HwpxTableCaptionSideCapture | TableCaptionLateralCapture;
        tableCaptionReceipts.set(lateral, {
          format,
          lateral,
          capture,
          key,
          snapshot,
          runtime: runtime!,
          current,
        });
        return capture;
      } catch (error) {
        await releaseTableCaptionSideKey({
          format,
          lateral,
          snapshot,
          runtime: runtime!,
          key,
        }).catch(() => {});
        throw error;
      }
    });
  }
  function applyTableCaptionSide(
    format: TableCaptionSideFormat,
    lateral: boolean,
    capture: HwpxTableCaptionSideCapture | TableCaptionLateralCapture,
    input: HwpxTableCaptionSideChange | TableCaptionLateralChange,
  ): Promise<CommandResult> {
    assertPublicMutation();
    const previous = tableCaptionReceipts.get(lateral);
    if (!previous || previous.format !== format || previous.capture !== capture)
      throw staleTableCaptionSide(format, lateral);
    const change = lateral
      ? checkedHwpxTableCaptionLateralChange(input, previous.capture as TableCaptionLateralCapture)
      : checkedHwpxTableCaptionSideChange(input, previous.capture as HwpxTableCaptionSideCapture);
    return admit(async () => {
      const owned = tableCaptionReceipts.get(lateral);
      if (!owned || owned.format !== format || owned.capture !== capture)
        throw staleTableCaptionSide(format, lateral);
      tableCaptionReceipts.delete(lateral);
      const kind = captionKind(format, lateral, 'apply');
      const guard = () => {
        if (!tableCaptionSideCurrent(owned) || !hasRuntimeAdmission(owned.runtime, kind))
          throw staleTableCaptionSide(format, lateral);
      };
      try {
        guard();
        const result = await mutate(
          { kind, leaseKey: owned.key, change },
          owned.snapshot.token,
          false,
          guard,
        );
        if (result.status === 'rejected-unapplied')
          await releaseTableCaptionSideKey(owned).catch(() => {});
        return result;
      } catch (error) {
        await releaseTableCaptionSideKey(owned).catch(() => {});
        throw error;
      }
    });
  }
  function releaseTableCaptionSide(
    format: TableCaptionSideFormat,
    lateral: boolean,
    capture: HwpxTableCaptionSideCapture | TableCaptionLateralCapture,
  ): Promise<boolean> {
    assertPublicMutation();
    return enqueue(async () => {
      const owned = tableCaptionReceipts.get(lateral);
      if (!owned || owned.format !== format || owned.capture !== capture) return false;
      tableCaptionReceipts.delete(lateral);
      return releaseTableCaptionSideKey(owned);
    });
  }
  function getObjectGeometry(
    selector: ObjectGeometrySelector,
    options: { token?: StateToken } = {},
  ): Promise<ObjectGeometryRead> {
    assertPublicMutation();
    const snapshot = state;
    const selected = checkedObjectGeometrySelector(selector);
    const settings = copyOwned(options);
    if (
      !settings ||
      typeof settings !== 'object' ||
      Array.isArray(settings) ||
      Object.keys(settings).some((key) => key !== 'token')
    )
      throw Error('InvalidObjectGeometryOptions');
    const token = copyOwned(settings.token ?? snapshot.token);
    if (state !== snapshot) throw Error('StaleObjectGeometryTarget');
    return enqueue(async () => {
      requireReady(token, true);
      if (state !== snapshot) throw Error('StaleObjectGeometryTarget');
      const guard = () => {
        requireReady(token, true);
        if (state !== snapshot) throw Error('StaleObjectGeometryTarget');
      };
      if (
        (snapshot.content as any)?.readOnly === true ||
        (snapshot.capabilities as any)?.readOnly === true
      )
        return { state: 'unavailable', reason: 'ReadOnlyDocument' };
      if (snapshot.nativeHistoryStats?.protocolVersion !== 2)
        return { state: 'unavailable', reason: 'HistoryProtocol2Required' };
      if (!hasRuntimeAdmission(active, 'object-geometry-query'))
        return { state: 'unavailable', reason: 'UnsupportedObjectGeometryRuntime' };
      const reply = await readRequest(
        { kind: 'object-geometry-query', selector: selected },
        token,
        guard,
        true,
      );
      guard();
      if (reply.geometry === null)
        return {
          state: 'unavailable',
          reason: typeof reply.reason === 'string' ? reply.reason : 'ObjectGeometryUnavailable',
        };
      const native = checkedObjectGeometryObservation(reply.geometry);
      if (
        native.selector.kind !== selected.kind ||
        native.selector.section !== selected.section ||
        native.selector.node !== selected.node ||
        native.format !== (state.content as any)?.format ||
        native.historyRevision !== state.nativeHistoryRevision
      )
        throw Error('StaleObjectGeometryBinding');
      guard();
      const target = Object.freeze({}) as ObjectGeometryTarget;
      objectGeometryTargets.set(target, { state: snapshot, native });
      return Object.freeze({ state: 'available', target, observation: native });
    });
  }
  function getHwp5EquationScript(
    selector: Hwp5EquationScriptSelector,
    options: { token?: StateToken } = {},
  ): Promise<Hwp5EquationScriptRead> {
    assertPublicMutation();
    const request = ++hwp5EquationCaptureRequest;
    activeHwp5EquationTarget = undefined;
    const selected = hwp5EquationScriptSelector(selector),
      settings = copyOwned(options);
    if (
      !settings ||
      typeof settings !== 'object' ||
      Array.isArray(settings) ||
      Object.keys(settings).some((k) => k !== 'token') ||
      settings.token === null
    )
      throw Error('InvalidHwp5EquationScriptOptions');
    const snapshot = state,
      token = copyOwned(settings.token ?? snapshot.token);
    return enqueue(async () => {
      requireReady(token, true);
      if (state !== snapshot || request !== hwp5EquationCaptureRequest)
        throw Error('StaleHwp5EquationScriptTarget');
      if (!hwp5EquationScriptAvailability(state).enabled)
        return { state: 'unavailable' as const, reason: 'Hwp5EquationScriptEditUnavailable' };
      const guard = () => {
        requireReady(token, true);
        if (state !== snapshot || request !== hwp5EquationCaptureRequest)
          throw Error('StaleHwp5EquationScriptTarget');
        assertHwp5EquationScriptSelection(state, selected);
      };
      guard();
      if (!hasRuntimeAdmission(active, 'hwp5-equation-script-capture'))
        throw Error('UnsupportedAtomicRuntime');
      const reply = await readRequest(
        { kind: 'hwp5-equation-script-capture', ...selected },
        token,
        guard,
        true,
      );
      guard();
      const capture = checkedHwp5EquationScriptCapture(
        reply.equationScriptCapture,
        selected,
        snapshot.nativeHistoryRevision!,
      );
      const target = Object.freeze({}) as Hwp5EquationScriptTarget;
      hwp5EquationTargets.set(target, {
        state: snapshot,
        selector: selected,
        leaseKey: capture.leaseKey,
      });
      activeHwp5EquationTarget = target;
      return Object.freeze({
        state: 'available' as const,
        target,
        selector: selected,
        script: capture.script,
        historyRevision: snapshot.nativeHistoryRevision!,
      });
    });
  }
  function releaseHwp5EquationScript(target: Hwp5EquationScriptTarget): Promise<boolean> {
    assertPublicMutation();
    const record = hwp5EquationTargets.get(target);
    hwp5EquationTargets.delete(target);
    if (activeHwp5EquationTarget === target) activeHwp5EquationTarget = undefined;
    if (!record) return Promise.resolve(false);
    return enqueue(async () => {
      if (
        !active ||
        state.status !== 'ready' ||
        state.editorId !== record.state.editorId ||
        state.documentId !== record.state.documentId ||
        state.generation !== record.state.generation ||
        !hasRuntimeAdmission(active, 'hwp5-equation-script-close')
      )
        return false;
      const reply = await readRequest(
        { kind: 'hwp5-equation-script-close', leaseKey: record.leaseKey },
        state.token,
      );
      return reply.released === true;
    });
  }
  function getPageRestarts(
    options: { token?: StateToken; section?: number } = {},
  ): Promise<PageRestartRead> {
    assertPublicMutation();
    const settings = copyOwned(options);
    if (
      !settings ||
      typeof settings !== 'object' ||
      Array.isArray(settings) ||
      Object.keys(settings).some((k) => !['token', 'section'].includes(k)) ||
      settings.token === null ||
      (settings.section !== undefined &&
        (!Number.isSafeInteger(settings.section) ||
          settings.section < 0 ||
          settings.section > 0xffffffff ||
          Object.is(settings.section, -0)))
    )
      throw Error('InvalidPageRestartOptions');
    const token = copyOwned(settings.token ?? state.token);
    return enqueue(async () => {
      requireReady(token, true);
      const before = state,
        content = state.content as Record<string, unknown> | undefined;
      if (
        (content?.format !== 'hwp5' && content?.format !== 'hwpx') ||
        content?.readOnly ||
        content?.limited ||
        content?.window ||
        (state.capabilities as Record<string, unknown> | undefined)?.readOnly ||
        state.historyRecoveryRequired ||
        state.nativeHistoryStats?.protocolVersion !== 2
      )
        return { state: 'unavailable' as const, reason: 'PageRestartEditUnavailable' };
      const guard = () => {
        requireReady(token, true);
        if (state !== before) throw Error('StalePageRestartTarget');
      };
      if (!hasRuntimeAdmission(active, 'page-restarts-query'))
        throw Error('UnsupportedAtomicRuntime');
      const reply = await readRequest({ kind: 'page-restarts-query' }, token, guard, true);
      guard();
      const inventory = checkedPageRestartInventory(
        reply.pageRestarts,
        content.format,
        before.nativeHistoryRevision,
      );
      const entries = inventory.entries
        .filter((row) => settings.section === undefined || row.section === settings.section)
        .map((row) => {
          const target = Object.freeze({}) as PageRestartTarget;
          pageRestartTargets.set(target, { state: before, leaseKey: row.leaseKey });
          return Object.freeze({
            target,
            section: row.section,
            controlNode: row.controlNode,
            paragraph: row.paragraph,
            number: row.number,
          });
        });
      return Object.freeze({
        state: 'available',
        format: inventory.format,
        entries: Object.freeze(entries),
        unavailable: Object.freeze(
          inventory.unavailable
            .filter((row) => settings.section === undefined || row.section === settings.section)
            .map((row) => Object.freeze(row)),
        ),
      });
    });
  }
  function getPageSettings(
    options: { token?: StateToken; section?: number } = {},
  ): Promise<PageSettingsRead> {
    assertPublicMutation();
    const settings = copyOwned(options);
    if (
      !settings ||
      typeof settings !== 'object' ||
      Array.isArray(settings) ||
      Object.keys(settings).some((k) => !['token', 'section'].includes(k)) ||
      settings.token === null ||
      (settings.section !== undefined &&
        (!Number.isInteger(settings.section) || settings.section < 0))
    )
      throw Error('InvalidPageSettingsOptions');
    const token = copyOwned(settings.token ?? state.token);
    return enqueue(async () => {
      requireReady(token, true);
      if (!['hwpx', 'hwp5'].includes((state.content as any)?.format))
        return { state: 'unavailable', reason: 'PageSettingsWriteUnavailable' };
      if (
        (state.content as any)?.readOnly === true ||
        (state.capabilities as any)?.readOnly === true
      )
        return { state: 'unavailable', reason: 'ReadOnlyDocument' };
      const before = state;
      const guard = () => {
        requireReady(token, true);
        if (state !== before) throw Error('StalePageSettingsTarget');
      };
      if (!hasRuntimeAdmission(active, 'page-settings-capabilities'))
        throw Error('UnsupportedAtomicRuntime');
      const reply = await readRequest({ kind: 'page-settings-capabilities' }, token, guard, true);
      guard();
      const native = checkedPageSettingsCapabilities(reply.pageSettings);
      if (native.binding.revision !== state.nativeHistoryRevision)
        throw Error('StalePageSettingsBinding');
      const selection = state.selection as any;
      const section =
        settings.section ?? (Number.isInteger(selection?.section) ? selection.section : null);
      if (section !== null && !native.sections.some((r) => r.section === section))
        throw Error('InvalidPageSettingsSection');
      const target = Object.freeze({}) as PageSettingsTarget;
      pageSettingsTargets.set(target, {
        state: before,
        native: freezeDTO(copyOwned(native)),
        section,
      });
      return freezeDTO({
        state: 'available',
        target,
        currentSection: section,
        sections: native.sections.map((r) => ({
          section: r.section,
          source: pageSettingsSource(native, r),
          reason: r.reason,
        })),
      }) as PageSettingsRead;
    });
  }
  function listParagraphBulletDefinitions(
    options: ParagraphBulletDefinitionsOptions = {},
  ): Promise<ParagraphBulletDefinitions> {
    assertPublicMutation();
    const settings = copyOwned(options);
    if (
      !settings ||
      typeof settings !== 'object' ||
      Array.isArray(settings) ||
      Object.keys(settings).some((key) => key !== 'token') ||
      settings.token === null
    )
      throw Error('InvalidParagraphBulletDefinitionsOptions');
    const token = copyOwned(settings.token ?? state.token);
    return enqueue(async () => {
      requireReady(token, true);
      const before = state;
      const guard = () => {
        requireReady(token, true);
        if (state !== before) throw Error('StaleParagraphBulletDefinitions');
      };
      const reply = await readRequest({ kind: 'paragraph-bullet-definitions' }, token, guard);
      guard();
      return freezeDTO(
        checkedParagraphBulletDefinitions(reply.bulletDefinitions),
      ) as ParagraphBulletDefinitions;
    });
  }
  /** The bookmarks of the document in the order of its text. */
  function listBookmarks(): Promise<readonly Bookmark[]> {
    assertPublicMutation();
    const { token } = state;
    return enqueue(async () => {
      const guard = () => requireReady(token, true);
      guard();
      const reply = await readRequest({ kind: 'bookmarks' }, token, guard);
      return freezeDTO(checkedBookmarks(reply.bookmarks)) as readonly Bookmark[];
    });
  }
  function listNamedFields(options: NamedFieldOptions = {}): Promise<NamedFieldInventory> {
    assertPublicMutation();
    const token = namedFieldToken(options);
    return enqueue(() => readNamedFieldInventory(token));
  }
  function readNamedField(
    selector: NamedFieldSelector,
    options: NamedFieldOptions = {},
  ): Promise<NamedFieldResolution> {
    assertPublicMutation();
    const owned = checkedNamedFieldSelector(copyOwned(selector));
    const token = namedFieldToken(options);
    return enqueue(async () => resolveNamedField(await readNamedFieldInventory(token), owned));
  }
  function readNamedFieldParameters(
    selector: NamedFieldSelector,
    options: NamedFieldOptions = {},
  ): Promise<NamedFieldParametersRead> {
    assertPublicMutation();
    const owned = checkedNamedFieldSelector(copyOwned(selector));
    const token = namedFieldToken(options);
    return enqueue(async () => {
      requireReady(token, true);
      if ((state.content as any)?.format !== 'hwpx') throw Error('NamedFieldParametersUnavailable');
      const resolved = resolveNamedField(await readNamedFieldInventory(token), owned);
      if (resolved.status !== 'found') return resolved;
      const before = state;
      const guard = () => {
        requireReady(token, true);
        if (state.stateVersion !== before.stateVersion) throw Error('StaleNamedFieldSelection');
      };
      const reply = await readRequest(
        {
          kind: 'named-field-parameters',
          id: resolved.field.id,
          name: owned.name,
          occurrence: owned.occurrence,
        },
        token,
        guard,
      );
      guard();
      const value = reply.namedFieldParameters as {
        parameters: NamedFieldParameters;
        canEdit: boolean;
      };
      if (!value || typeof value.canEdit !== 'boolean') throw Error('InvalidNamedFieldParameters');
      const parameters = checkedNamedFieldParameterValues(value.parameters);
      return freezeDTO({
        status: 'found' as const,
        field: resolved.field,
        parameters,
        canEdit:
          value.canEdit &&
          resolved.field.canSetValue === true &&
          (state.content as any)?.readOnly !== true &&
          (state.capabilities as any)?.readOnly !== true,
        token,
        selectionVersion: before.stateVersion,
      });
    });
  }
  function moveToNamedField(
    selector: NamedFieldSelector,
    options: NamedFieldOptions = {},
  ): Promise<NamedFieldNavigation> {
    assertPublicMutation();
    const owned = checkedNamedFieldSelector(copyOwned(selector));
    const token = namedFieldToken(options);
    return admit(async () => {
      const inventory = await readNamedFieldInventory(token);
      requireReady(token, true);
      const result = resolveNamedField(inventory, owned);
      if (result.status !== 'found') return result;
      const { field } = result;
      if (!field.target) return { status: 'unavailable', field };
      validateSelection(field.target, state);
      install({ selection: field.target });
      return { status: 'moved', field, state };
    });
  }
  function historyCommand(
    command: EditorCommand<HistoryPayload>,
    token?: StateToken,
  ): Promise<CommandResult> {
    assertPublicMutation();
    const explicit = token === undefined ? undefined : copyOwned(token),
      handlers = registry.capture(command);
    return admit(() =>
      execute({ ...capture(command, { token: explicit ?? state.token }), handlers }),
    );
  }
  async function readRequest(
    message: RuntimeMessage,
    token: StateToken,
    guard: () => void = () => {},
    admitted = false,
  ): Promise<RuntimeReply> {
    guard();
    requireReady(token, true);
    const ctx = context(token);
    try {
      const reply = admitted
        ? await requestAtRuntimeAdmission(active!, message, ctx, guard)
        : await active!.request(message, ctx);
      verifyReply(reply, ctx);
      if (reply.error) throw Error(reply.error);
      assertLive();
      guard();
      return freezeDTO(copyOwned(reply, true));
    } catch (error) {
      notifyError(error, ctx, false, true);
      throw error;
    }
  }
  function hostFormattingWritable(): boolean {
    try {
      writePolicy.assertWritable();
      return true;
    } catch (error) {
      if (error instanceof Error && error.message === 'ReadOnlyDocument') return false;
      throw error;
    }
  }
  function checkedFormattingQuery(input: unknown): FormattingQueryResult {
    const v = input as FormattingQueryResult;
    if (
      v?.schemaVersion !== 1 ||
      typeof v.binding?.session !== 'string' ||
      !v.binding.session ||
      !Array.isArray(v.targets) ||
      v.targets.length !== 1 ||
      typeof v.targets[0]?.ref !== 'string' ||
      !v.targets[0].ref ||
      !Array.isArray(v.observations?.perTarget) ||
      v.observations.perTarget.length !== 1 ||
      v.observations.perTarget[0].ref !== v.targets[0].ref ||
      !v.observations.aggregate
    )
      throw Error('MalformedFormattingQuery');
    if (
      v.binding.revision !== null &&
      (!Number.isSafeInteger(v.binding.revision) ||
        v.binding.revision < 0 ||
        v.binding.revision >= 0xffffffff)
    )
      throw Error('InvalidFormattingBinding');
    for (const fields of [v.observations.aggregate, v.observations.perTarget[0].fields]) {
      if (!fields || typeof fields !== 'object' || Array.isArray(fields))
        throw Error('MalformedFormattingQuery');
      for (const observation of Object.values(fields)) {
        const o = observation as Record<string, unknown> | null;
        if (
          !o ||
          typeof o.state !== 'string' ||
          !['known', 'mixed', 'unknown', 'unavailable'].includes(o.state) ||
          typeof o.writable !== 'boolean' ||
          (!o.writable && typeof o.writeUnavailableReason !== 'string') ||
          ((o.state === 'unknown' || o.state === 'unavailable') && typeof o.reason !== 'string') ||
          (o.state === 'known' && !Object.hasOwn(o, 'value')) ||
          (o.unit !== undefined && typeof o.unit !== 'string')
        )
          throw Error('MalformedFormattingQuery');
      }
    }
    if (!hostFormattingWritable()) {
      const observe = (fields: typeof v.observations.aggregate) =>
        Object.fromEntries(
          Object.entries(fields).map(([key, o]) => [
            key,
            o.writable
              ? { ...o, writable: false as const, writeUnavailableReason: 'ReadOnlyDocument' }
              : o,
          ]),
        );
      return freezeDTO(
        copyOwned(
          {
            ...v,
            observations: {
              perTarget: v.observations.perTarget.map((row) => ({
                ...row,
                fields: observe(row.fields),
              })),
              aggregate: observe(v.observations.aggregate),
            },
          },
          true,
        ),
      );
    }
    return freezeDTO(copyOwned(v, true));
  }
  async function readFormattingCapabilities(
    token: StateToken,
    guard: () => void = () => {},
  ): Promise<FormattingCapabilities> {
    requireReady(token, true);
    if (!hasRuntimeAdmission(active))
      return Object.freeze({ atomic: false, reason: 'UnsupportedAtomicRuntime' });
    const ready = () => {
      requireReady(token, true);
      guard();
    };
    const reply = await readRequest({ kind: 'formatting-capabilities' }, token, ready, true);
    const cap = reply.formattingCapabilities as FormattingCapabilities | undefined;
    if (cap?.atomic === false && typeof cap.reason === 'string')
      return freezeDTO(copyOwned(cap, true));
    if (
      cap?.atomic !== true ||
      cap.schemaVersion !== 1 ||
      cap.coordinateSpace !== 'native-source-utf16' ||
      cap.requiresHistoryProtocol !== 2 ||
      cap.format !== (state.content as { format?: string }).format ||
      typeof cap.binding?.session !== 'string' ||
      !cap.binding.session ||
      !cap.fields ||
      !cap.limits
    )
      throw Error('MalformedFormattingCapabilities');
    if (
      cap.binding.revision !== null &&
      (!Number.isSafeInteger(cap.binding.revision) ||
        cap.binding.revision < 0 ||
        cap.binding.revision >= 0xffffffff)
    )
      throw Error('InvalidFormattingBinding');
    for (const n of [
      'requestBytes',
      'replyBytes',
      'targets',
      'ranges',
      'commands',
      'fontNameBytes',
      'projectionBytes',
    ] as const)
      if (!Number.isSafeInteger(cap.limits[n]) || cap.limits[n] <= 0)
        throw Error('MalformedFormattingCapabilities');
    const fence: SelectionAdmissionFence = Object.freeze({
      version: 1,
      commands: Object.freeze(['APPLY_FORMATTING_PATCH'] as const),
      epoch: 'stateVersion',
    });
    const fields = hostFormattingWritable()
      ? cap.fields
      : Object.fromEntries(
          Object.entries(cap.fields).map(([key, field]) => [
            key,
            field.writable
              ? { ...field, writable: false, writeUnavailableReason: 'ReadOnlyDocument' }
              : field,
          ]),
        );
    return freezeDTO(
      copyOwned(
        {
          ...cap,
          fields,
          ...(hasRuntimeAdmission(active) ? { selectionAdmissionFence: fence } : {}),
        },
        true,
      ),
    );
  }
  async function readSourceTableCellSplitCapability(
    token: StateToken,
    guard: () => void,
  ): Promise<SourceTableCellSplitCapabilities> {
    if (!active || !hasRuntimeAdmission(active))
      return { available: false, reason: 'UnsupportedAtomicRuntime' };
    const ctx = context(token);
    const reply = await requestAtRuntimeAdmission(
      active,
      { kind: 'source-table-cell-split-capabilities' },
      ctx,
      guard,
    );
    verifyReply(reply, ctx);
    guard();
    if (reply.kind !== 'source-table-cell-split-capabilities')
      throw Error('InvalidSourceTableSplitCapabilities');
    if (reply.error) {
      if (
        [
          'SourceTableCellSplitUnavailable',
          'HistoryNotEnabled',
          'HistoryProtocolRequired',
        ].includes(reply.error)
      )
        return { available: false, reason: reply.error };
      throw Error(reply.error);
    }
    const cap = decodeSourceTableCellSplitCapability(reply.capabilities);
    if (
      cap.format !== (state.content as { format?: string })?.format ||
      cap.binding.revision !== state.nativeHistoryRevision ||
      (cap.format === 'hwp5' &&
        cap.sourceProfile !==
          (state.content as { sourceTableCellSplitProfile?: string })?.sourceTableCellSplitProfile)
    )
      throw Error('StaleSourceTableSplitBinding');
    return Object.freeze({ available: true as const, ...cap });
  }
  function getSourceTableCellSplitCapabilities(
    options: { token?: StateToken } = {},
  ): Promise<SourceTableCellSplitCapabilities> {
    assertPublicMutation();
    const settings = copyOwned(options);
    if (
      !settings ||
      typeof settings !== 'object' ||
      Array.isArray(settings) ||
      settings.token === null ||
      Object.keys(settings).some((key) => key !== 'token')
    )
      throw Error('InvalidSourceTableSplitCapabilities');
    const token = copyOwned(settings.token ?? state.token);
    return enqueue(() =>
      readSourceTableCellSplitCapability(token, () => requireReady(token, true)),
    );
  }
  async function readDocumentInsertCapability(token: StateToken, guard: () => void) {
    if (!active || !hasRuntimeAdmission(active))
      return { available: false as const, reason: 'UnsupportedAtomicRuntime' };
    const ctx = context(token);
    const reply = await requestAtRuntimeAdmission(
      active,
      { kind: 'document-insert-capabilities' },
      ctx,
      guard,
    );
    verifyReply(reply, ctx);
    guard();
    if (reply.kind !== 'document-insert-capabilities')
      throw Error('MalformedDocumentInsertionCapabilities');
    if (reply.error) {
      if (
        ['DocumentInsertionUnavailable', 'HistoryNotEnabled', 'HistoryProtocol2Required'].includes(
          reply.error,
        )
      )
        return { available: false as const, reason: reply.error };
      throw Error(reply.error);
    }
    return checkedDocumentInsertCapability(reply.capabilities, state.nativeHistoryRevision);
  }
  function getDocumentInsertionCapabilities(
    options: DocumentInsertionCapabilityOptions = {},
  ): Promise<DocumentInsertionCapabilities> {
    assertPublicMutation();
    const settings = copyOwned(options);
    if (
      !settings ||
      typeof settings !== 'object' ||
      Array.isArray(settings) ||
      Object.keys(settings).some((key) => key !== 'token') ||
      settings.token === null
    )
      throw Error('InvalidDocumentInsertionCapabilityOptions');
    const token = copyOwned(settings.token ?? state.token);
    return enqueue(async () => {
      requireReady(token, true);
      if (!hostFormattingWritable())
        return Object.freeze({ available: false, reason: 'ReadOnlyDocument' });
      if (!['hwp5', 'hwpx'].includes((state.content as { format?: string })?.format ?? ''))
        return Object.freeze({ available: false, reason: 'DocumentInsertionUnavailable' });
      const current = state.selection as SelectionTarget | undefined;
      if (!current)
        return Object.freeze({ available: false, reason: 'DocumentInsertionRequiresCaret' });
      const selectionVersion = state.stateVersion;
      const guard = () => {
        requireReady(token, true);
        currentDocumentInsertCaret(state, current, selectionVersion);
      };
      try {
        guard();
      } catch (error) {
        if (error instanceof Error)
          return Object.freeze({ available: false, reason: error.message });
        throw error;
      }
      const result = await readDocumentInsertCapability(token, guard);
      return 'reason' in result ? Object.freeze(result) : result.capabilities;
    });
  }
  function getDocumentTextSnapshot(
    options: { readonly token?: StateToken } = {},
  ): Promise<DocumentTextIndex> {
    assertPublicMutation();
    const settings = copyOwned(options);
    if (
      !settings ||
      typeof settings !== 'object' ||
      Array.isArray(settings) ||
      Object.keys(settings).some((key) => key !== 'token') ||
      settings.token === null
    )
      throw Error('InvalidDocumentTextSnapshotOptions');
    const token = copyOwned(settings.token ?? state.token);
    return enqueue(async () => {
      requireReady(token, true);
      const observed = state;
      const guard = () => {
        requireReady(token, true);
        if (state !== observed) throw Error('StaleDocumentTextSnapshot');
      };
      // Read permission is independent of the host's write policy. The same
      // Runtime admission fence covers the complete Native observation.
      const reply = await readRequest({ kind: 'document-text-snapshot' }, token, guard, true);
      guard();
      return createDocumentTextIndex(observed, reply.documentText);
    });
  }
  function getDocumentTextAnchor(
    index: DocumentTextIndex,
    point: DocumentTextCaretPoint,
  ): Promise<DocumentTextAnchor> {
    assertPublicMutation();
    const captured = copyOwned(point);
    const token = copyOwned(state.token);
    return enqueue(async () => {
      requireReady(token, true);
      const observed = state;
      const request = documentTextAnchorRequest(index, captured, observed);
      const guard = () => {
        requireReady(token, true);
        if (state !== observed) throw Error('StaleDocumentTextSnapshot');
        documentTextAnchorRequest(index, captured, state);
      };
      const reply = await readRequest(
        { kind: 'document-text-anchor', request },
        token,
        guard,
        true,
      );
      guard();
      return documentTextAnchorObservation(index, request, reply.documentTextAnchor, observed);
    });
  }
  function getDocumentTextSelection(
    index: DocumentTextIndex,
    match: DocumentTextMatch,
  ): Promise<DocumentTextSelectionObservation> {
    assertPublicMutation();
    const captured = copyOwned(match);
    const token = copyOwned(state.token);
    return enqueue(async () => {
      requireReady(token, true);
      const observed = state;
      const request = documentTextSelectionRequest(index, captured, observed);
      const guard = () => {
        requireReady(token, true);
        if (state !== observed) throw Error('StaleDocumentTextSnapshot');
        documentTextSelectionRequest(index, captured, state);
      };
      const reply = await readRequest(
        { kind: 'document-text-selection', request },
        token,
        guard,
        true,
      );
      guard();
      return documentTextSelectionObservation(
        observed,
        request,
        reply.documentTextSelection,
        captured.section,
      );
    });
  }
  function getReplaceAllCapabilities(
    options: { readonly token?: StateToken } = {},
  ): Promise<ReplaceAllCapabilities> {
    assertPublicMutation();
    const settings = copyOwned(options);
    if (
      !settings ||
      typeof settings !== 'object' ||
      Array.isArray(settings) ||
      Object.keys(settings).some((key) => key !== 'token') ||
      settings.token === null
    )
      throw Error('InvalidReplaceAllCapabilityOptions');
    const token = copyOwned(settings.token ?? state.token);
    return enqueue(async () => {
      requireReady(token, true);
      if (!hostFormattingWritable())
        return Object.freeze({
          available: false,
          reason: 'ReadOnlyDocument',
          supportsNewlines: false,
        });
      if (!hasRuntimeAdmission(active))
        return Object.freeze({
          available: false,
          reason: 'UnsupportedAtomicRuntime',
          supportsNewlines: false,
        });
      const reply = await readRequest(
        { kind: 'text-transaction-capabilities' },
        token,
        () => requireReady(token, true),
        true,
      );
      const cap = reply.textTransactionCapabilities as any;
      if (
        !cap ||
        typeof cap.available !== 'boolean' ||
        typeof cap.supportsNewlines !== 'boolean' ||
        (cap.documentScope !== undefined && typeof cap.documentScope !== 'boolean') ||
        (cap.reason !== undefined && typeof cap.reason !== 'string')
      )
        throw Error('MalformedTextTransactionCapabilities');
      const content = state.content as any;
      if (
        cap.documentScope !== true &&
        (!content ||
          !Array.isArray(content.paragraphs) ||
          content.totalParagraphs !== content.paragraphs.length ||
          content.limited === true ||
          content.window)
      )
        return Object.freeze({
          available: false,
          reason: 'IncompleteReplaceAllSnapshot',
          supportsNewlines: false,
        });
      return freezeDTO(copyOwned(cap));
    });
  }
  function getFormattingCapabilities(
    options: FormattingCapabilityOptions = {},
  ): Promise<FormattingCapabilities> {
    assertPublicMutation();
    const settings = copyOwned(options);
    if (
      !settings ||
      typeof settings !== 'object' ||
      Array.isArray(settings) ||
      Object.keys(settings).some((k) => k !== 'token')
    )
      throw Error('InvalidFormattingCapabilityOptions');
    if (settings.token === null) throw Error('InvalidFormattingCapabilityOptions');
    const token = copyOwned(settings.token ?? state.token);
    return enqueue(() => readFormattingCapabilities(token));
  }
  function queryFormatting(
    target: SelectionTarget,
    options: QueryFormattingOptions = {},
  ): Promise<FormattingQueryResult> {
    assertPublicMutation();
    const owned = copyOwned(target),
      settings = copyOwned(options);
    if (
      !settings ||
      typeof settings !== 'object' ||
      Array.isArray(settings) ||
      Object.keys(settings).some((k) => k !== 'fields') ||
      (settings.fields !== undefined &&
        (!Array.isArray(settings.fields) || settings.fields.some((f) => typeof f !== 'string')))
    )
      throw Error('InvalidFormattingQueryOptions');
    return enqueue(async () => {
      requireReady(owned, true);
      if (!hasRuntimeAdmission(active)) throw Error('UnsupportedAtomicRuntime');
      const selector = atomicSelector(owned, state, false, owned.startUnit !== owned.endUnit);
      const reply = await readRequest(
        {
          kind: 'query-formatting',
          selector,
          ...(settings.fields === undefined ? {} : { fields: settings.fields }),
        },
        owned,
        () => requireReady(owned, true),
        true,
      );
      return checkedFormattingQuery(reply.formatting);
    });
  }
  function readResource(
    message: RuntimeMessage,
    requestOptions?: { token: StateToken } | StateToken,
  ): Promise<RuntimeReply> {
    assertPublicMutation();
    const owned = copyOwned(message),
      expected = copyOwned(
        requestOptions === undefined
          ? state.token
          : 'token' in requestOptions
            ? requestOptions.token
            : requestOptions,
      );
    if (
      [
        'hwp5-picture-delete-capture',
        'hwp5-picture-delete-apply',
        'hwp5-picture-delete-release',
        'hwp5-drawing-delete-capture',
        'hwp5-drawing-delete-apply',
        'hwp5-drawing-delete-release',
        'hwpx-drawing-delete-capture',
        'hwpx-equation-delete-capture',
        'hwpx-textbox-inner-insets-capture',
        'hwp5-textbox-inner-insets-capture',
        'hwp5-equation-delete-capture',
        'hwp5-equation-color-capture',
        'hwpx-equation-color-capture',
        'hwpx-drawing-outline-color-capture',
        'hwpx-drawing-outline-width-capture',
        'hwpx-drawing-outline-style-capture',
        'hwpx-drawing-fill-color-capture',
        'hwp5-drawing-fill-color-capture',
        'hwp5-drawing-outline-color-capture',
        'hwp5-drawing-outline-width-capture',
        'hwp5-drawing-outline-style-capture',
        'hwpx-table-caption-side-capture',
        'hwpx-table-caption-lateral-capture',
        'hwp5-table-caption-side-capture',
        'hwp5-table-caption-lateral-capture',
        'hwpx-drawing-delete-apply',
        'hwpx-equation-delete-apply',
        'hwpx-textbox-inner-insets-apply',
        'hwp5-textbox-inner-insets-apply',
        'hwp5-equation-delete-apply',
        'hwp5-equation-color-apply',
        'hwpx-equation-color-apply',
        'hwpx-drawing-outline-color-apply',
        'hwpx-drawing-outline-width-apply',
        'hwpx-drawing-outline-style-apply',
        'hwpx-drawing-fill-color-apply',
        'hwp5-drawing-fill-color-apply',
        'hwp5-drawing-outline-color-apply',
        'hwp5-drawing-outline-width-apply',
        'hwp5-drawing-outline-style-apply',
        'hwpx-table-caption-side-apply',
        'hwpx-table-caption-lateral-apply',
        'hwp5-table-caption-side-apply',
        'hwp5-table-caption-lateral-apply',
        'hwpx-drawing-delete-release',
        'hwpx-equation-delete-release',
        'hwpx-textbox-inner-insets-release',
        'hwp5-textbox-inner-insets-release',
        'hwp5-equation-delete-release',
        'hwp5-equation-color-release',
        'hwpx-equation-color-release',
        'hwpx-drawing-outline-color-release',
        'hwpx-drawing-outline-width-release',
        'hwpx-drawing-outline-style-release',
        'hwpx-drawing-fill-color-release',
        'hwp5-drawing-fill-color-release',
        'hwp5-drawing-outline-color-release',
        'hwp5-drawing-outline-width-release',
        'hwp5-drawing-outline-style-release',
        'hwpx-table-caption-side-release',
        'hwpx-table-caption-lateral-release',
        'hwp5-table-caption-side-release',
        'hwp5-table-caption-lateral-release',
        'hwpx-picture-delete-capture',
        'hwpx-picture-delete-apply',
        'hwpx-picture-delete-release',
        'hwp5-equation-script-capture',
        'hwp5-equation-script-edit',
        'hwp5-equation-script-close',
        'page-restarts-query',
        'edit-page-restart',
        'original-table-default-insets-query',
        'created-table-default-insets-query',
        'original-table-default-insets-set',
        'created-table-default-insets-set',
        'original-cell-insets-query',
        'original-cell-vertical-alignment-query',
        'original-cell-insets-set',
        'hwp5-table-delete',
        'original-table-delete',
        'created-table-delete',
        'original-cell-vertical-alignment-set',
        'original-cell-vertical-alignment-batch-query',
        'original-cell-vertical-alignment-batch-set',
      ].includes(owned.kind)
    )
      return Promise.reject(Error('UseTypedEditorOperation'));
    if (surfaceOperation(owned.kind) !== 'read')
      return Promise.reject(Error('UnsupportedReadOperation'));
    return enqueue(() => readRequest(owned, expected));
  }
  function sourceTableMergeWirePlan(plan: ReturnType<typeof sourceTableCellSplitPlan>) {
    const { selectedCells: _, ...wire } = plan;
    return wire;
  }
  function issueTableCellTarget(
    record: SurfaceRecord,
    witness: SourceTableCellBlockWitness,
    current: () => boolean,
    kind: 'merge' | 'split',
  ) {
    const snapshot = state;
    let invalid = false;
    const live = () => {
      if (invalid) return false;
      try {
        assertSurface(record);
        if (snapshot === state && current() === true && snapshot === state) return true;
      } catch {
        // Detached surfaces and invalid witnesses both fail closed.
      }
      invalid = true;
      return false;
    };
    if (state.status !== 'ready' || !hasRuntimeAdmission(active) || !live()) return null;
    try {
      const checked = copyOwned(witness);
      const plan =
        kind === 'split'
          ? sourceTableCellSplitPlan(snapshot, checked)
          : { ...sourceTableCellMergePlan(snapshot, checked), selectedCells: checked.cells.length };
      if (!live()) return null;
      const target = Object.freeze({});
      mergeTargets.set(target, { kind, state: snapshot, plan, current: live });
      return target;
    } catch {
      return null;
    }
  }
  function acquireInputSurface(hooks: InputSurfaceHooks): InputSurfaceLease {
    assertPublicMutation();
    assertLive();
    if (surface) throw Error('InputSurfaceAlreadyAttached');
    if (
      !hooks ||
      typeof hooks.commitComposition !== 'function' ||
      typeof hooks.cancelComposition !== 'function'
    )
      throw Error('InvalidInputSurfaceHooks');
    const fence = new CancellationFence();
    const generation = ++surfaceEpoch;
    const record: SurfaceRecord = {
      id: `${editorId}:surface:${generation}`,
      generation,
      active: true,
      hooks: {
        commitComposition: hooks.commitComposition.bind(hooks),
        isOutputInputSettled: hooks.isOutputInputSettled?.bind(hooks),
        cancelComposition: hooks.cancelComposition.bind(hooks),
        editStarted: hooks.editStarted?.bind(hooks),
      },
      fence,
    };
    surface = record;
    const lease = Object.freeze({
      id: record.id,
      generation,
      isActive: () => !terminal && record.active && surface === record,
      request(
        message: RuntimeMessage,
        requestOptions: SurfaceRequestOptions,
      ): Promise<CommandResult | RuntimeReply> {
        assertPublicMutation();
        let owned: RuntimeMessage,
          expected: SurfaceRequestOptions,
          operation: ReturnType<typeof surfaceOperation>;
        try {
          assertSurface(record);
          owned = copyOwned(message);
          if (
            [
              'original-table-default-insets-query',
              'created-table-default-insets-query',
              'original-table-default-insets-set',
              'created-table-default-insets-set',
              'original-cell-insets-query',
              'original-cell-vertical-alignment-query',
              'original-cell-insets-set',
              'hwp5-table-delete',
              'original-table-delete',
              'created-table-delete',
              'original-cell-vertical-alignment-set',
              'original-cell-vertical-alignment-batch-query',
              'original-cell-vertical-alignment-batch-set',
            ].includes(owned.kind)
          )
            throw Error('UseTypedEditorOperation');
          expected = copyOwned(requestOptions);
          if (expected.coordinates !== 'legacy-native') throw Error('InvalidSurfaceCoordinates');
          operation = surfaceOperation(owned.kind);
          if (!operation) throw Error('UnsupportedSurfaceOperation');
        } catch (error) {
          return Promise.reject(error);
        }
        return enqueue(async () => {
          assertSurface(record);
          requireReady(expected.token, true);
          if (operation === 'read')
            return readRequest(owned, expected.token, () => assertSurface(record));
          if (operation === 'view') {
            const ctx = context(expected.token);
            const reply = await active!.request(owned, ctx);
            verifyReply(reply, ctx);
            if (reply.error) throw Error(reply.error);
            assertSurface(record);
            const content = contentPatch(reply);
            const patch =
              owned.kind === 'refresh-document-text-view'
                ? { ...content, selection: reobserveReadViewSelection(state, content) }
                : content;
            install(
              patch,
              false,
              ctx,
              takeGeometryOrigin(active!, reply, ctx),
              undefined,
              consumeNativeReadSourceOrigin(active!, reply, ctx),
            );
            assertSurface(record);
            return freezeDTO(copyOwned(reply, true));
          }
          // Existing controller owns display->raw mapping. Do not use SPLICE_TEXT_COMMAND here.
          const answer = await mutate(owned, expected.token);
          assertSurface(record);
          return answer;
        });
      },
      captureOriginalCellAlignmentBlock(
        witness: SourceTableCellBlockWitness,
        current: () => boolean,
      ) {
        const snapshot = state;
        let invalid = false;
        const live = () => {
          if (invalid) return false;
          try {
            assertSurface(record);
            if (snapshot === state && current() === true && snapshot === state) return true;
          } catch {
            /* Lost input lease never revives. */
          }
          invalid = true;
          return false;
        };
        if (!hasRuntimeAdmission(active, 'original-cell-vertical-alignment-batch-query') || !live())
          return null;
        try {
          const owned = freezeDTO(copyOwned(witness));
          originalCellAlignmentBlockWitness(snapshot, owned);
          if (!live()) return null;
          const selected = Object.freeze({}) as OriginalCellAlignmentBlockSelection;
          originalCellBlockSelections.set(selected, {
            state: snapshot,
            witness: owned,
            current: live,
          });
          return selected;
        } catch {
          return null;
        }
      },
      captureOriginalTableDefaultInsets(
        selector: OriginalTableDefaultInsetsSelector,
        current: () => boolean,
      ) {
        const snapshot = state;
        let invalid = false;
        const live = () => {
          if (invalid) return false;
          try {
            assertSurface(record);
            if (snapshot === state && current() === true && snapshot === state) return true;
          } catch {
            /* Lost input lease never revives. */
          }
          invalid = true;
          return false;
        };
        if (!hasRuntimeAdmission(active, 'original-table-default-insets-query') || !live())
          return null;
        try {
          const owner = originalTableDefaultInsetsOwner(snapshot, copyOwned(selector));
          if (!live()) return null;
          const selected = Object.freeze({}) as OriginalTableDefaultInsetsSelection;
          originalTableDefaultInsetsSelections.set(selected, {
            state: snapshot,
            selector: owner,
            current: live,
          });
          return selected;
        } catch {
          return null;
        }
      },
      captureCreatedTableDeletion(selector: CreatedTableDeletionSelector, current: () => boolean) {
        const snapshot = state;
        let invalid = false;
        const live = () => {
          if (invalid) return false;
          try {
            assertSurface(record);
            if (snapshot === state && current() === true && snapshot === state) return true;
          } catch {
            /* Lost input lease never revives. */
          }
          invalid = true;
          return false;
        };
        if (
          !createdTableDeletionAvailable(snapshot) ||
          !hasRuntimeAdmission(active, 'created-table-delete') ||
          !live()
        )
          return null;
        try {
          const owner = createdTableDefaultInsetsOwner(snapshot, copyOwned(selector));
          if (!live()) return null;
          const selected = Object.freeze({}) as CreatedTableDeletionSelection;
          createdTableDeletionSelections.set(selected, {
            state: snapshot,
            selector: owner,
            current: live,
          });
          return selected;
        } catch {
          return null;
        }
      },
      captureCreatedTableDefaultInsets(
        selector: CreatedTableDefaultInsetsSelector,
        current: () => boolean,
      ) {
        const snapshot = state;
        let invalid = false;
        const live = () => {
          if (invalid) return false;
          try {
            assertSurface(record);
            if (snapshot === state && current() === true && snapshot === state) return true;
          } catch {
            /* Lost input lease never revives. */
          }
          invalid = true;
          return false;
        };
        if (!hasRuntimeAdmission(active, 'created-table-default-insets-query') || !live())
          return null;
        try {
          const owner = createdTableDefaultInsetsOwner(snapshot, copyOwned(selector));
          if (!live()) return null;
          const selected = Object.freeze({}) as CreatedTableDefaultInsetsSelection;
          createdTableDefaultInsetsSelections.set(selected, {
            state: snapshot,
            selector: owner,
            current: live,
          });
          return selected;
        } catch {
          return null;
        }
      },
      captureOriginalCellProperties(selector: OriginalCellSelector, current: () => boolean) {
        const snapshot = state;
        let invalid = false;
        const live = () => {
          if (invalid) return false;
          try {
            assertSurface(record);
            if (snapshot === state && current() === true && snapshot === state) return true;
          } catch {
            /* Lost input lease never revives. */
          }
          invalid = true;
          return false;
        };
        const canDelete =
          (originalTableDeletionAvailable(snapshot, true) &&
            hasRuntimeAdmission(active, 'hwp5-table-delete')) ||
          (originalTableDeletionAvailable(snapshot, false) &&
            hasRuntimeAdmission(active, 'original-table-delete'));
        if ((!canDelete && !hasRuntimeAdmission(active, 'original-cell-insets-query')) || !live())
          return null;
        try {
          const owner = originalCellPropertiesSelector(snapshot, copyOwned(selector));
          if (!live()) return null;
          const selected = Object.freeze({}) as OriginalCellSelectionTarget;
          originalCellSelections.set(selected, { state: snapshot, selector: owner, current: live });
          return selected;
        } catch {
          return null;
        }
      },
      captureOriginalCellVerticalAlignment(selector: OriginalCellSelector, current: () => boolean) {
        const snapshot = state;
        let invalid = false;
        const live = () => {
          if (invalid) return false;
          try {
            assertSurface(record);
            if (snapshot === state && current() === true && snapshot === state) return true;
          } catch {
            /* Lost input lease never revives. */
          }
          invalid = true;
          return false;
        };
        if (!hasRuntimeAdmission(active, 'original-cell-vertical-alignment-query') || !live())
          return null;
        try {
          const owner = originalCellVerticalAlignmentSelector(snapshot, copyOwned(selector));
          if (!live()) return null;
          const selected = Object.freeze({}) as OriginalCellSelectionTarget;
          originalCellSelections.set(selected, { state: snapshot, selector: owner, current: live });
          return selected;
        } catch {
          return null;
        }
      },
      captureSourceTableCellMerge(witness: SourceTableCellBlockWitness, current: () => boolean) {
        return issueTableCellTarget(
          record,
          witness,
          current,
          'merge',
        ) as SourceTableCellMergeTarget | null;
      },
      captureSourceTableCellSplit(witness: SourceTableCellBlockWitness, current: () => boolean) {
        const target = issueTableCellTarget(
          record,
          witness,
          current,
          'split',
        ) as SourceTableCellSplitTarget | null;
        if (!target) return null;
        const plan = mergeTargets.get(target)!.plan;
        return Object.freeze({
          target,
          selection: Object.freeze({
            profile:
              (state.content as { format?: string })?.format === 'hwp5'
                ? (
                    state.content as {
                      sourceTableCellSplitProfile:
                        | 'single-unmerged-source-cell'
                        | 'single-source-cell-with-spans'
                        | 'source-cells-with-spans';
                    }
                  ).sourceTableCellSplitProfile
                : ('static-source-cell-rectangle' as const),
            selectedCells: plan.selectedCells,
            rows: plan.bottom - plan.top,
            columns: plan.right - plan.left,
          }),
        });
      },
      captureSourceTableCellWidth(witness: SourceTableCellBlockWitness, current: () => boolean) {
        const snapshot = state;
        let invalid = false;
        const live = () => {
          if (invalid) return false;
          try {
            assertSurface(record);
            if (snapshot === state && current() === true && snapshot === state) return true;
          } catch {
            // Detached surfaces and changed selections invalidate this observation.
          }
          invalid = true;
          return false;
        };
        if (state.status !== 'ready' || !hasRuntimeAdmission(active) || !live()) return null;
        try {
          const plan = sourceTableCellWidthRequest(snapshot, copyOwned(witness));
          if (!live()) return null;
          const target = Object.freeze({}) as SourceTableCellWidthTarget;
          widthTargets.set(target, { state: snapshot, plan, current: live });
          return target;
        } catch {
          return null;
        }
      },
      captureSourceTableCellHeight(
        witness: SourceTableCellBlockWitness,
        minimums: readonly SourceTableCellHeightMinimum[],
        current: () => boolean,
      ) {
        const snapshot = state;
        let invalid = false;
        const live = () => {
          if (invalid) return false;
          try {
            assertSurface(record);
            if (snapshot === state && current() === true && snapshot === state) return true;
          } catch {
            // Detached surfaces and changed selections invalidate this observation.
          }
          invalid = true;
          return false;
        };
        if (state.status !== 'ready' || !hasRuntimeAdmission(active) || !live()) return null;
        try {
          const plan = sourceTableCellHeightRequest(
            snapshot,
            copyOwned(witness),
            copyOwned(minimums),
          );
          if (!live()) return null;
          const target = Object.freeze({}) as SourceTableCellHeightTarget;
          heightTargets.set(target, { state: snapshot, plan, current: live });
          return target;
        } catch {
          return null;
        }
      },
      publishSelection(target: SelectionTarget | null): Promise<EditorState> {
        assertPublicMutation();
        let owned: SelectionTarget | null;
        const expected = state.token;
        try {
          assertSurface(record);
          owned = copyOwned(target);
        } catch (error) {
          return Promise.reject(error);
        }
        return enqueue(async () => {
          assertSurface(record);
          requireReady(owned ?? expected);
          if (owned) validateSelection(owned, state);
          install({ selection: owned });
          assertSurface(record);
          return state;
        });
      },
      release() {
        if (!record.active) return;
        assertPublicMutation();
        geometry.invalidate();
        record.active = false;
        record.fence.cancel();
        if (surface === record) {
          surface = undefined;
          install({ selection: null });
        }
        cancelComposition(record, 'detach');
      },
    });
    bindGeometryProjectionPort(lease, (snapshot) =>
      !terminal && record.active && surface === record && snapshot === state
        ? geometry.read(snapshot)
        : undefined,
    );
    return lease;
  }
  function register<T>(set: Set<T>, listener: T): () => void {
    assertLive();
    if (typeof listener !== 'function') throw TypeError('InvalidListener');
    set.add(listener);
    let attached = true;
    return () => {
      if (!attached) return;
      attached = false;
      set.delete(listener);
    };
  }
  function dispose(): Promise<void> {
    geometry.invalidate();
    assertPublicMutation();
    if (disposePromise) return disposePromise;
    terminal = true;
    selectionHistory.clear();
    disposedFence.cancel();
    for (const job of loads) job.fence.cancel();
    loads.clear();
    if (surface) {
      const detached = surface;
      surface = undefined;
      detached.active = false;
      detached.fence.cancel();
      cancelComposition(detached, 'dispose');
    }
    state = new EditorState(
      {
        editorId,
        documentId: state.documentId,
        generation: state.generation,
        operationRevision: state.operationRevision,
        viewRevision: state.viewRevision,
        stateVersion: ++stateVersion,
        status: 'disposed',
        content: state.content,
        capabilities: state.capabilities,
        historyRecoveryRequired: state.historyRecoveryRequired,
        nativeHistoryStats: state.nativeHistoryStats,
        nativeHistoryRevision: state.nativeHistoryRevision,
        nativeHistoryRevisions: state.nativeHistoryRevisions,
        savedOperationRevision: state.savedOperationRevision,
        selection: state.selection,
      },
      runRead,
    );
    stateListeners.clear();
    updateListeners.clear();
    errorListeners.clear();
    registry.clear();
    const nativeDisposal = queue.enqueue(async () => {
      const current = active,
        candidate = locked?.runtime;
      objectDeletionReceipts.clear();
      active = undefined;
      locked = undefined;
      const failures: unknown[] = [];
      for (const runtime of [candidate, current])
        try {
          await release(runtime);
        } catch (error) {
          failures.push(error);
        }
      if (failures.length) throw new AggregateError(failures, 'RuntimeDisposeFailed');
    });
    disposePromise = Promise.all([nativeDisposal, admission.drain()]).then(() => {});
    return disposePromise;
  }
  function geometryGuard<F extends (...args: any[]) => any>(fn: F): F {
    return ((...args: any[]) => {
      try {
        const value = fn(...args);
        // dispose의 반복 호출은 동일한 Promise를 반환해야 합니다.
        // 거부 관측은 별도로 연결하고 호출자가 받는 Promise는 교체하지 않습니다.
        if (value instanceof Promise) void value.catch(() => geometry.invalidate());
        return value;
      } catch (error) {
        geometry.invalidate();
        throw error;
      }
    }) as F;
  }
  const publicEditor = Object.freeze({
    getEditorState: () => state,
    read: <T>(callback: SynchronousCallback<[EditorState], T>): T => runRead(callback, state),
    load: geometryGuard(load),
    createDocument: geometryGuard(createDocument),
    unlock: geometryGuard(unlock),
    cancelLoad: geometryGuard(cancelLoad),
    dispatchCommand: geometryGuard(dispatchCommand),
    update: geometryGuard(update),
    save: geometryGuard(save),
    captureDocumentOutput,
    refresh: geometryGuard(refresh),
    requestExperimental: geometryGuard(requestExperimental),
    readResource: geometryGuard(readResource),
    getFormattingCapabilities: geometryGuard(getFormattingCapabilities),
    getReplaceAllCapabilities: geometryGuard(getReplaceAllCapabilities),
    getDocumentTextSnapshot: geometryGuard(getDocumentTextSnapshot),
    getDocumentTextAnchor: geometryGuard(getDocumentTextAnchor),
    getDocumentTextSelection: geometryGuard(getDocumentTextSelection),
    getDocumentInsertionCapabilities: geometryGuard(getDocumentInsertionCapabilities),
    // A place is read for an edit that follows at once.
    getInlineObjectInsertTarget: geometryGuard((...place) =>
      announced(getInlineObjectInsertTarget(...place)),
    ) as typeof getInlineObjectInsertTarget,
    getCreatedCellTextTarget: geometryGuard(getCreatedCellTextTarget),
    // The free preview helper cannot resolve a logical cell. Keep its current
    // reference in the editor that issued the target, exactly as for dispatch.
    getHwp5ChartCreatePreviewMessage(payload: CreateChartPayload): Hwp5ChartCreatePreviewMessage {
      requireReady(payload.target, true);
      if (payload.target.format !== 'hwp5') throw Error('UnsupportedChartCreateProfile');
      const message = inlineObjectInsertMessage(payload, state, 'chart', createdCellTextTargets);
      return { kind: 'hwp5-chart-create-preview', request: message.request };
    },
    getOriginalCellAlignmentBlock: geometryGuard(getOriginalCellAlignmentBlock),
    getOriginalCellInsets: geometryGuard(getOriginalCellInsets),
    getOriginalTableDefaultInsets: geometryGuard(getOriginalTableDefaultInsets),
    getCreatedTableDefaultInsets: geometryGuard(getCreatedTableDefaultInsets),
    getOriginalCellVerticalAlignment: geometryGuard(getOriginalCellVerticalAlignment),
    getObjectOuterMargins: geometryGuard(getObjectOuterMargins),
    getHwp5VerticalMargins: geometryGuard(getHwp5VerticalMargins),
    getObjectBodyFlow: geometryGuard(getObjectBodyFlow),
    canEditHyperlink: geometryGuard(canEditHyperlink),
    canInsertHwp5Hyperlink: geometryGuard(canInsertHwp5Hyperlink),
    insertHwp5Hyperlink: geometryGuard(insertHwp5Hyperlink),
    canInsertHyperlinkText: geometryGuard(canInsertHyperlinkText),
    insertHyperlinkText: geometryGuard(insertHyperlinkText),
    retargetHwp5Hyperlink: geometryGuard(retargetHwp5Hyperlink),
    canDiscoverHyperlink: geometryGuard(canDiscoverHyperlink),
    discoverHyperlink: geometryGuard(discoverHyperlink),
    getHyperlinkEditTarget: geometryGuard(getHyperlinkEditTarget),
    applyHyperlinkEdit: geometryGuard(applyHyperlinkEdit),
    getPictureReplacement: geometryGuard(getPictureReplacement),
    getPictureCrop: geometryGuard(getPictureCrop),
    releasePictureCrop: geometryGuard(releasePictureCrop),
    captureHwpxPictureDeletion: geometryGuard(
      (
        input: HwpxPictureDeletionTarget,
        token: StateToken,
        current: () => boolean,
      ): Promise<HwpxPictureDeletionCapture> =>
        captureObjectDeletion(
          'hwpx-picture',
          input,
          token,
          current,
        ) as Promise<HwpxPictureDeletionCapture>,
    ),
    isHwpxPictureDeletionCurrent: (capture: HwpxPictureDeletionCapture) =>
      isObjectDeletionCurrent('hwpx-picture', capture),
    applyHwpxPictureDeletion: geometryGuard((capture: HwpxPictureDeletionCapture) =>
      applyObjectDeletion('hwpx-picture', capture),
    ),
    releaseHwpxPictureDeletion: geometryGuard((capture: HwpxPictureDeletionCapture) =>
      releaseObjectDeletion('hwpx-picture', capture),
    ),
    captureHwp5PictureDeletion: geometryGuard(
      (
        input: HwpxPictureDeletionTarget,
        token: StateToken,
        current: () => boolean,
      ): Promise<HwpxPictureDeletionCapture> =>
        captureObjectDeletion(
          'hwp5-picture',
          input,
          token,
          current,
        ) as Promise<HwpxPictureDeletionCapture>,
    ),
    isHwp5PictureDeletionCurrent: (capture: HwpxPictureDeletionCapture) =>
      isObjectDeletionCurrent('hwp5-picture', capture),
    applyHwp5PictureDeletion: geometryGuard((capture: HwpxPictureDeletionCapture) =>
      applyObjectDeletion('hwp5-picture', capture),
    ),
    releaseHwp5PictureDeletion: geometryGuard((capture: HwpxPictureDeletionCapture) =>
      releaseObjectDeletion('hwp5-picture', capture),
    ),
    captureHwpxDrawingDeletion: geometryGuard(
      (
        input: HwpxDrawingDeletionTarget,
        token: StateToken,
        current: () => boolean,
      ): Promise<HwpxDrawingDeletionCapture> =>
        captureObjectDeletion(
          'hwpx-drawing',
          input,
          token,
          current,
        ) as Promise<HwpxDrawingDeletionCapture>,
    ),
    isHwpxDrawingDeletionCurrent: (capture: HwpxDrawingDeletionCapture) =>
      isObjectDeletionCurrent('hwpx-drawing', capture),
    applyHwpxDrawingDeletion: geometryGuard((capture: HwpxDrawingDeletionCapture) =>
      applyObjectDeletion('hwpx-drawing', capture),
    ),
    releaseHwpxDrawingDeletion: geometryGuard((capture: HwpxDrawingDeletionCapture) =>
      releaseObjectDeletion('hwpx-drawing', capture),
    ),
    captureHwpxEquationDeletion: geometryGuard(
      (
        input: HwpxEquationDeletionTarget,
        token: StateToken,
        current: () => boolean,
      ): Promise<HwpxEquationDeletionCapture> =>
        captureObjectDeletion(
          'hwpx-equation',
          input,
          token,
          current,
        ) as Promise<HwpxEquationDeletionCapture>,
    ),
    isHwpxEquationDeletionCurrent: (capture: HwpxEquationDeletionCapture) =>
      isObjectDeletionCurrent('hwpx-equation', capture),
    applyHwpxEquationDeletion: geometryGuard((capture: HwpxEquationDeletionCapture) =>
      applyObjectDeletion('hwpx-equation', capture),
    ),
    releaseHwpxEquationDeletion: geometryGuard((capture: HwpxEquationDeletionCapture) =>
      releaseObjectDeletion('hwpx-equation', capture),
    ),
    captureHwp5EquationDeletion: geometryGuard(
      (
        input: HwpxEquationDeletionTarget,
        token: StateToken,
        current: () => boolean,
      ): Promise<HwpxEquationDeletionCapture> =>
        captureObjectDeletion(
          'hwp5-equation',
          input,
          token,
          current,
        ) as Promise<HwpxEquationDeletionCapture>,
    ),
    isHwp5EquationDeletionCurrent: (capture: HwpxEquationDeletionCapture) =>
      isObjectDeletionCurrent('hwp5-equation', capture),
    applyHwp5EquationDeletion: geometryGuard((capture: HwpxEquationDeletionCapture) =>
      applyObjectDeletion('hwp5-equation', capture),
    ),
    releaseHwp5EquationDeletion: geometryGuard((capture: HwpxEquationDeletionCapture) =>
      releaseObjectDeletion('hwp5-equation', capture),
    ),
    captureHwp5DrawingDeletion: geometryGuard(
      (
        input: HwpxDrawingDeletionTarget,
        token: StateToken,
        current: () => boolean,
      ): Promise<HwpxDrawingDeletionCapture> =>
        captureObjectDeletion(
          'hwp5-drawing',
          input,
          token,
          current,
        ) as Promise<HwpxDrawingDeletionCapture>,
    ),
    isHwp5DrawingDeletionCurrent: (capture: HwpxDrawingDeletionCapture) =>
      isObjectDeletionCurrent('hwp5-drawing', capture),
    applyHwp5DrawingDeletion: geometryGuard((capture: HwpxDrawingDeletionCapture) =>
      applyObjectDeletion('hwp5-drawing', capture),
    ),
    releaseHwp5DrawingDeletion: geometryGuard((capture: HwpxDrawingDeletionCapture) =>
      releaseObjectDeletion('hwp5-drawing', capture),
    ),
    getAnchoredPictureResize: geometryGuard(getAnchoredPictureResize),
    captureHwpxTextboxInnerInsets: geometryGuard(
      (
        target: HwpxTextboxInnerInsetsTarget,
        token: StateToken,
        current: () => boolean,
      ): Promise<HwpxTextboxInnerInsetsCapture> =>
        captureTextboxInnerInsets('hwpx', target, token, current),
    ),
    isHwpxTextboxInnerInsetsCurrent: (capture: HwpxTextboxInnerInsetsCapture) =>
      isTextboxInnerInsetsCurrent('hwpx', capture),
    applyHwpxTextboxInnerInsets: geometryGuard(
      (capture: HwpxTextboxInnerInsetsCapture, change: HwpxTextboxInnerInsetsChange) =>
        applyTextboxInnerInsets('hwpx', capture, change),
    ),
    releaseHwpxTextboxInnerInsets: geometryGuard((capture: HwpxTextboxInnerInsetsCapture) =>
      releaseTextboxInnerInsets('hwpx', capture),
    ),
    captureHwp5TextboxInnerInsets: geometryGuard(
      (
        target: HwpxTextboxInnerInsetsTarget,
        token: StateToken,
        current: () => boolean,
      ): Promise<HwpxTextboxInnerInsetsCapture> =>
        captureTextboxInnerInsets('hwp5', target, token, current),
    ),
    isHwp5TextboxInnerInsetsCurrent: (capture: HwpxTextboxInnerInsetsCapture) =>
      isTextboxInnerInsetsCurrent('hwp5', capture),
    applyHwp5TextboxInnerInsets: geometryGuard(
      (capture: HwpxTextboxInnerInsetsCapture, change: HwpxTextboxInnerInsetsChange) =>
        applyTextboxInnerInsets('hwp5', capture, change),
    ),
    releaseHwp5TextboxInnerInsets: geometryGuard((capture: HwpxTextboxInnerInsetsCapture) =>
      releaseTextboxInnerInsets('hwp5', capture),
    ),
    captureHwp5EquationColor: geometryGuard(
      (
        target: Hwp5EquationColorTarget,
        token: StateToken,
        current: () => boolean,
      ): Promise<Hwp5EquationColorCapture> => captureEquationColor('hwp5', target, token, current),
    ),
    isHwp5EquationColorCurrent: (capture: Hwp5EquationColorCapture) =>
      isEquationColorCurrent('hwp5', capture),
    applyHwp5EquationColor: geometryGuard(
      (capture: Hwp5EquationColorCapture, change: Hwp5EquationColorChange) =>
        applyEquationColor('hwp5', capture, change),
    ),
    releaseHwp5EquationColor: geometryGuard((capture: Hwp5EquationColorCapture) =>
      releaseEquationColor('hwp5', capture),
    ),
    captureHwpxEquationColor: geometryGuard(
      (
        target: Hwp5EquationColorTarget,
        token: StateToken,
        current: () => boolean,
      ): Promise<Hwp5EquationColorCapture> => captureEquationColor('hwpx', target, token, current),
    ),
    isHwpxEquationColorCurrent: (capture: Hwp5EquationColorCapture) =>
      isEquationColorCurrent('hwpx', capture),
    applyHwpxEquationColor: geometryGuard(
      (capture: Hwp5EquationColorCapture, change: Hwp5EquationColorChange) =>
        applyEquationColor('hwpx', capture, change),
    ),
    releaseHwpxEquationColor: geometryGuard((capture: Hwp5EquationColorCapture) =>
      releaseEquationColor('hwpx', capture),
    ),
    captureHwpxTableCaptionSide: geometryGuard(
      (
        target: HwpxTableCaptionSideTarget,
        token: StateToken,
        current: () => boolean,
      ): Promise<HwpxTableCaptionSideCapture> =>
        captureTableCaptionSide(
          'hwpx',
          false,
          target,
          token,
          current,
        ) as Promise<HwpxTableCaptionSideCapture>,
    ),
    isHwpxTableCaptionSideCurrent: (capture: HwpxTableCaptionSideCapture) =>
      isTableCaptionSideCurrent('hwpx', false, capture),
    applyHwpxTableCaptionSide: geometryGuard(
      (capture: HwpxTableCaptionSideCapture, change: HwpxTableCaptionSideChange) =>
        applyTableCaptionSide('hwpx', false, capture, change),
    ),
    releaseHwpxTableCaptionSide: geometryGuard((capture: HwpxTableCaptionSideCapture) =>
      releaseTableCaptionSide('hwpx', false, capture),
    ),
    captureHwpxTableCaptionLateral: geometryGuard(
      (
        target: HwpxTableCaptionSideTarget,
        token: StateToken,
        current: () => boolean,
      ): Promise<TableCaptionLateralCapture> =>
        captureTableCaptionSide(
          'hwpx',
          true,
          target,
          token,
          current,
        ) as Promise<TableCaptionLateralCapture>,
    ),
    isHwpxTableCaptionLateralCurrent: (capture: TableCaptionLateralCapture) =>
      isTableCaptionSideCurrent('hwpx', true, capture),
    applyHwpxTableCaptionLateral: geometryGuard(
      (capture: TableCaptionLateralCapture, change: TableCaptionLateralChange) =>
        applyTableCaptionSide('hwpx', true, capture, change),
    ),
    releaseHwpxTableCaptionLateral: geometryGuard((capture: TableCaptionLateralCapture) =>
      releaseTableCaptionSide('hwpx', true, capture),
    ),
    captureHwp5TableCaptionSide: geometryGuard(
      (
        target: HwpxTableCaptionSideTarget,
        token: StateToken,
        current: () => boolean,
      ): Promise<HwpxTableCaptionSideCapture> =>
        captureTableCaptionSide(
          'hwp5',
          false,
          target,
          token,
          current,
        ) as Promise<HwpxTableCaptionSideCapture>,
    ),
    isHwp5TableCaptionSideCurrent: (capture: HwpxTableCaptionSideCapture) =>
      isTableCaptionSideCurrent('hwp5', false, capture),
    applyHwp5TableCaptionSide: geometryGuard(
      (capture: HwpxTableCaptionSideCapture, change: HwpxTableCaptionSideChange) =>
        applyTableCaptionSide('hwp5', false, capture, change),
    ),
    releaseHwp5TableCaptionSide: geometryGuard((capture: HwpxTableCaptionSideCapture) =>
      releaseTableCaptionSide('hwp5', false, capture),
    ),
    captureHwp5TableCaptionLateral: geometryGuard(
      (
        target: HwpxTableCaptionSideTarget,
        token: StateToken,
        current: () => boolean,
      ): Promise<TableCaptionLateralCapture> =>
        captureTableCaptionSide(
          'hwp5',
          true,
          target,
          token,
          current,
        ) as Promise<TableCaptionLateralCapture>,
    ),
    isHwp5TableCaptionLateralCurrent: (capture: TableCaptionLateralCapture) =>
      isTableCaptionSideCurrent('hwp5', true, capture),
    applyHwp5TableCaptionLateral: geometryGuard(
      (capture: TableCaptionLateralCapture, change: TableCaptionLateralChange) =>
        applyTableCaptionSide('hwp5', true, capture, change),
    ),
    releaseHwp5TableCaptionLateral: geometryGuard((capture: TableCaptionLateralCapture) =>
      releaseTableCaptionSide('hwp5', true, capture),
    ),
    captureHwpxDrawingOutlineColor: geometryGuard(
      (
        target: HwpxDrawingOutlineColorTarget,
        token: StateToken,
        current: () => boolean,
      ): Promise<HwpxDrawingOutlineColorCapture> =>
        captureDrawingStroke('hwpx', 'outline-color', target, token, current),
    ),
    isHwpxDrawingOutlineColorCurrent: (capture: HwpxDrawingOutlineColorCapture) =>
      isDrawingStrokeCurrent('hwpx', 'outline-color', capture),
    applyHwpxDrawingOutlineColor: geometryGuard(
      (capture: HwpxDrawingOutlineColorCapture, change: HwpxDrawingOutlineColorChange) =>
        applyDrawingStroke('hwpx', 'outline-color', capture, change),
    ),
    releaseHwpxDrawingOutlineColor: geometryGuard((capture: HwpxDrawingOutlineColorCapture) =>
      releaseDrawingStroke('hwpx', 'outline-color', capture),
    ),
    captureHwpxDrawingOutlineWidth: geometryGuard(
      (
        target: HwpxDrawingOutlineColorTarget,
        token: StateToken,
        current: () => boolean,
      ): Promise<DrawingOutlineWidthCapture> =>
        captureDrawingStroke('hwpx', 'outline-width', target, token, current),
    ),
    isHwpxDrawingOutlineWidthCurrent: (capture: DrawingOutlineWidthCapture) =>
      isDrawingStrokeCurrent('hwpx', 'outline-width', capture),
    applyHwpxDrawingOutlineWidth: geometryGuard(
      (capture: DrawingOutlineWidthCapture, change: DrawingOutlineWidthChange) =>
        applyDrawingStroke('hwpx', 'outline-width', capture, change),
    ),
    releaseHwpxDrawingOutlineWidth: geometryGuard((capture: DrawingOutlineWidthCapture) =>
      releaseDrawingStroke('hwpx', 'outline-width', capture),
    ),
    captureHwpxDrawingOutlineStyle: geometryGuard(
      (
        target: HwpxDrawingOutlineColorTarget,
        token: StateToken,
        current: () => boolean,
      ): Promise<DrawingOutlineStyleCapture> =>
        captureDrawingStroke('hwpx', 'outline-style', target, token, current),
    ),
    isHwpxDrawingOutlineStyleCurrent: (capture: DrawingOutlineStyleCapture) =>
      isDrawingStrokeCurrent('hwpx', 'outline-style', capture),
    applyHwpxDrawingOutlineStyle: geometryGuard(
      (capture: DrawingOutlineStyleCapture, change: DrawingOutlineStyleChange) =>
        applyDrawingStroke('hwpx', 'outline-style', capture, change),
    ),
    releaseHwpxDrawingOutlineStyle: geometryGuard((capture: DrawingOutlineStyleCapture) =>
      releaseDrawingStroke('hwpx', 'outline-style', capture),
    ),
    captureHwp5DrawingOutlineColor: geometryGuard(
      (
        target: HwpxDrawingOutlineColorTarget,
        token: StateToken,
        current: () => boolean,
      ): Promise<HwpxDrawingOutlineColorCapture> =>
        captureDrawingStroke('hwp5', 'outline-color', target, token, current),
    ),
    isHwp5DrawingOutlineColorCurrent: (capture: HwpxDrawingOutlineColorCapture) =>
      isDrawingStrokeCurrent('hwp5', 'outline-color', capture),
    applyHwp5DrawingOutlineColor: geometryGuard(
      (capture: HwpxDrawingOutlineColorCapture, change: HwpxDrawingOutlineColorChange) =>
        applyDrawingStroke('hwp5', 'outline-color', capture, change),
    ),
    releaseHwp5DrawingOutlineColor: geometryGuard((capture: HwpxDrawingOutlineColorCapture) =>
      releaseDrawingStroke('hwp5', 'outline-color', capture),
    ),
    captureHwp5DrawingOutlineWidth: geometryGuard(
      (
        target: HwpxDrawingOutlineColorTarget,
        token: StateToken,
        current: () => boolean,
      ): Promise<DrawingOutlineWidthCapture> =>
        captureDrawingStroke('hwp5', 'outline-width', target, token, current),
    ),
    isHwp5DrawingOutlineWidthCurrent: (capture: DrawingOutlineWidthCapture) =>
      isDrawingStrokeCurrent('hwp5', 'outline-width', capture),
    applyHwp5DrawingOutlineWidth: geometryGuard(
      (capture: DrawingOutlineWidthCapture, change: DrawingOutlineWidthChange) =>
        applyDrawingStroke('hwp5', 'outline-width', capture, change),
    ),
    releaseHwp5DrawingOutlineWidth: geometryGuard((capture: DrawingOutlineWidthCapture) =>
      releaseDrawingStroke('hwp5', 'outline-width', capture),
    ),
    captureHwp5DrawingOutlineStyle: geometryGuard(
      (
        target: HwpxDrawingOutlineColorTarget,
        token: StateToken,
        current: () => boolean,
      ): Promise<DrawingOutlineStyleCapture> =>
        captureDrawingStroke('hwp5', 'outline-style', target, token, current),
    ),
    isHwp5DrawingOutlineStyleCurrent: (capture: DrawingOutlineStyleCapture) =>
      isDrawingStrokeCurrent('hwp5', 'outline-style', capture),
    applyHwp5DrawingOutlineStyle: geometryGuard(
      (capture: DrawingOutlineStyleCapture, change: DrawingOutlineStyleChange) =>
        applyDrawingStroke('hwp5', 'outline-style', capture, change),
    ),
    releaseHwp5DrawingOutlineStyle: geometryGuard((capture: DrawingOutlineStyleCapture) =>
      releaseDrawingStroke('hwp5', 'outline-style', capture),
    ),
    captureHwpxDrawingFillColor: geometryGuard(
      (
        target: HwpxDrawingOutlineColorTarget,
        token: StateToken,
        current: () => boolean,
      ): Promise<HwpxDrawingOutlineColorCapture> =>
        captureDrawingStroke('hwpx', 'fill-color', target, token, current),
    ),
    isHwpxDrawingFillColorCurrent: (capture: HwpxDrawingOutlineColorCapture) =>
      isDrawingStrokeCurrent('hwpx', 'fill-color', capture),
    applyHwpxDrawingFillColor: geometryGuard(
      (capture: HwpxDrawingOutlineColorCapture, change: HwpxDrawingOutlineColorChange) =>
        applyDrawingStroke('hwpx', 'fill-color', capture, change),
    ),
    releaseHwpxDrawingFillColor: geometryGuard((capture: HwpxDrawingOutlineColorCapture) =>
      releaseDrawingStroke('hwpx', 'fill-color', capture),
    ),
    captureHwp5DrawingFillColor: geometryGuard(
      (
        target: HwpxDrawingOutlineColorTarget,
        token: StateToken,
        current: () => boolean,
      ): Promise<HwpxDrawingOutlineColorCapture> =>
        captureDrawingStroke('hwp5', 'fill-color', target, token, current),
    ),
    isHwp5DrawingFillColorCurrent: (capture: HwpxDrawingOutlineColorCapture) =>
      isDrawingStrokeCurrent('hwp5', 'fill-color', capture),
    applyHwp5DrawingFillColor: geometryGuard(
      (capture: HwpxDrawingOutlineColorCapture, change: HwpxDrawingOutlineColorChange) =>
        applyDrawingStroke('hwp5', 'fill-color', capture, change),
    ),
    releaseHwp5DrawingFillColor: geometryGuard((capture: HwpxDrawingOutlineColorCapture) =>
      releaseDrawingStroke('hwp5', 'fill-color', capture),
    ),
    getObjectGeometry: geometryGuard(getObjectGeometry),
    getHwp5EquationScript: geometryGuard(getHwp5EquationScript),
    releaseHwp5EquationScript: geometryGuard(releaseHwp5EquationScript),
    getPageRestarts: geometryGuard(getPageRestarts),
    getPageSettings: geometryGuard(getPageSettings),
    getSourceTableCellSplitCapabilities: geometryGuard(getSourceTableCellSplitCapabilities),
    queryFormatting: geometryGuard(queryFormatting),
    setSelection: geometryGuard(setSelection),
    listParagraphBulletDefinitions: geometryGuard(listParagraphBulletDefinitions),
    listBookmarks: geometryGuard(listBookmarks),
    listNamedFields: geometryGuard(listNamedFields),
    readNamedField: geometryGuard(readNamedField),
    readNamedFieldParameters: geometryGuard(readNamedFieldParameters),
    moveToNamedField: geometryGuard(moveToNamedField),
    acquireInputSurface: geometryGuard(acquireInputSurface),
    dispose: geometryGuard(dispose),
    undo: (token?: StateToken) => historyCommand(UNDO_COMMAND, token),
    redo: (token?: StateToken) => historyCommand(REDO_COMMAND, token),
    registerStateListener: (listener: (state: EditorState) => unknown) =>
      register(stateListeners, listener),
    registerUpdateListener: (listener: (state: EditorState) => unknown) =>
      register(updateListeners, listener),
    registerErrorListener: (listener: (event: EditorError) => unknown) =>
      register(errorListeners, listener),
    registerCommand: <T>(
      command: EditorCommand<T>,
      callback: (payload: T) => boolean,
      priority = 0,
    ) => {
      assertLive();
      return registry.register(command, callback, priority);
    },
  });
  bindStrictLayoutSaveBridge(publicEditor, {
    available: () => !strictPending && strictAvailable(),
    prepare: strictPrepare,
    check: strictCheck,
    commit: strictCommit,
    cancel: strictCancel,
    publish: strictPublish,
    finish(lease) {
      if (strictPending === lease) strictPending = undefined;
    },
  });
  return publicEditor;
}
export type HeadlessEditor = ReturnType<typeof createEditor>;
