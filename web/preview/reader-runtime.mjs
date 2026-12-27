import { checkedHwpxTableCaptionSideTarget } from '../../js/hwpx-table-caption-side.mjs';
import { checkedHwpxEquationDeletionTarget } from '../../js/hwpx-equation-deletion.mjs';
import { checkedHwpxDrawingDeletionTarget } from '../../js/hwpx-drawing-deletion.mjs';
import {
  createStandaloneObjectDeletionCommands,
  createHwpxPictureDeletionCommands,
} from './hwpx-picture-deletion-commands.mjs';
import { createHwp5ChartPointCommands } from './hwp5-chart-point-command.mjs';
import { createHwp5ChartCategoryCommands } from './hwp5-chart-category-command.mjs';
import { createHwp5ChartSeriesCommands } from './hwp5-chart-series-command.mjs';
import {
  checkedHwp5TextboxBodyFlowRequest,
  hwp5TextboxBodyFlowOptions,
} from '../../js/hwp5-textbox-body-flow.mjs';
import { createHwpxChartSeriesRenameCommands } from './hwpx-chart-series-rename-commands.mjs';
import { createHwpxChartTitleCommands } from './hwpx-chart-title-commands.mjs';
import { createHwpxChartLineAreaGroupingCommands } from './hwpx-chart-line-area-grouping-commands.mjs';
import { createHwpxChartBarGroupingCommands } from './hwpx-chart-bar-grouping-commands.mjs';
import { createHwpxChartBarDirectionCommands } from './hwpx-chart-bar-direction-commands.mjs';
import { createHwpxChartKind3DCommands } from './hwpx-chart-kind-3d-commands.mjs';
import { createHwpxChartKindCommands } from './hwpx-chart-kind-commands.mjs';
import { createHwpxChartRightAxisBoundsCommands } from './hwpx-chart-right-axis-bounds-commands.mjs';
import { createHwpxChartXYPointCommands } from './hwpx-chart-xy-point-commands.mjs';
import { createHwpxChartCategoryStructureCommands } from './hwpx-chart-category-structure-commands.mjs';
import { createHwpxChartSeriesStructureCommands } from './hwpx-chart-series-structure-commands.mjs';
import { createHwp5EquationScriptCommands } from './hwp5-equation-script-command.mjs';
import { createPageRestartCommands } from './page-restart-command.mjs';
import { isHwp5ChartCreateProfileVersion } from '../../js/hwp5-chart-create-profiles.mjs';
import {
  queryPictureAnchoredResize,
  commitPictureAnchoredResize,
} from './picture-anchored-resize-command.mjs';
import {
  queryHwp5VerticalMargins,
  commitHwp5VerticalMargins,
} from './hwp5-vertical-margins-command.mjs';
import { hwp5VerticalMarginsBackendQualified } from '../../js/hwp5-vertical-margins-qualification.mjs';
import { createCreatedCellInsetsCommands } from './created-cell-insets-command.mjs';
import { applyCreatedCellPropertiesCommand } from './created-cell-properties-command.mjs';
import { createHwp5ChartDataCommands } from './hwp5-chart-data-command.mjs';
import { createStrictLayoutWorker, strictLayoutKinds } from './strict-layout-worker.mjs';
import { attachHwp5Charts } from './hwp5-chart-content.mjs';
import { attachHwp5EquationRendering } from './hwp5-equation-content.mjs';
import { admitDocumentTextReadSelection } from './document-text-read-selection.mjs';
import { documentTextWindow } from './document-text-window.mjs';
import {
  observedChartCreateProfileVersion,
  requireChartCreateProfile,
  requireHwp5ChartCreateTitle,
} from './chart-create-capability.mjs';
import { sourceTableCellWidthPlan } from './source-table-cell-width.mjs';
import {
  readHwpxNamedFieldParameters,
  setHwpxNamedFieldParameters,
} from './hwpx-named-field-parameters.mjs';
import { sourceTableCellHeightPlan } from './source-table-cell-height.mjs';
import { attachParagraphNumbering } from './paragraph-numbering.mjs';
import {
  HWP5_DOCUMENT_INSERT_MAX_BYTES,
  HWP5_DOCUMENT_INSERT_PROFILE,
} from '../../js/hwp5-document-insert.mjs';
import { copyDocumentInsertRuntimeMessage } from '../../js/hwpx-document-insert.mjs';
import { renameHwpxNamedField, setHwpxNamedFieldValue } from './hwpx-named-field-value.mjs';
import { projectHwp5NamedFields } from './hwp5-named-fields.mjs';
import { displayBookmarks } from './bookmark-content.mjs';
import { displayReferences, sourceFieldTexts } from './reference-content.mjs';
import { hwp5MergeNeighbors } from './hwp5-merge-neighbors.mjs';
import { prepareRichTypingTarget, richTypingProjectionOwners } from './rich-typing-admission.mjs';
import {
  prepareCreatedCellTypingTarget,
  observeCreatedCellTextTarget,
} from './created-cell-typing-admission.mjs';
import { prepareReplaceAllTransaction } from './replace-all-transaction.mjs';
import {
  validateHwp5CurrentReference,
  validateHwp5FormattingReference,
} from './hwp5-current-body-reference.mjs';
import { validateCellStylesMessage } from '../../js/cell-style-command.mjs';
import { formattingCapabilities, queryAtomicFormatting } from './atomic-formatting-command.mjs';
import { createDisplayResourceCache } from './display-resource-cache.mjs';
import { hasWasmFunction, wasmModuleExports } from './wasm-module-exports.mjs';
import { createHwp5Reader } from '../../js/hwp5.mjs';
import {
  availableSectionsCapability,
  availableSectionsRequest,
  availableSectionsContent,
} from './hwp5-available-preview.mjs';
import {
  availableSectionCopyCapability,
  availableSectionCopyRequest,
} from './hwp5-available-copy-preview.mjs';
import { createHwpxReader } from '../../js/hwpx.mjs';
import { createHwpxEditor } from '../../js/hwpx-editor.mjs';
import { applyParagraphSplit, paragraphBreakIntent } from './paragraph-split-command.mjs';
import { attachHwpxCharts } from './hwpx-chart-content.mjs';
import { applyChartPointBatchCommand } from './chart-point-batch-command.mjs';
import { tableColumnWidthPlan } from './table-column-width-plan.mjs';
import { validateCellBackgroundMessage } from '../../js/cell-background-command.mjs';
import { validateCellBorderMessage } from '../../js/cell-border-command.mjs';
import { validateCellBordersMessage } from '../../js/cell-border-batch.mjs';
import { validateCellAppearanceMessage } from '../../js/cell-appearance-command.mjs';
import { hwpxFieldRangeTarget } from './hwpx-field-range-target.mjs';
import { attachCheckBoxes } from './checkbox-content.mjs';
import { attachDutmal } from './dutmal-content.mjs';
import { attachCharacterCompositions } from './character-composition-content.mjs';
import { attachEquations } from './equation-content.mjs';
import { attachEquationRendering, equationBox } from './equation-render-content.mjs';
import { equationBoxWithin, equationRoom } from './equation-room.mjs';
import { objectDocument } from './object-document.mjs';
import { insertObjectSet } from './object-set-insert.mjs';
import {
  projectFieldLabelDisplay,
  projectReadOnlyDisplay,
} from './field-label-display-content.mjs';
import {
  formulaResultTextAvailable,
  projectFormulaResultText,
  spliceFormulaResultText,
  formulaResultTextRangeAllowed,
} from './formula-result-text-command.mjs';
import { createFormulaResultParagraphFilter } from './formula-result-paragraph-filter.mjs';
import { createFormulaResultDisplayLookup } from './formula-result-display-lookup.mjs';
import { attachHwpxPageAreaDeclarations } from './hwpx-page-area-declarations.mjs';
import { attachHwpxOleSources } from './hwpx-ole-content.mjs';
import { readDutmalText, writeDutmalText, dutmalQueryIdentity } from './dutmal-edit-command.mjs';
import {
  readEquationScript,
  writeEquationScript,
  equationQueryIdentity,
} from './equation-edit-command.mjs';
import { createHwpxPasswordDecoder } from '../../js/hwpx-password.mjs';
import { createHwp5PasswordDecoder } from '../../js/hwp5-password.mjs';
import { requirePasswordRemovalConsent } from './password-policy.mjs';
import { displayHwpxContent, HWPX_DISPLAY_BOUNDS } from './hwpx-content.mjs';
import {
  currentTextPreview,
  laterTextPreview,
  outlineContent,
  savedTextPreview,
} from './hwpx-current-text.mjs';
import { abilityFields, paragraphPatch } from './hwpx-paragraph-patch.mjs';
import { typedContent } from './hwpx-typed-content.mjs';
import { projectHwpxWindow } from './hwpx-window-projection.mjs';
import { attachHwpxStyles } from './hwpx-style-content.mjs';
import { attachTabDefinitions } from './tab-definition-content.mjs';
import { attachSectionTabSources } from './section-tab-content.mjs';
import { attachHwp5Styles } from './hwp5-style-content.mjs';
import { attachHwp5TextSourcePolicy } from './hwp5-text-source-policy.mjs';
import { attachHwp5Tables } from './hwp5-table-content.mjs';
import { attachHwp5ParagraphFormats } from './hwp5-paragraph-formats.mjs';
import { attachHwp5Tabs } from './hwp5-tab-content.mjs';
import { attachHwpxParagraphFormats } from './hwpx-paragraph-formats.mjs';
import { attachHwpxFormulas } from './hwpx-formulas-content.mjs';
import { attachHwp5Formulas } from './hwp5-formulas-content.mjs';
import { attachHwp5Forms } from './hwp5-form-content.mjs';
import { attachHwp5FormProperties } from './hwp5-form-property-content.mjs';
import { attachHwpxTables } from './hwpx-table-content.mjs';
import { attachHwpxTableBorders } from './hwpx-table-border-content.mjs';
import { attachCreatedTables } from './created-table-content.mjs';
import { attachDrawingTextBindings } from './drawing-text-content.mjs';
import { withOpenedTables } from './stated-table-height.mjs';
import { withOpenedTextBoxes } from './text-box-growth.mjs';
import { attachEllipses } from './ellipse-content.mjs';
import { attachHwpxPolygons } from './polygon-content.mjs';
import { attachObjectDetails } from './object-details.mjs';
import { attachWrappedShapes } from './wrapped-shapes.mjs';
import { markGroupAnchors } from './floating-polygon-anchor-units.mjs';
import {
  attachAutomaticNumbers,
  retainedAutomaticNumberPlainText,
} from './automatic-number-content.mjs';
import { createAutomaticNumberDisplaySnapshot } from './automatic-number-display-snapshot.mjs';
import { shownTextSelection, storedCaretRequest } from './note-number-places.mjs';
import { attachNoteReferences } from './note-reference-content.mjs';
import { attachHwpxPictures, attachHwpxPictureWatermarks } from './hwpx-picture-content.mjs';
import { attachHwpxPictureCaptions } from './hwpx-picture-captions.mjs';
import { attachHwpxLines } from './hwpx-line-content.mjs';
import { attachHwpxConnectors } from './hwpx-connector-content.mjs';
import { attachHwp5Lines } from './hwp5-line-content.mjs';
import { attachHwp5Ellipses } from './hwp5-ellipse-content.mjs';
import { attachHwpxPageSettings } from './hwpx-page-content.mjs';
import { attachHwp5PageSources } from './hwp5-page-content.mjs';
import { displayContent } from './content.mjs';
import { projectHwp5RootContent } from './hwp5-root-content-projection.mjs';
import { attachHwp5Pictures, readHwp5PictureBytes } from './hwp5-picture-content.mjs';
import { readHwp5TableBackgroundBytes } from './hwp5-table-border-plan.mjs';
import { attachHwp5PictureTails } from './hwp5-picture-tail-content.mjs';
import { projectHwp5PictureGeometry } from './hwp5-picture-geometry.mjs';
import { projectHwp5GroupGeometry } from './hwp5-group-geometry-projection.mjs';
import { clipText } from './content.mjs';
import { createExperimentalHwp5Editor as createHwp5Session } from '../../js/hwp5-editor.mjs';
import { saveDocumentAs } from './document-save.mjs';
import { encodeCharacterRanges } from '../../js/character-range-batch.mjs';
import { createFieldLinkDisplayGuard } from './field-link-display-guard.mjs';
import { queryHwp5WindowContent } from './hwp5-window-query-content.mjs';
import { currentReferenceCommand } from './hwp5-current-reference-command.mjs';
import { attachHwp5CurrentReferences } from './hwp5-current-reference-content.mjs';
import { attachHwp5ListSelectionOwners } from './list-selection-owner.mjs';
import { attachHwp5CreatedTables } from './hwp5-created-table-content.mjs';
import { setHwp5CreatedCellText } from './hwp5-table-creation-command.mjs';
import { insertTable } from './source-table-insert-command.mjs';
import { selectionEditQuery, selectionSplitQuery } from './selection-edit-query.mjs';
import { deleteLineWithMemos } from './memo-line-delete.mjs';
import { applySourceTableGridCommand } from './source-table-grid-command.mjs';
import { readObjectProperty } from './object-property-read.mjs';
import { applyCreatedTableGridCommand } from './created-table-grid-command.mjs';
import { createTypingHistory } from './typing-history.mjs';
import { composeTableDocument } from './table-document.mjs';
import { convertObjectDocument } from './object-conversion.mjs';
import { createMasterPageRuntime, masterPagesOf } from './master-page-runtime.mjs';
import { olePresentation } from './ole-presentation.mjs';
import { objectRangesAvailable, replaceStyledRanges } from './object-range-edit.mjs';
import { applyObjectEdits } from './object-edits.mjs';
import { joinedEdits } from './joined-edits.mjs';
import {
  hwp5CellSplitCapabilities,
  hwp5CellSplitProfile,
  splitHwp5Cells,
} from './hwp5-cell-block-split.mjs';

/** Copy before the first await; no caller buffers or shared memory cross the queue. */
export function copyRuntimeMessage(message) {
  if (Object.getOwnPropertyDescriptor(message ?? {}, 'kind')?.value === 'insert-document')
    return copyDocumentInsertRuntimeMessage(message);

  const ancestors = new Set();
  function validate(value) {
    if (
      value === null ||
      value === undefined ||
      ['string', 'number', 'boolean'].includes(typeof value)
    )
      return;
    if (typeof value !== 'object') throw new TypeError('InvalidRuntimePayload');
    if (
      typeof SharedArrayBuffer !== 'undefined' &&
      (value instanceof SharedArrayBuffer ||
        (ArrayBuffer.isView(value) && value.buffer instanceof SharedArrayBuffer))
    )
      throw new TypeError('SharedRuntimePayloadUnsupported');
    if (
      value instanceof WebAssembly.Module ||
      value instanceof ArrayBuffer ||
      ArrayBuffer.isView(value)
    )
      return;
    if (ancestors.has(value)) throw new TypeError('CyclicRuntimePayload');
    if (
      !Array.isArray(value) &&
      Object.getPrototypeOf(value) !== Object.prototype &&
      Object.getPrototypeOf(value) !== null
    )
      throw new TypeError('InvalidRuntimePayload');
    ancestors.add(value);
    for (const descriptor of Object.values(Object.getOwnPropertyDescriptors(value))) {
      if (descriptor.get || descriptor.set) throw new TypeError('InvalidRuntimePayload');
      validate(descriptor.value);
    }
    ancestors.delete(value);
  }
  validate(message);
  if (!message || typeof message.kind !== 'string') throw new TypeError('InvalidRuntimeMessage');
  return structuredClone(message);
}

/** DOM-free legacy protocol backend. Compile Modules may be shared; instances never are.
 * loadWasmModule is a host boundary, called only for load without an explicit Module.
 * allowReload exists for the legacy Worker; core creates one runtime per candidate.
 */
/** Whether the file had lines matters only while it is opened. An edit does not carry it along. */
function forgetStoredLines(content) {
  for (const flow of content?.paragraphFlows ?? content?.currentParagraphFlows ?? [])
    if (Object.hasOwn(flow, 'stored_lines') && !Object.isFrozen(flow)) delete flow.stored_lines;
}

export function createReaderRuntime({
  wasmModule,
  loadWasmModule,
  allowReload = false,
  referenceScope,
  // The caller copies each reply before the next request, and before anyone else sees it.
  copiesReplies = false,
  // Applies patches to a content, and knows those between revisions of the history.
  contentPatches,
  // What is known of the header already, when another open document has the same.
  headerResources,
} = {}) {
  if (
    referenceScope !== undefined &&
    (typeof referenceScope !== 'string' || !referenceScope.length)
  )
    throw new TypeError('InvalidCurrentReferenceScope');
  const createExperimentalHwp5Editor = (module, input, options = {}) =>
    createHwp5Session(module, input, { ...options, referenceScope });
  let module, bytes, preview, editor, format;
  let readonlyTextReader;
  const textReadSource = () => editor ?? (format === 'hwp5' ? readonlyTextReader : undefined);
  function retireReadonlyTextReader() {
    const previous = readonlyTextReader;
    readonlyTextReader = undefined;
    previous?.close();
  }
  const displayResources = createDisplayResourceCache(headerResources);
  const masterPages = createMasterPageRuntime(
    (resources) => createReaderRuntime({ wasmModule: module, headerResources: resources }),
    displayResources.opened,
  );
  const typingHistories = new WeakMap(); // editor → its runs of typing
  let historyEnabled = false;
  let hwp5DisplaySaveAvailable = false;
  let richTypingScope = 0;
  let hwpxRichTypingOwners = null;
  let historyPoisoned = false;
  let hwpxChartOlePolicy = false;
  let protectionRemoved = false;
  let hwp5StyleOpenError = null;
  let documentWindow = null;
  let hwp5PreviewDirty = false;
  let hwpxCreatedTablesPending = false;
  const strictLayout = createStrictLayoutWorker({
    current: () => ({
      editor,
      format,
      historyEnabled,
      poisoned: historyPoisoned,
    }),
    consent: (value) => requirePasswordRemovalConsent(protectionRemoved, value),
  });
  function normalizationMetadataAvailable() {
    return hasWasmFunction(module, 'hwp5_edit_normalization_info');
  }
  // The range of one message, replaced together with the objects in it.
  function replaceObjects(message) {
    const { section, paragraph, startUnit, endUnit, text, language, name, properties } = message;
    // A reference names the paragraph this range was read from; it must still be there.
    if (format === 'hwp5')
      validateHwp5CurrentReference(
        editor,
        message,
        'InvalidCurrentTextReference',
        'UnsupportedCurrentTextOwner',
        () => true,
      );
    editor.replaceObjectRanges({
      ranges: [{ section, paragraph: paragraph + (format === 'hwpx' ? 1 : 0), startUnit, endUnit }],
      text,
      language,
      name,
      properties,
    });
  }
  // The text edits refuse a range that holds an object or a field. True when it was replaced whole.
  function editOrReplace(message, edit) {
    try {
      edit();
      return false;
    } catch (error) {
      // Words typed into a number that a calculation reads leave its last result.
      const calculated =
        /^(InvalidFormulaNumber|UnsupportedFormulaCell\w+|UnsupportedMergedFormulaCell)$/.test(
          error.message,
        );
      if (
        !(message.endUnit > message.startUnit || calculated) ||
        !objectRangesAvailable(module, format)
      )
        throw error;
      replaceObjects(message);
      return true;
    }
  }
  // Paragraphs that no text edit can join, such as one after a table.
  function joinParagraphs(join, section, left, right) {
    try {
      join();
      return true;
    } catch (error) {
      if (!objectRangesAvailable(module, format)) throw error;
      const end =
        format === 'hwpx' ? hwpxText(section, left).length : editor.text(section, left).length - 1;
      editor.replaceObjectRanges({
        ranges: [
          { section, paragraph: left, startUnit: end, endUnit: end },
          { section, paragraph: right, startUnit: 0, endUnit: 0 },
        ],
        text: '',
      });
      return false;
    }
  }
  function hwpxText(section, paragraph) {
    return anchorView(section, paragraph) ?? editor.fieldLabelDisplayText(section, paragraph);
  }
  function outsideFieldRange(section, paragraph, start, end) {
    if (hwpxCreatedTablesPending && !editor.createdTableHostMode(section)) return false;
    return (
      hasWasmFunction(module, 'hwpx_edit_can_edit_outside_field') &&
      editor.canEditOutsideField(section, paragraph, start, end)
    );
  }
  function hwp5DisplayProjection() {
    if (readonlyTextReader && !editor) return { ...preview, readOnly: true };
    if (hwp5PreviewDirty) refreshCurrentHwp5Preview();
    // Only an explicitly opened native editor can lift the display-only gate.
    return editor && historyEnabled && preview.primarySource === 'distribution_viewtext'
      ? { ...preview, readOnly: false }
      : preview;
  }
  function hwp5ParagraphFormatsAvailable() {
    return [
      'hwp5_edit_para_shape_count',
      'hwp5_edit_para_shape_id',
      'hwp5_edit_set_paragraph_format',
    ].every((name) => hasWasmFunction(module, name));
  }
  let savedTextReader;
  // The display of the last reply as its receiver keeps it, and the reply that may become it.
  let displayedContent = null,
    lastReplied = null;
  // Names the pictures of the document as an edit left them. Text alone never changes them.
  let pictureStamp = { editor: null, revision: 0, stamp: 0, last: 0 };
  function currentPictureStamp() {
    const revision = editor.historyRevision();
    if (pictureStamp.editor !== editor || pictureStamp.revision !== revision) {
      const last = pictureStamp.last + 1;
      pictureStamp = { editor, revision, stamp: last, last };
    }
    return pictureStamp.stamp;
  }
  function stampPictures(content) {
    if (historyEnabled && !content.window) content.pictureStamp = currentPictureStamp();
    return content;
  }
  /** The content follows from one before, which has a stamp unless nobody could edit it yet. */
  function keepPictureStamp({ pictureStamp: stamp = currentPictureStamp() }) {
    pictureStamp = { ...pictureStamp, editor, revision: editor.historyRevision(), stamp };
    return stamp;
  }
  /** After an edit of texts or paragraphs. The save shows that the edited document can be saved. */
  async function refreshHwpxText(typed = false, followed = false, savedBefore = false) {
    if (savedTextReader?.module !== module)
      savedTextReader = { module, reader: await createHwpxReader(module) };
    const { reader } = savedTextReader;
    // Undo and redo lead to a document that was saved when an edit first led there.
    let saved = savedBefore ? undefined : editor.saveForDisplay();
    const read = () => reader.readTextEvents(saved ?? editor.saveForDisplay());
    const current = () =>
      currentTextPreview(editor, read, hasWasmFunction(module, 'hwpx_edit_created_tables'));
    preview = followed
      ? laterTextPreview(current)
      : typed
        ? savedTextPreview(preview, read)
        : current();
    saved = undefined;
  }
  async function refreshHwp5PreviewFallback() {
    if (historyEnabled && editor?.supportsCurrentTextPreview?.()) return;
    const fallback = await createHwp5Reader(module);
    try {
      preview = fallback.readText(editor.save({ allowStaleLayout: true }).bytes);
    } finally {
      fallback.close();
    }
  }
  function hwp5TableCreationAvailable() {
    return (
      Boolean(editor) &&
      [
        'hwp5_edit_insert_table',
        'hwp5_edit_created_tables',
        'hwp5_edit_table_creation_resources',
        'hwp5_edit_current_text_preview',
        'hwp5_edit_current_source_references',
        'hwp5_edit_current_references',
        'hwp5_edit_copy_current_text',
        'hwp5_edit_splice_current',
      ].every((name) => hasWasmFunction(module, name))
    );
  }
  function refreshCurrentHwp5Preview() {
    if (historyEnabled && editor?.supportsCurrentTextPreview?.()) {
      preview = { ...preview, ...editor.currentTextPreview() };
      hwp5PreviewDirty = false;
    }
  }
  const hwp5ChartStructureWritable = () =>
    format === 'hwp5' &&
    historyEnabled &&
    !historyPoisoned &&
    !documentWindow &&
    editor?.historyStats?.()?.protocolVersion === 2;
  const hwp5ChartSeries = createHwp5ChartSeriesCommands(() => editor, hwp5ChartStructureWritable);
  const hwp5ChartCategory = createHwp5ChartCategoryCommands(
    () => editor,
    () => hwp5ChartStructureWritable() && preview?.readOnly !== true,
  );
  const hwp5ChartPoint = createHwp5ChartPointCommands(
    () => editor,
    () => hwp5ChartStructureWritable() && preview?.readOnly !== true,
  );
  const hwp5EquationScripts = createHwp5EquationScriptCommands(
    () => editor,
    () => format === 'hwp5' && historyEnabled && !historyPoisoned && !documentWindow,
  );
  /** The box that an equation needs for a new script. Null leaves the one of the file. */
  const editedEquationBox = (section, node, script) => {
    try {
      const style =
        format === 'hwpx'
          ? editor.equationStyles(section).find((row) => row.node === node)
          : {
              font: 'HYhwpEQ',
              base_unit: editor
                .equationSnapshot(section, 'version-only')
                .find((row) => row.site.equationNode === node).fontSize,
            };
      const box = equationBox(editor, {
        script,
        font: style.font ?? 'HYhwpEQ',
        baseUnit: style.base_unit,
      });
      if (!box) return null;
      const content = format === 'hwpx' ? hwpxDisplay() : hwp5Display();
      return equationBoxWithin(box, equationRoom(content, section, node));
    } catch {
      return null;
    }
  };
  const pageRestarts = createPageRestartCommands(
    () => editor,
    () =>
      ['hwp5', 'hwpx'].includes(format) && historyEnabled && !historyPoisoned && !documentWindow,
  );
  const hwpxChartHistoryAvailable = (capability) => {
    if (
      format !== 'hwpx' ||
      !historyEnabled ||
      historyPoisoned ||
      documentWindow ||
      preview?.readOnly === true ||
      editor?.[capability]?.() !== 1
    )
      return false;
    const stats = editor.historyStats?.();
    return stats?.protocolVersion === 2 && stats.poisoned !== true;
  };
  const hwpxEquationColorAvailable = () =>
    !readonlyTextReader &&
    !preview?.limited &&
    hwpxChartHistoryAvailable('hwpxEquationColorVersion');
  const tableCaptionSideAvailable = () =>
    !readonlyTextReader &&
    !preview?.limited &&
    hwpxChartHistoryAvailable('hwpxTableCaptionSideVersion');
  const hwpxTableCaptionLateralAvailable = () =>
    !readonlyTextReader &&
    !preview?.limited &&
    hwpxChartHistoryAvailable('hwpxTableCaptionLateralVersion');
  const drawingOutlineColorAvailable = () =>
    !readonlyTextReader &&
    !preview?.limited &&
    hwpxChartHistoryAvailable('hwpxDrawingOutlineColorVersion');
  const drawingOutlineWidthAvailable = () =>
    !readonlyTextReader &&
    !preview?.limited &&
    hwpxChartHistoryAvailable('hwpxDrawingOutlineWidthVersion');
  const drawingOutlineStyleAvailable = () =>
    !readonlyTextReader &&
    !preview?.limited &&
    hwpxChartHistoryAvailable('hwpxDrawingOutlineStyleVersion');
  const drawingFillColorAvailable = () =>
    !readonlyTextReader &&
    !preview?.limited &&
    hwpxChartHistoryAvailable('hwpxDrawingFillColorVersion');
  const drawingDeletionAvailable = () =>
    !readonlyTextReader &&
    !preview?.limited &&
    hwpxChartHistoryAvailable('hwpxDrawingDeletionVersion');
  const drawingDeletion = createStandaloneObjectDeletionCommands(
    () => editor,
    drawingDeletionAvailable,
    'hwpx',
    'Drawing',
    checkedHwpxDrawingDeletionTarget,
  );
  const equationDeletionAvailable = () =>
    !readonlyTextReader &&
    !preview?.limited &&
    hwpxChartHistoryAvailable('hwpxEquationDeletionVersion');
  const equationDeletion = createStandaloneObjectDeletionCommands(
    () => editor,
    equationDeletionAvailable,
    'hwpx',
    'Equation',
    checkedHwpxEquationDeletionTarget,
  );
  const textboxInnerInsetsAvailable = () =>
    !readonlyTextReader &&
    !preview?.limited &&
    hwpxChartHistoryAvailable('hwpxTextboxInnerInsetsVersion');
  const pictureDeletionAvailable = () =>
    !readonlyTextReader &&
    !preview?.limited &&
    hwpxChartHistoryAvailable('hwpxPictureDeletionVersion');
  const pictureDeletion = createHwpxPictureDeletionCommands(() => editor, pictureDeletionAvailable);
  const hwp5StandaloneDeletionAvailable = (capability) => {
    if (
      format !== 'hwp5' ||
      !historyEnabled ||
      historyPoisoned ||
      documentWindow ||
      readonlyTextReader ||
      hwp5DisplayProjection()?.readOnly === true ||
      preview?.limited ||
      editor?.[capability]?.() !== 1
    )
      return false;
    const stats = editor.historyStats?.();
    return stats?.protocolVersion === 2 && stats.poisoned !== true;
  };
  const hwp5PictureDeletionAvailable = () =>
    hwp5StandaloneDeletionAvailable('hwp5PictureDeletionVersion');
  const hwp5DrawingDeletionAvailable = () =>
    hwp5StandaloneDeletionAvailable('hwp5DrawingDeletionVersion');
  const hwp5DrawingDeletion = createStandaloneObjectDeletionCommands(
    () => editor,
    hwp5DrawingDeletionAvailable,
    'hwp5',
    'Drawing',
    checkedHwpxDrawingDeletionTarget,
  );
  const hwp5EquationDeletionAvailable = () =>
    hwp5StandaloneDeletionAvailable('hwp5EquationDeletionVersion');
  const hwp5EquationDeletion = createStandaloneObjectDeletionCommands(
    () => editor,
    hwp5EquationDeletionAvailable,
    'hwp5',
    'Equation',
    checkedHwpxEquationDeletionTarget,
  );
  const hwp5EquationColorAvailable = () =>
    hwp5StandaloneDeletionAvailable('hwp5EquationColorVersion');
  const hwp5TextboxInnerInsetsAvailable = () =>
    hwp5StandaloneDeletionAvailable('hwp5TextboxInnerInsetsVersion');
  const hwp5TableCaptionSideAvailable = () =>
    hwp5StandaloneDeletionAvailable('hwp5TableCaptionSideVersion');
  const hwp5TableCaptionLateralAvailable = () =>
    hwp5StandaloneDeletionAvailable('hwp5TableCaptionLateralVersion');
  const hwp5DrawingOutlineColorAvailable = () =>
    hwp5StandaloneDeletionAvailable('hwp5DrawingOutlineColorVersion');
  const hwp5DrawingOutlineWidthAvailable = () =>
    hwp5StandaloneDeletionAvailable('hwp5DrawingOutlineWidthVersion');
  const hwp5DrawingOutlineStyleAvailable = () =>
    hwp5StandaloneDeletionAvailable('hwp5DrawingOutlineStyleVersion');
  const outlineStrokeOperations = {
    'outline-color': {
      label: 'DrawingOutlineColor',
      hwp5: hwp5DrawingOutlineColorAvailable,
      hwpx: drawingOutlineColorAvailable,
    },
    'outline-width': {
      label: 'DrawingOutlineWidth',
      hwp5: hwp5DrawingOutlineWidthAvailable,
      hwpx: drawingOutlineWidthAvailable,
    },
    'outline-style': {
      label: 'DrawingOutlineStyle',
      hwp5: hwp5DrawingOutlineStyleAvailable,
      hwpx: drawingOutlineStyleAvailable,
    },
  };
  function outlineStrokeOperation(kind) {
    const hwp5 = kind.startsWith('hwp5-');
    const part = kind.slice(kind.indexOf('-outline-') + 1, kind.lastIndexOf('-'));
    const operation = outlineStrokeOperations[part];
    return {
      label: (hwp5 ? 'Hwp5' : 'Hwpx') + operation.label,
      available: hwp5 ? operation.hwp5 : operation.hwpx,
    };
  }
  const hwp5DrawingFillColorAvailable = () =>
    hwp5StandaloneDeletionAvailable('hwp5DrawingFillColorVersion');
  const hwp5PictureDeletion = createHwpxPictureDeletionCommands(
    () => editor,
    hwp5PictureDeletionAvailable,
    'hwp5',
  );
  const chartSeriesStructureAvailable = () =>
    hwpxChartHistoryAvailable('chartSeriesStructureVersion');
  const chartLineAreaGroupingAvailable = () =>
    hwpxChartHistoryAvailable('chartLineAreaGroupingVersion');
  const chartLineAreaGrouping = createHwpxChartLineAreaGroupingCommands(
    () => editor,
    chartLineAreaGroupingAvailable,
  );
  const chartBarGroupingAvailable = () => hwpxChartHistoryAvailable('chartBarGroupingVersion');
  const chartBarGrouping = createHwpxChartBarGroupingCommands(
    () => editor,
    chartBarGroupingAvailable,
  );
  const chartBarDirectionAvailable = () => hwpxChartHistoryAvailable('chartBarDirectionVersion');
  const chartBarDirection = createHwpxChartBarDirectionCommands(
    () => editor,
    chartBarDirectionAvailable,
  );
  const chartKind3DAvailable = () => hwpxChartHistoryAvailable('chartKind3DVersion');
  const chartKind3D = createHwpxChartKind3DCommands(() => editor, chartKind3DAvailable);
  const chartKindAvailable = () => hwpxChartHistoryAvailable('chartKindVersion');
  const chartKind = createHwpxChartKindCommands(() => editor, chartKindAvailable);
  const chartRightAxisBoundsAvailable = () =>
    hwpxChartHistoryAvailable('chartRightAxisBoundsVersion');
  const chartRightAxisBounds = createHwpxChartRightAxisBoundsCommands(
    () => editor,
    chartRightAxisBoundsAvailable,
  );
  const chartXYPointAvailable = () => hwpxChartHistoryAvailable('chartXYPointVersion');
  const chartXYPoint = createHwpxChartXYPointCommands(() => editor, chartXYPointAvailable);
  const chartCategoryStructureAvailable = () =>
    hwpxChartHistoryAvailable('chartCategoryStructureVersion');
  const chartCategoryStructure = createHwpxChartCategoryStructureCommands(
    () => editor,
    chartCategoryStructureAvailable,
  );
  const chartSeriesStructure = createHwpxChartSeriesStructureCommands(
    () => editor,
    chartSeriesStructureAvailable,
  );
  const createdCellInsetsAvailable = () =>
    (format === 'hwp5' || format === 'hwpx') &&
    historyEnabled &&
    !historyPoisoned &&
    !documentWindow &&
    preview?.readOnly !== true &&
    editor?.supportsCreatedCellInsets?.() === true;
  const createdCellInsets = createCreatedCellInsetsCommands(
    () => editor,
    createdCellInsetsAvailable,
  );
  const chartSeriesRenameAvailable = () => {
    if (
      format !== 'hwpx' ||
      !historyEnabled ||
      historyPoisoned ||
      documentWindow ||
      preview?.readOnly === true ||
      editor?.supportsHwpxChartSeriesRename?.() !== true
    )
      return false;
    const stats = editor.historyStats?.();
    return stats?.protocolVersion === 2 && stats.poisoned !== true;
  };
  const chartSeriesRename = createHwpxChartSeriesRenameCommands(
    () => editor,
    chartSeriesRenameAvailable,
  );
  const chartTitleEditAvailable = () => {
    if (
      format !== 'hwpx' ||
      !historyEnabled ||
      historyPoisoned ||
      documentWindow ||
      preview?.readOnly === true ||
      editor?.supportsHwpxChartTitleEdit?.() !== true
    )
      return false;
    const stats = editor.historyStats?.();
    return stats?.protocolVersion === 2 && stats.poisoned !== true;
  };
  const chartTitleEdit = createHwpxChartTitleCommands(() => editor, chartTitleEditAvailable);
  const hwp5ChartData = createHwp5ChartDataCommands(
    () => editor,
    () =>
      format === 'hwp5' &&
      historyEnabled &&
      !historyPoisoned &&
      editor?.historyStats?.()?.protocolVersion === 2 &&
      typeof globalThis.OffscreenCanvas === 'function',
  );
  function tableDeletionHistoryReady(stats) {
    if (
      (format !== 'hwp5' && format !== 'hwpx') ||
      !historyEnabled ||
      historyPoisoned ||
      documentWindow ||
      readonlyTextReader ||
      preview?.readOnly === true
    )
      return false;
    const currentStats = stats ?? editor?.historyStats?.();
    return currentStats?.protocolVersion === 2 && currentStats.poisoned !== true;
  }
  function originalTableDeletionAvailable(stats) {
    return (
      tableDeletionHistoryReady(stats) &&
      (format === 'hwp5'
        ? editor?.supportsHwp5TableDeletionAbi?.() === true
        : editor?.supportsHwpxTableDeletionAbi?.() === true)
    );
  }
  function createdTableDeletionAvailable(stats) {
    return tableDeletionHistoryReady(stats) && editor?.supportsCreatedTableDeletionAbi?.() === true;
  }
  function hwp5TextboxBodyFlowAvailable() {
    return (
      historyEnabled &&
      !historyPoisoned &&
      !documentWindow &&
      !readonlyTextReader &&
      preview?.readOnly !== true &&
      !preview?.limited &&
      editor?.historyStats?.()?.protocolVersion === 2 &&
      editor?.historyStats?.()?.poisoned !== true &&
      editor?.supportsTextboxBodyFlow?.() === true
    );
  }
  function hwp5Display(projected = null) {
    refreshCurrentHwp5Preview();
    if (typeof projected === 'function') projected = projected();
    if (!projected && documentWindow) {
      const total = preview.sections.reduce((sum, section) => sum + section.paragraphs.length, 0);
      const offset = Math.min(documentWindow.offset, Math.max(0, total - 1));
      projected =
        !editor && readonlyTextReader
          ? displayContent(hwp5DisplayProjection(), {
              paragraphOffset: offset,
              maxParagraphs: Math.min(documentWindow.count, total - offset),
              maxUnits: 4 * 1024 * 1024,
            })
          : queryHwp5WindowContent(
              editor,
              hwp5DisplayProjection(),
              { offset, count: Math.min(documentWindow.count, total - offset) },
              hwp5ParagraphFormatsAvailable(),
            );
    }
    const content = projected ?? displayContent(hwp5DisplayProjection());
    content.paragraphBreakAvailable = editor?.supportsParagraphBreaks?.() === true;
    content.editorSessionAvailable = Boolean(editor);
    if (historyEnabled) content.masterPageStamp = editor?.masterPageStamp?.() ?? 0;
    if (hwp5TextboxBodyFlowAvailable()) content.hwp5TextboxBodyFlowVersion = 1;
    content.imageInsertionAvailable =
      historyEnabled &&
      !historyPoisoned &&
      editor?.historyStats?.()?.protocolVersion === 2 &&
      editor?.supportsImageInsertionAbi?.() === true;
    if (content.imageInsertionAvailable && editor?.supportsCellImageInsertionAbi?.() === true)
      content.cellImageInsertionAvailable = true;
    if (
      content.cellImageInsertionAvailable &&
      editor?.supportsCreatedCellImageInsertionAbi?.() === true
    )
      content.createdCellImageInsertionAvailable = true;
    content.equationInsertionAvailable =
      historyEnabled &&
      !historyPoisoned &&
      editor?.historyStats?.()?.protocolVersion === 2 &&
      editor?.supportsEquationInsertionAbi?.() === true;
    if (content.equationInsertionAvailable && editor?.supportsCellEquationInsertionAbi?.() === true)
      content.cellEquationInsertionAvailable = true;
    if (
      content.cellEquationInsertionAvailable &&
      editor?.supportsMergedCellEquationInsertionAbi?.() === true
    )
      content.mergedCellEquationInsertionAvailable = true;
    if (
      content.cellEquationInsertionAvailable &&
      editor?.supportsCreatedCellEquationInsertionAbi?.() === true
    )
      content.createdCellEquationInsertionAvailable = true;
    const createNote =
      historyEnabled && !historyPoisoned && editor?.supportsNoteCreationAbi?.() === true;
    const deleteNote =
      historyEnabled && !historyPoisoned && editor?.supportsNoteDeletionAbi?.() === true;
    const noteEditing =
      (createNote || deleteNote) &&
      editor.historyStats?.()?.protocolVersion === 2 &&
      // Files before 5.0.1.7 have no known layout for a note.
      editor.fileVersion() >= 0x05000107 &&
      (editor.sectionCount() === 1 || editor.supportsIndependentNoteSections?.() === true);
    content.noteCreationAvailable = noteEditing && createNote;
    content.noteDeletionAvailable = noteEditing && deleteNote;
    content.controlInsertionAvailable =
      historyEnabled &&
      !historyPoisoned &&
      editor?.historyStats?.()?.protocolVersion === 2 &&
      editor.supportsControlInsertionAbi?.() === true;
    content.fieldRemovalAvailable =
      content.controlInsertionAvailable && editor.supportsFieldRemovalAbi?.() === true;
    content.paragraphMoveAvailable =
      content.controlInsertionAvailable && editor.supportsParagraphMoveAbi?.() === true;
    const chartProfileVersion = editor?.chartCreateProfileVersion?.();
    content.hwp5ChartCreateProfileVersion = isHwp5ChartCreateProfileVersion(chartProfileVersion)
      ? chartProfileVersion
      : 0;
    if (editor?.chartCreateComboVersion?.() === 1) content.hwp5ChartCreateComboVersion = 1;
    if (editor?.chartCreateTitleVersion?.() === 1) content.hwp5ChartCreateTitleVersion = 1;
    content.chartCreationAvailable =
      historyEnabled &&
      !historyPoisoned &&
      editor?.historyStats?.()?.protocolVersion === 2 &&
      content.hwp5ChartCreateProfileVersion !== 0 &&
      typeof globalThis.OffscreenCanvas === 'function';
    if (content.chartCreationAvailable && editor?.supportsCellChartInsertionAbi?.() === true)
      content.cellChartInsertionAvailable = true;
    if (
      content.cellChartInsertionAvailable &&
      editor?.supportsMergedCellChartInsertionAbi?.() === true
    )
      content.mergedCellChartInsertionAvailable = true;
    content.hwp5ChartLiteralEditAvailable =
      historyEnabled &&
      !historyPoisoned &&
      editor?.historyStats?.()?.protocolVersion === 2 &&
      editor?.supportsHwp5ChartLiteralEditAbi?.() === true &&
      typeof globalThis.OffscreenCanvas === 'function';
    if (content.hwp5ChartLiteralEditAvailable && editor?.supportsHwp5CellChartDataAbi?.() === true)
      content.hwp5CellChartDataAvailable = true;
    if (
      content.hwp5CellChartDataAvailable &&
      editor?.supportsHwp5CellChartStructureAbi?.() === true
    )
      content.hwp5CellChartStructureAvailable = true;
    if (content.hwp5CellChartDataAvailable && editor?.supportsHwp5CellChartSizeAbi?.() === true)
      content.hwp5CellChartSizeAvailable = true;
    if (content.hwp5CellChartDataAvailable && editor?.supportsHwp5CellChartTitleAbi?.() === true)
      content.hwp5CellChartTitleAvailable = true;
    if (
      content.hwp5CellChartDataAvailable &&
      editor?.supportsHwp5CellChartDirectionAbi?.() === true
    )
      content.hwp5CellChartDirectionAvailable = true;
    if (
      content.hwp5CellChartDirectionAvailable &&
      editor?.supportsHwp5CellChartBarGroupingAbi?.() === true
    )
      content.hwp5CellChartBarGroupingAvailable = true;
    if (
      content.hwp5CellChartDataAvailable &&
      editor?.supportsHwp5CellChartRightAxisAbi?.() === true
    )
      content.hwp5CellChartRightAxisAvailable = true;
    if (content.hwp5CellChartDataAvailable && editor?.supportsHwp5CellChartLineAreaAbi?.() === true)
      content.hwp5CellChartLineAreaAvailable = true;
    content.sourceTableCellWidthAvailable =
      Boolean(editor) &&
      historyEnabled &&
      [
        'hwp5_edit_set_cell_sizes',
        'hwp5_edit_table_bindings',
        'hwp5_edit_cell_layout_sources',
        'hwp5_edit_table_layout_sources',
      ].every((name) => hasWasmFunction(module, name));
    content.sourceTableCellHeightAvailable = content.sourceTableCellWidthAvailable;
    content.sourceTableGridAvailable = editor?.supportsSourceTableGrid?.() === true;
    content.sourceTableCellMergeAvailable = editor?.supportsSourceTableCellMerge?.() === true;
    content.sourceTableCellMergeWithSpansAvailable =
      editor?.supportsSourceTableCellMergeWithSpans?.() === true;
    content.sourceTableCellSplitAvailable = editor?.supportsSourceTableCellSplit?.() === true;
    if (content.sourceTableCellSplitAvailable && historyEnabled)
      content.sourceTableCellSplitProfile =
        format === 'hwp5' ? hwp5CellSplitProfile(editor) : editor.sourceTableCellSplitProfile();
    const observedDocInfoAvailable = [
      'hwp5_edit_open_observed_docinfo',
      'hwp5_edit_observed_docinfo_diagnostics',
    ].every((name) =>
      wasmModuleExports(module).some((entry) => entry.kind === 'function' && entry.name === name),
    );
    if (observedDocInfoAvailable) {
      content.observedDocInfoEditingAvailable =
        !editor &&
        preview.primarySource !== 'distribution_viewtext' &&
        ['UnexpectedEnd', 'RepairedSourceUnsupported', 'ResourceCountMismatch'].includes(
          hwp5StyleOpenError,
        );
      content.observedDocInfoDiagnostics = editor?.observedDocInfoDiagnostics() ?? null;
    }
    if (historyEnabled || editor?.supportsAtomicFormatting?.())
      attachHwp5CurrentReferences(editor, preview, content);
    attachHwp5CreatedTables(editor, content, hwp5TableCreationAvailable(), preview.sections.length);
    const normalizationExport =
      preview.primarySource === 'distribution_viewtext'
        ? 'hwp5_edit_open_normalized_distribution'
        : 'hwp5_edit_open_normalized';
    content.normalizationEditingAvailable =
      normalizationMetadataAvailable() &&
      hwp5StyleOpenError === 'RepairedSourceUnsupported' &&
      hasWasmFunction(module, normalizationExport);
    if (editor?.supportsNormalizationInfo()) content.normalizationInfo = editor.normalizationInfo();
    content.documentWindowAvailable = hasWasmFunction(module, 'hwp5_edit_field_spans');
    if (preview.primarySource === 'distribution_viewtext')
      content.primarySource = preview.primarySource;
    content.distributionEditingAvailable =
      preview.primarySource === 'distribution_viewtext' &&
      hasWasmFunction(module, 'hwp5_edit_open_distribution') &&
      (hwp5StyleOpenError !== 'RepairedSourceUnsupported' || content.normalizationEditingAvailable);
    content.paragraphAlignmentAvailable = hasWasmFunction(
      module,
      'hwp5_edit_set_paragraph_alignment',
    );
    content.paragraphMarginsAvailable = hasWasmFunction(module, 'hwp5_edit_set_paragraph_margins');
    content.paragraphSpacingAvailable = hasWasmFunction(module, 'hwp5_edit_set_paragraph_spacing');
    content.characterPropertiesAvailable = hasWasmFunction(
      module,
      'hwp5_edit_set_character_properties',
    );
    content.characterPropertiesRangesAvailable = hasWasmFunction(
      module,
      'hwp5_edit_set_character_properties_ranges',
    );
    content.paragraphReplacementAvailable = hasWasmFunction(
      module,
      'hwp5_edit_replace_paragraph_ranges',
    );
    content.objectRangeReplacementAvailable = objectRangesAvailable(module, format);
    content.characterUnderlineAvailable = [
      'hwp5_edit_set_character_underline',
      'hwp5_edit_character_underlines',
    ].every((name) => hasWasmFunction(module, name));
    content.characterStrikeAvailable = [
      'hwp5_edit_set_character_strike',
      'hwp5_edit_character_strikes',
    ].every((name) => hasWasmFunction(module, name));
    content.characterStrikeRangesAvailable =
      content.characterStrikeAvailable &&
      hasWasmFunction(module, 'hwp5_edit_set_character_strike_ranges');
    content.characterUnderlineRangesAvailable =
      content.characterUnderlineAvailable &&
      hasWasmFunction(module, 'hwp5_edit_set_character_underline_ranges');
    content.characterUnderlineColorAvailable = hasWasmFunction(
      module,
      'hwp5_edit_set_character_underline_color',
    );
    content.characterStrikeColorAvailable =
      content.characterStrikeAvailable &&
      ['hwp5_edit_set_character_strike_color', 'hwp5_edit_character_strike_styles'].every((name) =>
        hasWasmFunction(module, name),
      );
    content.characterTextColorAvailable = hasWasmFunction(
      module,
      'hwp5_edit_set_character_text_color',
    );
    content.characterShadeAvailable = hasWasmFunction(module, 'hwp5_edit_set_character_shade');
    content.characterEffectAvailable = hasWasmFunction(module, 'hwp5_edit_set_character_effect');
    content.characterEffectExclusiveAvailable = hasWasmFunction(
      module,
      'hwp5_edit_set_character_effect_exclusive',
    );
    content.characterEffectRangesExclusiveAvailable = wasmModuleExports(module).some(
      (entry) =>
        entry.name === 'hwp5_edit_set_character_effect_ranges_exclusive' &&
        entry.kind === 'function',
    );
    content.characterOutlineAvailable = hasWasmFunction(module, 'hwp5_edit_set_character_outline');
    content.characterOutlineRangesAvailable = hasWasmFunction(
      module,
      'hwp5_edit_set_character_outline_ranges',
    );
    content.characterOutlineExtendedAvailable = hasWasmFunction(
      module,
      'hwp5_edit_set_character_outline_extended',
    );
    content.characterOutlineRangesExtendedAvailable = wasmModuleExports(module).some(
      (entry) =>
        entry.name === 'hwp5_edit_set_character_outline_ranges_extended' &&
        entry.kind === 'function',
    );
    content.characterEffectRangesAvailable = hasWasmFunction(
      module,
      'hwp5_edit_set_character_effect_ranges',
    );
    content.characterFontAvailable = hasWasmFunction(module, 'hwp5_edit_set_character_font');
    content.characterFontNameAvailable = hasWasmFunction(
      module,
      'hwp5_edit_set_character_font_name',
    );
    content.namedFontTextAvailable = hasWasmFunction(module, 'hwp5_edit_splice_font_name');
    content.characterPropertyTextAvailable = hasWasmFunction(
      module,
      'hwp5_edit_splice_character_properties',
    );
    content.namedFontPropertyTextAvailable = hasWasmFunction(
      module,
      'hwp5_edit_splice_font_name_properties',
    );
    content.namedFontReplacementAvailable = hasWasmFunction(
      module,
      'hwp5_edit_replace_paragraph_ranges_font_name',
    );
    content.characterPropertyReplacementAvailable = hasWasmFunction(
      module,
      'hwp5_edit_replace_paragraph_ranges_properties',
    );
    content.namedFontPropertyReplacementAvailable = wasmModuleExports(module).some(
      (entry) =>
        entry.name === 'hwp5_edit_replace_paragraph_ranges_font_name_properties' &&
        entry.kind === 'function',
    );
    content.characterFontNameRangesAvailable = hasWasmFunction(
      module,
      'hwp5_edit_set_character_font_name_ranges',
    );
    content.characterFontRangesAvailable = hasWasmFunction(
      module,
      'hwp5_edit_set_character_font_ranges',
    );
    content.characterTextColorRangesAvailable = hasWasmFunction(
      module,
      'hwp5_edit_set_character_text_color_ranges',
    );
    content.characterShadeRangesAvailable = hasWasmFunction(
      module,
      'hwp5_edit_set_character_shade_ranges',
    );
    if (protectionRemoved) content.passwordProtectionRemoved = true;
    attachHwp5TextSourcePolicy(editor, content);
    if (content.window) return attachHwp5EquationRendering(editor, content);
    const paragraphFormatAvailable = hwp5ParagraphFormatsAvailable();
    const prepared = attachHwp5PictureTails(
      editor,
      attachHwp5Pictures(
        editor,
        attachHwp5PageSources(
          editor,
          attachHwp5ParagraphFormats(
            editor,
            attachHwp5Tables(
              editor,
              preview,
              attachHwp5Styles(editor, preview, content, hwp5StyleOpenError),
            ),
            paragraphFormatAvailable,
          ),
        ),
      ),
    );
    attachHwp5Tabs(editor, prepared);
    prepared.hwp5GroupGeometry = projectHwp5GroupGeometry(prepared);
    attachHwp5Forms(editor, prepared);
    attachHwp5FormProperties(editor, prepared);
    prepared.hwp5FormTextEditAvailable =
      historyEnabled && editor?.supportsFormTextEdit?.() === true;
    prepared.hwp5FormTextLayoutRetentionAvailable =
      prepared.hwp5FormTextEditAvailable && editor?.supportsFormTextLayoutRetention?.() === true;
    prepared.hwp5CheckBoxStateEditAvailable =
      historyEnabled && editor?.supportsCheckBoxStateEdit?.() === true;
    prepared.hwp5RadioSelectAvailable =
      historyEnabled && editor?.supportsRadioButtonSelect?.() === true;
    prepared.hwp5UnnamedRadioSelectAvailable =
      prepared.hwp5RadioSelectAvailable && editor?.supportsUnnamedRadioSelect?.() === true;
    attachHwp5Lines(editor, prepared);
    attachHwp5Ellipses(editor, prepared);
    if (prepared.hwp5Pictures?.length) {
      const pictures = projectHwp5PictureGeometry(prepared);
      if (pictures.state === 'projected') prepared.pictures = pictures.pictures;
      else prepared.hwp5PictureGeometryError = pictures.error;
    }
    attachHwp5Formulas(
      editor,
      prepared,
      ['hwp5_edit_formula_sources', 'hwp5_edit_set_formula_definition'].every((name) =>
        hasWasmFunction(module, name),
      ),
    );
    // Bind each EQEDIT before resolving a neighboring chart's physical
    // control. The raw and displayed indices diverge after the first marker.
    if (editor?.supportsInlineCellFrames?.() === true)
      prepared.hwp5InlineCellFramesAvailable = true;
    const chartContent = attachHwp5Charts(editor, attachHwp5EquationRendering(editor, prepared));
    const roots = projectHwp5RootContent(chartContent);
    if (roots.state === 'projected')
      return attachParagraphNumbering(editor, attachHwp5ListSelectionOwners(roots.content));
    if (
      prepared.hwp5Drawings?.length &&
      prepared.hwp5Drawings.every((row) => row.source.kind_id === 0x24636f6e)
    )
      prepared.hwp5GroupPageModelError = roots.error;
    else prepared.hwp5DrawingPageModelError = roots.error;
    return attachParagraphNumbering(
      editor,
      attachHwp5ListSelectionOwners({
        ...chartContent,
        ...(prepared.hwp5GroupPageModelError
          ? { hwp5GroupPageModelError: prepared.hwp5GroupPageModelError }
          : {}),
        ...(prepared.hwp5DrawingPageModelError
          ? { hwp5DrawingPageModelError: prepared.hwp5DrawingPageModelError }
          : {}),
      }),
    );
  }
  function currentTextboxBodyFlowOptions(witness) {
    if (!witness.editable || !witness.flow || witness.historyRevision !== editor.historyRevision())
      return null;
    const content = hwp5Display();
    const { section, node } = witness.selector;
    const { control_node: controlNode } = witness.owner;
    const roots = (content.hwp5Drawings ?? []).filter(
      (row) =>
        row.section === section && row.componentNode === node && row.controlNode === controlNode,
    );
    const drawings = (content.drawings ?? []).filter(
      (row) =>
        row.section === section && row.drawingNode === node && row.controlNode === controlNode,
    );
    if (roots.length !== 1 || roots[0].source.flags !== witness.flags || drawings.length !== 1)
      return null;
    return hwp5TextboxBodyFlowOptions(witness.flags, {
      squareSides: true,
      topAndBottom: drawings[0].hwp5CanonicalTopBottom === true,
    });
  }
  function anchorView(section, paragraph) {
    try {
      return editor.anchorText(section, paragraph);
    } catch (error) {
      if (
        [
          'MissingTextSite',
          'UnsupportedParagraphControl',
          'UnsupportedInlineControl',
          'SourceBindingMismatch',
          'UnsupportedTextPositionProjection',
          'HwpxAnchorEditAbiUnavailable',
          'UnsupportedStructuralAnchorEdit',
          'UnsupportedStructuralFieldEdit',
        ].includes(error.message)
      )
        return null;
      throw error;
    }
  }
  function hwpxDisplay(projected) {
    if (typeof editor?.withDocumentReadObservations === 'function')
      return stampPictures(
        editor.withDocumentReadObservations(() => hwpxDisplayCurrent(projected)),
      );
    return stampPictures(hwpxDisplayCurrent(projected));
  }
  function hwpxDisplayCurrent(projected) {
    const resources = displayResources.view(editor);
    if (!projected && documentWindow) {
      const offset = Math.min(documentWindow.offset, Math.max(0, preview.paragraphCount - 1));
      const count = Math.min(documentWindow.count, preview.paragraphCount - offset);
      projected = projectHwpxWindow(editor, preview, { offset, count });
    }
    const outlined = !projected && preview.outline !== undefined;
    const content = projected ?? (outlined ? outlineContent(preview) : displayHwpxContent(preview));
    if (!content.window && editor?.supportsHyperlinkEdit?.() === true)
      content.hwpxHyperlinkEditVersion = 1;
    if (!content.window && editor?.supportsHyperlinkDiscovery?.() === true)
      content.hwpxHyperlinkDiscoveryAvailable = true;
    content.paragraphBreakAvailable = editor?.supportsParagraphBreaks?.() === true;
    if (!content.window) attachHwpxFormulas(editor, content);
    content.formulaDefinitionAvailable = hasWasmFunction(
      module,
      'hwpx_edit_set_formula_definition',
    );
    const formulaExports = new Set(
      wasmModuleExports(module)
        .filter((entry) => entry.kind === 'function')
        .map((entry) => entry.name),
    );
    attachHwpxCharts(editor, content, formulaExports, hwpxChartOlePolicy);
    content.manualFormulaResultAvailable =
      typeof editor.setManualFormulaResult === 'function' &&
      ['hwpx_edit_set_manual_formula_result', 'hwpx_edit_manual_formula_result_max_bytes'].every(
        (name) => formulaExports.has(name),
      );
    content.manualFormulaResultTextAvailable = formulaResultTextAvailable(editor, module);
    const formulaResultContext =
      content.manualFormulaResultTextAvailable && content.window
        ? attachHwpxFormulas(editor, { paragraphs: content.paragraphs })
        : content;
    const formulaResultSections = new Set(
      (formulaResultContext.formulas ?? []).map((row) => row.section),
    );
    const formulaResultParagraph = createFormulaResultParagraphFilter(editor, formulaExports);
    const formulaDisplay = createFormulaResultDisplayLookup(editor, formulaExports);
    content.paragraphAlignmentAvailable = hasWasmFunction(
      module,
      'hwpx_edit_set_paragraph_alignment',
    );
    content.paragraphMarginsAvailable = hasWasmFunction(module, 'hwpx_edit_set_paragraph_margins');
    content.paragraphSpacingAvailable = hasWasmFunction(module, 'hwpx_edit_set_paragraph_spacing');
    content.characterPropertiesAvailable = hasWasmFunction(
      module,
      'hwpx_edit_set_character_properties',
    );
    content.characterPropertiesRangesAvailable = hasWasmFunction(
      module,
      'hwpx_edit_set_character_properties_ranges',
    );
    content.paragraphReplacementAvailable = hasWasmFunction(
      module,
      'hwpx_edit_replace_paragraph_ranges',
    );
    content.objectRangeReplacementAvailable = objectRangesAvailable(module, format);
    content.characterUnderlineAvailable = [
      'hwpx_edit_set_character_underline',
      'hwpx_edit_character_underlines',
    ].every((name) => hasWasmFunction(module, name));
    content.characterStrikeAvailable = [
      'hwpx_edit_set_character_strike',
      'hwpx_edit_character_strikes',
    ].every((name) => hasWasmFunction(module, name));
    content.characterStrikeRangesAvailable =
      content.characterStrikeAvailable &&
      hasWasmFunction(module, 'hwpx_edit_set_character_strike_ranges');
    content.characterUnderlineRangesAvailable =
      content.characterUnderlineAvailable &&
      hasWasmFunction(module, 'hwpx_edit_set_character_underline_ranges');
    content.characterUnderlineColorAvailable = hasWasmFunction(
      module,
      'hwpx_edit_set_character_underline_color',
    );
    content.characterStrikeColorAvailable =
      content.characterStrikeAvailable &&
      ['hwpx_edit_set_character_strike_color', 'hwpx_edit_character_strike_styles'].every((name) =>
        hasWasmFunction(module, name),
      );
    content.characterTextColorAvailable = hasWasmFunction(
      module,
      'hwpx_edit_set_character_text_color',
    );
    content.characterShadeAvailable = hasWasmFunction(module, 'hwpx_edit_set_character_shade');
    content.characterEffectAvailable = hasWasmFunction(module, 'hwpx_edit_set_character_effect');
    content.characterEffectExclusiveAvailable = hasWasmFunction(
      module,
      'hwpx_edit_set_character_effect_exclusive',
    );
    content.characterEffectRangesExclusiveAvailable = wasmModuleExports(module).some(
      (entry) =>
        entry.name === 'hwpx_edit_set_character_effect_ranges_exclusive' &&
        entry.kind === 'function',
    );
    content.characterOutlineAvailable = hasWasmFunction(module, 'hwpx_edit_set_character_outline');
    content.characterOutlineRangesAvailable = hasWasmFunction(
      module,
      'hwpx_edit_set_character_outline_ranges',
    );
    content.characterOutlineExtendedAvailable = false;
    content.characterOutlineRangesExtendedAvailable = false;
    content.characterEffectRangesAvailable = hasWasmFunction(
      module,
      'hwpx_edit_set_character_effect_ranges',
    );
    content.characterFontAvailable = hasWasmFunction(module, 'hwpx_edit_set_character_font');
    content.characterFontNameAvailable = hasWasmFunction(
      module,
      'hwpx_edit_set_character_font_name',
    );
    content.namedFontTextAvailable = hasWasmFunction(module, 'hwpx_edit_splice_font_name');
    content.characterPropertyTextAvailable = hasWasmFunction(
      module,
      'hwpx_edit_splice_character_properties',
    );
    content.namedFontPropertyTextAvailable = hasWasmFunction(
      module,
      'hwpx_edit_splice_font_name_properties',
    );
    content.namedFontReplacementAvailable = hasWasmFunction(
      module,
      'hwpx_edit_replace_paragraph_ranges_font_name',
    );
    content.characterPropertyReplacementAvailable = hasWasmFunction(
      module,
      'hwpx_edit_replace_paragraph_ranges_properties',
    );
    content.namedFontPropertyReplacementAvailable = wasmModuleExports(module).some(
      (entry) =>
        entry.name === 'hwpx_edit_replace_paragraph_ranges_font_name_properties' &&
        entry.kind === 'function',
    );
    content.characterFontNameRangesAvailable = hasWasmFunction(
      module,
      'hwpx_edit_set_character_font_name_ranges',
    );
    content.characterFontRangesAvailable = hasWasmFunction(
      module,
      'hwpx_edit_set_character_font_ranges',
    );
    content.characterTextColorRangesAvailable = hasWasmFunction(
      module,
      'hwpx_edit_set_character_text_color_ranges',
    );
    content.characterShadeRangesAvailable = hasWasmFunction(
      module,
      'hwpx_edit_set_character_shade_ranges',
    );
    let units = 0;
    const fieldLinkGuard = createFieldLinkDisplayGuard();
    const currentText = new Map();
    const automaticNumberSnapshot = createAutomaticNumberDisplaySnapshot(editor);
    const nextMerge = new Map(),
      previousMerge = new Map();
    const neighborAvailable = hasWasmFunction(module, 'hwpx_edit_paragraph_neighbors');
    for (const section of new Set(content.paragraphs.map((p) => p.section))) {
      for (const row of outlined ? preview.outline[section] : editor.paragraphTextSnapshot(section))
        currentText.set(`${section}:${row.paragraph - 1}`, row);
      if (neighborAvailable) {
        const neighbors = editor.paragraphNeighbors(section);
        for (const [index, value] of neighbors.next.entries()) {
          const paragraph = neighbors.firstParagraph + index - 1;
          nextMerge.set(`${section}:${paragraph}`, value === null ? null : value - 1);
          if (value !== null) {
            const key = `${section}:${value - 1}`;
            if (previousMerge.has(key)) throw new Error('DuplicateParagraphNeighbor');
            previousMerge.set(key, paragraph);
          }
        }
      }
    }
    for (const paragraph of content.paragraphs) {
      const current = currentText.get(`${paragraph.section}:${paragraph.paragraph}`);
      if (!current) throw new Error('MissingCurrentParagraphText');
      paragraph.selectionOwner = current.nested ? null : `section:${paragraph.section}:body`;
      if (neighborAvailable) {
        paragraph.nextMergeParagraph =
          nextMerge.get(`${paragraph.section}:${paragraph.paragraph}`) ?? null;
        paragraph.previousMergeParagraph =
          previousMerge.get(`${paragraph.section}:${paragraph.paragraph}`) ?? null;
      }
      paragraph.label = `구역 ${paragraph.section + 1} · 문단 ${paragraph.paragraph + 1}${current.nested ? ' · 중첩' : ''} · HWPX 읽기 전용`;
      paragraph.plainEditable =
        !paragraph.clipped &&
        fieldLinkGuard.read(
          paragraph.section,
          () => editor.canEdit(paragraph.section, paragraph.paragraph + 1),
          false,
          'plain',
        );
      if (paragraph.plainEditable) {
        const anchored = editor.anchorText(paragraph.section, paragraph.paragraph + 1);
        paragraph.text = current.nested
          ? retainedAutomaticNumberPlainText(
              editor,
              paragraph.section,
              paragraph.paragraph + 1,
              current.text,
              anchored,
              automaticNumberSnapshot,
            )
          : anchored;
      }
      paragraph.fieldLabels = [];
      paragraph.manualFormulaResults = [];
      paragraph.anchorEditable = false;
      if (!paragraph.clipped && !paragraph.plainEditable) {
        const anchored = fieldLinkGuard.read(
          paragraph.section,
          () => anchorView(paragraph.section, paragraph.paragraph + 1),
          null,
          'anchor',
        );
        if (anchored !== null) {
          paragraph.text = anchored;
          paragraph.anchorEditable = true;
        }
      }
      const clipped = clipText(paragraph.text, Math.max(0, HWPX_DISPLAY_BOUNDS.maxUnits - units));
      if (clipped !== paragraph.text) {
        paragraph.clipped = true;
        content.limited = true;
        paragraph.text = clipped;
      }
      units += paragraph.text.length;
      if (paragraph.clipped) {
        paragraph.plainEditable = false;
        paragraph.anchorEditable = false;
      }
      if (!paragraph.clipped && !paragraph.plainEditable && !paragraph.anchorEditable) {
        try {
          paragraph.fieldLabels = fieldLinkGuard.read(
            paragraph.section,
            () => editor.fieldLabels(paragraph.section, paragraph.paragraph + 1),
            [],
            'labels',
          );
        } catch (error) {
          if (
            ![
              'SourceBindingMismatch',
              'UnsupportedTextPositionProjection',
              'HwpxFieldEditAbiUnavailable',
              'UnsupportedStructuralFieldEdit',
            ].includes(error.message)
          )
            throw error;
          paragraph.fieldReadOnlyReason = error.message;
        }
      }
      const readOnly = !paragraph.clipped && !paragraph.plainEditable && !paragraph.anchorEditable;
      const projectedUnits =
        (paragraph.fieldLabels.length || (readOnly && !paragraph.fieldReadOnlyReason)) &&
        hasWasmFunction(module, 'hwpx_edit_field_label_display_text')
          ? (paragraph.fieldLabels.length ? projectFieldLabelDisplay : projectReadOnlyDisplay)(
              editor,
              paragraph,
              HWPX_DISPLAY_BOUNDS.maxUnits - units + paragraph.text.length,
            )
          : null;
      if (projectedUnits !== null) units += projectedUnits;
      else if (outlined && readOnly) {
        paragraph.text = preview.savedText(paragraph.section, paragraph.paragraph);
        units += paragraph.text.length;
      }
      // Text of a form field, shown with its objects by now, is no different: they go with their side.
      paragraph.anchoredSplitAvailable =
        !paragraph.clipped &&
        (paragraph.anchorEditable ||
          ((paragraph.plainEditable || paragraph.fieldLabels.length > 0) &&
            /[\t\r\n\ufffc]/.test(paragraph.text))) &&
        hasWasmFunction(module, 'hwpx_edit_split_anchored');
      units += fieldLinkGuard.read(
        paragraph.section,
        () => {
          const eligible =
            content.manualFormulaResultTextAvailable &&
            !paragraph.clipped &&
            !paragraph.plainEditable &&
            formulaResultSections.has(paragraph.section);
          const snapshot =
            eligible && formulaDisplay.available
              ? formulaDisplay.get(paragraph.section, paragraph.paragraph + 1)
              : undefined;
          const available =
            eligible &&
            (snapshot !== undefined
              ? snapshot !== null
              : formulaResultParagraph(paragraph.section, paragraph.paragraph + 1));
          return projectFormulaResultText(
            editor,
            paragraph,
            available,
            HWPX_DISPLAY_BOUNDS.maxUnits - units + paragraph.text.length,
            snapshot ?? undefined,
          );
        },
        0,
        'formula-results',
      );
      if (paragraph.clipped) content.limited = true;
      const wholeFormulaResult =
        paragraph.manualFormulaResults.length === 1 &&
        paragraph.manualFormulaResults[0].start === 0 &&
        paragraph.manualFormulaResults[0].end === paragraph.text.length;
      paragraph.editable =
        paragraph.plainEditable ||
        paragraph.anchorEditable ||
        paragraph.fieldLabels.length > 0 ||
        wholeFormulaResult;
      if (!paragraph.editable && fieldLinkGuard.reason(paragraph.section))
        paragraph.fieldReadOnlyReason = fieldLinkGuard.reason(paragraph.section);
      if (paragraph.editable)
        paragraph.label = paragraph.label.replace(
          '읽기 전용',
          paragraph.plainEditable
            ? '일반 텍스트 편집'
            : paragraph.anchorEditable
              ? '보호 개체 텍스트 편집'
              : paragraph.manualFormulaResults.length
                ? '계산 결과 편집'
                : '필드 라벨만 편집',
        );
      else if (paragraph.manualFormulaResults.length)
        paragraph.label = paragraph.label.replace('읽기 전용', '계산 결과 범위만 편집');
    }
    content.readOnly = !content.paragraphs.some((paragraph) => paragraph.editable);
    attachAutomaticNumbers(editor, content, automaticNumberSnapshot);
    attachDutmal(
      editor,
      content,
      [
        'hwpx_edit_inline_string_sources',
        'hwpx_edit_dutmal_sites',
        'hwpx_edit_dutmal_text',
        'hwpx_edit_dutmal_display_text',
      ].every((name) => hasWasmFunction(module, name)),
    );
    attachCharacterCompositions(editor, content);
    attachEquations(editor, content, hasWasmFunction(module, 'hwpx_edit_equation_sites'));
    attachEquationRendering(
      editor,
      content,
      content.equationAvailable && hasWasmFunction(module, 'equation_process'),
      undefined,
      hasWasmFunction(module, 'hwpx_edit_equation_styles'),
    );
    attachNoteReferences(editor, content);
    attachDrawingTextBindings(editor, content);
    attachCheckBoxes(
      editor,
      content,
      [
        'hwpx_edit_form_sites',
        'hwpx_edit_form_source_attributes',
        'hwpx_edit_checkbox_state',
        'hwpx_edit_set_checkbox_state',
      ].every((name) => hasWasmFunction(module, name)),
    );
    if (protectionRemoved) content.passwordProtectionRemoved = true;
    const styleAvailable = ['hwpx_edit_character_shapes', 'hwpx_edit_character_ranges'].every(
      (name) => hasWasmFunction(module, name),
    );
    const paragraphAvailable = [
      'hwpx_edit_paragraph_shape_ids',
      'hwpx_edit_paragraph_shape_refs',
      'hwpx_edit_set_paragraph_format',
    ].every((name) => hasWasmFunction(module, name));
    const tableContent = attachHwpxTables(
      resources,
      attachHwpxStyles(resources, content, styleAvailable),
    );
    attachHwpxTableBorders(
      editor,
      tableContent,
      formulaExports.has('hwpx_edit_table_border_sources'),
    );
    if (content.window) attachHwpxFormulas(editor, tableContent);
    const sourced = attachHwpxConnectors(
      editor,
      attachHwpxLines(
        editor,
        attachHwpxPictures(
          editor,
          attachHwpxParagraphFormats(resources, tableContent, paragraphAvailable),
        ),
      ),
    );
    attachTabDefinitions(resources, sourced);
    attachSectionTabSources(editor, sourced);
    attachEllipses(editor, sourced, formulaExports.has('hwpx_edit_ellipse_sources'));
    if (formulaExports.has('hwpx_edit_polygon_sources')) attachHwpxPolygons(editor, sourced);
    attachObjectDetails(editor, sourced);
    sourced.paragraphs = markGroupAnchors(sourced.paragraphs, sourced.containers);
    const displayed = attachWrappedShapes(attachHwpxPageSettings(editor, sourced));
    attachHwpxPictureCaptions(
      editor,
      displayed,
      ['hwpx_edit_picture_caption', 'hwpx_edit_picture_caption_bindings'].every((name) =>
        hasWasmFunction(module, name),
      ),
    );
    attachHwpxPictureWatermarks(displayed);
    attachHwpxPageAreaDeclarations(
      editor,
      displayed,
      formulaExports.has('hwpx_edit_page_area_declarations'),
    );
    attachHwpxOleSources(
      editor,
      displayed,
      ['hwpx_edit_ole_sites', 'hwpx_edit_ole_source'].every((name) => formulaExports.has(name)),
    );
    displayed.lines.push(
      ...displayed.connectors.flatMap((row) => (row.referenceLine ? [row.referenceLine] : [])),
    );
    if (content.window && content.paragraphs.some((row) => row.clipped))
      throw new Error('ParagraphWindowTextBudgetExceeded');
    const creationAvailable = [
      'hwpx_edit_created_tables',
      'hwpx_edit_insert_table',
      'hwpx_edit_set_created_cell_text',
      'hwpx_edit_save_for_display',
    ].every((name) => hasWasmFunction(module, name));
    displayed.tableCreationResources =
      creationAvailable && hasWasmFunction(module, 'hwpx_edit_table_creation_resources')
        ? resources.tableCreationResources()
        : null;
    const result = attachCreatedTables(
      editor,
      displayed,
      creationAvailable,
      HWPX_DISPLAY_BOUNDS.maxUnits,
      preview.sectionCount,
    );
    // The reusable load snapshot describes ABI availability; reply capability also gates history.
    result.sourceTableGridAvailable = editor?.supportsSourceTableGrid?.() === true;
    result.sourceTableCellSplitAvailable = editor?.supportsSourceTableCellSplit?.() === true;
    if (result.sourceTableCellSplitAvailable)
      result.sourceTableCellSplitProfile =
        format === 'hwp5' ? hwp5CellSplitProfile(editor) : editor.sourceTableCellSplitProfile();
    result.sourceTableCellMergeAvailable = editor?.supportsSourceTableCellMerge?.() === true;
    result.sourceTableCellMergeWithSpansAvailable =
      editor?.supportsSourceTableCellMergeWithSpans?.() === true;
    result.sourceTableCellWidthAvailable = hasWasmFunction(module, 'hwpx_edit_set_cell_sizes');
    result.sourceTableCellHeightAvailable = result.sourceTableCellWidthAvailable;
    hwpxCreatedTablesPending = result.createdTableHostPending;
    return attachParagraphNumbering(editor, result);
  }
  const outcomes = new WeakMap();
  let lastHistoryRevision;
  // Only the next admitted request can consume this privately owned projection.
  // Never keep text/history authority or a cache beyond that one request.
  let loadProjection = null;
  let requestSequence = 0;
  async function execute(message, requestTicket, reusableLoad, ownerWindowProjection = false) {
    let reader;
    let response;
    const minimalError = (error) => ({
      origin: message.origin,
      kind: message.kind,
      applied,
      ...(historyPoisoned ? { historyPoisoned: true } : {}),
      ...(message.requestId === undefined ? {} : { requestId: message.requestId }),
      error: error?.message || String(error),
    });
    const reply = (value) => {
      if (response !== undefined) throw new Error('DuplicateRuntimeReply');
      try {
        withOpenedTextBoxes(editor, value.content);
        withOpenedTables(editor, value.content);
        forgetStoredLines(value.content);
        let historyRevision, historyRevisions, historyStats;
        if (
          historyEnabled &&
          editor &&
          wasmModuleExports(module).some(
            (entry) => entry.name === `${format}_edit_history_revision`,
          )
        )
          historyRevision = editor.historyRevision();
        if (
          historyEnabled &&
          editor &&
          ['count', 'at'].every((suffix) =>
            wasmModuleExports(module).some(
              (entry) => entry.name === `${format}_edit_history_revision_${suffix}`,
            ),
          )
        )
          historyRevisions = editor.historyRevisions();
        if (historyEnabled && editor) historyStats = editor.historyStats();
        if (applied && typedFrom !== undefined && historyRevision !== undefined) {
          if (!typingHistories.has(editor)) typingHistories.set(editor, createTypingHistory());
          typingHistories.get(editor).record(message, typedFrom, historyRevision);
        }
        if (applied && joinedFrom !== undefined && historyRevision !== undefined) {
          if (!typingHistories.has(editor)) typingHistories.set(editor, createTypingHistory());
          typingHistories.get(editor).join(joinedFrom, historyRevision);
        }
        // A reused load projection predates history enable. Re-evaluate these
        // mutation capabilities at reply publication, including that fast path.
        if (value.content?.format === 'hwpx')
          value = {
            ...value,
            content: {
              ...value.content,
              hwpxDrawingDeletionAvailable: drawingDeletionAvailable(),
              hwpxDrawingOutlineColorAvailable: drawingOutlineColorAvailable(),
              hwpxDrawingOutlineWidthAvailable: drawingOutlineWidthAvailable(),
              hwpxDrawingOutlineStyleAvailable: drawingOutlineStyleAvailable(),
              hwpxDrawingFillColorAvailable: drawingFillColorAvailable(),
              hwpxEquationDeletionAvailable: equationDeletionAvailable(),
              hwpxTableCaptionSideAvailable: tableCaptionSideAvailable(),
              hwpxTableCaptionLateralAvailable: hwpxTableCaptionLateralAvailable(),
              hwpxEquationColorAvailable: hwpxEquationColorAvailable(),
              hwpxTextboxInnerInsetsAvailable: textboxInnerInsetsAvailable(),
              hwpxPictureDeletionAvailable: pictureDeletionAvailable(),
              chartLineAreaGroupingVersion: chartLineAreaGroupingAvailable() ? 1 : 0,
              chartBarGroupingVersion: chartBarGroupingAvailable() ? 1 : 0,
              chartBarDirectionVersion: chartBarDirectionAvailable() ? 1 : 0,
              chartKind3DVersion: chartKind3DAvailable() ? 1 : 0,
              chartKindVersion: chartKindAvailable() ? 1 : 0,
              chartRightAxisBoundsVersion: chartRightAxisBoundsAvailable() ? 1 : 0,
              chartXYPointVersion: chartXYPointAvailable() ? 1 : 0,
              chartCategoryStructureVersion: chartCategoryStructureAvailable() ? 1 : 0,
              chartSeriesStructureVersion: chartSeriesStructureAvailable() ? 1 : 0,
              chartSeriesStructureXYVersion:
                chartSeriesStructureAvailable() && editor.chartSeriesStructureXYVersion?.() === 1
                  ? 1
                  : 0,
              ...(chartSeriesRenameAvailable() && { chartSeriesRenameAvailable: true }),
              ...(chartTitleEditAvailable() && { chartTitleEditAvailable: true }),
              chartSeriesPlotVersion:
                chartSeriesStructureAvailable() && editor.chartSeriesPlotVersion?.() === 1 ? 1 : 0,
              noteDeletionAvailable:
                historyEnabled &&
                historyStats?.protocolVersion === 2 &&
                historyStats?.poisoned !== true &&
                !historyPoisoned &&
                editor?.supportsNoteDeletionAbi?.() === true,
              noteCreationAvailable:
                historyEnabled &&
                historyStats?.protocolVersion === 2 &&
                historyStats?.poisoned !== true &&
                !historyPoisoned &&
                editor?.supportsNoteCreationAbi?.() === true,
              controlInsertionAvailable:
                historyEnabled &&
                historyStats?.protocolVersion === 2 &&
                historyStats?.poisoned !== true &&
                !historyPoisoned &&
                editor?.supportsControlInsertionAbi?.() === true,
              paragraphMoveAvailable:
                historyEnabled &&
                historyStats?.protocolVersion === 2 &&
                historyStats?.poisoned !== true &&
                !historyPoisoned &&
                editor?.supportsParagraphMoveAbi?.() === true,
              fieldRemovalAvailable:
                historyEnabled &&
                historyStats?.protocolVersion === 2 &&
                historyStats?.poisoned !== true &&
                !historyPoisoned &&
                editor?.supportsFieldRemovalAbi?.() === true,
              imageInsertionAvailable:
                historyEnabled &&
                !historyPoisoned &&
                editor?.historyStats?.()?.protocolVersion === 2 &&
                editor?.supportsImageInsertionAbi?.() === true,
              ...(historyEnabled &&
                !historyPoisoned &&
                historyStats?.protocolVersion === 2 &&
                editor?.supportsCellImageInsertionAbi?.() === true && {
                  cellImageInsertionAvailable: true,
                  ...(editor?.supportsCreatedCellImageInsertionAbi?.() === true && {
                    createdCellImageInsertionAvailable: true,
                  }),
                }),
              equationInsertionAvailable:
                historyEnabled &&
                historyStats?.protocolVersion === 2 &&
                !historyPoisoned &&
                editor?.supportsEquationInsertionAbi?.() === true,
              inlineObjectPlacementVersion:
                historyEnabled &&
                historyStats?.protocolVersion === 2 &&
                historyStats?.poisoned !== true &&
                !historyPoisoned
                  ? editor?.inlineObjectPlacementVersion?.() === 1
                    ? 1
                    : 0
                  : 0,
              chartCreateProfileVersion: observedChartCreateProfileVersion(
                editor,
                format,
                historyEnabled,
                historyStats,
                historyPoisoned,
              ),
              chartCreateComboVersion: observedChartCreateProfileVersion(
                editor,
                format,
                historyEnabled,
                historyStats,
                historyPoisoned,
                'chartCreateComboVersion',
              ),
              chartCreateTitleVersion: observedChartCreateProfileVersion(
                editor,
                format,
                historyEnabled,
                historyStats,
                historyPoisoned,
                'chartCreateTitleVersion',
              ),
              chartCreationAvailable:
                historyEnabled &&
                historyStats?.protocolVersion === 2 &&
                !historyPoisoned &&
                editor?.supportsChartCreationAbi?.() === true,
            },
          };
        const originalCellVerticalAlignmentBatchAvailable =
          historyEnabled &&
          historyStats?.protocolVersion === 2 &&
          !historyPoisoned &&
          !documentWindow &&
          editor?.supportsOriginalCellVerticalAlignmentBatch?.() === true;
        const tableDeletionAvailable = originalTableDeletionAvailable(historyStats);
        if (value.content?.format === format)
          value = {
            ...value,
            content: {
              ...value.content,
              originalCellVerticalAlignmentBatchAvailable,
              ...((format === 'hwp5' || format === 'hwpx') && {
                originalTableDeletionAvailable: tableDeletionAvailable,
                createdTableDeletionAvailable: createdTableDeletionAvailable(historyStats),
              }),
              ...(createdCellInsetsAvailable() && { createdCellInsetsAvailable: true }),
              ...(!documentWindow &&
                !value.content.readOnly &&
                historyEnabled &&
                !historyPoisoned &&
                historyStats?.protocolVersion === 2 &&
                historyStats.poisoned !== true &&
                editor?.supportsChartDeletionAbi?.() === true && {
                  chartObjectDeletionAvailable: true,
                  ...(format === 'hwp5' &&
                    editor.supportsHwp5CellChartDeletionAbi?.() === true && {
                      cellChartDeletionAvailable: true,
                    }),
                }),
              ...(hwp5ChartSeries.available() && { hwp5ChartSeriesStructureAvailable: true }),
              ...(hwp5ChartPoint.available() && { hwp5ChartPointStructureAvailable: true }),
              ...(hwp5ChartCategory.available() && { hwp5ChartCategoryStructureAvailable: true }),
              ...(format === 'hwp5' && {
                hwp5TableDeletionAvailable: tableDeletionAvailable,
                hwp5DrawingDeletionAvailable: hwp5DrawingDeletionAvailable(),
                hwp5DrawingOutlineColorAvailable: hwp5DrawingOutlineColorAvailable(),
                hwp5DrawingOutlineWidthAvailable: hwp5DrawingOutlineWidthAvailable(),
                hwp5DrawingOutlineStyleAvailable: hwp5DrawingOutlineStyleAvailable(),
                hwp5DrawingFillColorAvailable: hwp5DrawingFillColorAvailable(),
                hwp5EquationDeletionAvailable: hwp5EquationDeletionAvailable(),
                hwp5TextboxInnerInsetsAvailable: hwp5TextboxInnerInsetsAvailable(),
                hwp5TableCaptionSideAvailable: hwp5TableCaptionSideAvailable(),
                hwp5TableCaptionLateralAvailable: hwp5TableCaptionLateralAvailable(),
                hwp5EquationColorAvailable: hwp5EquationColorAvailable(),
                hwp5PictureDeletionAvailable: hwp5PictureDeletionAvailable(),
                hwp5HyperlinkDiscoveryAvailable:
                  !value.content.window &&
                  !historyPoisoned &&
                  historyEnabled &&
                  historyStats?.protocolVersion === 2 &&
                  editor?.supportsWebHyperlinkDiscovery?.() === true,
                hwp5HyperlinkInsertAvailable:
                  !value.content.window &&
                  !historyPoisoned &&
                  historyEnabled &&
                  historyStats?.protocolVersion === 2 &&
                  editor?.supportsWebHyperlink?.() === true,
              }),
              strictMeasuredSaveAvailable: strictLayout.available(),
              createdCellTypingScope:
                historyEnabled &&
                historyStats?.protocolVersion === 2 &&
                Number.isInteger(historyRevision) &&
                !historyPoisoned &&
                editor?.supportsCreatedCellTypingAbi?.() === true
                  ? richTypingScope
                  : null,
            },
          };
        // This optional Native-owned read context is not a History revision.
        const documentTextReadBinding =
          value.content !== undefined &&
          textReadSource()?.supportsDocumentTextReadBinding?.() === true
            ? textReadSource().documentTextReadBinding()
            : undefined;
        const createdCellPropertiesAvailable =
          historyEnabled &&
          historyStats?.protocolVersion === 2 &&
          !historyPoisoned &&
          !documentWindow &&
          editor?.supportsCreatedCellPropertiesProjection?.() === true &&
          editor?.supportsCreatedCellProperties?.() === true;
        response = {
          origin: message.origin,
          ...value,
          ...(documentTextReadBinding === undefined ? {} : { documentTextReadBinding }),
          ...(value.content?.format === format &&
          historyStats?.protocolVersion === 2 &&
          Number.isInteger(historyRevision) &&
          !historyPoisoned &&
          !hwpxCreatedTablesPending &&
          editor?.supportsRichTypingAbi?.() === true
            ? { content: { ...value.content, richTypingScope } }
            : {}),
          sourceTableGridAvailable: historyEnabled && editor?.supportsSourceTableGrid?.() === true,
          createdTableGridAvailable:
            historyEnabled && editor?.supportsCreatedTableGrid?.() === true,
          pictureCropEditAvailable:
            historyEnabled &&
            historyStats?.protocolVersion === 2 &&
            !historyPoisoned &&
            !documentWindow &&
            !readonlyTextReader &&
            preview?.readOnly !== true &&
            !preview?.limited &&
            editor?.supportsPictureCropEdit?.() === true,
          originalCellVerticalAlignmentBatchAvailable,
          originalCellVerticalAlignmentAvailable:
            historyEnabled &&
            historyStats?.protocolVersion === 2 &&
            !historyPoisoned &&
            !documentWindow &&
            editor?.supportsOriginalCellVerticalAlignment?.() === true,
          originalTableDefaultInsetsAvailable:
            historyEnabled &&
            historyStats?.protocolVersion === 2 &&
            !historyPoisoned &&
            !documentWindow &&
            editor?.supportsOriginalTableDefaultInsets?.() === true,
          createdTableDefaultInsetsAvailable:
            historyEnabled &&
            historyStats?.protocolVersion === 2 &&
            !historyPoisoned &&
            !documentWindow &&
            editor?.supportsCreatedTableDefaultInsets?.() === true,
          createdCellPropertiesAvailable,
          createdCellDiagonalAvailable:
            createdCellPropertiesAvailable && editor?.supportsCreatedCellDiagonal?.() === true,
          createdCellVerticalAlignmentAvailable:
            createdCellPropertiesAvailable &&
            editor?.supportsCreatedCellVerticalAlignment?.() === true,
          ...(historyPoisoned ? { historyPoisoned: true } : {}),
          ...(historyStats === undefined ? {} : { historyStats }),
          ...(historyRevision === undefined ? {} : { historyRevision }),
          ...(historyRevisions === undefined ? {} : { historyRevisions }),
        };
      } catch (error) {
        // Metadata failure must never enter the same failing metadata path again.
        response = minimalError(error);
      }
    };
    let applied = false;
    // Only a keyboard splice carries this mark; every other edit is a step of its own.
    let followed = null;
    /** What the last reply showed, while the editor still stands where that reply left it. */
    const shownBefore = () =>
      contentPatches &&
      format === 'hwpx' &&
      historyEnabled &&
      !historyPoisoned &&
      !documentWindow &&
      displayedContent?.editor === editor &&
      displayedContent.revision === editor.historyRevision()
        ? displayedContent.content
        : null;
    /** The display that follows from another one. The reply tells its receiver how. */
    const follow = (base, patches) => {
      let content = base;
      for (const patch of patches) content = contentPatches.apply(content, patch);
      const fields = abilityFields(editor, content),
        stamp = keepPictureStamp(content);
      if (stamp !== content.pictureStamp) fields.push(['pictureStamp', { value: stamp }]);
      if (fields.length) {
        patches = [...patches, { fields }];
        content = contentPatches.apply(content, { fields });
      }
      followed = {
        base,
        patch: patches.length === 1 ? patches[0] : patches.length ? { steps: patches } : null,
      };
      return content === base ? { ...base } : content;
    };
    const typedFrom =
      message.typing === true && historyEnabled && editor ? editor.historyRevision() : undefined;
    // An object that moves goes out in one edit and comes in with the next.
    const joinedFrom =
      message.undoWithPrevious === true && historyEnabled && editor
        ? editor.historyRevision()
        : undefined;
    let mutationUncertain = false;
    let atomicOutcome;
    let nativeTextDelta;
    let beforeTextOwner = null;
    if (format === 'hwp5' && historyEnabled && message.kind === 'splice') {
      try {
        beforeTextOwner = editor?.captureExclusiveTextOwner(message.section, message.paragraph);
      } catch {
        /* Optional read failure keeps full display. */
      }
    }
    const projectedOwner = () => {
      if (
        ownerWindowProjection === true &&
        nativeTextDelta &&
        !documentWindow &&
        preview.sections.every((s) =>
          s.paragraphs.every((p) =>
            p.tokens.every((t) => t.type !== 'control' || [2, 11, 13, 21].includes(t.code)),
          ),
        )
      ) {
        hwp5PreviewDirty = true;
        return { viewKind: 'owner-window-patch', ...nativeTextDelta };
      }
      return null;
    };
    const captureTextDelta = () => {
      try {
        nativeTextDelta = editor.readExclusiveTextDelta(beforeTextOwner);
      } catch {
        nativeTextDelta = undefined;
      }
    };
    displayResources.beginRequest(message, { format, editor, historyEnabled });
    try {
      // Any other serialized request conservatively expires measurement ownership.
      if (!strictLayoutKinds.has(message.kind)) strictLayout.reset();
      if (strictLayoutKinds.has(message.kind)) {
        reply({
          ...strictLayout.handle(message),
          ...(protectionRemoved ? { passwordProtectionRemoved: true } : {}),
        });
        return;
      }
      if (message.kind === 'created-cell-text-target') {
        if (!editor || !historyEnabled || editor.historyStats?.()?.protocolVersion !== 2)
          throw Error('CreatedCellTypingUnavailable');
        if (historyPoisoned || editor.historyStats?.()?.poisoned === true)
          throw Error('HistoryMutationUncertain');
        reply({
          kind: message.kind,
          createdCellText: observeCreatedCellTextTarget({
            editor,
            format,
            selector: message.selector,
            scope: richTypingScope,
          }),
        });
        return;
      }
      if (message.kind === 'inline-object-owner') {
        if (
          format !== 'hwpx' ||
          !historyEnabled ||
          historyPoisoned ||
          editor?.historyStats?.()?.protocolVersion !== 2 ||
          editor?.historyStats?.()?.poisoned === true ||
          editor?.inlineObjectPlacementVersion?.() !== 1
        )
          throw Error('InlineObjectPlacementUnavailable');
        reply({
          kind: message.kind,
          inlineObjectOwner: editor.inlineObjectOwner(message.selector),
        });
        return;
      }
      if (message.kind === 'hwp5-vertical-object-margins-query') {
        reply({
          kind: message.kind,
          ...queryHwp5VerticalMargins(editor, message.selector, {
            format,
            historyEnabled,
            historyPoisoned,
            qualified: hwp5VerticalMarginsBackendQualified(module),
          }),
        });
        return;
      }
      if (message.kind === 'hwp5-vertical-object-margins-set') {
        atomicOutcome = commitHwp5VerticalMargins(editor, message.request, {
          format,
          historyEnabled,
          historyPoisoned,
          qualified: hwp5VerticalMarginsBackendQualified(module),
        });
        applied = atomicOutcome.application === 'applied';
        mutationUncertain = atomicOutcome.application === 'unknown';
        if (mutationUncertain) historyPoisoned = true;
        if (atomicOutcome.error || atomicOutcome.cleanupError)
          throw Error(atomicOutcome.error || atomicOutcome.cleanupError);
        if (mutationUncertain) throw Error('HistoryMutationUncertain');
        if (atomicOutcome.application !== 'applied') {
          reply({ kind: message.kind, changed: false });
          return;
        }
        documentWindow = null;
        await refreshHwp5PreviewFallback();
        displayResources.invalidate();
        reply({ kind: message.kind, content: hwp5Display() });
        return;
      }
      if (message.kind === 'original-table-default-insets-query') {
        if (
          !['hwp5', 'hwpx'].includes(format) ||
          !historyEnabled ||
          historyPoisoned ||
          documentWindow ||
          editor?.supportsOriginalTableDefaultInsets?.() !== true
        ) {
          reply({
            kind: message.kind,
            tableDefaultInsets: null,
            reason: 'OriginalTableDefaultInsetsUnavailable',
          });
          return;
        }
        reply({
          kind: message.kind,
          tableDefaultInsets: editor.originalTableDefaultInsets(message.selector),
        });
        return;
      }
      if (message.kind === 'created-table-default-insets-query') {
        if (
          !['hwp5', 'hwpx'].includes(format) ||
          !historyEnabled ||
          editor?.historyStats?.()?.protocolVersion !== 2 ||
          historyPoisoned ||
          documentWindow ||
          editor?.supportsCreatedTableDefaultInsets?.() !== true
        ) {
          reply({
            kind: message.kind,
            createdTableDefaultInsets: null,
            reason: 'CreatedTableDefaultInsetsUnavailable',
          });
          return;
        }
        reply({
          kind: message.kind,
          createdTableDefaultInsets: editor.createdTableDefaultInsets(message.selector),
        });
        return;
      }
      if (message.kind === 'original-cell-insets-query') {
        if (
          !['hwp5', 'hwpx'].includes(format) ||
          !historyEnabled ||
          historyPoisoned ||
          documentWindow ||
          editor?.supportsOriginalCellInsets?.() !== true
        ) {
          reply({
            kind: message.kind,
            cellInsets: null,
            reason: 'OriginalCellInsetsUnavailable',
          });
          return;
        }
        reply({
          kind: message.kind,
          cellInsets: editor.originalCellInsets(message.selector),
        });
        return;
      }
      if (message.kind === 'original-cell-vertical-alignment-query') {
        if (
          !['hwp5', 'hwpx'].includes(format) ||
          !historyEnabled ||
          historyPoisoned ||
          documentWindow ||
          editor?.supportsOriginalCellVerticalAlignment?.() !== true
        ) {
          reply({
            kind: message.kind,
            originalCell: null,
            reason: 'OriginalCellVerticalAlignmentUnavailable',
          });
          return;
        }
        reply({
          kind: message.kind,
          originalCell: editor.originalCellVerticalAlignment(message.selector),
        });
        return;
      }
      if (message.kind === 'original-cell-vertical-alignment-batch-query') {
        if (
          !['hwp5', 'hwpx'].includes(format) ||
          !historyEnabled ||
          historyPoisoned ||
          documentWindow ||
          editor?.supportsOriginalCellVerticalAlignmentBatch?.() !== true
        ) {
          reply({
            kind: message.kind,
            originalCellBatch: null,
            reason: 'OriginalCellVerticalAlignmentBatchUnavailable',
          });
          return;
        }
        reply({
          kind: message.kind,
          originalCellBatch: editor.originalCellVerticalAlignmentBatch(message.witness),
        });
        return;
      }
      if (
        message.kind === 'original-table-default-insets-set' ||
        message.kind === 'created-table-default-insets-set' ||
        message.kind === 'original-cell-insets-set' ||
        message.kind === 'original-cell-vertical-alignment-set' ||
        message.kind === 'original-cell-vertical-alignment-batch-set'
      ) {
        const createdDefaults = message.kind === 'created-table-default-insets-set';
        const tableDefaults = message.kind === 'original-table-default-insets-set';
        const insets = message.kind === 'original-cell-insets-set';
        const batch = message.kind === 'original-cell-vertical-alignment-batch-set';
        if (
          !['hwp5', 'hwpx'].includes(format) ||
          !historyEnabled ||
          historyPoisoned ||
          documentWindow ||
          (createdDefaults
            ? editor?.historyStats?.()?.protocolVersion !== 2 ||
              editor?.supportsCreatedTableDefaultInsets?.() !== true
            : tableDefaults
              ? editor?.supportsOriginalTableDefaultInsets?.() !== true
              : insets
                ? editor?.supportsOriginalCellInsets?.() !== true
                : batch
                  ? editor?.supportsOriginalCellVerticalAlignmentBatch?.() !== true
                  : editor?.supportsOriginalCellVerticalAlignment?.() !== true)
        )
          throw Error(
            createdDefaults
              ? 'CreatedTableDefaultInsetsUnavailable'
              : tableDefaults
                ? 'OriginalTableDefaultInsetsUnavailable'
                : 'OriginalCellVerticalAlignmentUnavailable',
          );
        atomicOutcome = createdDefaults
          ? editor.setCreatedTableDefaultInsets(message.request)
          : tableDefaults
            ? editor.setOriginalTableDefaultInsets(message.request)
            : insets
              ? editor.setOriginalCellInsets(message.request)
              : batch
                ? editor.setOriginalCellVerticalAlignmentBatch(message.request)
                : editor.setOriginalCellVerticalAlignment(message.request);
        applied = atomicOutcome.application === 'applied';
        mutationUncertain = atomicOutcome.application === 'unknown';
        if (mutationUncertain) historyPoisoned = true;
        if (atomicOutcome.error || atomicOutcome.cleanupError)
          throw Error(atomicOutcome.error || atomicOutcome.cleanupError);
        if (atomicOutcome.nativeCode === 2) {
          reply({ kind: message.kind, changed: false, applied: false });
          return;
        }
        documentWindow = null;
        if (format === 'hwpx') {
          reader = await createHwpxReader(module);
          preview = reader.readTextEvents(editor.saveForDisplay());
        } else await refreshHwp5PreviewFallback();
        displayResources.invalidate();
        reply({ kind: message.kind, content: format === 'hwpx' ? hwpxDisplay() : hwp5Display() });
        return;
      }
      if (message.kind === 'object-outer-margins-query') {
        if (
          !['hwpx', 'hwp5'].includes(format) ||
          !historyEnabled ||
          !editor?.supportsObjectOuterMargins?.()
        ) {
          reply({
            kind: message.kind,
            outerMargins: null,
            reason: 'ObjectOuterMarginsUnavailable',
          });
          return;
        }
        if (historyPoisoned) throw Error('HistoryMutationUncertain');
        const margins = readObjectProperty(() => editor.objectOuterMargins(message.selector));
        reply({ kind: message.kind, outerMargins: margins.value, reason: margins.reason });
        return;
      }
      if (message.kind === 'object-outer-margins-set') {
        if (
          !['hwpx', 'hwp5'].includes(format) ||
          !historyEnabled ||
          !editor?.supportsObjectOuterMargins?.()
        )
          throw Error('ObjectOuterMarginsUnavailable');
        if (historyPoisoned) throw Error('HistoryMutationUncertain');
        atomicOutcome = editor.setObjectOuterMargins(message.request);
        applied = atomicOutcome.application === 'applied';
        mutationUncertain = atomicOutcome.application === 'unknown';
        if (mutationUncertain) historyPoisoned = true;
        if (atomicOutcome.error || atomicOutcome.cleanupError)
          throw Error(atomicOutcome.error || atomicOutcome.cleanupError);
        if (atomicOutcome.nativeCode === 2) {
          reply({ kind: message.kind, changed: false });
          return;
        }
        documentWindow = null;
        if (format === 'hwpx') {
          reader = await createHwpxReader(module);
          preview = reader.readTextEvents(editor.saveForDisplay());
        } else {
          await refreshHwp5PreviewFallback();
        }
        displayResources.invalidate();
        reply({ kind: message.kind, content: format === 'hwpx' ? hwpxDisplay() : hwp5Display() });
        return;
      }
      if (
        format === 'hwp5' &&
        ['object-body-flow-query', 'object-body-flow-set'].includes(message.kind)
      ) {
        const available = hwp5TextboxBodyFlowAvailable();
        if (historyPoisoned || editor?.historyStats?.()?.poisoned === true)
          throw Error('HistoryMutationUncertain');
        if (message.kind === 'object-body-flow-query') {
          const selected = message.selector;
          if (!available || selected?.kind !== 'drawing') {
            reply({ kind: message.kind, hwp5BodyFlow: null, reason: 'ObjectBodyFlowUnavailable' });
            return;
          }
          const witness = editor.textboxBodyFlow(selected.section, selected.node);
          const options = currentTextboxBodyFlowOptions(witness);
          reply({
            kind: message.kind,
            hwp5BodyFlow: options ? { witness, options } : null,
            reason: options ? null : (witness.reason ?? 'ObjectBodyFlowUnavailable'),
          });
          return;
        }
        if (!available) throw Error('ObjectBodyFlowUnavailable');
        const request = checkedHwp5TextboxBodyFlowRequest(message.request);
        const options = currentTextboxBodyFlowOptions(request.witness);
        if (
          !options?.wraps.includes(request.flow.textWrap) ||
          !options.sides.includes(request.flow.textFlow)
        )
          throw Error('UnsupportedObjectBodyFlowOption');
        atomicOutcome = editor.setTextboxBodyFlow(request);
        applied = atomicOutcome.application === 'applied';
        mutationUncertain = atomicOutcome.application === 'unknown';
        if (mutationUncertain) historyPoisoned = true;
        if (atomicOutcome.error || atomicOutcome.cleanupError)
          throw Error(atomicOutcome.error || atomicOutcome.cleanupError);
        if (mutationUncertain) throw Error('HistoryMutationUncertain');
        if (!applied) {
          reply({ kind: message.kind, changed: false });
          return;
        }
        documentWindow = null;
        hwp5PreviewDirty = true;
        await refreshHwp5PreviewFallback();
        displayResources.invalidate();
        reply({ kind: message.kind, content: hwp5Display() });
        return;
      }
      if (
        ['hwp5-hyperlink-locate', 'hwp5-hyperlink-insert', 'hwp5-hyperlink-retarget'].includes(
          message.kind,
        )
      ) {
        const inserting = message.kind === 'hwp5-hyperlink-insert';
        if (
          format !== 'hwp5' ||
          documentWindow ||
          !historyEnabled ||
          historyPoisoned ||
          !editor?.supportsWebHyperlink?.() ||
          (!inserting && !editor.supportsWebHyperlinkDiscovery())
        )
          throw Error('HyperlinkAbiUnavailable');
        const stats = editor.historyStats();
        if (
          stats.poisoned ||
          stats.protocolVersion !== 2 ||
          message.revision !== editor.historyRevision()
        )
          throw Error('StaleHyperlinkTarget');
        if (!message.reference) throw Error('UnsupportedHyperlinkInsertionSelection');
        validateHwp5CurrentReference(
          editor,
          message,
          'InvalidHyperlinkReference',
          'UnsupportedHyperlinkOwner',
          // The text of a drawing is that of a text box. Native refuses captions.
          (flow) =>
            (flow.host === 'body' && flow.top_level === true) ||
            ['table_cell', 'header', 'footer', 'footnote', 'endnote', 'drawing'].includes(
              flow.host,
            ),
        );
        const { reference, startUnit, endUnit, label, address } = message;
        if (inserting) {
          atomicOutcome = editor.insertWebHyperlink({
            reference,
            startUnit,
            endUnit,
            label,
            address,
          });
        } else {
          const witness = editor.webHyperlinkAtSelection({ reference, startUnit, endUnit });
          if (message.kind === 'hwp5-hyperlink-locate') {
            reply({
              kind: message.kind,
              hyperlinkLocation: witness
                ? { controlNode: witness.controlNode, url: witness.address }
                : null,
            });
            return;
          }
          if (
            !witness ||
            witness.controlNode !== message.controlNode ||
            witness.address !== message.expectedAddress
          )
            throw Error('HyperlinkBindingMismatch');
          atomicOutcome = editor.retargetWebHyperlink({ witness, address });
        }
        applied = atomicOutcome.application === 'applied';
        mutationUncertain = atomicOutcome.application === 'unknown';
        if (mutationUncertain) historyPoisoned = true;
        if (atomicOutcome.error || atomicOutcome.cleanupError)
          throw Error(atomicOutcome.error || atomicOutcome.cleanupError);
        if (mutationUncertain) throw Error('HistoryMutationUncertain');
        if (!applied) {
          reply({ kind: message.kind, changed: false });
          return;
        }
        hwp5PreviewDirty = true;
        await refreshHwp5PreviewFallback();
        displayResources.invalidate();
        reply({ kind: message.kind, content: hwp5Display() });
        return;
      }
      if (
        ['hwpx-hyperlink-locate', 'hwpx-hyperlink-options', 'hwpx-hyperlink-apply'].includes(
          message.kind,
        )
      ) {
        if (format !== 'hwpx' || !historyEnabled || !editor?.supportsHyperlinkEdit?.())
          throw Error('HyperlinkAbiUnavailable');
        const stats = editor.historyStats?.();
        if (historyPoisoned || stats?.poisoned === true) throw Error('HistoryMutationUncertain');
        if (stats?.protocolVersion !== 2) throw Error('HistoryProtocol2Required');
        if (message.kind === 'hwpx-hyperlink-locate') {
          reply({
            kind: message.kind,
            hyperlinkLocation: editor.locateHyperlink(message.selection),
          });
          return;
        }
        if (message.kind === 'hwpx-hyperlink-options') {
          reply({
            kind: message.kind,
            hyperlinkWitness: editor.hyperlinkOptions(message.selector),
          });
          return;
        }
        atomicOutcome = editor.applyHyperlink(message.request);
        applied = atomicOutcome.application === 'applied';
        mutationUncertain = atomicOutcome.application === 'unknown';
        if (mutationUncertain) historyPoisoned = true;
        if (atomicOutcome.error || atomicOutcome.cleanupError)
          throw Error(atomicOutcome.error || atomicOutcome.cleanupError);
        if (mutationUncertain) throw Error('HistoryMutationUncertain');
        if (!applied) {
          reply({ kind: message.kind, changed: false });
          return;
        }
        documentWindow = null;
        reader = await createHwpxReader(module);
        preview = reader.readTextEvents(editor.saveForDisplay());
        displayResources.invalidate();
        reply({ kind: message.kind, content: hwpxDisplay() });
        return;
      }
      if (message.kind === 'object-body-flow-query') {
        if (format !== 'hwpx' || !historyEnabled || !editor?.supportsObjectBodyFlow?.()) {
          reply({
            kind: message.kind,
            bodyFlow: null,
            reason: 'ObjectBodyFlowUnavailable',
          });
          return;
        }
        if (historyPoisoned) throw Error('HistoryMutationUncertain');
        const flow = readObjectProperty(() => editor.objectBodyFlow(message.selector));
        reply({ kind: message.kind, bodyFlow: flow.value, reason: flow.reason });
        return;
      }
      if (message.kind === 'object-body-flow-set') {
        if (format !== 'hwpx' || !historyEnabled || !editor?.supportsObjectBodyFlow?.())
          throw Error('ObjectBodyFlowUnavailable');
        if (historyPoisoned) throw Error('HistoryMutationUncertain');
        atomicOutcome = editor.setObjectBodyFlow(message.request);
        applied = atomicOutcome.application === 'applied';
        mutationUncertain = atomicOutcome.application === 'unknown';
        if (mutationUncertain) historyPoisoned = true;
        if (atomicOutcome.error || atomicOutcome.cleanupError)
          throw Error(atomicOutcome.error || atomicOutcome.cleanupError);
        if (atomicOutcome.nativeCode === 2) {
          reply({ kind: message.kind, changed: false });
          return;
        }
        documentWindow = null;
        reader = await createHwpxReader(module);
        preview = reader.readTextEvents(editor.saveForDisplay());
        displayResources.invalidate();
        reply({ kind: message.kind, content: hwpxDisplay() });
        return;
      }
      if (
        ['picture-crop-query', 'picture-crop-set', 'picture-crop-release'].includes(message.kind)
      ) {
        const available =
          ['hwp5', 'hwpx'].includes(format) &&
          historyEnabled &&
          !documentWindow &&
          !readonlyTextReader &&
          preview?.readOnly !== true &&
          !preview?.limited &&
          editor?.historyStats?.()?.protocolVersion === 2 &&
          editor?.supportsPictureCropEdit?.() === true;
        if (!available) {
          if (message.kind === 'picture-crop-query') {
            reply({ kind: message.kind, pictureCrop: null, reason: 'PictureCropUnavailable' });
            return;
          }
          throw Error('PictureCropUnavailable');
        }
        if (historyPoisoned) throw Error('HistoryMutationUncertain');
        if (message.kind === 'picture-crop-query') {
          reply({ kind: message.kind, pictureCrop: editor.capturePictureCrop(message.selector) });
          return;
        }
        if (message.kind === 'picture-crop-release') {
          editor.releasePictureCrop(message.leaseKey);
          reply({ kind: message.kind });
          return;
        }
        atomicOutcome = editor.commitPictureCrop({
          leaseKey: message.leaseKey,
          crop: message.crop,
        });
        applied = atomicOutcome.application === 'applied';
        mutationUncertain = atomicOutcome.application === 'unknown';
        if (mutationUncertain) historyPoisoned = true;
        if (atomicOutcome.error || atomicOutcome.cleanupError)
          throw Error(atomicOutcome.error || atomicOutcome.cleanupError);
        if (atomicOutcome.nativeCode === 2) {
          reply({ kind: message.kind, changed: false });
          return;
        }
        documentWindow = null;
        if (format === 'hwpx') {
          reader = await createHwpxReader(module);
          preview = reader.readTextEvents(editor.saveForDisplay());
        } else {
          hwp5PreviewDirty = true;
          await refreshHwp5PreviewFallback();
        }
        displayResources.invalidate();
        reply({ kind: message.kind, content: format === 'hwpx' ? hwpxDisplay() : hwp5Display() });
        return;
      }
      if (message.kind === 'picture-replacement-query') {
        if (
          !['hwp5', 'hwpx'].includes(format) ||
          !historyEnabled ||
          !editor?.supportsPictureReplacement?.()
        ) {
          reply({
            kind: message.kind,
            pictureOwner: null,
            reason: 'PictureReplacementUnavailable',
          });
          return;
        }
        if (historyPoisoned) throw Error('HistoryMutationUncertain');
        reply({
          kind: message.kind,
          pictureOwner: editor.pictureReplacementOwner(message.selector),
        });
        return;
      }
      if (message.kind === 'picture-replace') {
        if (
          !['hwp5', 'hwpx'].includes(format) ||
          !historyEnabled ||
          !editor?.supportsPictureReplacement?.()
        )
          throw Error('PictureReplacementUnavailable');
        if (historyPoisoned) throw Error('HistoryMutationUncertain');
        atomicOutcome = editor.replacePicture(message.owner, message.imageBytes);
        applied = atomicOutcome.application === 'applied';
        mutationUncertain = atomicOutcome.application === 'unknown';
        if (mutationUncertain) historyPoisoned = true;
        if (atomicOutcome.error || atomicOutcome.cleanupError)
          throw Error(atomicOutcome.error || atomicOutcome.cleanupError);
        if (atomicOutcome.nativeCode === 2) {
          reply({ kind: message.kind, changed: false });
          return;
        }
        documentWindow = null;
        if (format === 'hwpx') {
          reader = await createHwpxReader(module);
          preview = reader.readTextEvents(editor.saveForDisplay());
        } else {
          hwp5PreviewDirty = true;
          await refreshHwp5PreviewFallback();
        }
        displayResources.invalidate();
        reply({ kind: message.kind, content: format === 'hwpx' ? hwpxDisplay() : hwp5Display() });
        return;
      }
      if (message.kind === 'picture-anchored-resize-query') {
        if (
          !['hwpx', 'hwp5'].includes(format) ||
          !historyEnabled ||
          documentWindow ||
          readonlyTextReader ||
          preview?.readOnly === true ||
          preview?.limited ||
          editor?.historyStats?.()?.protocolVersion !== 2 ||
          !editor?.supportsPictureAnchoredResize?.()
        ) {
          reply({
            kind: message.kind,
            pictureResizeBefore: null,
            reason: 'AnchoredPictureResizeUnavailable',
          });
          return;
        }
        if (historyPoisoned) throw Error('HistoryMutationUncertain');
        const before = queryPictureAnchoredResize(editor, format, message.selector);
        reply({ kind: message.kind, pictureResizeBefore: before });
        return;
      }
      if (message.kind === 'picture-anchored-resize-set') {
        if (
          !['hwpx', 'hwp5'].includes(format) ||
          !historyEnabled ||
          documentWindow ||
          readonlyTextReader ||
          preview?.readOnly === true ||
          preview?.limited ||
          editor?.historyStats?.()?.protocolVersion !== 2 ||
          !editor?.supportsPictureAnchoredResize?.()
        )
          throw Error('AnchoredPictureResizeUnavailable');
        if (historyPoisoned) throw Error('HistoryMutationUncertain');
        atomicOutcome = commitPictureAnchoredResize(editor, format, message.request);
        applied = atomicOutcome.application === 'applied';
        mutationUncertain = atomicOutcome.application === 'unknown';
        if (mutationUncertain) historyPoisoned = true;
        if (atomicOutcome.error || atomicOutcome.cleanupError)
          throw Error(atomicOutcome.error || atomicOutcome.cleanupError);
        if (atomicOutcome.nativeCode === 2) {
          reply({ kind: message.kind, changed: false });
          return;
        }
        documentWindow = null;
        if (format === 'hwpx') {
          reader = await createHwpxReader(module);
          preview = reader.readTextEvents(editor.saveForDisplay());
        } else {
          hwp5PreviewDirty = true;
          await refreshHwp5PreviewFallback();
        }
        displayResources.invalidate();
        reply({ kind: message.kind, content: format === 'hwpx' ? hwpxDisplay() : hwp5Display() });
        return;
      }
      if (message.kind === 'object-geometry-query') {
        if (
          !['hwpx', 'hwp5'].includes(format) ||
          !historyEnabled ||
          !editor?.supportsObjectGeometry?.()
        )
          throw Error('ObjectGeometryUnavailable');
        if (historyPoisoned) throw Error('HistoryMutationUncertain');
        reply({ kind: message.kind, geometry: editor.objectGeometry(message.selector) });
        return;
      }
      if (message.kind === 'object-geometry-set' || message.kind === 'edit-objects') {
        if (
          !['hwpx', 'hwp5'].includes(format) ||
          !historyEnabled ||
          !editor?.supportsObjectGeometry?.()
        )
          throw Error('ObjectGeometryUnavailable');
        if (historyPoisoned) throw Error('HistoryMutationUncertain');
        if (message.kind === 'edit-objects') {
          if (!typingHistories.has(editor)) typingHistories.set(editor, createTypingHistory());
          atomicOutcome = applyObjectEdits(editor, format, message, (from, to) =>
            typingHistories.get(editor).join(from, to),
          );
        } else atomicOutcome = editor.setObjectGeometry(message.request);
        applied = atomicOutcome.application === 'applied';
        mutationUncertain = atomicOutcome.application === 'unknown';
        if (mutationUncertain) historyPoisoned = true;
        if (atomicOutcome.error || atomicOutcome.cleanupError)
          throw Error(atomicOutcome.error || atomicOutcome.cleanupError);
        if (atomicOutcome.nativeCode === 2 || atomicOutcome.changed === false) {
          reply({ kind: message.kind, changed: false });
          return;
        }
        documentWindow = null;
        if (format === 'hwpx') {
          reader = await createHwpxReader(module);
          preview = reader.readTextEvents(editor.saveForDisplay());
        } else {
          hwp5PreviewDirty = true;
          await refreshHwp5PreviewFallback();
        }
        displayResources.invalidate();
        reply({ kind: message.kind, content: format === 'hwpx' ? hwpxDisplay() : hwp5Display() });
        return;
      }
      if (message.kind === 'hwp5-equation-script-capture') {
        reply({ kind: message.kind, equationScriptCapture: hwp5EquationScripts.capture(message) });
        return;
      }
      if (message.kind === 'hwp5-equation-script-close') {
        reply({ kind: message.kind, released: hwp5EquationScripts.close(message) });
        return;
      }
      if (message.kind === 'hwp5-equation-script-edit') {
        atomicOutcome = hwp5EquationScripts.edit(message, editedEquationBox);
        applied = atomicOutcome.application === 'applied';
        mutationUncertain = atomicOutcome.application === 'unknown';
        if (mutationUncertain) historyPoisoned = true;
        if (atomicOutcome.error || atomicOutcome.cleanupError)
          throw Error(atomicOutcome.error || atomicOutcome.cleanupError);
        if (atomicOutcome.nativeCode === 2) {
          reply({ kind: message.kind, changed: false });
          return;
        }
        documentWindow = null;
        hwp5PreviewDirty = true;
        await refreshHwp5PreviewFallback();
        displayResources.invalidate();
        reply({ kind: message.kind, content: hwp5Display() });
        return;
      }
      if (message.kind === 'page-restarts-query') {
        reply({ kind: message.kind, pageRestarts: pageRestarts.query() });
        return;
      }
      if (message.kind === 'page-settings-capabilities') {
        if (!['hwpx', 'hwp5'].includes(format) || !editor?.supportsPageSettingsWrite?.())
          throw Error('PageSettingsWriteUnavailable');
        reply({ kind: message.kind, pageSettings: editor.pageSettingsCapabilities() });
        return;
      }
      if (message.kind === 'write-page-settings' || message.kind === 'edit-page-restart') {
        if (
          !['hwpx', 'hwp5'].includes(format) ||
          !editor ||
          !historyEnabled ||
          (format === 'hwpx' && hwpxCreatedTablesPending)
        )
          throw Error('PageSettingsWriteUnavailable');
        if (historyPoisoned) throw Error('HistoryMutationUncertain');
        atomicOutcome =
          message.kind === 'edit-page-restart'
            ? pageRestarts.apply(message)
            : editor.writePageSettings(message.request);
        applied = atomicOutcome.application === 'applied';
        mutationUncertain = atomicOutcome.application === 'unknown';
        if (mutationUncertain) historyPoisoned = true;
        if (atomicOutcome.error || atomicOutcome.cleanupError)
          throw Error(atomicOutcome.error || atomicOutcome.cleanupError);
        if (atomicOutcome.nativeCode === 2) {
          reply({ kind: message.kind, changed: false });
          return;
        }
        documentWindow = null;
        if (format === 'hwpx') {
          reader = await createHwpxReader(module);
          preview = reader.readTextEvents(editor.saveForDisplay());
        } else {
          hwp5PreviewDirty = true;
          await refreshHwp5PreviewFallback();
        }
        displayResources.invalidate();
        reply({ kind: message.kind, content: format === 'hwpx' ? hwpxDisplay() : hwp5Display() });
        return;
      }
      if (message.kind === 'paragraph-bullet-definitions') {
        if (!editor) throw Error('EditorNotOpen');
        reply({ kind: message.kind, bulletDefinitions: editor.paragraphBulletDefinitions() });
        return;
      }
      if (message.kind === 'bookmarks') {
        if (!editor?.bookmarks) throw Error('BookmarksUnavailable');
        const rows = editor.bookmarks();
        reply({
          kind: message.kind,
          bookmarks: format === 'hwp5' ? displayBookmarks(rows, hwp5DisplayProjection()) : rows,
        });
        return;
      }
      if (message.kind === 'reference-sources') {
        const sources = editor?.referenceSources?.();
        if (!sources) throw Error('ReferenceSourcesUnavailable');
        reply({
          kind: message.kind,
          ...sources,
          references: displayReferences(
            sources.references,
            format === 'hwp5' ? hwp5DisplayProjection() : null,
          ),
        });
        return;
      }
      if (message.kind === 'named-fields') {
        if (!editor || (format !== 'hwpx' && format !== 'hwp5'))
          throw new Error('NamedFieldsUnavailable');
        const source = editor.namedFields();
        reply({
          kind: message.kind,
          namedFields:
            format === 'hwp5' ? projectHwp5NamedFields(source, hwp5DisplayProjection()) : source,
        });
        return;
      }
      if (message.kind === 'named-field-parameters') {
        if (format !== 'hwpx' || !editor) throw Error('NamedFieldParametersUnavailable');
        reply({
          kind: message.kind,
          namedFieldParameters: readHwpxNamedFieldParameters(editor, message),
        });
        return;
      }
      if (message.kind === 'set-named-field-parameters') {
        if (format !== 'hwpx' || !editor || hwpxCreatedTablesPending)
          throw Error('NamedFieldParametersUnavailable');
        if (!historyEnabled) throw Error('HistoryNotEnabled');
        if (historyPoisoned) throw Error('HistoryMutationUncertain');
        applied = setHwpxNamedFieldParameters(editor, message);
        if (!applied) {
          reply({ kind: message.kind, changed: false });
          return;
        }
        displayResources.invalidate();
        reply({ kind: message.kind, changed: true, content: hwpxDisplay() });
        return;
      }
      if (message.kind === 'edit-paragraph-bullet-definition') {
        if (
          !editor ||
          !['hwpx', 'hwp5'].includes(format) ||
          (format === 'hwpx' && hwpxCreatedTablesPending)
        )
          throw Error('BulletDefinitionWriteUnavailable');
        if (!historyEnabled) throw Error('HistoryNotEnabled');
        if (historyPoisoned) throw Error('HistoryMutationUncertain');
        applied = editor.writeParagraphBulletDefinition(
          message.edit,
          message.section,
          message.paragraph + (format === 'hwpx' ? 1 : 0),
        );
        if (!applied) {
          reply({ kind: message.kind, changed: false });
          return;
        }
        documentWindow = null;
        if (format === 'hwpx') {
          reader = await createHwpxReader(module);
          preview = reader.readTextEvents(editor.saveForDisplay());
        } else {
          hwp5PreviewDirty = true;
          await refreshHwp5PreviewFallback();
        }
        displayResources.invalidate();
        reply({
          kind: message.kind,
          changed: true,
          content: format === 'hwpx' ? hwpxDisplay() : hwp5Display(),
        });
        return;
      }
      if (message.kind === 'create-named-field') {
        if (format !== 'hwpx' || !editor || hwpxCreatedTablesPending)
          throw Error('NamedFieldCreateUnavailable');
        if (!historyEnabled) throw Error('HistoryNotEnabled');
        if (historyPoisoned) throw Error('HistoryMutationUncertain');
        const { section, paragraph, startUnit, endUnit, expectedText, name, direction, memo } =
          message;
        applied = editor.createNamedField(
          section,
          paragraph + 1,
          startUnit,
          endUnit,
          expectedText,
          name,
          direction,
          memo,
        );
        documentWindow = null;
        reader = await createHwpxReader(module);
        preview = reader.readTextEvents(editor.saveForDisplay());
        displayResources.invalidate();
        reply({ kind: message.kind, changed: true, content: hwpxDisplay() });
        return;
      }
      if (message.kind === 'set-named-field-value' || message.kind === 'rename-named-field') {
        const rename = message.kind === 'rename-named-field';
        if (format !== 'hwpx' || !editor || hwpxCreatedTablesPending)
          throw Error(rename ? 'NamedFieldRenameUnavailable' : 'NamedFieldValueUnavailable');
        if (!historyEnabled) throw Error('HistoryNotEnabled');
        if (historyPoisoned) throw Error('HistoryMutationUncertain');
        applied = rename
          ? renameHwpxNamedField(editor, message)
          : setHwpxNamedFieldValue(editor, message);
        if (!applied) {
          reply({ kind: message.kind, changed: false });
          return;
        }
        displayResources.invalidate();
        reply({ kind: message.kind, changed: true, content: hwpxDisplay() });
        return;
      }
      if (message.kind === 'formatting-capabilities') {
        if (!editor) throw Error('EditorNotOpen');
        reply({
          kind: message.kind,
          formattingCapabilities: formattingCapabilities(editor),
          formattingBatchQueryAvailable: true,
        });
        return;
      }
      if (message.kind === 'query-formatting') {
        if (!editor) throw Error('EditorNotOpen');
        reply({ kind: message.kind, formatting: queryAtomicFormatting(editor, format, message) });
        return;
      }
      if (message.kind === 'document-text-anchor') {
        const source = textReadSource();
        if (historyPoisoned) throw Error('HistoryReloadRequired');
        if (!source || source.supportsDocumentTextAnchor?.() !== true)
          throw Error('DocumentTextAnchorUnavailable');
        reply({
          kind: message.kind,
          documentTextAnchor: source.documentTextAnchor(
            format === 'hwpx' ? storedCaretRequest(source, message.request) : message.request,
          ),
        });
        return;
      }
      if (message.kind === 'document-text-selection') {
        const source = textReadSource();
        if (historyPoisoned) throw Error('HistoryReloadRequired');
        if (!source || source.supportsDocumentTextSelection?.() !== true)
          throw Error('DocumentTextSelectionUnavailable');
        const found = source.documentTextSelection(message.request);
        reply({
          kind: message.kind,
          documentTextSelection: format === 'hwpx' ? shownTextSelection(source, found) : found,
        });
        return;
      }
      if (message.kind === 'document-text-read-binding') {
        if (historyPoisoned) throw Error('HistoryReloadRequired');
        const source = textReadSource();
        const available = source?.supportsDocumentTextReadBinding?.() === true;
        reply({
          kind: message.kind,
          available,
          ...(available ? { documentTextReadBinding: source.documentTextReadBinding() } : {}),
        });
        return;
      }
      if (message.kind === 'document-text-snapshot') {
        const source = textReadSource();
        if (historyPoisoned) throw Error('HistoryReloadRequired');
        if (!source || source.supportsDocumentTextSnapshot?.() !== true)
          throw Error('DocumentTextSnapshotUnavailable');
        reply({ kind: message.kind, documentText: source.documentTextSnapshot() });
        return;
      }
      if (message.kind === 'text-transaction-capabilities') {
        let cap = {
          available: false,
          reason: 'IndependentTextTransactionUnavailable',
          supportsNewlines: false,
        };
        if (editor && historyEnabled && editor.supportsIndependentTextAbi?.()) {
          try {
            const native = editor.independentTextCapabilities();
            cap = {
              available: true,
              supportsNewlines: native.supportsNewlines === true,
              ...(editor.supportsDocumentReplaceAll?.() === true ? { documentScope: true } : {}),
            };
          } catch (error) {
            cap.reason = error?.message || String(error);
          }
        }
        reply({ kind: message.kind, textTransactionCapabilities: cap });
        return;
      }
      if (message.kind === 'prepare-replace-all') {
        if (!editor || !historyEnabled) throw Error('HistoryNotEnabled');
        reply({
          kind: message.kind,
          textTransaction: prepareReplaceAllTransaction(editor, format, message.plan),
        });
        return;
      }
      if (message.kind === 'independent-text' || message.kind === 'replace-document-text') {
        if (!editor || !historyEnabled) throw Error('HistoryNotEnabled');
        atomicOutcome =
          message.kind === 'replace-document-text'
            ? editor.replaceDocumentText(message.request)
            : editor.applyIndependentText(message.request);
        applied = atomicOutcome.application === 'applied';
        mutationUncertain = atomicOutcome.application === 'unknown';
        if (mutationUncertain) historyPoisoned = true;
        if (atomicOutcome.error || atomicOutcome.cleanupError)
          throw Error(atomicOutcome.error || atomicOutcome.cleanupError);
        if (atomicOutcome.nativeCode === 2) {
          reply({ kind: message.kind, changed: false });
          return;
        }
        // Save/re-read once after Native commit, never once per replacement.
        documentWindow = null;
        if (format === 'hwpx') {
          reader = await createHwpxReader(module);
          preview = reader.readTextEvents(editor.saveForDisplay());
        } else await refreshHwp5PreviewFallback();
        reply({ kind: message.kind, content: format === 'hwpx' ? hwpxDisplay() : hwp5Display() });
        return;
      }
      if (message.kind === 'formatting-patch') {
        if (!editor || !historyEnabled) throw Error('HistoryNotEnabled');
        atomicOutcome = editor.applyFormattingPatch(message.request);
        applied = atomicOutcome.application === 'applied';
        mutationUncertain = atomicOutcome.application === 'unknown';
        if (mutationUncertain) historyPoisoned = true;
        if (atomicOutcome.error || atomicOutcome.cleanupError)
          throw Error(atomicOutcome.error || atomicOutcome.cleanupError);
        if (atomicOutcome.nativeCode === 2) {
          reply({ kind: message.kind, changed: false });
          return;
        }
        reply({ kind: message.kind, content: format === 'hwpx' ? hwpxDisplay() : hwp5Display() });
        return;
      }
      if (format === 'hwp5' && preview?.sectionInventory && message.kind !== 'load')
        throw new Error('AvailableSectionsReadOnly');
      if (
        [
          'query-current-references',
          'query-current-source-references',
          'query-current-text',
          'query-created-tables',
          'splice-current',
        ].includes(message.kind)
      ) {
        const result = currentReferenceCommand(editor, format, historyEnabled, message);
        if (result) {
          reply({ kind: message.kind, requestId: message.requestId, ...result });
        } else {
          applied = true;
          await refreshHwp5PreviewFallback();
          reply({ kind: message.kind, requestId: message.requestId, content: hwp5Display() });
        }
        return;
      }
      if (message.kind === 'source-table-cell-split-capabilities') {
        if (!historyEnabled || editor?.supportsSourceTableCellSplit?.() !== true)
          throw Error('SourceTableCellSplitUnavailable');
        if (historyPoisoned) throw Error('HistoryMutationUncertain');
        reply({
          kind: message.kind,
          capabilities:
            format === 'hwp5'
              ? hwp5CellSplitCapabilities(editor)
              : editor.sourceTableCellSplitCapabilities(),
        });
        return;
      }
      if (message.kind === 'source-table-cell-split') {
        if (
          !['hwp5', 'hwpx'].includes(format) ||
          !historyEnabled ||
          editor?.supportsSourceTableCellSplit?.() !== true
        )
          throw Error('SourceTableCellSplitUnavailable');
        if (historyPoisoned) throw Error('HistoryMutationUncertain');
        if (!typingHistories.has(editor)) typingHistories.set(editor, createTypingHistory());
        atomicOutcome =
          format === 'hwp5'
            ? splitHwp5Cells(editor, message.request, (from, to) =>
                typingHistories.get(editor).join(from, to),
              )
            : editor.splitSourceTableCells(message.request);
        applied = atomicOutcome.application === 'applied';
        mutationUncertain = atomicOutcome.application === 'unknown';
        if (mutationUncertain) historyPoisoned = true;
        if (atomicOutcome.error || atomicOutcome.cleanupError)
          throw Error(atomicOutcome.error || atomicOutcome.cleanupError);
        if (atomicOutcome.nativeCode === 2) {
          reply({ kind: message.kind, changed: false });
          return;
        }
        documentWindow = null;
        if (format === 'hwpx') {
          reader = await createHwpxReader(module);
          preview = reader.readTextEvents(editor.saveForDisplay());
        } else await refreshHwp5PreviewFallback();
        reply({ kind: message.kind, content: format === 'hwpx' ? hwpxDisplay() : hwp5Display() });
        return;
      }
      if (message.kind === 'source-table-cell-width') {
        if (!['hwp5', 'hwpx'].includes(format) || !historyEnabled || !editor)
          throw Error('SourceTableCellWidthUnavailable');
        if (historyPoisoned) throw Error('HistoryMutationUncertain');
        const content = format === 'hwpx' ? hwpxDisplay() : hwp5Display();
        if (content.sourceTableCellWidthAvailable !== true)
          throw Error('SourceTableCellWidthUnavailable');
        const tables = content.tables?.filter(
          (t) =>
            t.section === message.request?.section && t.tableNode === message.request?.tableNode,
        );
        if (tables?.length !== 1) throw Error('InvalidSourceTableCellWidthRectangle');
        const cells = sourceTableCellWidthPlan(tables[0], message.request);
        if (cells.length === 0) {
          reply({ kind: message.kind, changed: false });
          return;
        }
        editor.setCellSizes(cells);
        applied = true;
        reply({ kind: message.kind, content: format === 'hwpx' ? hwpxDisplay() : hwp5Display() });
        return;
      }
      if (message.kind === 'source-table-cell-height') {
        if (!['hwpx', 'hwp5'].includes(format) || !historyEnabled || !editor)
          throw Error('SourceTableCellHeightUnavailable');
        if (historyPoisoned) throw Error('HistoryMutationUncertain');
        const content = format === 'hwpx' ? hwpxDisplay() : hwp5Display();
        if (content.sourceTableCellHeightAvailable !== true)
          throw Error('SourceTableCellHeightUnavailable');
        const tables = content.tables?.filter(
          (t) =>
            t.section === message.request?.section && t.tableNode === message.request?.tableNode,
        );
        if (tables?.length !== 1) throw Error('InvalidSourceTableCellHeightRectangle');
        const cells = sourceTableCellHeightPlan(tables[0], message.request);
        if (cells.length === 0) {
          reply({ kind: message.kind, changed: false });
          return;
        }
        editor.setCellSizes(cells);
        applied = true;
        reply({ kind: message.kind, content: format === 'hwpx' ? hwpxDisplay() : hwp5Display() });
        return;
      }
      if (message.kind === 'source-table-cell-merge') {
        if (
          !['hwp5', 'hwpx'].includes(format) ||
          !historyEnabled ||
          editor?.supportsSourceTableCellMerge?.() !== true
        )
          throw Error('SourceTableCellMergeUnavailable');
        if (historyPoisoned) throw Error('HistoryMutationUncertain');
        atomicOutcome = editor.mergeSourceTableCells(message.request);
        applied = atomicOutcome.application === 'applied';
        mutationUncertain = atomicOutcome.application === 'unknown';
        if (mutationUncertain) historyPoisoned = true;
        if (atomicOutcome.error || atomicOutcome.cleanupError)
          throw Error(atomicOutcome.error || atomicOutcome.cleanupError);
        if (atomicOutcome.nativeCode === 2) {
          reply({ kind: message.kind, changed: false });
          return;
        }
        documentWindow = null;
        if (format === 'hwpx') {
          reader = await createHwpxReader(module);
          preview = reader.readTextEvents(editor.saveForDisplay());
        } else await refreshHwp5PreviewFallback();
        reply({ kind: message.kind, content: format === 'hwpx' ? hwpxDisplay() : hwp5Display() });
        return;
      }
      if (
        message.kind === 'hwp5-table-delete' ||
        message.kind === 'original-table-delete' ||
        message.kind === 'created-table-delete'
      ) {
        if (message.kind === 'created-table-delete') {
          if (!createdTableDeletionAvailable()) throw Error('CreatedTableDeletionUnavailable');
          atomicOutcome = editor.deleteCreatedTable(message.section, message.identity);
        } else {
          const hwp5Only = message.kind === 'hwp5-table-delete';
          if ((hwp5Only && format !== 'hwp5') || !originalTableDeletionAvailable())
            throw Error(
              hwp5Only ? 'Hwp5TableDeletionUnavailable' : 'OriginalTableDeletionUnavailable',
            );
          atomicOutcome =
            format === 'hwp5'
              ? editor.deleteHwp5Table(message.section, message.tableNode)
              : editor.deleteHwpxTable(message.section, message.tableNode);
        }
        applied = atomicOutcome.application === 'applied';
        mutationUncertain = atomicOutcome.application === 'unknown';
        if (mutationUncertain) historyPoisoned = true;
        if (atomicOutcome.error || atomicOutcome.cleanupError)
          throw Error(atomicOutcome.error || atomicOutcome.cleanupError);
        if (applied) {
          if (format === 'hwpx') {
            reader = await createHwpxReader(module);
            preview = reader.readTextEvents(editor.saveForDisplay());
          } else await refreshHwp5PreviewFallback();
          displayResources.invalidate();
        }
        reply({
          kind: message.kind,
          changed: applied,
          ...(applied && { content: format === 'hwpx' ? hwpxDisplay() : hwp5Display() }),
        });
        return;
      }
      if (message.kind === 'source-table-grid') {
        const remove = (request) =>
          applySourceTableGridCommand(editor, format, historyEnabled, request);
        if (format === 'hwp5' && historyEnabled) {
          if (!typingHistories.has(editor)) typingHistories.set(editor, createTypingHistory());
          await deleteLineWithMemos({
            editor,
            message,
            remove,
            join: (from, to) => typingHistories.get(editor).join(from, to),
            async content() {
              hwp5PreviewDirty = true;
              await refreshHwp5PreviewFallback();
              return hwp5Display();
            },
          });
        } else remove(message);
        // Native committed: every later failure requires refresh, never another edit.
        applied = true;
        documentWindow = null;
        if (format === 'hwpx') {
          reader = await createHwpxReader(module);
          preview = reader.readTextEvents(editor.saveForDisplay());
        } else await refreshHwp5PreviewFallback();
        reply({ kind: message.kind, content: format === 'hwpx' ? hwpxDisplay() : hwp5Display() });
        return;
      }
      if (message.kind === 'created-cell-insets') {
        reply({ kind: message.kind, ...createdCellInsets.read(message.target) });
        return;
      }
      if (message.kind === 'created-cell-insets-apply') {
        atomicOutcome = createdCellInsets.apply(message.key, message.patch);
        applied = atomicOutcome.application === 'applied';
        mutationUncertain = atomicOutcome.application === 'unknown';
        if (mutationUncertain) historyPoisoned = true;
        if (atomicOutcome.error || atomicOutcome.cleanupError)
          throw Error(atomicOutcome.error || atomicOutcome.cleanupError);
        if (applied && format === 'hwpx') {
          reader = await createHwpxReader(module);
          preview = reader.readTextEvents(editor.saveForDisplay());
        } else if (applied) await refreshHwp5PreviewFallback();
        reply({
          kind: message.kind,
          changed: applied,
          ...(applied && { content: format === 'hwpx' ? hwpxDisplay() : hwp5Display() }),
        });
        return;
      }
      if (message.kind === 'created-cell-properties') {
        atomicOutcome = applyCreatedCellPropertiesCommand(
          editor,
          format,
          historyEnabled,
          historyPoisoned,
          documentWindow,
          message,
        );
        applied = atomicOutcome.application === 'applied';
        mutationUncertain = atomicOutcome.application === 'unknown';
        if (mutationUncertain) {
          historyPoisoned = true;
          throw Error('HistoryMutationUncertain');
        }
        if (!applied) {
          reply({ kind: message.kind, applied: false });
          return;
        }
        if (format === 'hwpx') {
          reader = await createHwpxReader(module);
          preview = reader.readTextEvents(editor.saveForDisplay());
        } else await refreshHwp5PreviewFallback();
        reply({ kind: message.kind, content: format === 'hwpx' ? hwpxDisplay() : hwp5Display() });
        return;
      }
      if (message.kind === 'created-table-grid') {
        applyCreatedTableGridCommand(editor, format, historyEnabled, message);
        // Mark application before any fallible projection/save work. Native owns the
        // single history transaction and rollback on rejected grid preparation.
        applied = true;
        if (format === 'hwpx') {
          reader = await createHwpxReader(module);
          preview = reader.readTextEvents(editor.saveForDisplay());
        } else await refreshHwp5PreviewFallback();
        reply({
          kind: message.kind,
          identity: message.identity,
          content: format === 'hwpx' ? hwpxDisplay() : hwp5Display(),
        });
        return;
      }
      if (message.kind === 'created-cell-splice') {
        if (!editor || !historyEnabled) throw Error('EditorNotOpen');
        if (historyPoisoned) throw Error('HistoryMutationUncertain');
        const request = prepareCreatedCellTypingTarget({
          editor,
          format,
          message,
          scope: richTypingScope,
        });
        atomicOutcome = editor.spliceCreatedCell(request);
        applied = atomicOutcome.application === 'applied';
        mutationUncertain = atomicOutcome.application === 'unknown';
        if (mutationUncertain) historyPoisoned = true;
        if (atomicOutcome.error || atomicOutcome.cleanupError)
          throw Error(atomicOutcome.error || atomicOutcome.cleanupError);
        if (atomicOutcome.nativeCode === 2) {
          reply({ kind: message.kind, changed: false, identity: message.identity });
          return;
        }
        if (format === 'hwpx') {
          reader = await createHwpxReader(module);
          preview = reader.readTextEvents(editor.saveForDisplay());
        } else await refreshHwp5PreviewFallback();
        reply({
          kind: message.kind,
          identity: message.identity,
          content: format === 'hwpx' ? hwpxDisplay() : hwp5Display(),
        });
        return;
      }
      if (message.kind === 'insert-table' || message.kind === 'created-cell-text') {
        if (!editor || !historyEnabled) throw new Error('EditorNotOpen');
        if (format === 'hwp5') {
          if (!hwp5TableCreationAvailable()) throw new Error('Hwp5TableCreationAbiUnavailable');
          let placed = { identity: message.identity };
          if (message.kind === 'insert-table') placed = insertTable(editor, format, message);
          else setHwp5CreatedCellText(editor, message);
          applied = true;
          if (placed.table) {
            documentWindow = null;
            await refreshHwp5PreviewFallback();
          }
          reply({ kind: message.kind, ...placed, content: hwp5Display() });
          return;
        }
        if (format !== 'hwpx') throw new Error('UnsupportedTableCreationFormat');
        let placed = { identity: message.identity };
        if (message.kind === 'insert-table') placed = insertTable(editor, format, message);
        else
          editor.setCreatedCellText(
            message.section,
            message.identity,
            message.row,
            message.column,
            message.text,
          );
        applied = true;
        if (placed.table) documentWindow = null;
        reader = await createHwpxReader(module);
        preview = reader.readTextEvents(editor.saveForDisplay());
        reply({ kind: message.kind, ...placed, content: hwpxDisplay() });
        return;
      }
      if (message.kind === 'reveal-document-text') {
        const source = textReadSource();
        if (historyPoisoned) throw Error('HistoryReloadRequired');
        if (!source || !preview || source.supportsDocumentTextSelection?.() !== true)
          throw Error('DocumentTextSelectionUnavailable');
        // Requery current Native ownership instead of trusting client offsets.
        const observation = source.documentTextSelection(message.request);
        const projection = format === 'hwp5' ? hwp5DisplayProjection() : preview;
        const plan = documentTextWindow(source, projection, format, observation);
        const content =
          format === 'hwp5'
            ? hwp5Display(() =>
                !editor && readonlyTextReader
                  ? displayContent(hwp5DisplayProjection(), {
                      paragraphOffset: plan.offset,
                      maxParagraphs: plan.count,
                      maxUnits: 4 * 1024 * 1024,
                    })
                  : queryHwp5WindowContent(
                      editor,
                      projection,
                      plan,
                      hwp5ParagraphFormatsAvailable(),
                    ),
              )
            : hwpxDisplay(projectHwpxWindow(editor, preview, plan));
        documentWindow = plan;
        reply({
          kind: message.kind,
          content: admitDocumentTextReadSelection(content, observation),
        });
        return;
      }
      if (message.kind === 'set-edit-window') {
        if (!editor || !preview || !historyEnabled) throw new Error('EditorNotOpen');
        const full = message.offset === null && message.count === null;
        if (format === 'hwp5') {
          const projected = () =>
            full
              ? displayContent(hwp5DisplayProjection())
              : queryHwp5WindowContent(
                  editor,
                  hwp5DisplayProjection(),
                  { offset: message.offset, count: message.count },
                  hwp5ParagraphFormatsAvailable(),
                );
          const content = hwp5Display(projected);
          documentWindow = full ? null : { offset: message.offset, count: message.count };
          reply({ kind: 'set-edit-window', content });
          return;
        }
        if (format !== 'hwpx') throw new Error('UnsupportedDocumentWindowFormat');
        const projected = full
          ? displayHwpxContent(preview)
          : projectHwpxWindow(editor, preview, { offset: message.offset, count: message.count });
        const content = hwpxDisplay(projected);
        documentWindow = full ? null : { offset: message.offset, count: message.count };
        reply({ kind: 'set-edit-window', content });
        return;
      }
      if (message.kind === 'query-window' || message.kind === 'query-edit-window') {
        if (!editor || !preview) throw new Error('EditorNotOpen');
        if (message.kind === 'query-edit-window' && !historyEnabled)
          throw new Error('EditorNotOpen');
        if (format === 'hwp5') {
          const content = hwp5Display(() =>
            queryHwp5WindowContent(
              editor,
              hwp5DisplayProjection(),
              { offset: message.offset, count: message.count },
              hwp5ParagraphFormatsAvailable(),
            ),
          );
          reply({ kind: message.kind, content });
          return;
        }
        if (format !== 'hwpx') throw new Error('UnsupportedDocumentWindowFormat');
        let content = projectHwpxWindow(editor, preview, {
          offset: message.offset,
          count: message.count,
        });
        if (message.kind === 'query-edit-window') {
          content = hwpxDisplay(content);
          if (content.paragraphs.some((row) => row.clipped))
            throw new Error('ParagraphWindowTextBudgetExceeded');
        }
        reply({ kind: message.kind, content });
        return;
      }
      if (message.kind === 'query-edit-range') {
        reply(
          selectionEditQuery(message, {
            active: Boolean(editor) && historyEnabled,
            format,
            replaceable: objectRangesAvailable(module, format),
            canEdit: (section, paragraph, start, end) =>
              formulaResultTextRangeAllowed(editor, module, section, paragraph, start, end) ||
              hwpxFieldRangeTarget(
                editor,
                hwpxCreatedTablesPending,
                section,
                paragraph,
                start,
                end,
              ) !== null ||
              outsideFieldRange(section, paragraph, start, end),
          }),
        );
        return;
      }
      if (message.kind === 'query-split-range') {
        reply(
          selectionSplitQuery(message, {
            active: Boolean(editor) && historyEnabled,
            format,
            canSplit: (section, paragraph, atUnit, endUnit) =>
              editor.canSplitParagraph({ section, paragraph, atUnit, endUnit }),
            canSplitAnchored: editor?.supportsAnchoredSplitQuery?.()
              ? (section, paragraph, atUnit, endUnit) =>
                  editor.canSplitParagraphAnchored({ section, paragraph, atUnit, endUnit })
              : undefined,
          }),
        );
        return;
      }
      // Opening a native session for display metadata does not activate editing.
      if (
        format === 'hwp5' &&
        !historyEnabled &&
        (['undo', 'redo', 'split', 'merge', 'splice', 'format'].includes(message.kind) ||
          (message.kind === 'save' && !hwp5DisplaySaveAvailable))
      )
        throw new Error('EditorNotOpen');
      if (message.kind === 'refresh' || message.kind === 'refresh-document-text-view') {
        if (message.kind === 'refresh-document-text-view' && historyPoisoned)
          throw Error('HistoryReloadRequired');
        if (!preview || (!editor && !readonlyTextReader)) throw new Error('EditorNotOpen');
        if (format === 'hwp5' && readonlyTextReader && !editor) {
          reply({ kind: message.kind, content: hwp5Display() });
          return;
        }
        if (format === 'hwp5') await refreshHwp5PreviewFallback();
        else {
          reader = await createHwpxReader(module);
          preview = reader.readTextEvents(editor.saveForDisplay());
        }
        reply({ kind: message.kind, content: format === 'hwpx' ? hwpxDisplay() : hwp5Display() });
        return;
      }
      if (message.kind === 'load') {
        hwp5ChartData.reset();
        hwp5ChartPoint.reset();
        hwp5ChartCategory.reset();
        chartLineAreaGrouping.reset();
        chartBarGrouping.reset();
        chartBarDirection.reset();
        chartKind3D.reset();
        hwp5DrawingDeletion.reset();
        hwp5EquationDeletion.reset();
        hwp5PictureDeletion.reset();
        drawingDeletion.reset();
        equationDeletion.reset();
        pictureDeletion.reset();
        chartKind.reset();
        chartRightAxisBounds.reset();
        chartXYPoint.reset();
        chartCategoryStructure.reset();
        chartSeriesStructure.reset();
        chartSeriesRename.reset();
        chartTitleEdit.reset();
        createdCellInsets.reset();
        pageRestarts.reset();
        hwp5EquationScripts.reset();
        const availableSectionsOnly = availableSectionsRequest(message);
        const availableSectionCopy = availableSectionCopyRequest(message);
        const requestedPolicy =
          message.allowObservedChartOleDeviations === undefined
            ? false
            : message.allowObservedChartOleDeviations;
        if (typeof requestedPolicy !== 'boolean') throw new Error('InvalidChartOlePolicy');
        if (requestedPolicy && message.format !== 'hwpx')
          throw new Error('UnsupportedChartOlePolicyFormat');
        retireReadonlyTextReader();
        editor?.close();
        editor = undefined;
        preview = undefined;
        if (protectionRemoved) bytes?.fill(0);
        protectionRemoved = false;
        bytes = undefined;
        module = undefined;
        historyEnabled = false;
        hwp5DisplaySaveAvailable = false;
        historyPoisoned = false;
        hwp5StyleOpenError = null;
        documentWindow = null;
        hwpxCreatedTablesPending = false;
        format = message.format ?? 'hwp5';
        hwpxChartOlePolicy = format === 'hwpx' && requestedPolicy;
        if (format !== 'hwp5' && format !== 'hwpx') throw new Error('UnknownDocumentFormat');
        if (message.wasmModule !== undefined) {
          if (!(message.wasmModule instanceof WebAssembly.Module))
            throw new Error('InvalidPreviewWasmModule');
          module = message.wasmModule;
        } else {
          module = wasmModule ?? (await loadWasmModule?.());
          if (!(module instanceof WebAssembly.Module)) throw new Error('PreviewWasmModuleRequired');
        }
        bytes = new Uint8Array(message.bytes);
        if (format === 'hwpx') {
          reader = await createHwpxReader(module);
          preview = reader.readTextEvents(bytes);
          const next = await createHwpxEditor(module);
          try {
            next.open(bytes, { allowObservedChartOleDeviations: hwpxChartOlePolicy });
          } catch (error) {
            next.close();
            throw error;
          }
          retireReadonlyTextReader();
          editor = next;
          reply({ kind: 'load', content: hwpxDisplay() });
          return;
        }
        reader = await createHwp5Reader(module);
        if (availableSectionCopy) {
          const next = await createExperimentalHwp5Editor(module, bytes, {
            availableSectionCopy: true,
          });
          try {
            preview = reader.readText(next.save().bytes);
          } catch (error) {
            next.close();
            throw error;
          }
          retireReadonlyTextReader();
          editor = next;
          reply({ kind: 'load', content: hwp5Display() });
          return;
        }
        preview = availableSectionsOnly ? reader.readAvailableText(bytes) : reader.readText(bytes);
        if (availableSectionsOnly) {
          reply({ kind: 'load', content: availableSectionsContent(preview) });
          return;
        }
        if (!preview.readOnly) {
          try {
            editor = await createExperimentalHwp5Editor(module, bytes);
            hwp5DisplaySaveAvailable = true;
            retireReadonlyTextReader();
          } catch (error) {
            hwp5StyleOpenError = error.message;
          }
        }
        if (
          !editor &&
          preview.primarySource === 'distribution_viewtext' &&
          hasWasmFunction(module, 'hwp5_edit_open_distribution')
        ) {
          // Probe capability without retaining a session or lifting read-only.
          try {
            const probe = await createExperimentalHwp5Editor(module, bytes, { distribution: true });
            probe.close();
          } catch (error) {
            hwp5StyleOpenError = error.message;
          }
        }
        if (!editor && reader?.supportsDocumentTextReadBinding?.() === true)
          readonlyTextReader = reader;
        reply({ kind: 'load', content: hwp5Display() });
      } else if (message.kind === 'table-background-bytes') {
        if (!editor || !['hwpx', 'hwp5'].includes(format))
          throw new Error('TableBackgroundReadUnavailable');
        const backgroundBytes =
          format === 'hwp5'
            ? readHwp5TableBackgroundBytes(editor, message.section, message.listNode)
            : editor.tableBackgroundBytes(message.section, message.listNode);
        reply({
          kind: 'table-background-bytes',
          section: message.section,
          listNode: message.listNode,
          bytes: backgroundBytes,
        });
      } else if (message.kind === 'ole-preview') {
        if (!editor || format !== 'hwpx') throw Error('OlePreviewUnavailable');
        const { section, oleNode } = message;
        reply({
          kind: message.kind,
          bytes: olePresentation(
            editor.oleBytes(section, oleNode, { allowExternalPackagedCopy: true }).bytes,
            editor.oleSource(section, oleNode).draw_aspect,
          ),
        });
      } else if (message.kind === 'copy-object') {
        if (!editor || !['hwpx', 'hwp5'].includes(format)) throw Error('ObjectPasteUnavailable');
        const { others, alone } = message;
        // The engine counts paragraphs from one.
        const copy = ({ section, paragraph, unit, reference }) =>
          format === 'hwp5'
            ? editor.copyObject({ reference, start: unit })
            : { object: { section, paragraph: paragraph + 1, unit } };
        const copied = {
          ...(format === 'hwpx' && { bytes: editor.saveForDisplay() }),
          ...copy(message),
          ...(others && { others: others.map((place) => copy(place).object) }),
        };
        reply({
          kind: message.kind,
          ...(alone === true ? await objectDocument(module, format, copied) : copied),
        });
      } else if (message.kind === 'equation-box') {
        if (!editor || !['hwpx', 'hwp5'].includes(format)) throw Error('EquationBoxUnavailable');
        const { script, font, baseUnit } = message;
        reply({ kind: message.kind, box: equationBox(editor, { script, font, baseUnit }) });
      } else if (message.kind === 'document-properties') {
        if (!editor || !['hwpx', 'hwp5'].includes(format))
          throw Error('DocumentPropertiesUnavailable');
        reply({
          kind: message.kind,
          info: editor.documentInfo(),
          sections: Array.from({ length: editor.sectionCount() }, (_, section) =>
            editor.sectionProperties(section),
          ),
          masterPages: masterPagesOf(editor),
        });
      } else if (message.kind === 'convert-object') {
        const { from, object, others } = message;
        if (!module || !['hwpx', 'hwp5'].includes(format) || from === format)
          throw Error('ObjectPasteUnavailable');
        const read = async (kind, source) => {
          const other = createReaderRuntime({ wasmModule: module });
          await other.request({ kind: 'load', format: kind, bytes: source.slice() });
          return (await other.request({ kind: 'enable' })).content;
        };
        const copied = { from, to: format, object, others, bytes: message.bytes };
        reply({ kind: message.kind, ...(await convertObjectDocument(module, copied, read)) });
      } else if (message.kind === 'master-pages') {
        reply({
          kind: message.kind,
          pages:
            !editor || !bytes
              ? { sections: [], masters: [] }
              : format === 'hwpx'
                ? await masterPages.read(
                    bytes,
                    () => editor.saveForDisplay(),
                    editor.masterPageStamp() !== 0,
                  )
                : masterPages.readHwp5(editor),
        });
      } else if (message.kind === 'master-page-content') {
        reply({ kind: message.kind, scene: await masterPages.content(message) });
      } else if (message.kind === 'master-page-bytes') {
        reply({ kind: message.kind, bytes: await masterPages.bytes(message) });
      } else if (message.kind === 'compose-tables') {
        if (!module || !['hwpx', 'hwp5'].includes(format)) throw Error('TablePasteUnavailable');
        const { blocks, base } = message;
        reply({
          kind: message.kind,
          ...(await composeTableDocument(module, format, { blocks, base })),
        });
      } else if (message.kind === 'picture-bytes') {
        if (!editor || !['hwpx', 'hwp5'].includes(format))
          throw new Error('PictureReadUnavailable');
        const pictureBytes =
          format === 'hwp5'
            ? readHwp5PictureBytes(editor, message.section, message.pictureNode)
            : editor.pictureBytes(message.section, message.pictureNode);
        reply({
          kind: 'picture-bytes',
          section: message.section,
          pictureNode: message.pictureNode,
          bytes: pictureBytes,
        });
      } else if (message.kind === 'unlock') {
        if (!bytes || !module) throw new Error('PasswordDocumentNotLoaded');
        const decoder = await (format === 'hwpx'
          ? createHwpxPasswordDecoder(module)
          : createHwp5PasswordDecoder(module));
        let plaintext;
        try {
          plaintext = decoder.decryptToPlaintext(bytes, message.password);
        } finally {
          decoder.close();
          delete message.password;
        }
        if (!plaintext) throw new Error('DocumentNotEncrypted');
        let next;
        try {
          reader = await (format === 'hwpx' ? createHwpxReader(module) : createHwp5Reader(module));
          const current =
            format === 'hwpx' ? reader.readTextEvents(plaintext) : reader.readText(plaintext);
          if (format === 'hwpx') {
            next = await createHwpxEditor(module);
            next.open(plaintext, { allowObservedChartOleDeviations: hwpxChartOlePolicy });
          } else next = await createExperimentalHwp5Editor(module, plaintext);
          editor?.close();
          retireReadonlyTextReader();
          editor = next;
          next = undefined;
          bytes = plaintext;
          preview = current;
          protectionRemoved = true;
          historyEnabled = false;
          hwp5DisplaySaveAvailable = false;
          historyPoisoned = false;
          reply({ kind: 'unlock', content: format === 'hwpx' ? hwpxDisplay() : hwp5Display() });
        } catch (error) {
          next?.close();
          if (bytes !== plaintext) plaintext.fill(0);
          throw error;
        }
      } else if (message.kind === 'save') {
        requirePasswordRemovalConsent(protectionRemoved, message.allowUnprotectedOutput);
        const saved = await saveDocumentAs(
          module,
          editor,
          format,
          message.format,
          message.allowStaleLayout === undefined ? false : message.allowStaleLayout,
        );
        reply({
          kind: 'save',
          ...saved,
          ...(protectionRemoved ? { passwordProtectionRemoved: true } : {}),
        });
      } else if (
        message.kind === 'document-insert-capabilities' ||
        message.kind === 'insert-document'
      ) {
        if (
          !['hwp5', 'hwpx'].includes(format) ||
          !editor ||
          !historyEnabled ||
          editor.supportsDocumentInsertionAbi?.() !== true
        )
          throw Error('DocumentInsertionUnavailable');
        if (historyPoisoned) throw Error('HistoryMutationUncertain');
        if (message.kind === 'document-insert-capabilities') {
          reply({
            kind: message.kind,
            capabilities:
              format === 'hwp5'
                ? {
                    schemaVersion: 3,
                    sourceProfile: HWP5_DOCUMENT_INSERT_PROFILE,
                    maxSourceBytes: HWP5_DOCUMENT_INSERT_MAX_BYTES,
                    // The reference of the caret names the session and its view.
                    binding: {
                      session: 'hwp5:s1',
                      revision: editor.historyRevision(),
                      serial: '0',
                    },
                  }
                : editor.documentInsertionCapabilities(),
          });
          return;
        }
        const insertObjects = (insert) => {
          if (!message.others) return insert(message.object, message.unit, 0);
          if (!typingHistories.has(editor)) typingHistories.set(editor, createTypingHistory());
          return insertObjectSet(
            editor,
            format,
            [message.object, ...message.others],
            message.unit,
            insert,
            (from, to) => typingHistories.get(editor).join(from, to),
          );
        };
        if (format === 'hwp5') {
          if (message.binding.revision !== editor.historyRevision())
            throw Error('StaleDocumentInsertBinding');
          if (!message.reference) throw Error('UnsupportedInsertCaretOwner');
          validateHwp5CurrentReference(
            editor,
            message,
            'StaleDocumentInsertBinding',
            'UnsupportedInsertCaretOwner',
            ({ host }) => ['body', 'table_cell', 'drawing', 'header', 'footer'].includes(host),
          );
          atomicOutcome = insertObjects((object, start, index) =>
            editor.insertDocument({
              reference: index
                ? editor.currentReferences(message.section, { first: message.paragraph, count: 1 })
                    .references[0]
                : message.reference,
              start,
              bytes: message.bytes,
              ...(object && { object }),
            }),
          );
          applied = atomicOutcome.application === 'applied';
          mutationUncertain = atomicOutcome.application === 'unknown';
          if (mutationUncertain) historyPoisoned = true;
          if (atomicOutcome.error || atomicOutcome.cleanupError)
            throw Error(atomicOutcome.error || atomicOutcome.cleanupError);
          hwp5PreviewDirty = true;
          await refreshHwp5PreviewFallback();
          displayResources.invalidate();
          reply({
            kind: message.kind,
            changed: applied,
            controlCaret: atomicOutcome.documentCaret,
            content: hwp5Display(),
          });
          return;
        }
        if (
          !Number.isInteger(message.paragraph) ||
          message.paragraph < 0 ||
          message.paragraph >= 0xffff_ffff
        )
          throw new RangeError('InvalidDocumentInsertCoordinate');
        atomicOutcome = insertObjects((object, unit, index) =>
          editor.insertDocument({
            section: message.section,
            paragraph: message.paragraph + 1,
            unit,
            binding: index ? editor.documentInsertionCapabilities().binding : message.binding,
            bytes: message.bytes,
            ...(object && { object }),
          }),
        );
        applied = atomicOutcome.application === 'applied';
        mutationUncertain = atomicOutcome.application === 'unknown';
        if (mutationUncertain) historyPoisoned = true;
        if (atomicOutcome.error || atomicOutcome.cleanupError)
          throw Error(atomicOutcome.error || atomicOutcome.cleanupError);
        if (atomicOutcome.nativeCode === 2) {
          reply({ kind: message.kind, changed: false });
          return;
        }
        reader = await createHwpxReader(module);
        preview = reader.readTextEvents(editor.saveForDisplay());
        reply({
          kind: message.kind,
          ...(atomicOutcome.documentCaret && { controlCaret: atomicOutcome.documentCaret }),
          content: hwpxDisplay(),
        });
      } else if (message.kind === 'insert-image') {
        if (
          !['hwp5', 'hwpx'].includes(format) ||
          !editor ||
          !historyEnabled ||
          editor.historyStats?.()?.protocolVersion !== 2 ||
          editor?.supportsImageInsertionAbi?.() !== true
        )
          throw Error('ImageInsertionUnavailable');
        if (historyPoisoned) throw Error('HistoryMutationUncertain');
        atomicOutcome = editor.insertImage(message.request);
        applied = atomicOutcome.application === 'applied';
        mutationUncertain = atomicOutcome.application === 'unknown';
        if (mutationUncertain) historyPoisoned = true;
        if (atomicOutcome.error || atomicOutcome.cleanupError)
          throw Error(atomicOutcome.error || atomicOutcome.cleanupError);
        if (format === 'hwpx' && applied) {
          reader = await createHwpxReader(module);
          preview = reader.readTextEvents(editor.saveForDisplay());
        }
        reply({
          kind: message.kind,
          changed: applied,
          content: format === 'hwp5' ? hwp5Display() : hwpxDisplay(),
        });
      } else if (message.kind === 'create-chart' && format === 'hwp5') {
        if (
          !editor ||
          !historyEnabled ||
          historyPoisoned ||
          editor.historyStats?.()?.protocolVersion !== 2 ||
          editor.supportsChartCreationAbi?.() !== true ||
          typeof globalThis.OffscreenCanvas !== 'function'
        )
          throw Error('InlineObjectInsertionUnavailable');
        requireHwp5ChartCreateTitle(editor, message.request);
        const ownedEditor = editor;
        atomicOutcome = await ownedEditor.createChart(message.request, {
          createCanvas: (width, height) => new globalThis.OffscreenCanvas(width, height),
          current: () =>
            editor === ownedEditor &&
            historyEnabled &&
            !historyPoisoned &&
            ownedEditor.historyStats?.()?.protocolVersion === 2,
        });
        applied = atomicOutcome.application === 'applied';
        mutationUncertain = atomicOutcome.application === 'unknown';
        if (mutationUncertain) historyPoisoned = true;
        if (atomicOutcome.error || atomicOutcome.cleanupError)
          throw Error(atomicOutcome.error || atomicOutcome.cleanupError);
        reply({
          kind: message.kind,
          changed: applied,
          content: hwp5Display(),
          chartPreviewWarnings: atomicOutcome.chartPreviewWarnings,
          chartPreviewRendering: atomicOutcome.chartPreviewRendering,
        });
      } else if (message.kind === 'insert-equation' && format === 'hwp5') {
        if (
          !editor ||
          !historyEnabled ||
          editor.historyStats?.()?.protocolVersion !== 2 ||
          editor.supportsEquationInsertionAbi?.() !== true
        )
          throw Error('InlineObjectInsertionUnavailable');
        if (historyPoisoned) throw Error('HistoryMutationUncertain');
        atomicOutcome = editor.insertEquation(message.request);
        applied = atomicOutcome.application === 'applied';
        mutationUncertain = atomicOutcome.application === 'unknown';
        if (mutationUncertain) historyPoisoned = true;
        if (atomicOutcome.error || atomicOutcome.cleanupError)
          throw Error(atomicOutcome.error || atomicOutcome.cleanupError);
        reply({ kind: message.kind, changed: applied, content: hwp5Display() });
      } else if (message.kind === 'delete-note') {
        if (
          (format !== 'hwpx' && format !== 'hwp5') ||
          !editor ||
          !historyEnabled ||
          editor.historyStats()?.protocolVersion !== 2 ||
          editor.supportsNoteDeletionAbi?.() !== true
        )
          throw Error('NoteDeletionUnavailable');
        if (historyPoisoned) throw Error('HistoryMutationUncertain');
        atomicOutcome = editor.deleteNote(message.request);
        applied = atomicOutcome.application === 'applied';
        mutationUncertain = atomicOutcome.application === 'unknown';
        if (mutationUncertain) historyPoisoned = true;
        if (atomicOutcome.error || atomicOutcome.cleanupError)
          throw Error(atomicOutcome.error || atomicOutcome.cleanupError);
        if (!applied) throw Error('InvalidNoteDeleteResult');
        if (format === 'hwp5') {
          reply({ kind: message.kind, changed: true, content: hwp5Display() });
          return;
        }
        reader = await createHwpxReader(module);
        preview = reader.readTextEvents(editor.saveForDisplay());
        reply({ kind: message.kind, content: hwpxDisplay() });
      } else if (message.kind === 'move-paragraphs') {
        if (
          (format !== 'hwpx' && format !== 'hwp5') ||
          !editor ||
          !historyEnabled ||
          editor.historyStats?.()?.protocolVersion !== 2 ||
          editor.supportsParagraphMoveAbi?.() !== true
        )
          throw Error('ParagraphMoveUnavailable');
        if (historyPoisoned) throw Error('HistoryMutationUncertain');
        atomicOutcome = editor.moveParagraphs(message.request);
        applied = atomicOutcome.application === 'applied';
        mutationUncertain = atomicOutcome.application === 'unknown';
        if (mutationUncertain) historyPoisoned = true;
        if (atomicOutcome.error || atomicOutcome.cleanupError)
          throw Error(atomicOutcome.error || atomicOutcome.cleanupError);
        if (!applied) throw Error('InvalidParagraphMoveResult');
        if (format === 'hwpx') {
          reader = await createHwpxReader(module);
          preview = reader.readTextEvents(editor.saveForDisplay());
        }
        reply({
          kind: message.kind,
          changed: true,
          movedParagraph: atomicOutcome.movedParagraph,
          content: format === 'hwpx' ? hwpxDisplay() : hwp5Display(),
        });
      } else if (message.kind === 'insert-control' || message.kind === 'remove-field') {
        const removing = message.kind === 'remove-field';
        if (
          (format !== 'hwpx' && format !== 'hwp5') ||
          !editor ||
          !historyEnabled ||
          editor.historyStats?.()?.protocolVersion !== 2 ||
          (removing ? editor.supportsFieldRemovalAbi : editor.supportsControlInsertionAbi)?.() !==
            true
        )
          throw Error(removing ? 'FieldRemovalUnavailable' : 'ControlInsertionUnavailable');
        if (historyPoisoned) throw Error('HistoryMutationUncertain');
        atomicOutcome = removing
          ? editor.removeField(message.request)
          : editor.insertControl(
              message.request.fieldTexts
                ? sourceFieldTexts(
                    message.request,
                    editor.referenceSources().references,
                    format === 'hwp5' ? hwp5DisplayProjection() : null,
                  )
                : message.request,
            );
        applied = atomicOutcome.application === 'applied';
        mutationUncertain = atomicOutcome.application === 'unknown';
        if (mutationUncertain) historyPoisoned = true;
        if (atomicOutcome.error || atomicOutcome.cleanupError)
          throw Error(atomicOutcome.error || atomicOutcome.cleanupError);
        if (!applied)
          throw Error(removing ? 'InvalidFieldRemovalResult' : 'InvalidControlInsertResult');
        if (format === 'hwpx') {
          reader = await createHwpxReader(module);
          preview = reader.readTextEvents(editor.saveForDisplay());
        }
        reply({
          kind: message.kind,
          changed: true,
          ...(removing
            ? { fieldPlace: atomicOutcome.fieldPlace }
            : { controlCaret: atomicOutcome.controlCaret }),
          content: format === 'hwpx' ? hwpxDisplay() : hwp5Display(),
        });
      } else if (
        (message.kind === 'insert-footnote' || message.kind === 'insert-endnote') &&
        format === 'hwp5'
      ) {
        if (
          !editor ||
          !historyEnabled ||
          editor.historyStats?.()?.protocolVersion !== 2 ||
          editor.supportsNoteCreationAbi?.() !== true
        )
          throw Error('NoteCreationUnavailable');
        if (historyPoisoned) throw Error('HistoryMutationUncertain');
        if (message.request?.kind !== (message.kind === 'insert-footnote' ? 'footnote' : 'endnote'))
          throw Error('InvalidNoteCreateKind');
        atomicOutcome = editor.insertNote(message.request);
        applied = atomicOutcome.application === 'applied';
        mutationUncertain = atomicOutcome.application === 'unknown';
        if (mutationUncertain) historyPoisoned = true;
        if (atomicOutcome.error || atomicOutcome.cleanupError)
          throw Error(atomicOutcome.error || atomicOutcome.cleanupError);
        if (!applied) throw Error('InvalidNoteCreateResult');
        reply({ kind: message.kind, changed: true, content: hwp5Display() });
      } else if (message.kind === 'insert-footnote' || message.kind === 'insert-endnote') {
        if (
          format !== 'hwpx' ||
          !editor ||
          !historyEnabled ||
          editor.historyStats()?.protocolVersion !== 2 ||
          editor.supportsNoteCreationAbi?.() !== true
        )
          throw Error('NoteCreationUnavailable');
        if (historyPoisoned) throw Error('HistoryMutationUncertain');
        if (message.request?.kind !== (message.kind === 'insert-footnote' ? 'foot' : 'end'))
          throw Error('InvalidNoteCreateKind');
        atomicOutcome = editor.insertNote(message.request);
        applied = atomicOutcome.application === 'applied';
        mutationUncertain = atomicOutcome.application === 'unknown';
        if (mutationUncertain) historyPoisoned = true;
        if (atomicOutcome.error || atomicOutcome.cleanupError)
          throw Error(atomicOutcome.error || atomicOutcome.cleanupError);
        if (!applied) throw Error('InvalidNoteCreateResult');
        reader = await createHwpxReader(module);
        preview = reader.readTextEvents(editor.saveForDisplay());
        reply({ kind: message.kind, noteCaret: atomicOutcome.noteCaret, content: hwpxDisplay() });
      } else if (message.kind === 'insert-equation' || message.kind === 'create-chart') {
        if (
          format !== 'hwpx' ||
          !editor ||
          !historyEnabled ||
          editor?.historyStats?.()?.protocolVersion !== 2
        )
          throw Error('InlineObjectInsertionUnavailable');
        if (historyPoisoned) throw Error('HistoryMutationUncertain');
        const equation = message.kind === 'insert-equation';
        if (
          (equation
            ? editor.supportsEquationInsertionAbi?.()
            : editor.supportsChartCreationAbi?.()) !== true
        )
          throw Error('InlineObjectInsertionUnavailable');
        if (!equation)
          requireChartCreateProfile(
            editor,
            message.request,
            format,
            historyEnabled,
            editor.historyStats(),
            historyPoisoned,
          );
        // Request already carries Native 1-based paragraph and exact text witness.
        atomicOutcome = equation
          ? editor.insertEquation(message.request)
          : editor.createChart(message.request);
        applied = atomicOutcome.application === 'applied';
        mutationUncertain = atomicOutcome.application === 'unknown';
        if (mutationUncertain) historyPoisoned = true;
        if (atomicOutcome.error || atomicOutcome.cleanupError)
          throw Error(atomicOutcome.error || atomicOutcome.cleanupError);
        if (atomicOutcome.nativeCode === 2) {
          reply({ kind: message.kind, changed: false });
          return;
        }
        reader = await createHwpxReader(module);
        preview = reader.readTextEvents(editor.saveForDisplay());
        reply({ kind: message.kind, content: hwpxDisplay() });
      } else if (message.kind === 'splice-rich-character') {
        if (!editor || !historyEnabled || editor.supportsRichTypingAbi?.() !== true)
          throw Error('RichTypingUnavailable');
        if (historyPoisoned) throw Error('HistoryMutationUncertain');
        const target = prepareRichTypingTarget({
          editor,
          format,
          message,
          scope: richTypingScope,
          projection: hwpxRichTypingOwners,
          createdTablesPending: hwpxCreatedTablesPending,
        });
        atomicOutcome = editor.spliceWithRichCharacter(target);
        applied = atomicOutcome.application === 'applied';
        mutationUncertain = atomicOutcome.application === 'unknown';
        if (mutationUncertain) historyPoisoned = true;
        if (atomicOutcome.error || atomicOutcome.cleanupError)
          throw Error(atomicOutcome.error || atomicOutcome.cleanupError);
        if (atomicOutcome.nativeCode === 2) {
          reply({ kind: message.kind, changed: false });
          return;
        }
        if (format === 'hwpx') {
          reader = await createHwpxReader(module);
          preview = reader.readTextEvents(editor.saveForDisplay());
        } else await refreshHwp5PreviewFallback();
        reply({ kind: message.kind, content: format === 'hwpx' ? hwpxDisplay() : hwp5Display() });
      } else if (
        message.kind === 'splice-font-name' ||
        message.kind === 'splice-character-properties'
      ) {
        if (format !== 'hwp5' && format !== 'hwpx')
          throw new Error(
            message.kind === 'splice-font-name'
              ? 'UnsupportedNamedFontTextEditing'
              : 'UnsupportedCharacterPropertyTextEditing',
          );
        if (!editor || !historyEnabled) throw new Error('EditorNotOpen');
        if (message.rangePolicy !== undefined && message.rangePolicy !== 'reject')
          throw new Error('InvalidRangePolicy');
        if (
          !Number.isInteger(message.paragraph) ||
          message.paragraph < 0 ||
          message.paragraph > (format === 'hwpx' ? 0xfffffffe : 0xffffffff)
        )
          throw new RangeError('Invalid paragraph');
        const paragraph = message.paragraph + (format === 'hwpx' ? 1 : 0);
        let textMode = 'plain',
          beginElement = 0;
        editOrReplace(message, () => {
          if (format === 'hwpx' && !editor.canEdit(message.section, paragraph)) {
            const target = hwpxFieldRangeTarget(
              editor,
              hwpxCreatedTablesPending,
              message.section,
              paragraph,
              message.startUnit,
              message.endUnit,
            );
            if (target !== null) {
              textMode = 'field';
              beginElement = target.beginElement;
            } else if (
              outsideFieldRange(message.section, paragraph, message.startUnit, message.endUnit)
            )
              textMode = 'plain';
            else if (anchorView(message.section, paragraph) !== null) textMode = 'anchored';
            else throw new Error('UnsupportedFieldLabelRange');
          }
          if (message.kind === 'splice-font-name')
            editor.spliceWithFontName({ ...message, paragraph, textMode, beginElement });
          else
            editor.spliceWithCharacterProperties({ ...message, paragraph, textMode, beginElement });
        });
        applied = true;
        if (format === 'hwpx') {
          reader = await createHwpxReader(module);
          preview = reader.readTextEvents(editor.saveForDisplay());
        } else {
          await refreshHwp5PreviewFallback();
        }
        reply({ kind: message.kind, content: format === 'hwpx' ? hwpxDisplay() : hwp5Display() });
      } else if (message.kind === 'character-font-name') {
        if (format !== 'hwp5' && format !== 'hwpx')
          throw new Error('UnsupportedCharacterFontNameEditing');
        if (!editor || !historyEnabled) throw new Error('EditorNotOpen');
        if (format === 'hwp5') validateHwp5FormattingReference(editor, message);
        if (
          !Number.isInteger(message.paragraph) ||
          message.paragraph < 0 ||
          message.paragraph > (format === 'hwpx' ? 0xfffffffe : 0xffffffff)
        )
          throw new RangeError('Invalid paragraph');
        editor.setCharacterFontName({
          section: message.section,
          paragraph: message.paragraph + (format === 'hwpx' ? 1 : 0),
          startUnit: message.startUnit,
          endUnit: message.endUnit,
          language: message.language,
          name: message.name,
        });
        applied = true;
        reply({
          kind: 'character-font-name',
          content: format === 'hwpx' ? hwpxDisplay() : hwp5Display(),
        });
      } else if (message.kind === 'character-font') {
        if (format !== 'hwp5' && format !== 'hwpx')
          throw new Error('UnsupportedCharacterFontEditing');
        if (!editor || !historyEnabled) throw new Error('EditorNotOpen');
        if (
          !Number.isInteger(message.paragraph) ||
          message.paragraph < 0 ||
          message.paragraph > (format === 'hwpx' ? 0xfffffffe : 0xffffffff)
        )
          throw new RangeError('Invalid paragraph');
        editor.setCharacterFont({
          section: message.section,
          paragraph: message.paragraph + (format === 'hwpx' ? 1 : 0),
          startUnit: message.startUnit,
          endUnit: message.endUnit,
          language: message.language,
          fontId: message.fontId,
        });
        applied = true;
        reply({
          kind: 'character-font',
          content: format === 'hwpx' ? hwpxDisplay() : hwp5Display(),
        });
      } else if (message.kind === 'character-outline') {
        if (format !== 'hwp5' && format !== 'hwpx')
          throw new Error('UnsupportedCharacterOutlineEditing');
        if (!editor || !historyEnabled) throw new Error('EditorNotOpen');
        if (
          !Number.isInteger(message.paragraph) ||
          message.paragraph < 0 ||
          message.paragraph > (format === 'hwpx' ? 0xfffffffe : 0xffffffff)
        )
          throw new RangeError('Invalid paragraph');
        editor.setCharacterOutline({
          section: message.section,
          paragraph: message.paragraph + (format === 'hwpx' ? 1 : 0),
          startUnit: message.startUnit,
          endUnit: message.endUnit,
          kind: message.outlineKind,
        });
        applied = true;
        reply({
          kind: 'character-outline',
          content: format === 'hwpx' ? hwpxDisplay() : hwp5Display(),
        });
      } else if (message.kind === 'character-effect') {
        if (format !== 'hwp5' && format !== 'hwpx')
          throw new Error('UnsupportedCharacterEffectEditing');
        if (!editor || !historyEnabled) throw new Error('EditorNotOpen');
        if (
          !Number.isInteger(message.paragraph) ||
          message.paragraph < 0 ||
          message.paragraph > (format === 'hwpx' ? 0xfffffffe : 0xffffffff)
        )
          throw new RangeError('Invalid paragraph');
        editor.setCharacterEffect({
          section: message.section,
          paragraph: message.paragraph + (format === 'hwpx' ? 1 : 0),
          startUnit: message.startUnit,
          endUnit: message.endUnit,
          effect: message.effect,
          enabled: message.enabled,
          exclusive: message.exclusive,
        });
        applied = true;
        reply({
          kind: 'character-effect',
          content: format === 'hwpx' ? hwpxDisplay() : hwp5Display(),
        });
      } else if (message.kind === 'character-shade') {
        if (format !== 'hwp5' && format !== 'hwpx')
          throw new Error('UnsupportedCharacterShadeEditing');
        if (!editor || !historyEnabled) throw new Error('EditorNotOpen');
        if (
          !Number.isInteger(message.paragraph) ||
          message.paragraph < 0 ||
          message.paragraph > (format === 'hwpx' ? 0xfffffffe : 0xffffffff)
        )
          throw new RangeError('Invalid paragraph');
        editor.setCharacterShade({
          section: message.section,
          paragraph: message.paragraph + (format === 'hwpx' ? 1 : 0),
          startUnit: message.startUnit,
          endUnit: message.endUnit,
          color: message.color,
        });
        applied = true;
        reply({
          kind: 'character-shade',
          content: format === 'hwpx' ? hwpxDisplay() : hwp5Display(),
        });
      } else if (message.kind === 'character-text-color') {
        if (format !== 'hwp5' && format !== 'hwpx')
          throw new Error('UnsupportedCharacterTextColorEditing');
        if (!editor || !historyEnabled) throw new Error('EditorNotOpen');
        if (format === 'hwp5') validateHwp5FormattingReference(editor, message);
        editor.setCharacterTextColor({
          section: message.section,
          paragraph: message.paragraph + (format === 'hwpx' ? 1 : 0),
          startUnit: message.startUnit,
          endUnit: message.endUnit,
          color: message.color,
        });
        applied = true;
        reply({
          kind: 'character-text-color',
          content: format === 'hwpx' ? hwpxDisplay() : hwp5Display(),
        });
      } else if (message.kind === 'character-strike-color') {
        if (format !== 'hwp5' && format !== 'hwpx')
          throw new Error('UnsupportedCharacterStrikeColorEditing');
        if (!editor || !historyEnabled) throw new Error('EditorNotOpen');
        if (
          !Number.isInteger(message.paragraph) ||
          message.paragraph < 0 ||
          message.paragraph > (format === 'hwpx' ? 0xfffffffe : 0xffffffff)
        )
          throw new RangeError('InvalidTextPosition');
        editor.setCharacterStrikeColor({
          section: message.section,
          paragraph: message.paragraph + (format === 'hwpx' ? 1 : 0),
          startUnit: message.startUnit,
          endUnit: message.endUnit,
          color: message.color,
        });
        applied = true;
        reply({
          kind: 'character-strike-color',
          content: format === 'hwpx' ? hwpxDisplay() : hwp5Display(),
        });
      } else if (message.kind === 'character-underline-color') {
        if (format !== 'hwp5' && format !== 'hwpx')
          throw new Error('UnsupportedCharacterUnderlineColorEditing');
        if (!editor || !historyEnabled) throw new Error('EditorNotOpen');
        editor.setCharacterUnderlineColor({
          section: message.section,
          paragraph: message.paragraph + (format === 'hwpx' ? 1 : 0),
          startUnit: message.startUnit,
          endUnit: message.endUnit,
          color: message.color,
        });
        applied = true;
        reply({
          kind: 'character-underline-color',
          content: format === 'hwpx' ? hwpxDisplay() : hwp5Display(),
        });
      } else if (message.kind === 'character-strike') {
        if (format !== 'hwp5' && format !== 'hwpx')
          throw new Error('UnsupportedCharacterStrikeEditing');
        if (!editor || !historyEnabled) throw new Error('EditorNotOpen');
        if (format === 'hwp5') validateHwp5FormattingReference(editor, message);
        if (
          !Number.isInteger(message.paragraph) ||
          message.paragraph < 0 ||
          message.paragraph > (format === 'hwpx' ? 0xfffffffe : 0xffffffff)
        )
          throw new RangeError('InvalidTextPosition');
        editor.setCharacterStrike({
          section: message.section,
          paragraph: message.paragraph + (format === 'hwpx' ? 1 : 0),
          startUnit: message.startUnit,
          endUnit: message.endUnit,
          enabled: message.enabled,
        });
        applied = true;
        reply({
          kind: 'character-strike',
          content: format === 'hwpx' ? hwpxDisplay() : hwp5Display(),
        });
      } else if (message.kind === 'character-underline') {
        if (format !== 'hwp5' && format !== 'hwpx')
          throw new Error('UnsupportedCharacterUnderlineEditing');
        if (!editor || !historyEnabled) throw new Error('EditorNotOpen');
        if (format === 'hwp5') validateHwp5FormattingReference(editor, message);
        editor.setCharacterUnderline({
          section: message.section,
          paragraph: message.paragraph + (format === 'hwpx' ? 1 : 0),
          startUnit: message.startUnit,
          endUnit: message.endUnit,
          kind: message.underlineKind,
        });
        applied = true;
        reply({
          kind: 'character-underline',
          content: format === 'hwpx' ? hwpxDisplay() : hwp5Display(),
        });
      } else if (message.kind === 'replace-paragraph-ranges') {
        if (format !== 'hwp5' && format !== 'hwpx')
          throw new Error('UnsupportedParagraphReplacement');
        if (!editor || !historyEnabled) throw new Error('EditorNotOpen');
        const { language, name, properties } = message;
        // Text that moves takes its look along, and the place that it leaves has none.
        const replace = ({ ranges: own, text, look }) => {
          encodeCharacterRanges(own);
          const ranges = own.map((range) => ({
            ...range,
            paragraph: range.paragraph + (format === 'hwpx' ? 1 : 0),
          }));
          if (replaceStyledRanges(editor, { ranges, text, look })) return;
          // The runs and lines have their look otherwise.
          if (objectRangesAvailable(module, format))
            editor.replaceObjectRanges({ ranges, text, language, name, properties });
          else if (Object.hasOwn(message, 'language') || Object.hasOwn(message, 'name'))
            editor.replaceParagraphRangesWithFontName({ ranges, text, language, name, properties });
          else editor.replaceParagraphRanges({ ranges, text, properties });
        };
        if (message.earlier?.length) {
          // Other places before this one take their text in the same step of undo.
          if (!typingHistories.has(editor)) typingHistories.set(editor, createTypingHistory());
          joinedEdits(
            editor,
            [message, ...message.earlier].map((own) => () => replace(own)),
            (from, to) => typingHistories.get(editor).join(from, to),
          );
        } else replace(message);
        applied = true;
        if (format === 'hwpx') {
          reader = await createHwpxReader(module);
          preview = reader.readTextEvents(editor.saveForDisplay());
        } else {
          await refreshHwp5PreviewFallback();
        }
        reply({
          kind: 'replace-paragraph-ranges',
          content: format === 'hwpx' ? hwpxDisplay() : hwp5Display(),
        });
      } else if (message.kind === 'empty-paragraph-groups') {
        if (!editor || !historyEnabled) throw new Error('EditorNotOpen');
        editor.emptyParagraphGroups(
          message.groups.map((group) =>
            group.map((range) => ({
              ...range,
              paragraph: range.paragraph + (format === 'hwpx' ? 1 : 0),
            })),
          ),
        );
        applied = true;
        if (format === 'hwpx') {
          reader = await createHwpxReader(module);
          preview = reader.readTextEvents(editor.saveForDisplay());
        } else await refreshHwp5PreviewFallback();
        reply({ kind: message.kind, content: format === 'hwpx' ? hwpxDisplay() : hwp5Display() });
      } else if (message.kind === 'character-font-name-ranges') {
        if (format !== 'hwp5' && format !== 'hwpx')
          throw new Error('UnsupportedCharacterFontNameEditing');
        if (!editor || !historyEnabled) throw new Error('EditorNotOpen');
        encodeCharacterRanges(message.ranges);
        if (format === 'hwpx' && message.ranges.some((range) => range.paragraph === 0xffffffff))
          throw new RangeError('Invalid paragraph');
        const ranges = message.ranges.map((range) => ({
          ...range,
          paragraph: range.paragraph + (format === 'hwpx' ? 1 : 0),
        }));
        editor.setCharacterFontNameRanges({
          ranges,
          language: message.language,
          name: message.name,
        });
        applied = true;
        reply({ kind: message.kind, content: format === 'hwpx' ? hwpxDisplay() : hwp5Display() });
      } else if (message.kind === 'character-font-ranges') {
        if (format !== 'hwp5' && format !== 'hwpx')
          throw new Error('UnsupportedCharacterFontEditing');
        if (!editor || !historyEnabled) throw new Error('EditorNotOpen');
        encodeCharacterRanges(message.ranges);
        const ranges = message.ranges.map((range) => ({
          ...range,
          paragraph: range.paragraph + (format === 'hwpx' ? 1 : 0),
        }));
        editor.setCharacterFontRanges({
          ranges,
          language: message.language,
          fontId: message.fontId,
        });
        applied = true;
        reply({
          kind: 'character-font-ranges',
          content: format === 'hwpx' ? hwpxDisplay() : hwp5Display(),
        });
      } else if (message.kind === 'character-outline-ranges') {
        if (format !== 'hwp5' && format !== 'hwpx')
          throw new Error('UnsupportedCharacterOutlineEditing');
        if (!editor || !historyEnabled) throw new Error('EditorNotOpen');
        encodeCharacterRanges(message.ranges);
        if (format === 'hwpx' && message.ranges.some((range) => range.paragraph === 0xffffffff))
          throw new RangeError('InvalidTextPosition');
        const ranges = message.ranges.map((range) => ({
          ...range,
          paragraph: range.paragraph + (format === 'hwpx' ? 1 : 0),
        }));
        editor.setCharacterOutlineRanges({ ranges, kind: message.outlineKind });
        applied = true;
        reply({
          kind: 'character-outline-ranges',
          content: format === 'hwpx' ? hwpxDisplay() : hwp5Display(),
        });
      } else if (message.kind === 'character-effect-ranges') {
        if (format !== 'hwp5' && format !== 'hwpx')
          throw new Error('UnsupportedCharacterEffectEditing');
        if (!editor || !historyEnabled) throw new Error('EditorNotOpen');
        encodeCharacterRanges(message.ranges);
        if (format === 'hwpx' && message.ranges.some((range) => range.paragraph === 0xffffffff))
          throw new RangeError('InvalidTextPosition');
        const ranges = message.ranges.map((range) => ({
          ...range,
          paragraph: range.paragraph + (format === 'hwpx' ? 1 : 0),
        }));
        editor.setCharacterEffectRanges({
          ranges,
          effect: message.effect,
          enabled: message.enabled,
          exclusive: message.exclusive,
        });
        applied = true;
        reply({
          kind: 'character-effect-ranges',
          content: format === 'hwpx' ? hwpxDisplay() : hwp5Display(),
        });
      } else if (message.kind === 'character-shade-ranges') {
        if (format !== 'hwp5' && format !== 'hwpx')
          throw new Error('UnsupportedCharacterShadeEditing');
        if (!editor || !historyEnabled) throw new Error('EditorNotOpen');
        encodeCharacterRanges(message.ranges);
        if (format === 'hwpx' && message.ranges.some((range) => range.paragraph === 0xffffffff))
          throw new RangeError('InvalidTextPosition');
        const ranges = message.ranges.map((range) => ({
          ...range,
          paragraph: range.paragraph + (format === 'hwpx' ? 1 : 0),
        }));
        editor.setCharacterShadeRanges({ ranges, color: message.color });
        applied = true;
        reply({
          kind: 'character-shade-ranges',
          content: format === 'hwpx' ? hwpxDisplay() : hwp5Display(),
        });
      } else if (message.kind === 'character-text-color-ranges') {
        if (format !== 'hwp5' && format !== 'hwpx')
          throw new Error('UnsupportedCharacterTextColorEditing');
        if (!editor || !historyEnabled) throw new Error('EditorNotOpen');
        encodeCharacterRanges(message.ranges);
        const ranges = message.ranges.map((range) => ({
          ...range,
          paragraph: range.paragraph + (format === 'hwpx' ? 1 : 0),
        }));
        editor.setCharacterTextColorRanges({ ranges, color: message.color });
        applied = true;
        reply({
          kind: 'character-text-color-ranges',
          content: format === 'hwpx' ? hwpxDisplay() : hwp5Display(),
        });
      } else if (message.kind === 'character-strike-ranges') {
        if (format !== 'hwp5' && format !== 'hwpx')
          throw new Error('UnsupportedCharacterStrikeEditing');
        if (!editor || !historyEnabled) throw new Error('EditorNotOpen');
        encodeCharacterRanges(message.ranges);
        if (format === 'hwpx' && message.ranges.some((range) => range.paragraph === 0xffffffff))
          throw new RangeError('InvalidTextPosition');
        const ranges = message.ranges.map((range) => ({
          ...range,
          paragraph: range.paragraph + (format === 'hwpx' ? 1 : 0),
        }));
        editor.setCharacterStrikeRanges({ ranges, enabled: message.enabled });
        applied = true;
        reply({
          kind: 'character-strike-ranges',
          content: format === 'hwpx' ? hwpxDisplay() : hwp5Display(),
        });
      } else if (message.kind === 'character-underline-ranges') {
        if (format !== 'hwp5' && format !== 'hwpx')
          throw new Error('UnsupportedCharacterUnderlineEditing');
        if (!editor || !historyEnabled) throw new Error('EditorNotOpen');
        encodeCharacterRanges(message.ranges);
        if (format === 'hwpx' && message.ranges.some((range) => range.paragraph === 0xffffffff))
          throw new RangeError('Invalid paragraph');
        const ranges = message.ranges.map((range) => ({
          ...range,
          paragraph: range.paragraph + (format === 'hwpx' ? 1 : 0),
        }));
        editor.setCharacterUnderlineRanges({ ranges, kind: message.underlineKind });
        applied = true;
        reply({
          kind: 'character-underline-ranges',
          content: format === 'hwpx' ? hwpxDisplay() : hwp5Display(),
        });
      } else if (message.kind === 'character-properties-ranges') {
        if (format !== 'hwp5' && format !== 'hwpx')
          throw new Error('UnsupportedCharacterPropertiesEditing');
        if (!editor || !historyEnabled) throw new Error('EditorNotOpen');
        // 번호 변환 전에 검증하여 문자열 연결·누락 값의 보정을 막습니다.
        encodeCharacterRanges(message.ranges);
        const ranges = message.ranges.map((range) => ({
          ...range,
          paragraph: range.paragraph + (format === 'hwpx' ? 1 : 0),
        }));
        editor.setCharacterPropertiesRanges({ ranges, properties: message.properties });
        applied = true;
        reply({
          kind: 'character-properties-ranges',
          content: format === 'hwpx' ? hwpxDisplay() : hwp5Display(),
        });
      } else if (message.kind === 'character-properties') {
        if (format !== 'hwp5' && format !== 'hwpx')
          throw new Error('UnsupportedCharacterPropertiesEditing');
        if (!editor || !historyEnabled) throw new Error('EditorNotOpen');
        if (format === 'hwp5') validateHwp5FormattingReference(editor, message);
        editor.setCharacterProperties({
          section: message.section,
          paragraph: message.paragraph + (format === 'hwpx' ? 1 : 0),
          startUnit: message.startUnit,
          endUnit: message.endUnit,
          properties: message.properties,
        });
        applied = true;
        reply({
          kind: 'character-properties',
          content: format === 'hwpx' ? hwpxDisplay() : hwp5Display(),
        });
      } else if (message.kind === 'paragraph-spacing') {
        if (format !== 'hwp5' && format !== 'hwpx')
          throw new Error('UnsupportedParagraphSpacingEditing');
        if (!editor || !historyEnabled) throw new Error('EditorNotOpen');
        editor.setParagraphSpacing({
          section: message.section,
          paragraph: message.paragraph + (format === 'hwpx' ? 1 : 0),
          type: message.type,
          value: message.value,
        });
        applied = true;
        reply({
          kind: 'paragraph-spacing',
          content: format === 'hwpx' ? hwpxDisplay() : hwp5Display(),
        });
      } else if (message.kind === 'paragraph-margins') {
        if (format !== 'hwp5' && format !== 'hwpx')
          throw new Error('UnsupportedParagraphMarginsEditing');
        if (!editor || !historyEnabled) throw new Error('EditorNotOpen');
        editor.setParagraphMargins({
          section: message.section,
          paragraph: message.paragraph + (format === 'hwpx' ? 1 : 0),
          margins: message.margins,
        });
        applied = true;
        reply({
          kind: 'paragraph-margins',
          content: format === 'hwpx' ? hwpxDisplay() : hwp5Display(),
        });
      } else if (message.kind === 'paragraph-alignment') {
        if (format !== 'hwpx' && format !== 'hwp5')
          throw new Error('UnsupportedParagraphAlignmentEditing');
        if (!editor || !historyEnabled) throw new Error('EditorNotOpen');
        if (format === 'hwp5') validateHwp5FormattingReference(editor, message);
        editor.setParagraphAlignment({
          section: message.section,
          paragraph: message.paragraph + (format === 'hwpx' ? 1 : 0),
          alignment: message.alignment,
        });
        applied = true;
        reply({
          kind: 'paragraph-alignment',
          content: format === 'hwpx' ? hwpxDisplay() : hwp5Display(),
        });
      } else if (message.kind === 'paragraph-format') {
        if (format !== 'hwp5' && format !== 'hwpx')
          throw new Error('UnsupportedParagraphFormatEditing');
        if (!editor || !historyEnabled) throw new Error('EditorNotOpen');
        editor.setParagraphFormat({
          section: message.section,
          paragraph: message.paragraph + (format === 'hwpx' ? 1 : 0),
          paraShapeId: message.paraShapeId,
        });
        applied = true;
        reply({
          kind: 'paragraph-format',
          content: format === 'hwpx' ? hwpxDisplay() : hwp5Display(),
        });
      } else if (message.kind === 'formula-definition') {
        if (format !== 'hwpx' && format !== 'hwp5')
          throw new Error('UnsupportedFormulaDefinitionEditing');
        if (!editor || !historyEnabled) throw new Error('EditorNotOpen');
        if (format === 'hwp5')
          editor.setFormulaDefinition({
            section: message.section,
            sourceNode: message.beginElement,
            formula: message.formula,
          });
        else editor.setFormulaDefinition(message.section, message.beginElement, message.formula);
        applied = true;
        if (format === 'hwp5') {
          await refreshHwp5PreviewFallback();
          reply({ kind: 'formula-definition', content: hwp5Display() });
        } else {
          reader = await createHwpxReader(module);
          preview = reader.readTextEvents(editor.saveForDisplay());
          reply({ kind: 'formula-definition', content: hwpxDisplay() });
        }
      } else if (message.kind === 'hwp5-chart-create-preview') {
        if (
          format !== 'hwp5' ||
          !editor ||
          !historyEnabled ||
          historyPoisoned ||
          editor.historyStats?.()?.protocolVersion !== 2 ||
          editor.supportsChartCreationAbi?.() !== true
        )
          throw Error('InlineObjectInsertionUnavailable');
        requireHwp5ChartCreateTitle(editor, message.request);
        reply({
          kind: message.kind,
          requestId: message.requestId,
          preview: editor.chartCreatePreview(message.request),
        });
      } else if (
        message.kind === 'hwpx-chart-series-rename-capture' ||
        message.kind === 'hwpx-chart-series-rename-release'
      ) {
        reply(chartSeriesRename.handle(message));
      } else if (
        message.kind === 'hwpx-chart-title-capture' ||
        message.kind === 'hwpx-chart-title-release'
      ) {
        reply(chartTitleEdit.handle(message));
      } else if (
        message.kind === 'hwpx-chart-series-rename-apply' ||
        message.kind === 'hwpx-chart-title-apply'
      ) {
        const command =
          message.kind === 'hwpx-chart-title-apply' ? chartTitleEdit : chartSeriesRename;
        atomicOutcome = command.apply(message);
        applied = atomicOutcome.application === 'applied';
        mutationUncertain = atomicOutcome.application === 'unknown';
        if (mutationUncertain) historyPoisoned = true;
        if (atomicOutcome.error || atomicOutcome.cleanupError)
          throw Error(atomicOutcome.error || atomicOutcome.cleanupError);
        if (applied) {
          reader = await createHwpxReader(module);
          preview = reader.readTextEvents(editor.saveForDisplay());
          displayResources.invalidate();
        }
        reply({ kind: message.kind, changed: applied, ...(applied && { content: hwpxDisplay() }) });
      } else if (message.kind === 'hwpx-chart-series-plot-discover') {
        reply({ kind: message.kind, ...chartSeriesStructure.discoverPlots(message.target) });
      } else if (message.kind === 'hwpx-chart-series-plot-capture') {
        reply({ kind: message.kind, ...chartSeriesStructure.capturePlot(message.target) });
      } else if (message.kind === 'hwpx-chart-series-structure-xy-capture') {
        reply({ kind: message.kind, ...chartSeriesStructure.captureXY(message.target) });
      } else if (message.kind === 'hwpx-chart-series-structure-capture') {
        reply({ kind: message.kind, ...chartSeriesStructure.capture(message.target) });
      } else if (message.kind === 'hwpx-chart-series-structure-release') {
        chartSeriesStructure.release(message.leaseKey);
        reply({ kind: message.kind });
      } else if (message.kind === 'hwpx-chart-line-area-grouping-capture') {
        reply({ kind: message.kind, ...chartLineAreaGrouping.capture(message.target) });
      } else if (message.kind === 'hwpx-chart-line-area-grouping-release') {
        chartLineAreaGrouping.release(message.leaseKey);
        reply({ kind: message.kind });
      } else if (message.kind === 'hwpx-chart-bar-grouping-capture') {
        reply({ kind: message.kind, ...chartBarGrouping.capture(message.target) });
      } else if (message.kind === 'hwpx-chart-bar-grouping-release') {
        chartBarGrouping.release(message.leaseKey);
        reply({ kind: message.kind });
      } else if (message.kind === 'hwpx-chart-bar-direction-capture') {
        reply({ kind: message.kind, ...chartBarDirection.capture(message.target) });
      } else if (message.kind === 'hwpx-chart-bar-direction-release') {
        chartBarDirection.release(message.leaseKey);
        reply({ kind: message.kind });
      } else if (message.kind === 'hwpx-chart-kind-3d-capture') {
        reply({ kind: message.kind, ...chartKind3D.capture(message.target) });
      } else if (message.kind === 'hwpx-chart-kind-3d-release') {
        chartKind3D.release(message.leaseKey);
        reply({ kind: message.kind });
      } else if (message.kind === 'hwpx-chart-kind-capture') {
        reply({ kind: message.kind, ...chartKind.capture(message.target) });
      } else if (message.kind === 'hwpx-chart-kind-release') {
        chartKind.release(message.leaseKey);
        reply({ kind: message.kind });
      } else if (message.kind === 'hwpx-chart-right-axis-bounds-capture') {
        reply({ kind: message.kind, ...chartRightAxisBounds.capture(message.target) });
      } else if (message.kind === 'hwpx-chart-right-axis-bounds-release') {
        chartRightAxisBounds.release(message.leaseKey);
        reply({ kind: message.kind });
      } else if (
        message.kind === 'hwpx-chart-right-axis-bounds-apply' ||
        message.kind === 'hwpx-chart-kind-apply' ||
        message.kind === 'hwpx-chart-bar-direction-apply' ||
        message.kind === 'hwpx-chart-bar-grouping-apply' ||
        message.kind === 'hwpx-chart-line-area-grouping-apply' ||
        message.kind === 'hwpx-chart-kind-3d-apply'
      ) {
        const command =
          message.kind === 'hwpx-chart-kind-3d-apply'
            ? chartKind3D
            : message.kind === 'hwpx-chart-line-area-grouping-apply'
              ? chartLineAreaGrouping
              : message.kind === 'hwpx-chart-bar-grouping-apply'
                ? chartBarGrouping
                : message.kind === 'hwpx-chart-bar-direction-apply'
                  ? chartBarDirection
                  : message.kind === 'hwpx-chart-kind-apply'
                    ? chartKind
                    : chartRightAxisBounds;
        atomicOutcome = command.apply(message.leaseKey, message.change);
        applied = atomicOutcome.application === 'applied';
        mutationUncertain = atomicOutcome.application === 'unknown';
        if (mutationUncertain) historyPoisoned = true;
        if (atomicOutcome.error || atomicOutcome.cleanupError)
          throw Error(atomicOutcome.error || atomicOutcome.cleanupError);
        if (applied) {
          reader = await createHwpxReader(module);
          preview = reader.readTextEvents(editor.saveForDisplay());
          displayResources.invalidate();
        }
        reply({ kind: message.kind, changed: applied, ...(applied && { content: hwpxDisplay() }) });
      } else if (message.kind === 'hwpx-chart-xy-point-capture') {
        reply({ kind: message.kind, ...chartXYPoint.capture(message.target) });
      } else if (message.kind === 'hwpx-chart-xy-point-release') {
        chartXYPoint.release(message.leaseKey);
        reply({ kind: message.kind });
      } else if (message.kind === 'hwpx-chart-category-structure-capture') {
        reply({ kind: message.kind, ...chartCategoryStructure.capture(message.target) });
      } else if (message.kind === 'hwpx-chart-category-structure-release') {
        chartCategoryStructure.release(message.leaseKey);
        reply({ kind: message.kind });
      } else if (
        message.kind === 'hwpx-chart-series-structure-apply' ||
        message.kind === 'hwpx-chart-category-structure-apply' ||
        message.kind === 'hwpx-chart-xy-point-apply'
      ) {
        const command =
          message.kind === 'hwpx-chart-xy-point-apply'
            ? chartXYPoint
            : message.kind === 'hwpx-chart-category-structure-apply'
              ? chartCategoryStructure
              : chartSeriesStructure;
        atomicOutcome = command.apply(message.leaseKey, message.change);
        applied = atomicOutcome.application === 'applied';
        mutationUncertain = atomicOutcome.application === 'unknown';
        if (mutationUncertain) historyPoisoned = true;
        if (atomicOutcome.error || atomicOutcome.cleanupError)
          throw Error(atomicOutcome.error || atomicOutcome.cleanupError);
        reader = await createHwpxReader(module);
        preview = reader.readTextEvents(editor.saveForDisplay());
        displayResources.invalidate();
        reply({ kind: message.kind, changed: applied, content: hwpxDisplay() });
      } else if (message.kind === 'hwp5-drawing-delete-capture') {
        reply({ kind: message.kind, ...hwp5DrawingDeletion.capture(message.target) });
      } else if (message.kind === 'hwp5-drawing-delete-release') {
        hwp5DrawingDeletion.release(message.leaseKey);
        reply({ kind: message.kind });
      } else if (message.kind === 'hwp5-equation-delete-capture') {
        reply({ kind: message.kind, ...hwp5EquationDeletion.capture(message.target) });
      } else if (message.kind === 'hwp5-equation-delete-release') {
        hwp5EquationDeletion.release(message.leaseKey);
        reply({ kind: message.kind });
      } else if (message.kind === 'hwp5-picture-delete-capture') {
        reply({ kind: message.kind, ...hwp5PictureDeletion.capture(message.target) });
      } else if (message.kind === 'hwp5-picture-delete-release') {
        hwp5PictureDeletion.release(message.leaseKey);
        reply({ kind: message.kind });
      } else if (
        message.kind === 'hwp5-picture-delete-apply' ||
        message.kind === 'hwp5-drawing-delete-apply' ||
        message.kind === 'hwp5-equation-delete-apply'
      ) {
        const commands =
          message.kind === 'hwp5-equation-delete-apply'
            ? hwp5EquationDeletion
            : message.kind === 'hwp5-drawing-delete-apply'
              ? hwp5DrawingDeletion
              : hwp5PictureDeletion;
        atomicOutcome = commands.apply(message.leaseKey);
        applied = atomicOutcome.application === 'applied';
        mutationUncertain = atomicOutcome.application === 'unknown';
        if (mutationUncertain) historyPoisoned = true;
        if (atomicOutcome.error || atomicOutcome.cleanupError)
          throw Error(atomicOutcome.error || atomicOutcome.cleanupError);
        if (applied) {
          hwp5PreviewDirty = true;
          await refreshHwp5PreviewFallback();
          displayResources.invalidate();
        }
        reply({ kind: message.kind, changed: applied, ...(applied && { content: hwp5Display() }) });
      } else if (message.kind === 'hwpx-drawing-delete-capture') {
        reply({ kind: message.kind, ...drawingDeletion.capture(message.target) });
      } else if (message.kind === 'hwpx-drawing-delete-release') {
        drawingDeletion.release(message.leaseKey);
        reply({ kind: message.kind });
      } else if (
        message.kind === 'hwpx-textbox-inner-insets-capture' ||
        message.kind === 'hwp5-textbox-inner-insets-capture'
      ) {
        const hwp5 = message.kind.startsWith('hwp5-');
        if (!(hwp5 ? hwp5TextboxInnerInsetsAvailable() : textboxInnerInsetsAvailable()))
          throw Error(
            hwp5 ? 'Hwp5TextboxInnerInsetsUnavailable' : 'HwpxTextboxInnerInsetsUnavailable',
          );
        const target = checkedHwpxDrawingDeletionTarget(message.target);
        const captureRevision = editor.historyRevision();
        reply({
          kind: message.kind,
          target,
          captureRevision,
          capture: hwp5
            ? editor.captureHwp5TextboxInnerInsets(target)
            : editor.captureHwpxTextboxInnerInsets(target),
        });
      } else if (
        message.kind === 'hwpx-textbox-inner-insets-release' ||
        message.kind === 'hwp5-textbox-inner-insets-release'
      ) {
        if (message.kind === 'hwp5-textbox-inner-insets-release')
          editor?.releaseHwp5TextboxInnerInsets?.(message.leaseKey);
        else editor?.releaseHwpxTextboxInnerInsets?.(message.leaseKey);
        reply({ kind: message.kind });
      } else if (
        message.kind === 'hwpx-textbox-inner-insets-apply' ||
        message.kind === 'hwp5-textbox-inner-insets-apply'
      ) {
        const hwp5 = message.kind.startsWith('hwp5-');
        if (!(hwp5 ? hwp5TextboxInnerInsetsAvailable() : textboxInnerInsetsAvailable()))
          throw Error(
            hwp5 ? 'Hwp5TextboxInnerInsetsUnavailable' : 'HwpxTextboxInnerInsetsUnavailable',
          );
        atomicOutcome = hwp5
          ? editor.applyHwp5TextboxInnerInsets(message.leaseKey, message.change)
          : editor.applyHwpxTextboxInnerInsets(message.leaseKey, message.change);
        applied = atomicOutcome.application === 'applied';
        mutationUncertain = atomicOutcome.application === 'unknown';
        if (mutationUncertain) historyPoisoned = true;
        if (atomicOutcome.error || atomicOutcome.cleanupError)
          throw Error(atomicOutcome.error || atomicOutcome.cleanupError);
        if (applied) {
          if (hwp5) {
            hwp5PreviewDirty = true;
            await refreshHwp5PreviewFallback();
          } else {
            reader = await createHwpxReader(module);
            preview = reader.readTextEvents(editor.saveForDisplay());
          }
          displayResources.invalidate();
        }
        reply({
          kind: message.kind,
          changed: applied,
          ...(applied && { content: hwp5 ? hwp5Display() : hwpxDisplay() }),
        });
      } else if (
        message.kind === 'hwp5-equation-color-capture' ||
        message.kind === 'hwpx-equation-color-capture'
      ) {
        const hwp5 = message.kind.startsWith('hwp5-');
        if (!(hwp5 ? hwp5EquationColorAvailable() : hwpxEquationColorAvailable()))
          throw Error(hwp5 ? 'Hwp5EquationColorUnavailable' : 'HwpxEquationColorUnavailable');
        const target = checkedHwpxEquationDeletionTarget(message.target);
        const captureRevision = editor.historyRevision();
        reply({
          kind: message.kind,
          target,
          captureRevision,
          capture: hwp5
            ? editor.captureHwp5EquationColor(target)
            : editor.captureHwpxEquationColor(target),
        });
      } else if (
        message.kind === 'hwp5-equation-color-release' ||
        message.kind === 'hwpx-equation-color-release'
      ) {
        if (message.kind === 'hwp5-equation-color-release')
          editor?.releaseHwp5EquationColor?.(message.leaseKey);
        else editor?.releaseHwpxEquationColor?.(message.leaseKey);
        reply({ kind: message.kind });
      } else if (
        message.kind === 'hwp5-equation-color-apply' ||
        message.kind === 'hwpx-equation-color-apply'
      ) {
        const hwp5 = message.kind.startsWith('hwp5-');
        if (!(hwp5 ? hwp5EquationColorAvailable() : hwpxEquationColorAvailable()))
          throw Error(hwp5 ? 'Hwp5EquationColorUnavailable' : 'HwpxEquationColorUnavailable');
        atomicOutcome = hwp5
          ? editor.applyHwp5EquationColor(message.leaseKey, message.change)
          : editor.applyHwpxEquationColor(message.leaseKey, message.change);
        applied = atomicOutcome.application === 'applied';
        mutationUncertain = atomicOutcome.application === 'unknown';
        if (mutationUncertain) historyPoisoned = true;
        if (atomicOutcome.error || atomicOutcome.cleanupError)
          throw Error(atomicOutcome.error || atomicOutcome.cleanupError);
        if (applied) {
          if (hwp5) {
            hwp5PreviewDirty = true;
            await refreshHwp5PreviewFallback();
          } else {
            reader = await createHwpxReader(module);
            preview = reader.readTextEvents(editor.saveForDisplay());
          }
          displayResources.invalidate();
        }
        reply({
          kind: message.kind,
          changed: applied,
          ...(applied && { content: hwp5 ? hwp5Display() : hwpxDisplay() }),
        });
      } else if (
        message.kind === 'hwpx-table-caption-side-capture' ||
        message.kind === 'hwp5-table-caption-side-capture' ||
        message.kind === 'hwpx-table-caption-lateral-capture' ||
        message.kind === 'hwp5-table-caption-lateral-capture'
      ) {
        const hwp5 = message.kind.startsWith('hwp5-');
        const lateral = message.kind.includes('-lateral-');
        const available = lateral
          ? hwp5
            ? hwp5TableCaptionLateralAvailable
            : hwpxTableCaptionLateralAvailable
          : hwp5
            ? hwp5TableCaptionSideAvailable
            : tableCaptionSideAvailable;
        if (!available())
          throw Error(
            (hwp5 ? 'Hwp5' : 'Hwpx') +
              (lateral ? 'TableCaptionLateralUnavailable' : 'TableCaptionSideUnavailable'),
          );
        const target = checkedHwpxTableCaptionSideTarget(message.target);
        const captureRevision = editor.historyRevision();
        reply({
          kind: message.kind,
          target,
          captureRevision,
          capture: lateral
            ? hwp5
              ? editor.captureHwp5TableCaptionLateral(target)
              : editor.captureHwpxTableCaptionLateral(target)
            : hwp5
              ? editor.captureHwp5TableCaptionSide(target)
              : editor.captureHwpxTableCaptionSide(target),
        });
      } else if (
        message.kind === 'hwpx-table-caption-side-release' ||
        message.kind === 'hwp5-table-caption-side-release' ||
        message.kind === 'hwpx-table-caption-lateral-release' ||
        message.kind === 'hwp5-table-caption-lateral-release'
      ) {
        if (message.kind === 'hwp5-table-caption-lateral-release')
          editor?.releaseHwp5TableCaptionLateral?.(message.leaseKey);
        else if (message.kind === 'hwpx-table-caption-lateral-release')
          editor?.releaseHwpxTableCaptionLateral?.(message.leaseKey);
        else if (message.kind === 'hwp5-table-caption-side-release')
          editor?.releaseHwp5TableCaptionSide?.(message.leaseKey);
        else editor?.releaseHwpxTableCaptionSide?.(message.leaseKey);
        reply({ kind: message.kind });
      } else if (
        message.kind === 'hwpx-table-caption-side-apply' ||
        message.kind === 'hwp5-table-caption-side-apply' ||
        message.kind === 'hwpx-table-caption-lateral-apply' ||
        message.kind === 'hwp5-table-caption-lateral-apply'
      ) {
        const hwp5 = message.kind.startsWith('hwp5-');
        const lateral = message.kind.includes('-lateral-');
        const available = lateral
          ? hwp5
            ? hwp5TableCaptionLateralAvailable
            : hwpxTableCaptionLateralAvailable
          : hwp5
            ? hwp5TableCaptionSideAvailable
            : tableCaptionSideAvailable;
        if (!available())
          throw Error(
            (hwp5 ? 'Hwp5' : 'Hwpx') +
              (lateral ? 'TableCaptionLateralUnavailable' : 'TableCaptionSideUnavailable'),
          );
        atomicOutcome = lateral
          ? hwp5
            ? editor.applyHwp5TableCaptionLateral(message.leaseKey, message.change)
            : editor.applyHwpxTableCaptionLateral(message.leaseKey, message.change)
          : hwp5
            ? editor.applyHwp5TableCaptionSide(message.leaseKey, message.change)
            : editor.applyHwpxTableCaptionSide(message.leaseKey, message.change);
        applied = atomicOutcome.application === 'applied';
        mutationUncertain = atomicOutcome.application === 'unknown';
        if (mutationUncertain) historyPoisoned = true;
        if (atomicOutcome.error || atomicOutcome.cleanupError)
          throw Error(atomicOutcome.error || atomicOutcome.cleanupError);
        if (applied) {
          if (hwp5) {
            hwp5PreviewDirty = true;
            await refreshHwp5PreviewFallback();
          } else {
            reader = await createHwpxReader(module);
            preview = reader.readTextEvents(editor.saveForDisplay());
          }
          displayResources.invalidate();
        }
        reply({
          kind: message.kind,
          changed: applied,
          ...(applied && { content: hwp5 ? hwp5Display() : hwpxDisplay() }),
        });
      } else if (
        message.kind === 'hwpx-drawing-outline-color-capture' ||
        message.kind === 'hwp5-drawing-outline-color-capture' ||
        message.kind === 'hwpx-drawing-outline-width-capture' ||
        message.kind === 'hwp5-drawing-outline-width-capture' ||
        message.kind === 'hwpx-drawing-outline-style-capture' ||
        message.kind === 'hwp5-drawing-outline-style-capture'
      ) {
        const operation = outlineStrokeOperation(message.kind);
        if (!operation.available()) throw Error(operation.label + 'Unavailable');
        const target = checkedHwpxDrawingDeletionTarget(message.target);
        const captureRevision = editor.historyRevision();
        reply({
          kind: message.kind,
          target,
          captureRevision,
          capture: editor['capture' + operation.label](target),
        });
      } else if (
        message.kind === 'hwpx-drawing-outline-color-release' ||
        message.kind === 'hwp5-drawing-outline-color-release' ||
        message.kind === 'hwpx-drawing-outline-width-release' ||
        message.kind === 'hwp5-drawing-outline-width-release' ||
        message.kind === 'hwpx-drawing-outline-style-release' ||
        message.kind === 'hwp5-drawing-outline-style-release'
      ) {
        const operation = outlineStrokeOperation(message.kind);
        editor?.['release' + operation.label]?.(message.leaseKey);
        reply({ kind: message.kind });
      } else if (
        message.kind === 'hwpx-drawing-outline-color-apply' ||
        message.kind === 'hwp5-drawing-outline-color-apply' ||
        message.kind === 'hwpx-drawing-outline-width-apply' ||
        message.kind === 'hwp5-drawing-outline-width-apply' ||
        message.kind === 'hwpx-drawing-outline-style-apply' ||
        message.kind === 'hwp5-drawing-outline-style-apply'
      ) {
        const hwp5 = message.kind.startsWith('hwp5-');
        const operation = outlineStrokeOperation(message.kind);
        if (!operation.available()) throw Error(operation.label + 'Unavailable');
        atomicOutcome = editor['apply' + operation.label](message.leaseKey, message.change);
        applied = atomicOutcome.application === 'applied';
        mutationUncertain = atomicOutcome.application === 'unknown';
        if (mutationUncertain) historyPoisoned = true;
        if (atomicOutcome.error || atomicOutcome.cleanupError)
          throw Error(atomicOutcome.error || atomicOutcome.cleanupError);
        if (applied) {
          if (hwp5) {
            hwp5PreviewDirty = true;
            await refreshHwp5PreviewFallback();
          } else {
            reader = await createHwpxReader(module);
            preview = reader.readTextEvents(editor.saveForDisplay());
          }
          displayResources.invalidate();
        }
        reply({
          kind: message.kind,
          changed: applied,
          ...(applied && { content: hwp5 ? hwp5Display() : hwpxDisplay() }),
        });
      } else if (
        message.kind === 'hwpx-drawing-fill-color-capture' ||
        message.kind === 'hwp5-drawing-fill-color-capture'
      ) {
        const hwp5 = message.kind.startsWith('hwp5-');
        if (!(hwp5 ? hwp5DrawingFillColorAvailable() : drawingFillColorAvailable()))
          throw Error(hwp5 ? 'Hwp5DrawingFillColorUnavailable' : 'HwpxDrawingFillColorUnavailable');
        const target = checkedHwpxDrawingDeletionTarget(message.target);
        const captureRevision = editor.historyRevision();
        reply({
          kind: message.kind,
          target,
          captureRevision,
          capture: hwp5
            ? editor.captureHwp5DrawingFillColor(target)
            : editor.captureHwpxDrawingFillColor(target),
        });
      } else if (
        message.kind === 'hwpx-drawing-fill-color-release' ||
        message.kind === 'hwp5-drawing-fill-color-release'
      ) {
        if (message.kind === 'hwp5-drawing-fill-color-release')
          editor?.releaseHwp5DrawingFillColor?.(message.leaseKey);
        else editor?.releaseHwpxDrawingFillColor?.(message.leaseKey);
        reply({ kind: message.kind });
      } else if (
        message.kind === 'hwpx-drawing-fill-color-apply' ||
        message.kind === 'hwp5-drawing-fill-color-apply'
      ) {
        const hwp5 = message.kind.startsWith('hwp5-');
        if (!(hwp5 ? hwp5DrawingFillColorAvailable() : drawingFillColorAvailable()))
          throw Error(hwp5 ? 'Hwp5DrawingFillColorUnavailable' : 'HwpxDrawingFillColorUnavailable');
        atomicOutcome = hwp5
          ? editor.applyHwp5DrawingFillColor(message.leaseKey, message.change)
          : editor.applyHwpxDrawingFillColor(message.leaseKey, message.change);
        applied = atomicOutcome.application === 'applied';
        mutationUncertain = atomicOutcome.application === 'unknown';
        if (mutationUncertain) historyPoisoned = true;
        if (atomicOutcome.error || atomicOutcome.cleanupError)
          throw Error(atomicOutcome.error || atomicOutcome.cleanupError);
        if (applied) {
          if (hwp5) {
            hwp5PreviewDirty = true;
            await refreshHwp5PreviewFallback();
          } else {
            reader = await createHwpxReader(module);
            preview = reader.readTextEvents(editor.saveForDisplay());
          }
          displayResources.invalidate();
        }
        reply({
          kind: message.kind,
          changed: applied,
          ...(applied && { content: hwp5 ? hwp5Display() : hwpxDisplay() }),
        });
      } else if (message.kind === 'hwpx-equation-delete-capture') {
        reply({ kind: message.kind, ...equationDeletion.capture(message.target) });
      } else if (message.kind === 'hwpx-equation-delete-release') {
        equationDeletion.release(message.leaseKey);
        reply({ kind: message.kind });
      } else if (message.kind === 'hwpx-picture-delete-capture') {
        reply({ kind: message.kind, ...pictureDeletion.capture(message.target) });
      } else if (message.kind === 'hwpx-picture-delete-release') {
        pictureDeletion.release(message.leaseKey);
        reply({ kind: message.kind });
      } else if (
        message.kind === 'hwpx-picture-delete-apply' ||
        message.kind === 'hwpx-drawing-delete-apply' ||
        message.kind === 'hwpx-equation-delete-apply'
      ) {
        const commands =
          message.kind === 'hwpx-equation-delete-apply'
            ? equationDeletion
            : message.kind === 'hwpx-drawing-delete-apply'
              ? drawingDeletion
              : pictureDeletion;
        atomicOutcome = commands.apply(message.leaseKey);
        applied = atomicOutcome.application === 'applied';
        mutationUncertain = atomicOutcome.application === 'unknown';
        if (mutationUncertain) historyPoisoned = true;
        if (atomicOutcome.error || atomicOutcome.cleanupError)
          throw Error(atomicOutcome.error || atomicOutcome.cleanupError);
        if (applied) {
          reader = await createHwpxReader(module);
          preview = reader.readTextEvents(editor.saveForDisplay());
          displayResources.invalidate();
        }
        reply({
          kind: message.kind,
          changed: applied,
          ...(applied && { content: hwpxDisplay() }),
        });
      } else if (message.kind === 'delete-chart-object') {
        if (
          !editor ||
          documentWindow ||
          !historyEnabled ||
          historyPoisoned ||
          editor.supportsChartDeletionAbi?.() !== true
        )
          throw Error('ChartDeletionUnavailable');
        const history = editor.historyStats();
        if (history.protocolVersion !== 2 || history.poisoned === true)
          throw Error('ChartDeletionUnavailable');
        atomicOutcome = editor.deleteChartObject(message.section, message.objectNode);
        applied = atomicOutcome.application === 'applied';
        mutationUncertain = atomicOutcome.application === 'unknown';
        if (mutationUncertain) historyPoisoned = true;
        if (atomicOutcome.error || atomicOutcome.cleanupError)
          throw Error(atomicOutcome.error || atomicOutcome.cleanupError);
        displayResources.invalidate();
        if (format === 'hwpx') {
          reader = await createHwpxReader(module);
          preview = reader.readTextEvents(editor.saveForDisplay());
        }
        reply({
          kind: message.kind,
          changed: applied,
          content: format === 'hwp5' ? hwp5Display() : hwpxDisplay(),
        });
      } else if (
        message.kind === 'hwp5-chart-series-discover' ||
        message.kind === 'hwp5-chart-series-capture' ||
        message.kind === 'hwp5-chart-series-release'
      ) {
        reply(hwp5ChartSeries.handle(message));
      } else if (
        message.kind === 'hwp5-chart-point-capture' ||
        message.kind === 'hwp5-chart-point-release'
      ) {
        reply(hwp5ChartPoint.handle(message));
      } else if (
        message.kind === 'hwp5-chart-category-capture' ||
        message.kind === 'hwp5-chart-category-release'
      ) {
        reply(hwp5ChartCategory.handle(message));
      } else if (
        message.kind === 'hwp5-chart-series-apply' ||
        message.kind === 'hwp5-chart-category-apply' ||
        message.kind === 'hwp5-chart-point-apply'
      ) {
        const lane =
          message.kind === 'hwp5-chart-point-apply'
            ? hwp5ChartPoint
            : message.kind === 'hwp5-chart-category-apply'
              ? hwp5ChartCategory
              : hwp5ChartSeries;
        atomicOutcome = await lane.apply(message);
        applied = atomicOutcome.application === 'applied';
        mutationUncertain = atomicOutcome.application === 'unknown';
        if (mutationUncertain) historyPoisoned = true;
        if (atomicOutcome.error || atomicOutcome.cleanupError)
          throw Error(atomicOutcome.error || atomicOutcome.cleanupError);
        reply({ kind: message.kind, changed: applied, content: hwp5Display() });
      } else if (message.kind === 'hwp5-chart-data-capture') {
        reply(hwp5ChartData.capture(message));
      } else if (message.kind === 'hwp5-chart-data-apply') {
        atomicOutcome = await hwp5ChartData.apply(message);
        applied = atomicOutcome.application === 'applied';
        mutationUncertain = atomicOutcome.application === 'unknown';
        if (mutationUncertain) historyPoisoned = true;
        if (atomicOutcome.error || atomicOutcome.cleanupError)
          throw Error(atomicOutcome.error || atomicOutcome.cleanupError);
        reply({ kind: message.kind, changed: applied, content: hwp5Display() });
      } else if (message.kind === 'hwp5-chart-display') {
        if (format !== 'hwp5' || !editor || editor.supportsHwp5ChartDisplayAbi?.() !== true)
          throw Error('Hwp5ChartDisplayAbiUnavailable');
        const chart = editor.hwp5ChartDisplay(message.section, message.controlNode, {
          includePrintTitleSource: message.includePrintTitleSource === true,
        });
        reply({
          kind: message.kind,
          requestId: message.requestId,
          section: message.section,
          controlNode: message.controlNode,
          chart,
        });
      } else if (message.kind === 'chart-display') {
        if (format !== 'hwpx') throw new Error('UnsupportedChartEditing');
        // Display is read-only and load already owns an open native Session.
        if (!editor) throw new Error('EditorNotOpen');
        const chart = editor.chartDisplay(message.section, message.wrapper, {
          includePrintTitleSource: message.includePrintTitleSource === true,
        });
        reply({
          kind: message.kind,
          requestId: message.requestId,
          section: message.section,
          wrapper: message.wrapper,
          chart,
        });
      } else if (
        message.kind === 'chart-points' ||
        message.kind === 'chart-series-text' ||
        message.kind === 'chart-rich-text'
      ) {
        if (format !== 'hwpx') throw new Error('UnsupportedChartEditing');
        if (!editor || !historyEnabled) throw new Error('EditorNotOpen');
        const chart =
          message.kind === 'chart-rich-text'
            ? editor.chartRichText(message.section, message.wrapper)
            : message.kind === 'chart-series-text'
              ? editor.chartSeriesText(message.section, message.wrapper)
              : editor.chartPoints(message.section, message.wrapper);
        reply({
          kind: message.kind,
          requestId: message.requestId,
          section: message.section,
          wrapper: message.wrapper,
          chart,
        });
      } else if (
        message.kind === 'chart-points-set' ||
        message.kind === 'chart-numeric-point' ||
        message.kind === 'chart-point' ||
        message.kind === 'chart-series-text-set' ||
        message.kind === 'chart-rich-text-set'
      ) {
        if (format !== 'hwpx') throw new Error('UnsupportedChartEditing');
        if (!editor || !historyEnabled) throw new Error('EditorNotOpen');
        if (message.kind === 'chart-points-set') applyChartPointBatchCommand(editor, message);
        else if (message.kind === 'chart-rich-text-set')
          editor.setChartRichText(message.section, message.wrapper, message.ordinal, message.value);
        else if (message.kind === 'chart-series-text-set')
          editor.setChartSeriesText(
            message.section,
            message.wrapper,
            message.ordinal,
            message.value,
          );
        else if (message.kind === 'chart-point')
          editor.setChartPoint(message.section, message.wrapper, message.point, message.value);
        else
          editor.setChartNumericPoint(
            message.section,
            message.wrapper,
            message.point,
            message.value,
          );
        applied = true;
        reader = await createHwpxReader(module);
        preview = reader.readTextEvents(editor.saveForDisplay());
        const chart =
          message.kind === 'chart-rich-text-set'
            ? editor.chartRichText(message.section, message.wrapper)
            : message.kind === 'chart-series-text-set'
              ? editor.chartSeriesText(message.section, message.wrapper)
              : editor.chartPoints(message.section, message.wrapper);
        reply({ kind: message.kind, content: hwpxDisplay(), chart });
      } else if (message.kind === 'manual-formula-result') {
        if (format !== 'hwpx') throw new Error('UnsupportedManualFormulaResultEditing');
        if (!editor || !historyEnabled) throw new Error('EditorNotOpen');
        if (typeof editor.setManualFormulaResult !== 'function')
          throw new Error('HwpxManualFormulaResultAbiUnavailable');
        editor.setManualFormulaResult(message.section, message.beginElement, message.display);
        applied = true;
        reader = await createHwpxReader(module);
        preview = reader.readTextEvents(editor.saveForDisplay());
        reply({ kind: 'manual-formula-result', content: hwpxDisplay() });
      } else if (message.kind === 'inline-string-sources') {
        if (format !== 'hwpx') throw new Error('UnsupportedInlineStringSources');
        if (!editor) throw new Error('EditorNotOpen');
        reply({
          kind: message.kind,
          requestId: message.requestId,
          sources: editor.inlineStringSources(),
        });
      } else if (message.kind === 'equation-sources') {
        if (format !== 'hwpx') throw new Error('UnsupportedEquationScriptEditing');
        if (!editor) throw new Error('EditorNotOpen');
        reply({
          kind: message.kind,
          ...equationQueryIdentity(message),
          sources: editor.equationSources(message.section),
        });
      } else if (message.kind === 'equation-script-query') {
        if (format !== 'hwpx') throw new Error('UnsupportedEquationScriptEditing');
        if (!editor || !historyEnabled) throw new Error('EditorNotOpen');
        reply({
          kind: message.kind,
          ...equationQueryIdentity(message),
          equation: readEquationScript(editor, message),
        });
      } else if (message.kind === 'equation-script-set') {
        if (format !== 'hwpx') throw new Error('UnsupportedEquationScriptEditing');
        if (!editor || !historyEnabled) throw new Error('EditorNotOpen');
        writeEquationScript(editor, message, editedEquationBox);
        applied = true;
        const equation = readEquationScript(editor, message);
        reader = await createHwpxReader(module);
        preview = reader.readTextEvents(editor.saveForDisplay());
        reply({
          kind: message.kind,
          ...equationQueryIdentity(message),
          equation,
          content: hwpxDisplay(),
        });
      } else if (message.kind === 'dutmal-text-query') {
        if (format !== 'hwpx') throw new Error('UnsupportedDutmalTextEditing');
        if (!editor) throw new Error('EditorNotOpen');
        reply({
          kind: message.kind,
          requestId: message.requestId,
          dutmal: readDutmalText(editor, message),
        });
      } else if (message.kind === 'dutmal-text') {
        if (format !== 'hwpx') throw new Error('UnsupportedDutmalTextEditing');
        if (!editor || !historyEnabled) throw new Error('EditorNotOpen');
        const dutmal = writeDutmalText(editor, message);
        applied = true;
        reader = await createHwpxReader(module);
        preview = reader.readTextEvents(editor.saveForDisplay());
        reply({ kind: message.kind, requestId: message.requestId, dutmal, content: hwpxDisplay() });
      } else if (message.kind === 'radio-select') {
        if (format !== 'hwp5' && format !== 'hwpx')
          throw new Error('UnsupportedRadioSelectEditing');
        if (!editor || !historyEnabled) throw new Error('EditorNotOpen');
        editor.selectRadioButton(message.section, message.formNode);
        applied = true;
        reply({ kind: message.kind, content: format === 'hwp5' ? hwp5Display() : hwpxDisplay() });
      } else if (message.kind === 'checkbox-state') {
        if (format !== 'hwpx' && format !== 'hwp5')
          throw new Error('UnsupportedCheckBoxStateEditing');
        if (!editor || !historyEnabled) throw new Error('EditorNotOpen');
        editor.setCheckBoxState(message.section, message.formNode, message.state);
        applied = true;
        reply({
          kind: 'checkbox-state',
          content: format === 'hwp5' ? hwp5Display() : hwpxDisplay(),
        });
      } else if (message.kind === 'form-text') {
        if (format !== 'hwp5' && format !== 'hwpx') throw new Error('UnsupportedFormTextEditing');
        if (!editor || !historyEnabled) throw new Error('EditorNotOpen');
        editor.setFormText({
          section: message.section,
          formNode: message.formNode,
          text: message.text,
        });
        applied = true;
        reply({ kind: message.kind, content: format === 'hwp5' ? hwp5Display() : hwpxDisplay() });
      } else if (message.kind === 'picture-resize') {
        if (format !== 'hwpx' && format !== 'hwp5')
          throw new Error('UnsupportedPictureResizeEditing');
        if (!editor || !historyEnabled) throw new Error('EditorNotOpen');
        editor.resizePicture({
          section: message.section,
          pictureNode: message.pictureNode,
          width: message.width,
          height: message.height,
        });
        applied = true;
        reply({
          kind: 'picture-resize',
          content: format === 'hwp5' ? hwp5Display() : hwpxDisplay(),
        });
      } else if (message.kind === 'picture-current-size') {
        if (format !== 'hwp5') throw new Error('UnsupportedPictureCurrentSizeEditing');
        if (!editor || !historyEnabled) throw new Error('EditorNotOpen');
        editor.setPictureCurrentSize({
          section: message.section,
          pictureNode: message.pictureNode,
          width: message.width,
          height: message.height,
        });
        applied = true;
        reply({ kind: 'picture-current-size', content: hwp5Display() });
      } else if (message.kind === 'picture-dimensions') {
        if (format !== 'hwpx') throw new Error('UnsupportedPictureDimensionEditing');
        if (!editor || !historyEnabled) throw new Error('EditorNotOpen');
        editor.setPictureDimensions({
          section: message.section,
          pictureNode: message.pictureNode,
          display: message.display,
          original: message.original,
          current: message.current,
        });
        applied = true;
        reply({ kind: 'picture-dimensions', content: hwpxDisplay() });
      } else if (message.kind === 'table-column-width') {
        if (format !== 'hwpx' && format !== 'hwp5') throw new Error('UnsupportedCellSizeEditing');
        if (!editor || !historyEnabled) throw new Error('EditorNotOpen');
        const content = format === 'hwpx' ? hwpxDisplay() : hwp5Display();
        const table = content.tables?.find(
          (row) => row.section === message.section && row.tableNode === message.tableNode,
        );
        const plan = tableColumnWidthPlan(table, message);
        if (plan.state !== 'planned') throw new Error(plan.error);
        editor.setCellSizes(plan.cells);
        applied = plan.cells.length !== 0;
        reply({
          kind: 'table-column-width',
          content: format === 'hwpx' ? hwpxDisplay() : hwp5Display(),
        });
      } else if (message.kind === 'cell-styles') {
        if (format !== 'hwpx' && format !== 'hwp5') throw Error('UnsupportedCellStyleEditing');
        if (!editor || !historyEnabled) throw Error('EditorNotOpen');
        const value = validateCellStylesMessage(message);
        editor.setCellStyles({
          borders: value.borders,
          fills: value.fills,
          ...(Object.hasOwn(value, 'diagonals') ? { diagonals: value.diagonals } : {}),
        });
        applied = true;
        reply({ kind: 'cell-styles', content: format === 'hwpx' ? hwpxDisplay() : hwp5Display() });
      } else if (message.kind === 'cell-appearance') {
        if (format !== 'hwpx' && format !== 'hwp5') throw Error('UnsupportedCellAppearanceEditing');
        if (!editor || !historyEnabled) throw Error('EditorNotOpen');
        const value = validateCellAppearanceMessage(message);
        editor.setCellAppearance({ cells: value.cells, background: value.background });
        applied = true;
        reply({
          kind: 'cell-appearance',
          content: format === 'hwpx' ? hwpxDisplay() : hwp5Display(),
        });
      } else if (message.kind === 'cell-borders') {
        if (format !== 'hwpx' && format !== 'hwp5') throw Error('UnsupportedCellBorderEditing');
        if (!editor || !historyEnabled) throw Error('EditorNotOpen');
        const cells = validateCellBordersMessage(message);
        editor.setCellBorders(cells);
        applied = true;
        reply({ kind: 'cell-borders', content: format === 'hwpx' ? hwpxDisplay() : hwp5Display() });
      } else if (message.kind === 'cell-border') {
        if (format !== 'hwpx' && format !== 'hwp5') throw new Error('UnsupportedCellBorderEditing');
        if (!editor || !historyEnabled) throw new Error('EditorNotOpen');
        const value = validateCellBorderMessage(message);
        editor.setCellBorder(value);
        applied = true;
        reply({ kind: 'cell-border', content: format === 'hwpx' ? hwpxDisplay() : hwp5Display() });
      } else if (message.kind === 'cell-background') {
        if (format !== 'hwpx' && format !== 'hwp5')
          throw new Error('UnsupportedCellBackgroundEditing');
        if (!editor || !historyEnabled) throw new Error('EditorNotOpen');
        const value = validateCellBackgroundMessage(message);
        editor.setCellBackground(value);
        applied = true;
        reply({
          kind: 'cell-background',
          content: format === 'hwpx' ? hwpxDisplay() : hwp5Display(),
        });
      } else if (message.kind === 'cell-size') {
        if (format !== 'hwpx' && format !== 'hwp5') throw new Error('UnsupportedCellSizeEditing');
        if (!editor || !historyEnabled) throw new Error('EditorNotOpen');
        editor.setCellSize({
          section: message.section,
          listNode: message.listNode,
          width: message.width,
          height: message.height,
        });
        applied = true;
        reply({ kind: 'cell-size', content: format === 'hwpx' ? hwpxDisplay() : hwp5Display() });
      } else if (message.kind === 'enable') {
        if (format === 'hwpx') {
          if (message.normalizeObservedCfb !== undefined)
            throw new Error('UnsupportedNormalizationFormat');
          if (message.retainObservedDocInfo !== undefined)
            throw new Error('UnsupportedObservedDocInfoFormat');
          if (!editor) {
            const next = await createHwpxEditor(module);
            try {
              next.open(bytes);
            } catch (error) {
              next.close();
              throw error;
            }
            retireReadonlyTextReader();
            editor = next;
          }
          if (!historyEnabled) {
            editor.enableHistoryDefault(message.history);
            historyEnabled = true;
          }
          const structureAvailable = hasWasmFunction(module, 'hwpx_edit_split');
          const splitQueryAvailable = hasWasmFunction(module, 'hwpx_edit_can_split');
          const mergeAvailable = hasWasmFunction(module, 'hwpx_edit_merge');
          const formattingAvailable = [
            'hwpx_edit_set_character_format',
            'hwpx_edit_character_shape_ids',
          ].every((name) => hasWasmFunction(module, name));
          const charShapeIds = formattingAvailable ? editor.characterShapeIds() : [];
          const displayAvailable = hasWasmFunction(module, 'hwpx_edit_character_shapes');
          let characterShapes = null,
            characterShapesError = null;
          if (displayAvailable) {
            try {
              characterShapes = editor.characterShapes();
            } catch (error) {
              characterShapesError = error.message;
            }
          }
          // Optional display metadata must not disable otherwise valid editing.
          const cellSizeAvailable = hasWasmFunction(module, 'hwpx_edit_set_cell_size');
          const cellBackgroundAvailable = hasWasmFunction(module, 'hwpx_edit_set_cell_background');
          const cellBorderAvailable = hasWasmFunction(module, 'hwpx_edit_set_cell_border');
          const cellBorderBatchAvailable = hasWasmFunction(module, 'hwpx_edit_set_cell_borders');
          const cellAppearanceAvailable = hasWasmFunction(module, 'hwpx_edit_set_cell_appearance');
          const cellStyleBatchAvailable = hasWasmFunction(module, 'hwpx_edit_set_cell_styles');
          const cellDiagonalAvailable = hasWasmFunction(module, 'hwpx_edit_set_cell_styles_v2');
          const cellSizeBatchAvailable = hasWasmFunction(module, 'hwpx_edit_set_cell_sizes');
          const pictureDimensionsAvailable = hasWasmFunction(
            module,
            'hwpx_edit_set_picture_dimensions',
          );
          const pictureResizeAvailable = hasWasmFunction(module, 'hwpx_edit_resize_picture');
          const dutmalTextAvailable = [
            'hwpx_edit_inline_string_sources',
            'hwpx_edit_dutmal_text',
            'hwpx_edit_set_dutmal_text',
            'hwpx_edit_dutmal_text_max_bytes',
          ].every((name) => hasWasmFunction(module, name));
          const equationScriptAvailable = [
            'hwpx_edit_equation_sources',
            'hwpx_edit_equation_script',
            'hwpx_edit_set_equation_script',
            'hwpx_edit_equation_script_max_bytes',
            'hwpx_edit_history_revision',
          ].every((name) => hasWasmFunction(module, name));
          reply({
            kind: 'enable',
            paragraphBreakAvailable: editor.supportsParagraphBreaks(),
            dutmalTextAvailable,
            formTextAvailable:
              editor.supportsFormTextEdit?.() === true &&
              editor.supportsFormTextLayoutRetention?.() === true,
            equationScriptAvailable,
            equationSectionCount: equationScriptAvailable ? preview.sectionCount : 0,
            charShapeCount: charShapeIds.length,
            charShapeIds,
            characterShapes,
            characterShapesError,
            historyAvailable: true,
            structureAvailable,
            splitQueryAvailable,
            mergeAvailable,
            cellSizeAvailable,
            cellBackgroundAvailable,
            cellBorderAvailable,
            cellBorderBatchAvailable,
            cellAppearanceAvailable,
            cellStyleBatchAvailable,
            cellDiagonalAvailable,
            cellSizeBatchAvailable,
            pictureDimensionsAvailable,
            pictureResizeAvailable,
            content:
              reusableLoad &&
              requestSequence === requestTicket &&
              reusableLoad.ticket === requestTicket - 1 &&
              reusableLoad.editor === editor &&
              reusableLoad.preview === preview &&
              reusableLoad.bytes === bytes &&
              reusableLoad.module === module &&
              reusableLoad.window === documentWindow &&
              reusableLoad.chartOlePolicy === hwpxChartOlePolicy &&
              reusableLoad.protectionRemoved === protectionRemoved &&
              reusableLoad.createdTablesPending === hwpxCreatedTablesPending &&
              Object.keys(message).every((key) => ['kind', 'origin', 'requestId'].includes(key))
                ? reusableLoad.content
                : hwpxDisplay(),
          });
          return;
        }
        if (message.distribution !== undefined && typeof message.distribution !== 'boolean')
          throw new Error('InvalidDistributionPolicy');
        if (
          message.normalizeObservedCfb !== undefined &&
          typeof message.normalizeObservedCfb !== 'boolean'
        )
          throw new Error('InvalidNormalizationPolicy');
        if (
          message.retainObservedDocInfo !== undefined &&
          typeof message.retainObservedDocInfo !== 'boolean'
        )
          throw new Error('InvalidObservedDocInfoPolicy');
        if (message.retainObservedDocInfo === true && editor)
          throw new Error('ObservedDocInfoRequiresFreshSession');
        if (message.normalizeObservedCfb === true && !normalizationMetadataAvailable())
          throw new Error('Hwp5NormalizationAbiUnavailable');
        editor ??= await createExperimentalHwp5Editor(module, bytes, {
          distribution: message.distribution ?? false,
          normalizeObservedCfb: message.normalizeObservedCfb ?? false,
          retainObservedDocInfo: message.retainObservedDocInfo ?? false,
        });
        if (!historyEnabled) {
          editor.enableHistoryDefault(message.history);
          historyEnabled = true;
        }
        const structureAvailable = hasWasmFunction(module, 'hwp5_edit_split');
        const mergeAvailable = hasWasmFunction(module, 'hwp5_edit_merge');
        let characterShapes = null,
          characterShapesError = null;
        try {
          characterShapes = editor.characterShapes();
        } catch (error) {
          characterShapesError = error.message;
        }
        const cellSizeAvailable = hasWasmFunction(module, 'hwp5_edit_set_cell_size');
        const cellBackgroundAvailable = hasWasmFunction(module, 'hwp5_edit_set_cell_background');
        const cellBorderAvailable = hasWasmFunction(module, 'hwp5_edit_set_cell_border');
        const cellBorderBatchAvailable = hasWasmFunction(module, 'hwp5_edit_set_cell_borders');
        const cellAppearanceAvailable = hasWasmFunction(module, 'hwp5_edit_set_cell_appearance');
        const cellStyleBatchAvailable = hasWasmFunction(module, 'hwp5_edit_set_cell_styles');
        const cellDiagonalAvailable = hasWasmFunction(module, 'hwp5_edit_set_cell_styles_v2');
        const cellSizeBatchAvailable = hasWasmFunction(module, 'hwp5_edit_set_cell_sizes');
        const pictureCurrentSizeAvailable = hasWasmFunction(
          module,
          'hwp5_edit_set_picture_current_size',
        );
        const pictureResizeAvailable = hasWasmFunction(module, 'hwp5_edit_resize_picture');
        reply({
          kind: 'enable',
          formTextAvailable: editor.supportsFormTextEdit(),
          paragraphBreakAvailable: editor.supportsParagraphBreaks(),
          charShapeCount: editor.characterShapeCount(),
          characterShapes,
          characterShapesError,
          historyAvailable: true,
          structureAvailable,
          mergeAvailable,
          cellSizeAvailable,
          cellBackgroundAvailable,
          cellBorderAvailable,
          cellBorderBatchAvailable,
          cellAppearanceAvailable,
          cellStyleBatchAvailable,
          cellDiagonalAvailable,
          cellSizeBatchAvailable,
          pictureCurrentSizeAvailable,
          pictureResizeAvailable,
          content: hwp5Display(),
        });
      } else if (message.kind === 'undo' || message.kind === 'redo') {
        if (!editor) throw new Error('EditorNotOpen');
        let historyHint = null,
          beforeOwner = null,
          beforeRevision;
        if (
          format === 'hwp5' &&
          historyEnabled &&
          ownerWindowProjection &&
          typeof ownerWindowProjection === 'object'
        ) {
          try {
            const h = ownerWindowProjection,
              o = h.owner;
            const uint = (n) => Number.isSafeInteger(n) && n >= 0 && n < 0xffffffff;
            if (
              h.kind === 'history-window-v1' &&
              h.operation === message.kind &&
              uint(h.beforeRevision) &&
              uint(h.expectedRevision) &&
              typeof h.beforeEpoch === 'string' &&
              /^[1-9][0-9]{0,19}$/.test(h.beforeEpoch) &&
              o &&
              [o.section, o.paragraph, o.sourceNode].every(uint) &&
              (o.parentNode === null || uint(o.parentNode))
            ) {
              const actual = editor.historyRevision();
              const captured = editor.captureExclusiveTextOwner(o.section, o.paragraph);
              if (
                actual === h.beforeRevision &&
                captured?.window.epoch === h.beforeEpoch &&
                captured.window.sourceNode === o.sourceNode &&
                captured.window.parentNode === o.parentNode
              ) {
                historyHint = h;
                beforeOwner = captured;
                beforeRevision = actual;
              }
            }
          } catch {
            /* Optional metadata read failure keeps existing full Native view. */
          }
        }
        const typing = typingHistories.get(editor);
        const shown = shownBefore(),
          shownRevision = shown && displayedContent.revision;
        const changed = typing ? typing.step(editor, message.kind) : editor[message.kind]();
        applied = changed;
        const path = !shown
          ? null
          : changed
            ? contentPatches.path(shownRevision, editor.historyRevision())
            : [];
        if (changed && historyHint) {
          try {
            const o = historyHint.owner,
              revision = editor.historyRevision();
            const fresh =
              revision === historyHint.expectedRevision
                ? editor.readCurrentOwnerWindow(o.section, o.paragraph)
                : null;
            if (
              fresh &&
              fresh.window.sourceNode === o.sourceNode &&
              fresh.window.parentNode === o.parentNode &&
              BigInt(fresh.window.epoch) > BigInt(beforeOwner.window.epoch)
            ) {
              hwp5PreviewDirty = true;
              reply({
                kind: message.kind,
                changed,
                content: {
                  viewKind: 'history-owner-window',
                  version: 1,
                  operation: message.kind,
                  beforeRevision,
                  revision,
                  beforeEpoch: beforeOwner.window.epoch,
                  epoch: fresh.window.epoch,
                  owner: { ...o },
                  ...fresh,
                },
              });
              return;
            }
          } catch {
            /* Read-only full fallback below never repeats undo/redo. */
          }
        }
        if (format === 'hwpx') {
          await refreshHwpxText(false, path !== null, path !== null);
          reply({
            kind: message.kind,
            changed,
            content: path === null ? hwpxDisplay() : follow(shown, path),
          });
        } else {
          // Restore every derived paragraph/control/formula from native state.
          // Neither the original load bytes nor a JS inverse edit is authoritative.
          await refreshHwp5PreviewFallback();
          reply({ kind: message.kind, changed, content: hwp5Display() });
        }
      } else if (message.kind === 'split' || message.kind === 'merge') {
        if (!editor) throw new Error('EditorNotOpen');
        paragraphBreakIntent(message);
        if (format === 'hwpx') {
          if (
            !Number.isInteger(message.paragraph) ||
            message.paragraph < 0 ||
            message.paragraph >= 0xffffffff
          )
            throw new Error('InvalidParagraphIndex');
          const target = { ...message, paragraph: message.paragraph + 1 };
          const shown = shownBefore();
          let joined = true;
          if (message.kind === 'split') {
            if (message.anchored !== undefined && typeof message.anchored !== 'boolean')
              throw new Error('InvalidAnchorMode');
            applyParagraphSplit(editor, target, message, true);
          } else if (message.rightParagraph !== undefined) {
            if (
              !Number.isInteger(message.rightParagraph) ||
              message.rightParagraph < 0 ||
              message.rightParagraph >= 0xffffffff
            )
              throw new Error('InvalidParagraphIndex');
            const right = message.rightParagraph + 1;
            joined = joinParagraphs(
              () => editor.mergeParagraphPair({ ...target, rightParagraph: right }),
              target.section,
              target.paragraph,
              right,
            );
          } else editor.mergeParagraph(target);
          applied = true;
          const patch =
            shown &&
            joined &&
            paragraphBreakIntent(message) === null &&
            (message.rightParagraph === undefined ||
              message.rightParagraph === message.paragraph + 1)
              ? paragraphPatch(editor, shown, message, contentPatches.diff)
              : null;
          await refreshHwpxText(false, patch !== null);
          const content = patch ? follow(shown, [patch]) : hwpxDisplay();
          const splitParagraph =
            message.kind === 'split'
              ? content.paragraphs.find(
                  (row) => row.section === message.section && row.paragraph === message.paragraph,
                )?.nextMergeParagraph
              : undefined;
          reply({
            kind: message.kind,
            content,
            ...(message.kind === 'split'
              ? {
                  splitTarget: Number.isInteger(splitParagraph)
                    ? { section: message.section, paragraph: splitParagraph }
                    : null,
                }
              : {}),
          });
          return;
        }
        // The next paragraph of the same owner follows the cells of its tables.
        const neighbor = () => {
          try {
            return hwp5MergeNeighbors(editor.paragraphFlow(message.section)).get(message.paragraph);
          } catch {
            return message.paragraph + 1;
          }
        };
        if (
          message.kind === 'merge' &&
          message.rightParagraph !== undefined &&
          message.rightParagraph !== neighbor()
        )
          throw new Error('UnsupportedMergeTarget');
        if (message.kind === 'split') applyParagraphSplit(editor, message, message);
        else
          joinParagraphs(
            () => editor.mergeParagraph(message),
            message.section,
            message.paragraph,
            neighbor() ?? message.paragraph + 1,
          );
        applied = true;
        await refreshHwp5PreviewFallback();
        const content = hwp5Display();
        const rightParagraph = message.kind === 'split' ? neighbor() : undefined;
        const right =
          rightParagraph === undefined
            ? null
            : content.paragraphs.find(
                (row) =>
                  row.section === message.section &&
                  row.paragraph === rightParagraph &&
                  row.editable,
              );
        reply({
          kind: message.kind,
          content,
          ...(message.kind === 'split'
            ? { splitTarget: right ? { section: right.section, paragraph: right.paragraph } : null }
            : {}),
        });
      } else if (message.kind === 'splice' || message.kind === 'format') {
        if (!editor) throw new Error('EditorNotOpen');
        if (format === 'hwpx') {
          if (message.rangePolicy && message.rangePolicy !== 'reject')
            throw new Error('InvalidRangePolicy');
          if (
            !Number.isInteger(message.startUnit) ||
            !Number.isInteger(message.endUnit) ||
            message.endUnit < message.startUnit
          )
            throw new Error('InvalidTextPosition');
          const plainTextSplice =
            message.kind === 'splice' && editor.canEdit(message.section, message.paragraph + 1);
          const before =
            plainTextSplice &&
            historyEnabled &&
            !documentWindow &&
            displayedContent?.editor === editor &&
            displayedContent.revision === editor.historyRevision()
              ? displayedContent.content
              : null;
          // What the pictures are called now, if somebody has seen them since the last edit.
          const stampBefore =
            historyEnabled &&
            pictureStamp.editor === editor &&
            pictureStamp.revision === editor.historyRevision()
              ? { pictureStamp: pictureStamp.stamp }
              : null;
          let typed = null,
            stamped = null;
          if (message.kind === 'format') {
            displayResources.invalidate();
            editor.setCharacterFormat({ ...message, paragraph: message.paragraph + 1 });
          } else {
            const replaced = editOrReplace(message, () => {
              if (plainTextSplice) {
                editor.splice(
                  message.section,
                  message.paragraph + 1,
                  message.startUnit,
                  message.endUnit - message.startUnit,
                  message.text,
                );
              } else if (spliceFormulaResultText(editor, module, message)) {
                // A validated result target can belong to a split formula paragraph
                // that the ordinary field-label projection cannot represent.
              } else {
                const target = hwpxFieldRangeTarget(
                  editor,
                  hwpxCreatedTablesPending,
                  message.section,
                  message.paragraph + 1,
                  message.startUnit,
                  message.endUnit,
                );
                if (target) {
                  editor.spliceFieldLabel(
                    message.section,
                    message.paragraph + 1,
                    target.beginElement,
                    message.startUnit,
                    message.endUnit - message.startUnit,
                    message.text,
                  );
                } else if (
                  outsideFieldRange(
                    message.section,
                    message.paragraph + 1,
                    message.startUnit,
                    message.endUnit,
                  )
                ) {
                  editor.splice(
                    message.section,
                    message.paragraph + 1,
                    message.startUnit,
                    message.endUnit - message.startUnit,
                    message.text,
                  );
                } else if (anchorView(message.section, message.paragraph + 1) !== null) {
                  editor.spliceAnchored(
                    message.section,
                    message.paragraph + 1,
                    message.startUnit,
                    message.endUnit - message.startUnit,
                    message.text,
                  );
                } else {
                  const targets = editor.fieldLabels(message.section, message.paragraph + 1);
                  if (targets.length === 0) {
                    // Preserve the native refusal classification for ordinary paths.
                    editor.splice(
                      message.section,
                      message.paragraph + 1,
                      message.startUnit,
                      message.endUnit - message.startUnit,
                      message.text,
                    );
                  } else {
                    throw new Error('UnsupportedFieldLabelRange');
                  }
                }
              }
            });
            // 글자만 바꾼 편집은 머리 자료와 표 속성을 건드리지 않습니다.
            if (replaced) displayResources.invalidate();
            else {
              stamped = stampBefore;
              if (before) typed = typedContent(editor, before, message);
            }
          }
          applied = true;
          await refreshHwpxText(typed !== null);
          if (typed) typed.pictureStamp = keepPictureStamp(typed);
          else if (stamped) keepPictureStamp(stamped);
          reply({ kind: message.kind, content: typed ?? hwpxDisplay() });
          return;
        }
        const replaced =
          message.kind === 'splice' &&
          editOrReplace(message, () =>
            message.reference === undefined
              ? editor.splice(message)
              : editor.spliceCurrent(message),
          );
        if (replaced) {
          applied = true;
          await refreshHwp5PreviewFallback();
          reply({ kind: message.kind, content: hwp5Display() });
          return;
        }
        if (message.kind === 'splice' && message.reference !== undefined) {
          applied = true;
          captureTextDelta();
          if (projectedOwner()) {
            reply({ kind: message.kind, content: projectedOwner() });
            return;
          }
          await refreshHwp5PreviewFallback();
          reply({ kind: message.kind, content: hwp5Display() });
          return;
        }
        if (message.kind === 'splice') captureTextDelta();
        else editor.setCharacterFormat(message);
        applied = true;
        if (historyEnabled && editor.supportsCurrentTextPreview?.()) {
          reply({ kind: message.kind, content: projectedOwner() ?? hwp5Display() });
          return;
        }
        // Refresh only a derived display snapshot from authoritative native text.
        // This snapshot is never used as an editor command's source or for saving.
        const raw = editor.copyText(message.section, message.paragraph);
        const p = preview.sections[message.section].paragraphs[message.paragraph];
        const sectionHasFields = preview.sections[message.section].paragraphs.some((paragraph) =>
          paragraph.tokens.some((t) => t.type === 'control' && t.code === 3),
        );
        if (sectionHasFields || p.tokens.some((t) => t.type === 'control' && t.code !== 13)) {
          // Never interpret retained control payload as ordinary Unicode or
          // advertise it as directly editable. Reuse native token projection.
          await refreshHwp5PreviewFallback();
        } else {
          const text = new TextDecoder('utf-16le', { fatal: true, ignoreBOM: true }).decode(
            raw.subarray(0, -2),
          );
          preview.sections[message.section].paragraphs[message.paragraph] =
            raw.length === 0
              ? p
              : {
                  ...p,
                  text,
                  textPresent: true,
                  declaredUnits: raw.length / 2,
                  tokens: [
                    { type: 'text', startUnit: 0, text, raw: raw.subarray(0, -2) },
                    {
                      type: 'control',
                      startUnit: raw.length / 2 - 1,
                      code: 13,
                      raw: raw.subarray(-2),
                    },
                  ],
                };
        }
        reply({ kind: message.kind, content: hwp5Display() });
      } else throw new Error('UnknownPreviewCommand');
    } catch (error) {
      mutationUncertain =
        mutationUncertain ||
        ['MutationUncertain', 'HistoryMutationUncertain'].includes(error?.message);
      if (mutationUncertain) historyPoisoned = true;
      delete message.password;
      const availableSectionsPreviewAvailable =
        message.kind === 'load' &&
        message.availableSectionsOnly !== true &&
        format === 'hwp5' &&
        error.message === 'SectionCountMismatch' &&
        availableSectionsCapability(module);
      const availableSectionCopyAvailable =
        message.kind === 'load' &&
        message.availableSectionsOnly !== true &&
        message.availableSectionCopy !== true &&
        format === 'hwp5' &&
        error.message === 'SectionCountMismatch' &&
        availableSectionCopyCapability(module);
      const passwordRequired =
        message.kind === 'load' &&
        ((format === 'hwpx' && error.message === 'EncryptedDocument') ||
          (format === 'hwp5' && error.message === 'UnsupportedEncryption'));
      const queryIdentity = [
        'chart-points',
        'chart-series-text',
        'chart-rich-text',
        'chart-display',
      ].includes(message.kind)
        ? { requestId: message.requestId, section: message.section, wrapper: message.wrapper }
        : ['query-edit-range', 'query-split-range'].includes(message.kind)
          ? {
              requestId: message.requestId,
              section: message.section,
              paragraph: message.paragraph,
              startUnit: message.startUnit,
              endUnit: message.endUnit,
            }
          : {};
      const currentIdentity = [
        'query-current-references',
        'query-current-source-references',
        'query-current-text',
        'query-created-tables',
        'splice-current',
      ].includes(message.kind)
        ? { requestId: message.requestId }
        : {};
      reply({
        kind: message.kind,
        applied,
        ...(availableSectionsPreviewAvailable ? { availableSectionsPreviewAvailable: true } : {}),
        ...(availableSectionCopyAvailable ? { availableSectionCopyAvailable: true } : {}),
        error: error.message || String(error),
        ...queryIdentity,
        ...currentIdentity,
        ...dutmalQueryIdentity(message),
        ...equationQueryIdentity(message),
        ...(passwordRequired ? { passwordRequired: true } : {}),
      });
    } finally {
      try {
        if (reader !== readonlyTextReader) reader?.close();
      } catch (error) {
        response = minimalError(error);
      }
      response ??= minimalError(new Error('MissingRuntimeReply'));
      if (nativeTextDelta && !response.error) response = { ...response, nativeTextDelta };
      // Match Worker structured-clone ownership for direct DOM-free callers too.
      try {
        if (!copiesReplies || !response.content) response = structuredClone(response);
      } catch (error) {
        response = minimalError(error);
      }
      if (
        message.kind === 'load' &&
        format === 'hwpx' &&
        !response.error &&
        response.content &&
        !historyEnabled &&
        editor &&
        message.password === undefined &&
        requestSequence === requestTicket
      ) {
        try {
          loadProjection = {
            ticket: requestTicket,
            editor,
            preview,
            bytes,
            module,
            window: documentWindow,
            chartOlePolicy: hwpxChartOlePolicy,
            protectionRemoved,
            createdTablesPending: hwpxCreatedTablesPending,
            content: structuredClone(response.content),
          };
        } catch {
          loadProjection = null;
        } // Uncertain ownership falls back to normal projection.
      }
      if (atomicOutcome)
        response = {
          ...response,
          formattingNativeCode: atomicOutcome.nativeCode,
          formattingRefreshRequired: atomicOutcome.refreshRequired === true,
          changed: atomicOutcome.changed,
        };
      const revision = response.historyRevision;
      if (format === 'hwpx') {
        if (response.content || historyPoisoned || (response.error && applied))
          hwpxRichTypingOwners = null;
        if (!response.error && response.content?.richTypingScope === richTypingScope) {
          // Native plain editability also covers source-owned cell/drawing text.
          // Bind the bounded coordinate receipt to this exact editor and revision.
          const owners = richTypingProjectionOwners(response.content.paragraphs);
          hwpxRichTypingOwners = { editor, scope: richTypingScope, revision, owners };
        }
      }
      const changed =
        typeof response.changed === 'boolean'
          ? response.changed
          : typeof revision === 'number' && typeof lastHistoryRevision === 'number'
            ? revision !== lastHistoryRevision
            : applied
              ? null
              : false;
      displayResources.finishRequest(Boolean(response.error), response);
      lastReplied =
        historyEnabled && response.content?.format === 'hwpx' && !response.error
          ? { response, editor, revision, followed }
          : null;
      outcomes.set(
        response,
        atomicOutcome
          ? { application: atomicOutcome.application, changed: atomicOutcome.changed }
          : {
              application:
                historyPoisoned ||
                mutationUncertain ||
                ['MutationUncertain', 'HistoryMutationUncertain'].includes(response.error)
                  ? 'unknown'
                  : applied && changed !== false
                    ? 'applied'
                    : 'unapplied',
              changed,
            },
      );
      if (typeof revision === 'number') lastHistoryRevision = revision;
      // oxlint-disable-next-line no-unsafe-finally -- 직접 Runtime도 성공·실패를 응답 객체로 반환하는 기존 finally 정리 계약을 보존한다.
      return response;
    }
  }

  let tail = Promise.resolve();
  let terminal = false;
  let loaded = false;
  let disposal;
  function clear() {
    hwp5ChartData.reset();
    hwp5ChartPoint.reset();
    hwp5ChartCategory.reset();
    chartLineAreaGrouping.reset();
    chartBarGrouping.reset();
    chartBarDirection.reset();
    chartKind3D.reset();
    hwp5DrawingDeletion.reset();
    hwp5EquationDeletion.reset();
    hwp5PictureDeletion.reset();
    drawingDeletion.reset();
    equationDeletion.reset();
    pictureDeletion.reset();
    chartKind.reset();
    chartRightAxisBounds.reset();
    chartXYPoint.reset();
    chartCategoryStructure.reset();
    chartSeriesStructure.reset();
    chartSeriesRename.reset();
    chartTitleEdit.reset();
    createdCellInsets.reset();
    pageRestarts.reset();
    hwp5EquationScripts.reset();
    hwp5PreviewDirty = false;
    hwpxRichTypingOwners = null;
    displayResources.reset();
    masterPages.reset();
    try {
      try {
        strictLayout.reset();
        retireReadonlyTextReader();
      } finally {
        editor?.close();
      }
    } finally {
      if (protectionRemoved) bytes?.fill(0);
      module = bytes = preview = editor = format = undefined;
      savedTextReader = undefined;
      displayedContent = lastReplied = null;
      lastHistoryRevision = undefined;
      historyPoisoned =
        historyEnabled =
        hwp5DisplaySaveAvailable =
        hwpxChartOlePolicy =
        protectionRemoved =
        hwpxCreatedTablesPending =
          false;
      hwp5StyleOpenError = documentWindow = null;
    }
  }
  return {
    // Kept out of the legacy wire; the core adapter attaches this as meta.
    outcome(reply) {
      return { ...outcomes.get(reply) };
    },
    /** The content that the last one follows from, and how. Null when it was read as a whole. */
    contentPatch(reply) {
      return lastReplied?.response === reply ? lastReplied.followed : null;
    },
    /** Hands back the copy of the content of the last reply; what stays the same is taken from it. */
    keepContent(reply, content) {
      if (lastReplied && lastReplied.response === reply && lastReplied.revision !== undefined)
        displayedContent = { ...lastReplied, response: null, content };
    },
    request(input, admission, ownerWindowProjection = false) {
      if (admission !== undefined && typeof admission !== 'function')
        return Promise.reject(Error('InvalidRuntimeAdmission'));
      const requestTicket = ++requestSequence;
      const reusableLoad = loadProjection;
      loadProjection = null; // Also invalidate on rejected/malformed/error requests.
      if (terminal) return Promise.reject(new Error('RuntimeDisposed'));
      let message;
      try {
        message = copyRuntimeMessage(input);
      } catch (error) {
        displayResources.invalidate();
        return Promise.reject(error);
      }
      const secret = message.password;
      const task = tail.then(async () => {
        if (terminal) throw new Error('RuntimeDisposed');
        if (message.kind === 'load') {
          if (loaded && !allowReload) throw new Error('RuntimeDocumentAlreadyLoaded');
          hwp5PreviewDirty = false;
          loaded = true;
          richTypingScope = requestTicket;
          hwpxRichTypingOwners = null;
          lastHistoryRevision = undefined;
        }
        admission?.();
        return execute(message, requestTicket, reusableLoad, ownerWindowProjection);
      });
      const settled = task.finally(() => {
        if (ArrayBuffer.isView(secret))
          new Uint8Array(secret.buffer, secret.byteOffset, secret.byteLength).fill(0);
        else if (secret instanceof ArrayBuffer) new Uint8Array(secret).fill(0);
        delete message.password;
      });
      tail = settled.then(
        () => undefined,
        () => undefined,
      );
      return settled;
    },
    dispose() {
      if (!disposal) {
        terminal = true;
        requestSequence++;
        loadProjection = null;
        disposal = tail.then(clear);
      }
      return disposal;
    },
  };
}
