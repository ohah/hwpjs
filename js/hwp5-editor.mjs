import { decodeObjectDetails } from './object-details.mjs';
import {
  createHwp5DrawingOutlineColorApi,
  createHwp5DrawingOutlineWidthApi,
  createHwp5DrawingOutlineStyleApi,
  createHwp5DrawingFillColorApi,
} from './hwpx-drawing-outline-color.mjs';
import {
  createHwp5TableCaptionSideApi,
  createHwp5TableCaptionLateralApi,
} from './hwpx-table-caption-side.mjs';
import { createHwp5TextboxInnerInsetsApi } from './hwpx-textbox-inner-insets.mjs';
import { readPageBorder } from './page-border.mjs';
import {
  hwp5SectionProperties,
  readDocumentInfo,
  readReferenceSources,
} from './document-properties.mjs';
import { createHwp5EquationColorApi } from './hwp5-equation-color.mjs';
import { createHwp5EquationDeletionApi } from './hwpx-equation-deletion.mjs';
import { createHwp5DrawingDeletionApi } from './hwpx-drawing-deletion.mjs';
import { createHwp5PictureDeletionApi } from './hwpx-picture-deletion.mjs';
import { createHwp5ChartPointStructureApi } from './hwp5-chart-point-structure.mjs';
import { createHwp5ChartCategoryStructureApi } from './hwp5-chart-category-structure.mjs';
import { createCreatedTableDefaultInsetsApi } from './created-table-default-insets.mjs';
import { createOriginalTableDefaultInsetsApi } from './original-table-default-insets.mjs';
import { createHwp5ChartSeriesStructureApi } from './hwp5-chart-series-structure.mjs';
import {
  createChartObjectDeleteApi,
  createHwp5TableDeleteApi,
  createGeneratedTableDeleteApi,
} from './chart-object-delete.mjs';
import { createHwp5TextboxBodyFlowApi } from './hwp5-textbox-body-flow.mjs';
import { createPictureCropEditApi } from './picture-crop-edit.mjs';
import {
  createHwp5EquationScriptEditApi,
  clearHwp5EquationScriptCaptures,
} from './hwp5-equation-script-edit.mjs';
import { createPageRestartApi } from './page-restart-api.mjs';
import { createPictureAnchoredResizeApi } from './picture-anchored-resize-api.mjs';
import { createOriginalCellVerticalAlignmentBatchApi } from './original-cell-vertical-alignment-batch.mjs';
import { createOriginalCellInsetsApi } from './original-cell-insets.mjs';
import { createOriginalCellVerticalAlignmentApi } from './original-cell-vertical-alignment.mjs';
import { createHwp5VerticalMarginsApi } from './hwp5-vertical-outer-margins.mjs';
import { createHwp5OuterMarginsApi } from './hwp5-object-outer-margins.mjs';
import { createCreatedCellPropertiesApi } from './created-cell-properties-api.mjs';
import { registerStrictLayoutTransport } from './hwp5-strict-layout-transport.mjs';
import { createBrowserStrictLayoutSaver } from './hwp5-browser-strict-layout.mjs';
import { createHwp5ChartLiteralEditApi } from './hwp5-chart-literal-edit.mjs';
import { createHwp5ChartDisplayApi } from './hwp5-chart-display-api.mjs';
import { createHwp5EquationApi } from './hwp5-equation-sources.mjs';
import { createEquationEngine } from './equation-engine.mjs';
import { createObjectGeometryApi } from './object-geometry-api.mjs';
import { createPageSettingsEditApi } from './page-settings-edit.mjs';
import { createHwp5SourceTableCellSplitApi } from './hwp5-source-table-cell-split.mjs';
import { decodeHwp5NamedFields } from './hwp5-named-fields.mjs';
import { decodeBookmarks } from './bookmarks.mjs';
import { encodeCellDiagonals } from './cell-diagonal-command.mjs';
import { encodeCellBorderPatches } from './cell-border-patch-command.mjs';
import { validateCellStyles } from './cell-style-command.mjs';
import { validateCellFills, encodeCellFills } from './cell-fill-command.mjs';
import { createSourceTableGridApi } from './source-table-grid.mjs';
import { checkedBulletDefinitionEdit } from './paragraph-bullet-definition-write.mjs';
import { decodeHwp5ParagraphBorders } from './paragraph-border-sources.mjs';
import { decodeParagraphBulletDefinitions } from './paragraph-bullet-definitions.mjs';
import { createAtomicFormattingApi } from './atomic-formatting-api.mjs';
import { createIndependentTextApi } from './independent-text-api.mjs';
import { validateAbi } from './abi.mjs';
import { encodeCellSizes } from './cell-size-batch.mjs';
import { encodeCellBorders } from './cell-border-batch.mjs';
import { validateCellAppearance } from './cell-appearance-command.mjs';
import { validateCellBackground } from './cell-background-command.mjs';
import { validateCellBorder, cellBorderStyleCode } from './cell-border-command.mjs';
import { decodeCharacterFontMetrics } from './character-font-metrics.mjs';
import { decodeCharacterEffects } from './character-effects.mjs';
import { characterEffectArgs, characterEffectMode } from './character-effect-args.mjs';
import { hwp5CharacterOutlineArg } from './character-outline-args.mjs';
import { decodeCharacterOutlines } from './character-outlines.mjs';
import { decodeCharacterShadows } from './character-shadows.mjs';
import { decodeHwp5StructuralAnchors } from './hwp5-structural-anchors.mjs';
import { decodeHwp5PageAreaSources } from './hwp5-page-area-sources.mjs';
import { decodeCharacterEmphasisMarks } from './character-emphasis-marks.mjs';
import { decodeHwp5MasterPages } from './hwp5-master-pages.mjs';
import { readHwp5MasterPages } from './master-page-edit.mjs';
import { decodeHwp5MasterPageSources } from './hwp5-master-page-sources.mjs';
import { decodeHwp5DocumentProperties } from './hwp5-document-properties.mjs';
import { decodeHwp5AutomaticNumberSources } from './hwp5-automatic-number-sources.mjs';
import { decodeHwp5PageControlSources } from './hwp5-page-control-sources.mjs';
import { decodeCharacterCompositions } from './character-composition-wire.mjs';
import { decodeRubySources } from './hwp5-ruby-sources.mjs';
import { decodeHwp5NoteSources } from './hwp5-note-sources.mjs';
import { decodeHwp5FormSources, decodeHwp5FormAnchors } from './hwp5-form-sources.mjs';
import { decodeHwp5FormProperties } from './hwp5-form-properties.mjs';
import { decodeHwp5NoteShapeSources } from './hwp5-note-shape-sources.mjs';
import { decodeHwp5CaptionSources } from './hwp5-caption-sources.mjs';
import { decodeHwp5DrawingSources } from './hwp5-drawing-sources.mjs';
import { decodeHwp5DrawingObjectExtras } from './hwp5-drawing-object-extras.mjs';
import { decodeHwp5DrawingComponentSources } from './hwp5-drawing-component-sources.mjs';
import { decodeHwp5DrawingAnchors } from './hwp5-drawing-anchors.mjs';
import { decodeHwp5DrawingListPrintSources } from './hwp5-drawing-list-print-sources.mjs';
import { decodeHwp5DrawingListSources } from './hwp5-drawing-list-sources.mjs';
import { decodeHwp5DrawingMatrixSources } from './hwp5-drawing-matrix-sources.mjs';
import { decodeHwp5DrawingLocalTransforms } from './hwp5-drawing-local-transforms.mjs';
import { decodeHwp5DrawingRectangleCorners } from './hwp5-drawing-rectangle-corners.mjs';
import { createDocumentTextApi } from './document-text-api.mjs';
import {
  decodeHwp5DrawingPolygonPoints,
  polygonLayoutArg,
} from './hwp5-drawing-polygon-points.mjs';
import { decodeHwp5DrawingCurvePoints, curveLayoutArg } from './hwp5-drawing-curve-points.mjs';
import { decodeHwp5DrawingEllipsePoints } from './hwp5-drawing-ellipse-points.mjs';
import {
  decodeHwp5ConnectorPaths,
  decodeHwp5DrawingLineEndpoints,
} from './hwp5-drawing-line-endpoints.mjs';
import {
  decodeHwp5DrawingStyleSources,
  drawingStyleLayoutArgs,
} from './hwp5-drawing-style-sources.mjs';
import { decodeHwp5PictureSources, picturePrefixArg } from './hwp5-picture-sources.mjs';
import {
  decodeHwp5PictureTailSources,
  pictureTailLayoutArg,
} from './hwp5-picture-tail-sources.mjs';
import { paragraphMarginArgs } from './paragraph-margin-args.mjs';
import { paragraphSpacingArgs } from './paragraph-spacing-args.mjs';
import { characterPropertyArgs } from './character-property-args.mjs';
import { encodeCharacterRanges } from './character-range-batch.mjs';
import { encodeParagraphReplacement } from './paragraph-replacement.mjs';
import { characterUnderlineArg } from './character-underline-args.mjs';
import { characterColorArg } from './character-color-args.mjs';
import { characterShadeArgs } from './character-shade-args.mjs';
import { decodeCharacterShades } from './character-shades.mjs';
import { characterFontArgs } from './character-font-args.mjs';
import { characterFontNameArgs } from './character-font-name-args.mjs';
import { namedFontTextArgs } from './named-font-text-args.mjs';
import { textTransactionArgs } from './text-transaction-args.mjs';
import { decodeCharacterUnderlines } from './character-underlines.mjs';
import { decodeCharacterStrikes } from './character-strikes.mjs';
import { decodeCharacterStrikeStyles } from './character-strike-styles.mjs';
import { decodeCharacterTextColors } from './character-text-colors.mjs';
import { decodeCharacterFontReferences } from './character-font-references.mjs';
import { decodeFontFaces } from './font-faces.mjs';
import { decodeFontFaceMetadata } from './font-face-metadata.mjs';
import { decodeCharacterUnderlineStyles } from './character-underline-styles.mjs';
import { createMemory } from './wasm-memory.mjs';
import { inputBytes } from './input.mjs';
import { EXPERIMENTAL_EDITOR_FUNCTIONS } from './abi-schema.mjs';
import { createHistoryApi } from './editor-history.mjs';
import { createParagraphBreakApi } from './paragraph-break-api.mjs';
import { decodeCharacterShapes, decodeCharacterRanges } from './character-shapes-wire.mjs';
import { decodeTableBindings } from './table-bindings-wire.mjs';
import { decodeTablePlacements } from './table-placements-wire.mjs';
import { decodeParagraphShapes } from './paragraph-shapes-wire.mjs';
import { decodeHwp5PageSettings } from './hwp5-page-settings.mjs';
import { decodeHwp5SectionSettings } from './hwp5-section-settings.mjs';
import { decodeHwp5TableLayoutSources } from './hwp5-table-layout-sources.mjs';
import { decodeHwp5CellLayoutSources } from './hwp5-cell-layout-sources.mjs';
import { decodeHwp5BorderFillSources } from './hwp5-border-fill-sources.mjs';
import { decodeHwp5TableAnchors } from './hwp5-table-anchors.mjs';
import { decodeHwp5ParagraphFlow, decodeHwp5ColumnSources } from './hwp5-flow-sources.mjs';
import { decodeHwp5FormulaSources } from './hwp5-formula-sources.mjs';
import { decodeHwp5FieldSpans } from './hwp5-field-spans.mjs';
import { decodeHwp5FieldTopology } from './hwp5-field-topology.mjs';
import { decodeHwp5TextSourceProtection } from './hwp5-text-source-protection.mjs';
import { decodeHwp5NormalizationInfo } from './hwp5-normalization-info.mjs';
import {
  validateObservedDocInfoOption,
  decodeObservedDocInfoDiagnostics,
} from './hwp5-observed-docinfo.mjs';
import {
  validateAvailableSectionCopyOption,
  decodeAvailableSectionCopyInfo,
} from './hwp5-available-section-copy.mjs';
import { createHwp5CurrentReferenceApi } from './hwp5-current-references.mjs';
import { createCreatedCellInsetsApi } from './created-cell-insets-api.mjs';
import { createHwp5TableCreationApi } from './hwp5-table-creation.mjs';
import { decodeHwp5Text } from './hwp5-text-wire.mjs';

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-16le', { fatal: true, ignoreBOM: true });
const u32 = (value, name) => {
  if (!Number.isInteger(value) || value < 0 || value > 0xffffffff)
    throw new RangeError(`Invalid ${name}`);
  return value;
};

/** Experimental HWP5 editing; no page layout engine. */
export async function createExperimentalHwp5Editor(
  source,
  input,
  {
    distribution = false,
    normalizeObservedCfb = false,
    availableSectionCopy = false,
    retainObservedDocInfo = false,
    referenceScope,
    chartLiteralCanvasProvider = /** @type {{createCanvas(width: number, height: number): unknown} | undefined} */ (
      undefined
    ),
  } = {},
) {
  validateObservedDocInfoOption(retainObservedDocInfo, distribution, availableSectionCopy);
  if (typeof distribution !== 'boolean') throw new TypeError('Invalid distribution option');
  if (
    referenceScope !== undefined &&
    (typeof referenceScope !== 'string' || !referenceScope.length)
  )
    throw new TypeError('InvalidCurrentReferenceScope');
  if (typeof normalizeObservedCfb !== 'boolean')
    throw new TypeError('Invalid normalization option');
  validateAvailableSectionCopyOption(availableSectionCopy, distribution, normalizeObservedCfb);
  const module = source instanceof WebAssembly.Module ? source : await WebAssembly.compile(source);
  const { exports: wasm } = await WebAssembly.instantiate(module, {});
  validateAbi(wasm);
  for (const name of EXPERIMENTAL_EDITOR_FUNCTIONS)
    if (typeof wasm[name] !== 'function')
      throw new Error(`Missing experimental editor export: ${name}`);
  const memory = createMemory(wasm);
  let closed = false;
  const check = () => {
    if (closed) throw new Error('EditorClosed');
  };
  const success = (value) => {
    if (!value) throw memory.error();
  };
  const count = (value) => {
    if (value >>> 0 === 0xffffffff) throw memory.error();
    return value >>> 0;
  };
  const output = (action) => {
    try {
      success(action());
      return {
        bytes: memory.copy(wasm.hwp5_edit_output_ptr(), wasm.hwp5_edit_output_len()),
        layoutRequiresReflow: Boolean(wasm.hwp5_edit_reflow()),
      };
    } finally {
      wasm.hwp5_edit_output_free();
    }
  };
  const bytes = inputBytes(input);
  if (bytes.length > 64 * 1024 * 1024) throw new RangeError('LimitExceeded');
  const open = retainObservedDocInfo
    ? wasm.hwp5_edit_open_observed_docinfo
    : availableSectionCopy
      ? wasm.hwp5_edit_open_available_section_copy
      : normalizeObservedCfb
        ? distribution
          ? wasm.hwp5_edit_open_normalized_distribution
          : wasm.hwp5_edit_open_normalized
        : distribution
          ? wasm.hwp5_edit_open_distribution
          : wasm.hwp5_edit_open;
  if (normalizeObservedCfb && distribution && typeof open !== 'function')
    throw new Error('Hwp5NormalizedDistributionAbiUnavailable');
  if (
    retainObservedDocInfo &&
    (typeof open !== 'function' ||
      typeof wasm.hwp5_edit_observed_docinfo_diagnostics !== 'function')
  )
    throw new Error('Hwp5ObservedDocInfoAbiUnavailable');
  if (normalizeObservedCfb && typeof open !== 'function')
    throw new Error('Hwp5NormalizationAbiUnavailable');
  if (
    availableSectionCopy &&
    (typeof open !== 'function' || typeof wasm.hwp5_edit_available_section_copy_info !== 'function')
  )
    throw new Error('Hwp5AvailableSectionCopyAbiUnavailable');
  if (typeof open !== 'function') throw new Error('Hwp5DistributionEditorAbiUnavailable');
  memory.withBytes(bytes, (ptr, size) =>
    success(
      retainObservedDocInfo ? open(ptr, size, normalizeObservedCfb ? 1 : 0) : open(ptr, size),
    ),
  );
  const copyText = (section, paragraph) => {
    check();
    return output(() =>
      wasm.hwp5_edit_copy_text(u32(section, 'section'), u32(paragraph, 'paragraph')),
    ).bytes;
  };
  const strictTransport = {
    check,
    supported() {
      return (
        !closed &&
        [
          'hwp5_edit_strict_layout_prepare',
          'hwp5_edit_strict_layout_save',
          'hwp5_edit_strict_layout_cancel',
        ].every((name) => typeof wasm[name] === 'function')
      );
    },
    prepare() {
      check();
      if (
        typeof wasm.hwp5_edit_strict_layout_prepare !== 'function' ||
        typeof wasm.hwp5_edit_strict_layout_save !== 'function' ||
        typeof wasm.hwp5_edit_strict_layout_cancel !== 'function'
      )
        throw Error('Hwp5StrictLayoutAbiUnavailable');
      return JSON.parse(
        new TextDecoder().decode(output(() => wasm.hwp5_edit_strict_layout_prepare()).bytes),
      );
    },
    commit(lines) {
      check();
      const bytes = new TextEncoder().encode(JSON.stringify(lines));
      return memory.withBytes(bytes, (ptr, size) =>
        output(() => wasm.hwp5_edit_strict_layout_save(ptr, size)),
      );
    },
    cancel() {
      if (!closed) wasm.hwp5_edit_strict_layout_cancel?.();
    },
  };
  const currentReferences = createHwp5CurrentReferenceApi({
    wasm,
    memory,
    check,
    output,
    success,
    u32,
    referenceScope,
  });
  // Undo can restore a history revision while invalidating every Native chart lease.
  const sourceEpoch = currentReferences.supportsCurrentReferences()
    ? (section) => {
        const [reference] = currentReferences.currentReferences(section, { count: 1 }).references;
        if (!reference) throw Error('InvalidHwp5CurrentReference');
        return reference.epoch;
      }
    : undefined;
  const api = {
    ...createOriginalCellInsetsApi({ wasm, memory, check: check, prefix: 'hwp5_edit' }),
    ...createOriginalTableDefaultInsetsApi({ wasm, memory, check: check, prefix: 'hwp5_edit' }),
    ...createCreatedTableDefaultInsetsApi({ wasm, memory, check: check, prefix: 'hwp5_edit' }),
    ...createOriginalCellVerticalAlignmentApi({ wasm, memory, check: check, prefix: 'hwp5_edit' }),
    ...createPictureCropEditApi({ wasm, memory, check: check, prefix: 'hwp5_edit' }),
    ...createPictureAnchoredResizeApi({ wasm, memory, check, prefix: 'hwp5_edit' }),
    ...createPageRestartApi({ wasm, memory, check, prefix: 'hwp5_edit' }),
    ...createOriginalCellVerticalAlignmentBatchApi({
      wasm,
      memory,
      check: check,
      prefix: 'hwp5_edit',
    }),
    ...createCreatedCellPropertiesApi({ wasm, memory, check: check, prefix: 'hwp5_edit' }),
    ...createHwp5EquationApi({ wasm, check, output, u32 }),
    ...createHwp5EquationScriptEditApi({ wasm, memory, check, output }),
    measureEquation(source, settings) {
      check();
      return createEquationEngine(wasm).measure(source, settings);
    },
    layoutEquation(source, settings, measurements, options) {
      check();
      return createEquationEngine(wasm).layout(source, settings, measurements, options);
    },
    ...createSourceTableGridApi({
      wasm,
      memory,
      check: check,
      prefix: 'hwp5_edit',
      unavailable: 'Hwp5SourceTableGridAbiUnavailable',
    }),
    ...createObjectGeometryApi({ wasm, memory, check: check, format: 'hwp5' }),
    ...createHwp5OuterMarginsApi({ wasm, memory, check }),
    ...createHwp5VerticalMarginsApi({ wasm, memory, check }),
    ...createHwp5TextboxBodyFlowApi({ wasm, memory, check }),
    ...createPageSettingsEditApi({ wasm, memory, check, format: 'hwp5' }),
    ...createHwp5SourceTableCellSplitApi({ wasm, memory, check }),
    ...createAtomicFormattingApi({ wasm, memory, check: check, prefix: 'hwp5_edit' }),
    ...createIndependentTextApi({ wasm, memory, check: check, prefix: 'hwp5_edit' }),
    ...createDocumentTextApi({ wasm, memory, check, prefix: 'hwp5_edit' }),
    observedDocInfoDiagnostics() {
      check();
      if (typeof wasm.hwp5_edit_observed_docinfo_diagnostics !== 'function')
        throw new Error('Hwp5ObservedDocInfoAbiUnavailable');
      return decodeObservedDocInfoDiagnostics(
        output(() => wasm.hwp5_edit_observed_docinfo_diagnostics()).bytes,
      );
    },
    ...createParagraphBreakApi({
      wasm,
      memory,
      check,
      uint: u32,
      prefix: 'hwp5_edit',
      endAsCount: false,
      unavailable: 'Hwp5ParagraphBreakAbiUnavailable',
    }),
    supportsNormalizationInfo() {
      check();
      return (
        typeof wasm[
          availableSectionCopy
            ? 'hwp5_edit_available_section_copy_info'
            : 'hwp5_edit_normalization_info'
        ] === 'function'
      );
    },
    normalizationInfo() {
      check();
      if (availableSectionCopy) {
        const info = decodeAvailableSectionCopyInfo(
          output(() => wasm.hwp5_edit_available_section_copy_info()).bytes,
        );
        if (!info) throw new Error('InvalidAvailableSectionCopyInfo');
        return info;
      }
      if (typeof wasm.hwp5_edit_normalization_info !== 'function')
        throw new Error('Hwp5NormalizationAbiUnavailable');
      return decodeHwp5NormalizationInfo(output(() => wasm.hwp5_edit_normalization_info()).bytes);
    },
    supportsTextSourcePolicy() {
      check();
      return typeof wasm.hwp5_edit_validate_text_source_policy === 'function';
    },
    supportsTextSourceProtection() {
      check();
      return typeof wasm.hwp5_edit_text_source_protection === 'function';
    },
    textSourceProtection(section) {
      check();
      const index = u32(section, 'section');
      if (typeof wasm.hwp5_edit_text_source_protection !== 'function')
        throw new Error('Hwp5TextSourceProtectionAbiUnavailable');
      const bytes = output(() => wasm.hwp5_edit_text_source_protection(index)).bytes;
      return decodeHwp5TextSourceProtection(bytes, wasm.hwp5_edit_paragraph_count(index));
    },
    validateTextSourcePolicy(section) {
      check();
      u32(section, 'section');
      if (typeof wasm.hwp5_edit_validate_text_source_policy !== 'function')
        throw new Error('Hwp5TextSourcePolicyAbiUnavailable');
      success(wasm.hwp5_edit_validate_text_source_policy(section));
    },
    ...createHistoryApi({
      wasm,
      memory,
      check,
      uint: u32,
      prefix: 'hwp5_edit',
      unavailable: 'Hwp5HistoryAbiUnavailable',
    }),
    ...currentReferences,
    ...createHwp5ChartDisplayApi({ wasm, check, output, u32 }),
    ...createChartObjectDeleteApi({ format: 'hwp5', wasm, memory, check }),
    ...createHwp5TableDeleteApi({ wasm, memory, check }),
    ...createGeneratedTableDeleteApi({ format: 'hwp5', wasm, memory, check }),
    ...createHwp5ChartLiteralEditApi({
      wasm,
      memory,
      check,
      output,
      u32,
      canvasProvider: chartLiteralCanvasProvider,
    }),
    ...createHwp5ChartSeriesStructureApi({
      sourceEpoch,
      wasm,
      memory,
      check,
      output,
      u32,
      canvasProvider: chartLiteralCanvasProvider,
    }),
    ...createHwp5ChartCategoryStructureApi({
      sourceEpoch,
      wasm,
      memory,
      check,
      output,
      u32,
      canvasProvider: chartLiteralCanvasProvider,
    }),
    ...createHwp5ChartPointStructureApi({
      sourceEpoch,
      wasm,
      memory,
      check,
      output,
      u32,
      canvasProvider: chartLiteralCanvasProvider,
    }),
    ...createHwp5EquationDeletionApi({ wasm, memory, check }),
    ...createHwp5EquationColorApi({ wasm, memory, check }),
    ...createHwp5TextboxInnerInsetsApi({ wasm, memory, check }),
    ...createHwp5TableCaptionLateralApi({ wasm, memory, check: check }),
    ...createHwp5TableCaptionSideApi({ wasm, memory, check }),
    ...createHwp5DrawingFillColorApi({ wasm, memory, check }),
    ...createHwp5DrawingOutlineColorApi({ wasm, memory, check }),
    ...createHwp5DrawingOutlineWidthApi({ wasm, memory, check }),
    ...createHwp5DrawingOutlineStyleApi({ wasm, memory, check }),
    ...createHwp5DrawingDeletionApi({ wasm, memory, check }),
    ...createHwp5PictureDeletionApi({ wasm, memory, check }),
    ...createHwp5TableCreationApi({ wasm, memory, check, output, u32 }),
    ...createCreatedCellInsetsApi({ wasm, memory, ready: check, prefix: 'hwp5_edit' }),
    supportsCurrentTextPreview() {
      check();
      return typeof wasm.hwp5_edit_current_text_preview === 'function';
    },
    currentTextPreview() {
      check();
      if (typeof wasm.hwp5_edit_current_text_preview !== 'function')
        throw new Error('Hwp5CurrentTextPreviewAbiUnavailable');
      return decodeHwp5Text(output(() => wasm.hwp5_edit_current_text_preview()).bytes, {
        allowGenerated: true,
      });
    },
    sectionCount() {
      check();
      return count(wasm.hwp5_edit_section_count());
    },
    paragraphCount(section) {
      check();
      return count(wasm.hwp5_edit_paragraph_count(u32(section, 'section')));
    },
    characterShapeCount() {
      check();
      return count(wasm.hwp5_edit_char_shape_count());
    },
    paragraphShapeCount() {
      check();
      if (typeof wasm.hwp5_edit_para_shape_count !== 'function')
        throw new Error('Hwp5ParagraphFormatAbiUnavailable');
      return count(wasm.hwp5_edit_para_shape_count());
    },
    paragraphShapeId(section, paragraph) {
      check();
      if (typeof wasm.hwp5_edit_para_shape_id !== 'function')
        throw new Error('Hwp5ParagraphFormatAbiUnavailable');
      return count(
        wasm.hwp5_edit_para_shape_id(u32(section, 'section'), u32(paragraph, 'paragraph')),
      );
    },
    setParagraphFormat({ section, paragraph, paraShapeId }) {
      check();
      const values = [
        u32(section, 'section'),
        u32(paragraph, 'paragraph'),
        u32(paraShapeId, 'paraShapeId'),
      ];
      if (typeof wasm.hwp5_edit_set_paragraph_format !== 'function')
        throw new Error('Hwp5ParagraphFormatAbiUnavailable');
      success(wasm.hwp5_edit_set_paragraph_format(...values));
    },
    setParagraphAlignment({ section, paragraph, alignment }) {
      check();
      const value = [
        'JUSTIFY',
        'LEFT',
        'RIGHT',
        'CENTER',
        'DISTRIBUTE',
        'DISTRIBUTE_SPACE',
      ].indexOf(alignment);
      if (value < 0) throw new RangeError('InvalidParagraphAlignment');
      const values = [u32(section, 'section'), u32(paragraph, 'paragraph'), value];
      if (typeof wasm.hwp5_edit_set_paragraph_alignment !== 'function')
        throw new Error('Hwp5ParagraphAlignmentAbiUnavailable');
      success(wasm.hwp5_edit_set_paragraph_alignment(...values));
    },
    setParagraphMargins({ section, paragraph, margins }) {
      check();
      const args = [u32(section, 'section'), u32(paragraph, 'paragraph')];
      const [mask, ...values] = paragraphMarginArgs(margins);
      if (typeof wasm.hwp5_edit_set_paragraph_margins !== 'function')
        throw new Error('Hwp5ParagraphMarginsAbiUnavailable');
      success(wasm.hwp5_edit_set_paragraph_margins(...args, mask, ...values));
    },
    setParagraphSpacing({ section, paragraph, type, value }) {
      check();
      const args = [
        u32(section, 'section'),
        u32(paragraph, 'paragraph'),
        ...paragraphSpacingArgs(type, value),
      ];
      if (typeof wasm.hwp5_edit_set_paragraph_spacing !== 'function')
        throw new Error('Hwp5ParagraphSpacingAbiUnavailable');
      success(wasm.hwp5_edit_set_paragraph_spacing(...args));
    },
    paragraphBulletDefinitions() {
      check();
      if (typeof wasm.hwp5_edit_bullet_definitions !== 'function')
        return { state: 'unavailable', reason: 'ParagraphBulletDefinitionsAbiUnavailable' };
      return decodeParagraphBulletDefinitions(
        output(() => wasm.hwp5_edit_bullet_definitions()).bytes,
      );
    },
    writeParagraphBulletDefinition(edit, section = 0, paragraph = 0) {
      check();
      checkedBulletDefinitionEdit(edit);
      u32(section, 'section');
      u32(paragraph, 'paragraph');
      if (typeof wasm.hwp5_edit_bullet_definition_write !== 'function')
        throw Error('BulletDefinitionWriteAbiUnavailable');
      const bytes = new TextEncoder().encode(JSON.stringify({ ...edit, section, paragraph }));
      return memory.withBytes(bytes, (ptr, len) => {
        const status = wasm.hwp5_edit_bullet_definition_write(ptr, len);
        if (status === 1) return true;
        if (status === 2) return false;
        throw memory.error();
      });
    },
    paragraphShapes() {
      check();
      if (typeof wasm.hwp5_edit_paragraph_shapes !== 'function')
        throw new Error('Hwp5ParagraphShapesAbiUnavailable');
      const query =
        wasm.hwp5_edit_paragraph_shapes_with_heading_picture ??
        wasm.hwp5_edit_paragraph_shapes_with_second_attributes ??
        wasm.hwp5_edit_paragraph_shapes_with_attributes ??
        wasm.hwp5_edit_paragraph_shapes_with_tabs ??
        wasm.hwp5_edit_paragraph_shapes_with_page_flow ??
        wasm.hwp5_edit_paragraph_shapes_with_marker_placement ??
        wasm.hwp5_edit_paragraph_shapes_with_heading ??
        wasm.hwp5_edit_paragraph_shapes;
      return decodeParagraphShapes(output(query).bytes);
    },
    ...(typeof wasm.hwp5_edit_paragraph_border_sources === 'function' && {
      paragraphBorderSources() {
        check();
        return decodeHwp5ParagraphBorders(
          output(() => wasm.hwp5_edit_paragraph_border_sources()).bytes,
        );
      },
    }),
    ...(typeof wasm.hwp5_edit_character_border_sources === 'function' && {
      characterBorderSources() {
        check();
        return decodeHwp5ParagraphBorders(
          output(() => wasm.hwp5_edit_character_border_sources()).bytes,
        );
      },
    }),
    /** The document's tab definitions, or null from an engine that cannot read them. */
    tabDefinitions() {
      check();
      const query = wasm.hwp5_edit_tab_definitions;
      if (typeof query !== 'function') return null;
      return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(output(query).bytes));
    },
    paragraphNumberingSource() {
      check();
      const query = wasm.hwp5_edit_paragraph_numbering_definitions;
      if (typeof query !== 'function') return null;
      return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(output(query).bytes));
    },
    characterShapes(options) {
      check();
      if (
        options?.includeFontSpace === true &&
        typeof wasm.hwp5_edit_character_shapes_with_font_space === 'function'
      )
        return decodeCharacterShapes(
          output(() => wasm.hwp5_edit_character_shapes_with_font_space()).bytes,
          true,
        );
      if (typeof wasm.hwp5_edit_character_shapes !== 'function')
        throw new Error('Hwp5CharacterShapesAbiUnavailable');
      return decodeCharacterShapes(output(() => wasm.hwp5_edit_character_shapes()).bytes);
    },
    fontFaces() {
      check();
      if (typeof wasm.hwp5_edit_font_faces !== 'function')
        throw new Error('Hwp5FontFacesAbiUnavailable');
      return decodeFontFaces(output(() => wasm.hwp5_edit_font_faces()).bytes);
    },
    fontFaceMetadata() {
      check();
      if (typeof wasm.hwp5_edit_font_face_metadata !== 'function')
        throw new Error('Hwp5FontFaceMetadataAbiUnavailable');
      return decodeFontFaceMetadata(output(() => wasm.hwp5_edit_font_face_metadata()).bytes);
    },
    characterFontReferences() {
      check();
      if (typeof wasm.hwp5_edit_character_font_references !== 'function')
        throw new Error('Hwp5CharacterFontReferencesAbiUnavailable');
      return decodeCharacterFontReferences(
        output(() => wasm.hwp5_edit_character_font_references()).bytes,
      );
    },
    characterFontMetrics() {
      check();
      if (typeof wasm.hwp5_edit_character_font_metrics !== 'function')
        throw new Error('Hwp5CharacterFontMetricsAbiUnavailable');
      return decodeCharacterFontMetrics(
        output(() => wasm.hwp5_edit_character_font_metrics()).bytes,
        'hwp5',
      );
    },
    characterTextColors() {
      check();
      if (typeof wasm.hwp5_edit_character_text_colors !== 'function')
        throw new Error('Hwp5CharacterTextColorsAbiUnavailable');
      return decodeCharacterTextColors(output(() => wasm.hwp5_edit_character_text_colors()).bytes);
    },
    characterShades() {
      check();
      if (typeof wasm.hwp5_edit_character_shades !== 'function')
        throw new Error('Hwp5CharacterShadesAbiUnavailable');
      return decodeCharacterShades(output(() => wasm.hwp5_edit_character_shades()).bytes);
    },
    characterEffects() {
      check();
      if (typeof wasm.hwp5_edit_character_effects !== 'function')
        throw new Error('Hwp5CharacterEffectsAbiUnavailable');
      return decodeCharacterEffects(output(() => wasm.hwp5_edit_character_effects()).bytes);
    },
    /** Null where the engine does not tell them. */
    characterEmphasisMarks() {
      check();
      if (typeof wasm.hwp5_edit_character_emphasis_marks !== 'function') return null;
      return decodeCharacterEmphasisMarks(
        output(() => wasm.hwp5_edit_character_emphasis_marks()).bytes,
      );
    },
    characterOutlines() {
      check();
      if (typeof wasm.hwp5_edit_character_outlines !== 'function')
        throw new Error('Hwp5CharacterOutlinesAbiUnavailable');
      return decodeCharacterOutlines(output(() => wasm.hwp5_edit_character_outlines()).bytes);
    },
    characterShadows() {
      check();
      if (typeof wasm.hwp5_edit_character_shadows !== 'function')
        throw new Error('Hwp5CharacterShadowsAbiUnavailable');
      return decodeCharacterShadows(output(() => wasm.hwp5_edit_character_shadows()).bytes);
    },
    characterStrikeStyles() {
      check();
      if (typeof wasm.hwp5_edit_character_strike_styles !== 'function')
        throw new Error('Hwp5CharacterStrikeStylesAbiUnavailable');
      return decodeCharacterStrikeStyles(
        output(() => wasm.hwp5_edit_character_strike_styles()).bytes,
      );
    },
    characterStrikes() {
      check();
      if (typeof wasm.hwp5_edit_character_strikes !== 'function')
        throw new Error('Hwp5CharacterStrikesAbiUnavailable');
      return decodeCharacterStrikes(output(() => wasm.hwp5_edit_character_strikes()).bytes);
    },
    characterUnderlines() {
      check();
      if (typeof wasm.hwp5_edit_character_underlines !== 'function')
        throw new Error('Hwp5CharacterUnderlinesAbiUnavailable');
      return decodeCharacterUnderlines(output(() => wasm.hwp5_edit_character_underlines()).bytes);
    },
    characterUnderlineStyles() {
      check();
      if (typeof wasm.hwp5_edit_character_underline_styles !== 'function')
        throw new Error('Hwp5CharacterUnderlineStylesAbiUnavailable');
      return decodeCharacterUnderlineStyles(
        output(() => wasm.hwp5_edit_character_underline_styles()).bytes,
      );
    },
    characterRanges(section, paragraph) {
      check();
      if (typeof wasm.hwp5_edit_character_ranges !== 'function')
        throw new Error('Hwp5CharacterRangesAbiUnavailable');
      return decodeCharacterRanges(
        output(() =>
          wasm.hwp5_edit_character_ranges(u32(section, 'section'), u32(paragraph, 'paragraph')),
        ).bytes,
      );
    },
    tableBindings(section) {
      check();
      if (typeof wasm.hwp5_edit_table_bindings !== 'function')
        throw new Error('Hwp5TableBindingsAbiUnavailable');
      return decodeTableBindings(
        output(() => wasm.hwp5_edit_table_bindings(u32(section, 'section'))).bytes,
      );
    },
    setCellStyles(input) {
      check();
      const value = validateCellStyles(input),
        borders = encodeCellBorderPatches(value.borders),
        fills = encodeCellFills(value.fills);
      if (Object.hasOwn(value, 'diagonals')) {
        if (typeof wasm.hwp5_edit_set_cell_styles_v2 !== 'function')
          throw Error('CellDiagonalAbiUnavailable');
        const diagonals = encodeCellDiagonals(value.diagonals);
        memory.withBytes(borders, (borderPtr, borderLength) =>
          memory.withBytes(fills, (fillPtr, fillLength) =>
            memory.withBytes(diagonals, (diagonalPtr, diagonalLength) => {
              success(
                wasm.hwp5_edit_set_cell_styles_v2(
                  borderPtr,
                  borderLength,
                  fillPtr,
                  fillLength,
                  diagonalPtr,
                  diagonalLength,
                ),
              );
            }),
          ),
        );
        return;
      }
      if (typeof wasm.hwp5_edit_set_cell_styles !== 'function')
        throw Error('CellStylesAbiUnavailable');
      memory.withBytes(borders, (borderPtr, borderLength) =>
        memory.withBytes(fills, (fillPtr, fillLength) => {
          success(wasm.hwp5_edit_set_cell_styles(borderPtr, borderLength, fillPtr, fillLength));
        }),
      );
    },
    setCellFills(input) {
      check();
      const values = validateCellFills(input),
        bytes = encodeCellFills(values);
      if (typeof wasm.hwp5_edit_set_cell_fills !== 'function')
        throw Error('CellFillBatchAbiUnavailable');
      memory.withBytes(bytes, (ptr, length) => success(wasm.hwp5_edit_set_cell_fills(ptr, length)));
    },
    setCellAppearance(input) {
      check();
      const value = validateCellAppearance(input),
        bytes = encodeCellBorders(value.cells),
        bg = value.background;
      if (typeof wasm.hwp5_edit_set_cell_appearance !== 'function')
        throw Error('Hwp5CellAppearanceAbiUnavailable');
      memory.withBytes(bytes, (ptr, size) => {
        success(
          wasm.hwp5_edit_set_cell_appearance(
            ptr,
            size,
            bg ? 1 : 0,
            bg?.section ?? 0,
            bg?.tableNode ?? 0,
            bg?.listNode ?? 0,
            bg?.color ?? 0,
          ),
        );
      });
    },
    setCellBorders(cells) {
      check();
      const bytes = encodeCellBorders(cells);
      if (typeof wasm.hwp5_edit_set_cell_borders !== 'function')
        throw Error('Hwp5CellBorderBatchAbiUnavailable');
      memory.withBytes(bytes, (ptr, size) => success(wasm.hwp5_edit_set_cell_borders(ptr, size)));
    },
    setCellBorder(input) {
      check();
      const value = validateCellBorder(input);
      if (typeof wasm.hwp5_edit_set_cell_border !== 'function')
        throw new Error('Hwp5CellBorderAbiUnavailable');
      success(
        wasm.hwp5_edit_set_cell_border(
          value.section,
          value.tableNode,
          value.listNode,
          value.edges,
          cellBorderStyleCode(value.style),
          value.width,
          value.color,
        ),
      );
    },
    setCellBackground(input) {
      check();
      const value = validateCellBackground(input);
      if (typeof wasm.hwp5_edit_set_cell_background !== 'function')
        throw new Error('Hwp5CellBackgroundAbiUnavailable');
      success(
        wasm.hwp5_edit_set_cell_background(
          value.section,
          value.tableNode,
          value.listNode,
          value.color,
        ),
      );
    },
    setCellSize({ section, listNode, width, height }) {
      check();
      const values = [
        u32(section, 'section'),
        u32(listNode, 'listNode'),
        u32(width, 'width'),
        u32(height, 'height'),
      ];
      if (typeof wasm.hwp5_edit_set_cell_size !== 'function')
        throw new Error('Hwp5CellSizeAbiUnavailable');
      success(wasm.hwp5_edit_set_cell_size(...values));
    },
    setCellSizes(cells) {
      check();
      const bytes = encodeCellSizes(cells);
      if (typeof wasm.hwp5_edit_set_cell_sizes !== 'function')
        throw new Error('Hwp5CellSizeBatchAbiUnavailable');
      memory.withBytes(bytes, (ptr, size) => success(wasm.hwp5_edit_set_cell_sizes(ptr, size)));
    },
    setPictureCurrentSize({ section, pictureNode, width, height }) {
      check();
      const values = [
        u32(section, 'section'),
        u32(pictureNode, 'pictureNode'),
        u32(width, 'width'),
        u32(height, 'height'),
      ];
      if (typeof wasm.hwp5_edit_set_picture_current_size !== 'function')
        throw new Error('Hwp5PictureCurrentSizeAbiUnavailable');
      success(wasm.hwp5_edit_set_picture_current_size(...values));
    },
    resizePicture({ section, pictureNode, width, height }) {
      check();
      const values = [
        u32(section, 'section'),
        u32(pictureNode, 'pictureNode'),
        u32(width, 'width'),
        u32(height, 'height'),
      ];
      if (typeof wasm.hwp5_edit_resize_picture !== 'function')
        throw new Error('Hwp5PictureResizeAbiUnavailable');
      success(wasm.hwp5_edit_resize_picture(...values));
    },
    tablePlacements(section) {
      check();
      if (typeof wasm.hwp5_edit_table_placements !== 'function')
        throw new Error('Hwp5TablePlacementsAbiUnavailable');
      return decodeTablePlacements(
        output(() => wasm.hwp5_edit_table_placements(u32(section, 'section'))).bytes,
        'hwp5',
      );
    },
    tableLayoutSources(section) {
      check();
      const index = u32(section, 'section');
      if (typeof wasm.hwp5_edit_table_layout_sources !== 'function')
        throw new Error('Hwp5TableLayoutSourcesAbiUnavailable');
      return decodeHwp5TableLayoutSources(
        output(() => wasm.hwp5_edit_table_layout_sources(index)).bytes,
      );
    },
    cellLayoutSources(section) {
      check();
      const index = u32(section, 'section');
      if (typeof wasm.hwp5_edit_cell_layout_sources !== 'function')
        throw new Error('Hwp5CellLayoutSourcesAbiUnavailable');
      return decodeHwp5CellLayoutSources(
        output(() => wasm.hwp5_edit_cell_layout_sources(index)).bytes,
      );
    },
    borderFillSources() {
      check();
      if (typeof wasm.hwp5_edit_border_fill_sources !== 'function')
        throw new Error('Hwp5BorderFillSourcesAbiUnavailable');
      return decodeHwp5BorderFillSources(output(() => wasm.hwp5_edit_border_fill_sources()).bytes);
    },
    tableAnchors(section) {
      check();
      const index = u32(section, 'section');
      if (typeof wasm.hwp5_edit_table_anchors !== 'function')
        throw new Error('Hwp5TableAnchorsAbiUnavailable');
      return decodeHwp5TableAnchors(output(() => wasm.hwp5_edit_table_anchors(index)).bytes);
    },
    structuralAnchors(section) {
      check();
      const index = u32(section, 'section');
      if (typeof wasm.hwp5_edit_structural_anchors !== 'function')
        throw new Error('Hwp5StructuralAnchorsAbiUnavailable');
      return decodeHwp5StructuralAnchors(
        output(() => wasm.hwp5_edit_structural_anchors(index)).bytes,
      );
    },
    noteShapeSources(section) {
      check();
      const index = u32(section, 'section');
      if (typeof wasm.hwp5_edit_note_shape_sources !== 'function')
        throw new Error('Hwp5NoteShapeSourcesAbiUnavailable');
      return decodeHwp5NoteShapeSources(
        output(() => wasm.hwp5_edit_note_shape_sources(index)).bytes,
      );
    },
    captionSources(section) {
      check();
      const index = u32(section, 'section');
      if (typeof wasm.hwp5_edit_caption_sources !== 'function')
        throw new Error('Hwp5CaptionSourcesAbiUnavailable');
      return decodeHwp5CaptionSources(output(() => wasm.hwp5_edit_caption_sources(index)).bytes);
    },
    supportsFormSources() {
      check();
      return ['hwp5_edit_form_sources', 'hwp5_edit_form_anchors'].every(
        (name) => typeof wasm[name] === 'function',
      );
    },
    supportsFormProperties() {
      check();
      return typeof wasm.hwp5_edit_form_properties === 'function';
    },
    supportsFormTextEdit() {
      check();
      return typeof wasm.hwp5_edit_set_form_text === 'function';
    },
    supportsFormTextLayoutRetention() {
      check();
      return (
        typeof wasm.hwp5_edit_set_form_text === 'function' &&
        typeof wasm.hwp5_edit_form_text_retains_layout_flags === 'function' &&
        wasm.hwp5_edit_form_text_retains_layout_flags() === 1
      );
    },
    supportsRadioButtonSelect() {
      check();
      return typeof wasm.hwp5_edit_select_form_radio === 'function';
    },
    supportsUnnamedRadioSelect() {
      check();
      return (
        typeof wasm.hwp5_edit_select_form_radio === 'function' &&
        typeof wasm.hwp5_edit_radio_unnamed_singleton === 'function' &&
        wasm.hwp5_edit_radio_unnamed_singleton() === 1
      );
    },
    selectRadioButton(section, formNode) {
      check();
      const positions = [u32(section, 'section'), u32(formNode, 'formNode')];
      if (typeof wasm.hwp5_edit_select_form_radio !== 'function')
        throw new Error('Hwp5RadioSelectAbiUnavailable');
      success(wasm.hwp5_edit_select_form_radio(...positions));
    },
    supportsCheckBoxStateEdit() {
      check();
      return typeof wasm.hwp5_edit_set_form_choice === 'function';
    },
    setCheckBoxState(section, formNode, state) {
      check();
      const positions = [u32(section, 'section'), u32(formNode, 'formNode')];
      if (typeof wasm.hwp5_edit_set_form_choice !== 'function')
        throw new Error('Hwp5FormChoiceEditAbiUnavailable');
      const states = ['UNCHECKED', 'CHECKED', 'INDETERMINATE'],
        value = states.indexOf(state);
      if (value < 0) throw new TypeError('InvalidFormChoiceState');
      success(wasm.hwp5_edit_set_form_choice(...positions, value));
    },
    setFormText({ section, formNode, text }) {
      check();
      const positions = [u32(section, 'section'), u32(formNode, 'formNode')];
      if (typeof wasm.hwp5_edit_set_form_text !== 'function')
        throw new Error('Hwp5FormTextEditAbiUnavailable');
      if (typeof text !== 'string') throw new TypeError('Form text must be a string');
      if (!text.isWellFormed()) throw new Error('InvalidUnicodeEncoding');
      if (text.length > 65535) throw new RangeError('LimitExceeded');
      const bytes = encoder.encode(text);
      if (bytes.length > 196605) throw new RangeError('LimitExceeded');
      memory.withBytes(bytes, (ptr, size) =>
        success(wasm.hwp5_edit_set_form_text(...positions, ptr, size)),
      );
    },
    formProperties(section) {
      check();
      const index = u32(section, 'section');
      if (typeof wasm.hwp5_edit_form_properties !== 'function')
        throw new Error('Hwp5FormPropertiesAbiUnavailable');
      return decodeHwp5FormProperties(output(() => wasm.hwp5_edit_form_properties(index)).bytes);
    },
    formSources(section) {
      check();
      const index = u32(section, 'section');
      if (typeof wasm.hwp5_edit_form_sources !== 'function')
        throw new Error('Hwp5FormSourcesAbiUnavailable');
      return decodeHwp5FormSources(output(() => wasm.hwp5_edit_form_sources(index)).bytes);
    },
    formAnchors(section) {
      check();
      const index = u32(section, 'section');
      if (typeof wasm.hwp5_edit_form_anchors !== 'function')
        throw new Error('Hwp5FormSourcesAbiUnavailable');
      return decodeHwp5FormAnchors(output(() => wasm.hwp5_edit_form_anchors(index)).bytes);
    },
    drawingSources(section) {
      check();
      const index = u32(section, 'section');
      if (typeof wasm.hwp5_edit_drawing_sources !== 'function')
        throw new Error('Hwp5DrawingSourcesAbiUnavailable');
      return decodeHwp5DrawingSources(output(() => wasm.hwp5_edit_drawing_sources(index)).bytes);
    },
    drawingObjectExtras(section) {
      check();
      const index = u32(section, 'section');
      if (typeof wasm.hwp5_edit_drawing_object_extras !== 'function')
        throw new Error('Hwp5DrawingObjectExtrasAbiUnavailable');
      return decodeHwp5DrawingObjectExtras(
        output(() => wasm.hwp5_edit_drawing_object_extras(index)).bytes,
      );
    },
    drawingComponentSources(section) {
      check();
      const index = u32(section, 'section');
      if (typeof wasm.hwp5_edit_drawing_component_sources !== 'function')
        throw new Error('Hwp5DrawingComponentSourcesAbiUnavailable');
      return decodeHwp5DrawingComponentSources(
        output(() => wasm.hwp5_edit_drawing_component_sources(index)).bytes,
      );
    },
    drawingAnchors(section) {
      check();
      const index = u32(section, 'section');
      if (typeof wasm.hwp5_edit_drawing_anchors !== 'function')
        throw new Error('Hwp5DrawingAnchorsAbiUnavailable');
      return decodeHwp5DrawingAnchors(output(() => wasm.hwp5_edit_drawing_anchors(index)).bytes);
    },
    drawingListSources(section) {
      check();
      const index = u32(section, 'section');
      if (typeof wasm.hwp5_edit_drawing_list_sources !== 'function')
        throw new Error('Hwp5DrawingListSourcesAbiUnavailable');
      return decodeHwp5DrawingListSources(
        output(() => wasm.hwp5_edit_drawing_list_sources(index)).bytes,
      );
    },
    drawingListPrintSources(section) {
      check();
      const index = u32(section, 'section');
      if (typeof wasm.hwp5_edit_drawing_list_print_sources !== 'function') return [];
      return decodeHwp5DrawingListPrintSources(
        output(() => wasm.hwp5_edit_drawing_list_print_sources(index)).bytes,
      );
    },
    drawingMatrixSources(section) {
      check();
      const index = u32(section, 'section');
      if (typeof wasm.hwp5_edit_drawing_matrix_sources !== 'function')
        throw new Error('Hwp5DrawingMatrixSourcesAbiUnavailable');
      return decodeHwp5DrawingMatrixSources(
        output(() => wasm.hwp5_edit_drawing_matrix_sources(index)).bytes,
      );
    },
    drawingLocalTransforms(section) {
      check();
      const index = u32(section, 'section');
      if (typeof wasm.hwp5_edit_drawing_local_transforms !== 'function')
        throw new Error('Hwp5DrawingLocalTransformsAbiUnavailable');
      return decodeHwp5DrawingLocalTransforms(
        output(() => wasm.hwp5_edit_drawing_local_transforms(index)).bytes,
      );
    },
    drawingRectangleCorners(section) {
      check();
      const index = u32(section, 'section');
      if (typeof wasm.hwp5_edit_drawing_rectangle_corners !== 'function')
        throw new Error('Hwp5DrawingRectangleCornersAbiUnavailable');
      return decodeHwp5DrawingRectangleCorners(
        output(() => wasm.hwp5_edit_drawing_rectangle_corners(index)).bytes,
      );
    },
    drawingCurvePoints(section, layout) {
      check();
      const index = u32(section, 'section'),
        selected = curveLayoutArg(layout);
      if (typeof wasm.hwp5_edit_drawing_curve_points !== 'function')
        throw new Error('Hwp5DrawingCurvePointsAbiUnavailable');
      return decodeHwp5DrawingCurvePoints(
        output(() => wasm.hwp5_edit_drawing_curve_points(index, selected)).bytes,
      );
    },
    drawingPolygonPoints(section, layout) {
      check();
      const index = u32(section, 'section'),
        layoutId = polygonLayoutArg(layout);
      if (typeof wasm.hwp5_edit_drawing_polygon_points !== 'function')
        throw new Error('Hwp5DrawingPolygonPointsAbiUnavailable');
      return decodeHwp5DrawingPolygonPoints(
        output(() => wasm.hwp5_edit_drawing_polygon_points(index, layoutId)).bytes,
      );
    },
    objectDetails(section) {
      check();
      const index = u32(section, 'section');
      if (typeof wasm.hwp5_edit_object_details !== 'function') return [];
      return decodeObjectDetails(output(() => wasm.hwp5_edit_object_details(index)).bytes);
    },
    drawingEllipsePoints(section) {
      check();
      const index = u32(section, 'section');
      if (typeof wasm.hwp5_edit_drawing_ellipse_points !== 'function')
        throw new Error('Hwp5DrawingEllipsePointsAbiUnavailable');
      return decodeHwp5DrawingEllipsePoints(
        output(() => wasm.hwp5_edit_drawing_ellipse_points(index)).bytes,
      );
    },
    drawingConnectorPaths(section) {
      check();
      const index = u32(section, 'section');
      if (typeof wasm.hwp5_edit_drawing_connector_paths !== 'function')
        throw new Error('Hwp5DrawingConnectorPathsAbiUnavailable');
      const bytes = output(() => wasm.hwp5_edit_drawing_connector_paths(index)).bytes;
      return decodeHwp5ConnectorPaths(bytes);
    },
    drawingLineEndpoints(section) {
      check();
      const index = u32(section, 'section');
      if (typeof wasm.hwp5_edit_drawing_line_endpoints !== 'function')
        throw new Error('Hwp5DrawingLineEndpointsAbiUnavailable');
      return decodeHwp5DrawingLineEndpoints(
        output(() => wasm.hwp5_edit_drawing_line_endpoints(index)).bytes,
      );
    },
    noteSources(section) {
      check();
      const index = u32(section, 'section');
      if (typeof wasm.hwp5_edit_note_sources !== 'function')
        throw new Error('Hwp5NoteSourcesAbiUnavailable');
      return decodeHwp5NoteSources(output(() => wasm.hwp5_edit_note_sources(index)).bytes);
    },
    drawingStyleSources(section, options) {
      check();
      const index = u32(section, 'section'),
        [border, tail] = drawingStyleLayoutArgs(options);
      if (typeof wasm.hwp5_edit_drawing_style_sources !== 'function')
        throw new Error('Hwp5DrawingStyleSourcesAbiUnavailable');
      return decodeHwp5DrawingStyleSources(
        output(() => wasm.hwp5_edit_drawing_style_sources(index, border, tail)).bytes,
      );
    },
    fileVersion() {
      check();
      if (typeof wasm.hwp5_edit_file_version !== 'function')
        throw new Error('Hwp5FileVersionAbiUnavailable');
      const version = wasm.hwp5_edit_file_version();
      if (version === 0) throw memory.error();
      return version;
    },
    pictureSources(section, prefix) {
      check();
      const index = u32(section, 'section'),
        selection = picturePrefixArg(prefix);
      if (typeof wasm.hwp5_edit_picture_sources !== 'function')
        throw new Error('Hwp5PictureSourcesAbiUnavailable');
      return decodeHwp5PictureSources(
        output(() => wasm.hwp5_edit_picture_sources(index, selection)).bytes,
      );
    },
    pictureTailSources(section, layout) {
      check();
      const index = u32(section, 'section'),
        selection = pictureTailLayoutArg(layout);
      if (typeof wasm.hwp5_edit_picture_tail_sources !== 'function')
        throw new Error('Hwp5PictureTailSourcesAbiUnavailable');
      return decodeHwp5PictureTailSources(
        output(() => wasm.hwp5_edit_picture_tail_sources(index, selection)).bytes,
      );
    },
    binaryResource(ordinal, options = {}) {
      check();
      if (
        !options ||
        typeof options !== 'object' ||
        Array.isArray(options) ||
        Object.keys(options).some((key) => key !== 'maxBytes')
      )
        throw new Error('Invalid binary options');
      const { maxBytes = 32 * 1024 * 1024 } = options;
      const id = u32(ordinal, 'binary ordinal'),
        limit = u32(maxBytes, 'binary limit');
      if (id > 65535) throw new RangeError('Invalid binary ordinal');
      if (limit > 32 * 1024 * 1024) throw new RangeError('Invalid binary limit');
      if (typeof wasm.hwp5_edit_binary_resource !== 'function')
        throw new Error('Hwp5BinaryResourceAbiUnavailable');
      return output(() => wasm.hwp5_edit_binary_resource(id, limit)).bytes;
    },
    automaticNumberSources(section) {
      check();
      const index = u32(section, 'section');
      if (typeof wasm.hwp5_edit_automatic_number_sources !== 'function')
        throw new Error('Hwp5AutomaticNumberSourcesAbiUnavailable');
      return decodeHwp5AutomaticNumberSources(
        output(() => wasm.hwp5_edit_automatic_number_sources(index)).bytes,
      );
    },
    pageControlSources(section) {
      check();
      const index = u32(section, 'section');
      if (typeof wasm.hwp5_edit_page_control_sources !== 'function')
        throw new Error('Hwp5PageControlSourcesAbiUnavailable');
      return decodeHwp5PageControlSources(
        output(() => wasm.hwp5_edit_page_control_sources(index)).bytes,
      );
    },
    /** Words with small letters above or below them. */
    rubySources(section) {
      check();
      const index = u32(section, 'section');
      if (typeof wasm.hwp5_edit_ruby_sources !== 'function') return [];
      return decodeRubySources(output(() => wasm.hwp5_edit_ruby_sources(index)).bytes);
    },
    characterCompositions(section) {
      check();
      const index = u32(section, 'section');
      if (typeof wasm.hwp5_edit_character_overlaps !== 'function') return [];
      return decodeCharacterCompositions(
        output(() => wasm.hwp5_edit_character_overlaps(index)).bytes,
      );
    },
    documentProperties() {
      check();
      if (typeof wasm.hwp5_edit_document_properties !== 'function')
        throw new Error('Hwp5DocumentPropertiesAbiUnavailable');
      return decodeHwp5DocumentProperties(output(() => wasm.hwp5_edit_document_properties()).bytes);
    },
    masterPageSources(section) {
      check();
      const index = u32(section, 'section');
      if (typeof wasm.hwp5_edit_master_page_sources !== 'function')
        throw new Error('Hwp5MasterPageSourcesAbiUnavailable');
      return decodeHwp5MasterPageSources(
        output(() => wasm.hwp5_edit_master_page_sources(index)).bytes,
      );
    },
    /** The master pages of a section as they are drawn, or null without them. */
    masterPages(section) {
      check();
      const index = u32(section, 'section');
      if (typeof wasm.hwp5_edit_master_pages !== 'function') return null;
      return decodeHwp5MasterPages(output(() => wasm.hwp5_edit_master_pages(index)).bytes);
    },
    /** The master pages of a section and the words in them, or null without support. */
    masterPageLines(section) {
      check();
      return readHwp5MasterPages(wasm, memory, u32(section, 'section'));
    },
    /** Zero without master pages, and otherwise another number whenever they change. */
    masterPageStamp() {
      check();
      return (wasm.hwp5_edit_master_page_stamp?.() ?? 0) >>> 0;
    },
    /** A file that holds only this master page. The marks of its page numbers have `lengths`. */
    masterPageDocument(section, page, lengths) {
      check();
      const [index, at] = [u32(section, 'section'), u32(page, 'page')];
      if (typeof wasm.hwp5_edit_master_page_document !== 'function')
        throw new Error('Hwp5MasterPageDocumentAbiUnavailable');
      return memory.withBytes(
        Uint8Array.from(lengths),
        (ptr, size) =>
          output(() => wasm.hwp5_edit_master_page_document(index, at, ptr, size)).bytes,
      );
    },
    pageAreaSources(section) {
      check();
      const index = u32(section, 'section');
      if (typeof wasm.hwp5_edit_page_area_sources !== 'function')
        throw new Error('Hwp5PageAreaSourcesAbiUnavailable');
      return decodeHwp5PageAreaSources(output(() => wasm.hwp5_edit_page_area_sources(index)).bytes);
    },
    /** The border and the background of the pages of a section, or null without support. */
    pageBorder(section) {
      check();
      return readPageBorder(wasm, memory, 'hwp5_edit', u32(section, 'section'));
    },
    /** What the file says about itself, or null without support. */
    documentInfo() {
      check();
      return readDocumentInfo(wasm, memory, 'hwp5_edit');
    },
    /** Captions, notes, cross references and the styles of paragraphs, or null without support. */
    referenceSources() {
      check();
      return readReferenceSources(wasm, memory, 'hwp5_edit', 0);
    },
    /** The start number of a section and what its first page hides, or null without support. */
    sectionProperties(section) {
      check();
      if (typeof wasm.hwp5_edit_document_info !== 'function') return null;
      return hwp5SectionProperties(section, this.sectionSettings(section));
    },
    pageSettings(section) {
      check();
      const index = u32(section, 'section');
      if (typeof wasm.hwp5_edit_page_settings !== 'function')
        throw new Error('Hwp5PageSettingsAbiUnavailable');
      return decodeHwp5PageSettings(output(() => wasm.hwp5_edit_page_settings(index)).bytes);
    },
    sectionSettings(section) {
      check();
      const index = u32(section, 'section');
      if (typeof wasm.hwp5_edit_section_settings !== 'function')
        throw new Error('Hwp5SectionSettingsAbiUnavailable');
      return decodeHwp5SectionSettings(output(() => wasm.hwp5_edit_section_settings(index)).bytes);
    },
    paragraphFlow(section) {
      check();
      const index = u32(section, 'section');
      if (typeof wasm.hwp5_edit_paragraph_flow !== 'function')
        throw new Error('Hwp5ParagraphFlowAbiUnavailable');
      return decodeHwp5ParagraphFlow(output(() => wasm.hwp5_edit_paragraph_flow(index)).bytes);
    },
    columnSources(section) {
      check();
      const index = u32(section, 'section');
      if (typeof wasm.hwp5_edit_column_sources !== 'function')
        throw new Error('Hwp5ColumnSourcesAbiUnavailable');
      return decodeHwp5ColumnSources(output(() => wasm.hwp5_edit_column_sources(index)).bytes);
    },
    copyText,
    fieldSpans(section) {
      check();
      const index = u32(section, 'section');
      if (typeof wasm.hwp5_edit_field_spans !== 'function')
        throw new Error('Hwp5FieldSpansAbiUnavailable');
      return decodeHwp5FieldSpans(output(() => wasm.hwp5_edit_field_spans(index)).bytes);
    },
    namedFields() {
      check();
      if (typeof wasm.hwp5_edit_named_fields !== 'function')
        throw new Error('NamedFieldsUnavailable');
      return decodeHwp5NamedFields(output(() => wasm.hwp5_edit_named_fields()).bytes);
    },
    bookmarks() {
      check();
      if (typeof wasm.hwp5_edit_bookmarks !== 'function') throw new Error('BookmarksUnavailable');
      return decodeBookmarks(output(() => wasm.hwp5_edit_bookmarks()).bytes, 0);
    },
    supportsFieldTopology() {
      check();
      return typeof wasm.hwp5_edit_field_topology === 'function';
    },
    fieldTopology(section) {
      check();
      const index = u32(section, 'section');
      if (typeof wasm.hwp5_edit_field_topology !== 'function')
        throw new Error('Hwp5FieldTopologyAbiUnavailable');
      return decodeHwp5FieldTopology(output(() => wasm.hwp5_edit_field_topology(index)).bytes);
    },
    formulaSources(section) {
      check();
      const index = u32(section, 'section');
      if (typeof wasm.hwp5_edit_formula_sources !== 'function')
        throw new Error('Hwp5FormulaSourcesAbiUnavailable');
      return decodeHwp5FormulaSources(output(() => wasm.hwp5_edit_formula_sources(index)).bytes);
    },
    setFormulaDefinition({ section, sourceNode, formula }) {
      check();
      const positions = [u32(section, 'section'), u32(sourceNode, 'sourceNode')];
      if (typeof wasm.hwp5_edit_set_formula_definition !== 'function')
        throw new Error('Hwp5FormulaDefinitionAbiUnavailable');
      if (typeof formula !== 'string') throw new TypeError('Formula must be a string');
      if (!formula.isWellFormed()) throw new Error('InvalidUnicodeEncoding');
      if (formula.length > 4096) throw new RangeError('LimitExceeded');
      const bytes = encoder.encode(formula);
      if (bytes.length > 4096) throw new RangeError('LimitExceeded');
      memory.withBytes(bytes, (ptr, size) =>
        success(wasm.hwp5_edit_set_formula_definition(...positions, ptr, size)),
      );
    },
    text(section, paragraph) {
      check();
      return decoder.decode(copyText(section, paragraph));
    },
    splice({ section, paragraph, startUnit, endUnit, text, rangePolicy = 'reject' }) {
      check();
      const values = [
        u32(section, 'section'),
        u32(paragraph, 'paragraph'),
        u32(startUnit, 'startUnit'),
        u32(endUnit, 'endUnit'),
      ];
      if (typeof text !== 'string') throw new TypeError('Text must be a string');
      if (!text.isWellFormed()) throw new Error('InvalidUnicodeEncoding');
      if (rangePolicy !== 'reject' && rangePolicy !== 'half-open')
        throw new Error('InvalidRangePolicy');
      if (text.length > 4 * 1024 * 1024) throw new RangeError('LimitExceeded');
      const bytes = encoder.encode(text);
      if (bytes.length > 4 * 1024 * 1024) throw new RangeError('LimitExceeded');
      memory.withBytes(bytes, (ptr, size) =>
        success(wasm.hwp5_edit_splice(...values, ptr, size, rangePolicy === 'half-open' ? 1 : 0)),
      );
    },
    splitParagraph({ section, paragraph, atUnit, endUnit = atUnit }) {
      check();
      const values = [u32(section, 'section'), u32(paragraph, 'paragraph'), u32(atUnit, 'atUnit')];
      u32(endUnit, 'endUnit');
      if (endUnit < atUnit) throw new RangeError('InvalidTextPosition');
      if (endUnit !== atUnit) {
        if (typeof wasm.hwp5_edit_split_range !== 'function')
          throw new Error('Hwp5StructureAbiUnavailable');
        success(wasm.hwp5_edit_split_range(...values, endUnit));
        return;
      }
      if (typeof wasm.hwp5_edit_split !== 'function')
        throw new Error('Hwp5StructureAbiUnavailable');
      success(wasm.hwp5_edit_split(...values));
    },
    mergeParagraph({ section, paragraph }) {
      check();
      const values = [u32(section, 'section'), u32(paragraph, 'paragraph')];
      if (typeof wasm.hwp5_edit_merge !== 'function')
        throw new Error('Hwp5StructureAbiUnavailable');
      success(wasm.hwp5_edit_merge(...values));
    },
    setCharacterFormat({ section, paragraph, startUnit, endUnit, charShapeId }) {
      check();
      success(
        wasm.hwp5_edit_format(
          u32(section, 'section'),
          u32(paragraph, 'paragraph'),
          u32(startUnit, 'startUnit'),
          u32(endUnit, 'endUnit'),
          u32(charShapeId, 'charShapeId'),
        ),
      );
    },
    setCharacterProperties({ section, paragraph, startUnit, endUnit, properties }) {
      check();
      const positions = [
        u32(section, 'section'),
        u32(paragraph, 'paragraph'),
        u32(startUnit, 'startUnit'),
        u32(endUnit, 'endUnit'),
      ];
      if (endUnit < startUnit) throw new RangeError('InvalidTextPosition');
      const args = characterPropertyArgs(properties);
      if (typeof wasm.hwp5_edit_set_character_properties !== 'function')
        throw new Error('Hwp5CharacterPropertiesAbiUnavailable');
      success(wasm.hwp5_edit_set_character_properties(...positions, ...args));
    },
    replaceParagraphRangesWithFontName({ ranges, text, language, name, properties }) {
      check();
      const bytes = encodeCharacterRanges(ranges),
        inserted = encodeParagraphReplacement(text),
        font = characterFontNameArgs(language, name);
      const args = properties === undefined ? null : characterPropertyArgs(properties);
      const action = args
        ? wasm.hwp5_edit_replace_paragraph_ranges_font_name_properties
        : wasm.hwp5_edit_replace_paragraph_ranges_font_name;
      if (typeof action !== 'function')
        throw new Error(
          args
            ? 'Hwp5NamedFontPropertyReplacementAbiUnavailable'
            : 'Hwp5NamedFontReplacementAbiUnavailable',
        );
      memory.withBytes(bytes, (ptr, size) =>
        memory.withBytes(inserted, (tp, ts) =>
          memory.withBytes(font.bytes, (np, ns) =>
            success(action(ptr, size, tp, ts, font.language, np, ns, ...(args ?? []))),
          ),
        ),
      );
    },
    /** A selection that may hold objects, notes and whole fields, unlike the text edits. */
    /** Each group is a list of neighbouring ranges that becomes one empty paragraph. */
    emptyParagraphGroups(groups) {
      check();
      const bytes = encodeCharacterRanges(groups.flat()),
        counts = new Uint8Array(Uint32Array.from(groups, (group) => group.length).buffer);
      if (typeof wasm.hwp5_edit_empty_paragraph_groups !== 'function')
        throw new Error('ParagraphGroupAbiUnavailable');
      memory.withBytes(bytes, (ptr, size) =>
        memory.withBytes(counts, (cp, cs) => {
          success(wasm.hwp5_edit_empty_paragraph_groups(ptr, size, cp, cs));
        }),
      );
    },
    replaceObjectRanges({ ranges, text, language, name, properties }) {
      check();
      const bytes = encodeCharacterRanges(ranges),
        inserted = encodeParagraphReplacement(text),
        font =
          language === undefined && name === undefined
            ? { language: 0, bytes: new Uint8Array() }
            : characterFontNameArgs(language, name),
        style = properties === undefined ? [0, 0, 0, 0] : characterPropertyArgs(properties);
      if (typeof wasm.hwp5_edit_replace_object_ranges !== 'function')
        throw new Error('Hwp5ObjectRangeReplacementAbiUnavailable');
      memory.withBytes(bytes, (ptr, size) =>
        memory.withBytes(inserted, (tp, ts) =>
          memory.withBytes(font.bytes, (np, ns) => {
            const done = wasm.hwp5_edit_replace_object_ranges(
              ptr,
              size,
              tp,
              ts,
              font.language,
              np,
              ns,
              ...style,
            );
            success(done);
          }),
        ),
      );
    },
    /** The same edit with a look for the runs and lines of the text, as `pasteLook` writes it. */
    replaceStyledRanges({ ranges, text, look }) {
      check();
      const action = wasm.hwp5_edit_replace_styled_ranges;
      if (typeof action !== 'function') throw new Error('StyledReplacementAbiUnavailable');
      memory.withBytes(encodeCharacterRanges(ranges), (ptr, size) =>
        memory.withBytes(encodeParagraphReplacement(text), (tp, ts) =>
          memory.withBytes(new TextEncoder().encode(JSON.stringify(look)), (lp, ls) => {
            if (!action(ptr, size, tp, ts, lp, ls)) throw memory.error();
          }),
        ),
      );
    },
    replaceParagraphRanges({ ranges, text, properties }) {
      check();
      const bytes = encodeCharacterRanges(ranges),
        inserted = encodeParagraphReplacement(text);
      const args = properties === undefined ? null : characterPropertyArgs(properties);
      const action = args
        ? wasm.hwp5_edit_replace_paragraph_ranges_properties
        : wasm.hwp5_edit_replace_paragraph_ranges;
      if (typeof action !== 'function')
        throw new Error(
          args ? 'Hwp5PropertyReplacementAbiUnavailable' : 'Hwp5ParagraphReplacementAbiUnavailable',
        );
      memory.withBytes(bytes, (ptr, size) =>
        memory.withBytes(inserted, (tp, ts) => success(action(ptr, size, tp, ts, ...(args ?? [])))),
      );
    },
    setCharacterStrikeRanges({ ranges, enabled }) {
      check();
      const bytes = encodeCharacterRanges(ranges);
      if (typeof enabled !== 'boolean') throw new TypeError('InvalidCharacterProperties');
      if (typeof wasm.hwp5_edit_set_character_strike_ranges !== 'function')
        throw new Error('Hwp5CharacterStrikeRangesAbiUnavailable');
      memory.withBytes(bytes, (ptr, size) =>
        success(wasm.hwp5_edit_set_character_strike_ranges(ptr, size, Number(enabled))),
      );
    },
    setCharacterUnderlineRanges({ ranges, kind }) {
      check();
      const bytes = encodeCharacterRanges(ranges),
        value = characterUnderlineArg(kind);
      if (typeof wasm.hwp5_edit_set_character_underline_ranges !== 'function')
        throw new Error('Hwp5CharacterUnderlineRangesAbiUnavailable');
      memory.withBytes(bytes, (ptr, size) => {
        if (!wasm.hwp5_edit_set_character_underline_ranges(ptr, size, value)) throw memory.error();
      });
    },
    setCharacterPropertiesRanges({ ranges, properties }) {
      check();
      const bytes = encodeCharacterRanges(ranges);
      const args = characterPropertyArgs(properties);
      if (typeof wasm.hwp5_edit_set_character_properties_ranges !== 'function')
        throw new Error('Hwp5CharacterPropertiesRangesAbiUnavailable');
      memory.withBytes(bytes, (ptr, size) =>
        success(wasm.hwp5_edit_set_character_properties_ranges(ptr, size, ...args)),
      );
    },
    setCharacterFontNameRanges({ ranges, language, name }) {
      check();
      const bytes = encodeCharacterRanges(ranges),
        args = characterFontNameArgs(language, name);
      if (typeof wasm.hwp5_edit_set_character_font_name_ranges !== 'function')
        throw new Error('Hwp5CharacterFontNameRangesAbiUnavailable');
      memory.withBytes(bytes, (ptr, size) =>
        memory.withBytes(args.bytes, (namePtr, nameSize) => {
          if (
            !wasm.hwp5_edit_set_character_font_name_ranges(
              ptr,
              size,
              args.language,
              namePtr,
              nameSize,
            )
          )
            throw memory.error();
        }),
      );
    },
    setCharacterFontRanges({ ranges, language, fontId }) {
      check();
      const bytes = encodeCharacterRanges(ranges),
        args = characterFontArgs(language, fontId);
      if (fontId > 65535) throw new RangeError('InvalidFontId');
      if (typeof wasm.hwp5_edit_set_character_font_ranges !== 'function')
        throw new Error('Hwp5CharacterFontRangesAbiUnavailable');
      memory.withBytes(bytes, (ptr, size) =>
        success(wasm.hwp5_edit_set_character_font_ranges(ptr, size, ...args)),
      );
    },
    setCharacterTextColorRanges({ ranges, color }) {
      check();
      const bytes = encodeCharacterRanges(ranges),
        value = characterColorArg(color);
      if (typeof wasm.hwp5_edit_set_character_text_color_ranges !== 'function')
        throw new Error('Hwp5CharacterTextColorRangesAbiUnavailable');
      memory.withBytes(bytes, (ptr, size) =>
        success(wasm.hwp5_edit_set_character_text_color_ranges(ptr, size, value)),
      );
    },
    setCharacterShadeRanges({ ranges, color }) {
      check();
      const bytes = encodeCharacterRanges(ranges),
        args = characterShadeArgs(color);
      if (typeof wasm.hwp5_edit_set_character_shade_ranges !== 'function')
        throw new Error('Hwp5CharacterShadeRangesAbiUnavailable');
      memory.withBytes(bytes, (ptr, size) =>
        success(wasm.hwp5_edit_set_character_shade_ranges(ptr, size, ...args)),
      );
    },
    setCharacterEffectRanges({ ranges, effect, enabled, exclusive = false }) {
      check();
      const bytes = encodeCharacterRanges(ranges),
        args = characterEffectArgs(effect, enabled);
      const method = characterEffectMode(exclusive)
        ? wasm.hwp5_edit_set_character_effect_ranges_exclusive
        : wasm.hwp5_edit_set_character_effect_ranges;
      if (typeof method !== 'function')
        throw new Error(
          exclusive
            ? 'Hwp5CharacterEffectRangesExclusiveAbiUnavailable'
            : 'Hwp5CharacterEffectRangesAbiUnavailable',
        );
      memory.withBytes(bytes, (ptr, size) => success(method(ptr, size, ...args)));
    },
    setCharacterOutlineRanges({ ranges, kind }) {
      check();
      const bytes = encodeCharacterRanges(ranges),
        value = hwp5CharacterOutlineArg(kind);
      const action =
        value > 1
          ? wasm.hwp5_edit_set_character_outline_ranges_extended
          : wasm.hwp5_edit_set_character_outline_ranges;
      if (typeof action !== 'function')
        throw new Error(
          value > 1
            ? 'Hwp5CharacterOutlineRangesExtendedAbiUnavailable'
            : 'Hwp5CharacterOutlineRangesAbiUnavailable',
        );
      memory.withBytes(bytes, (ptr, size) => success(action(ptr, size, value)));
    },
    setCharacterStrike({ section, paragraph, startUnit, endUnit, enabled }) {
      check();
      const positions = [
        u32(section, 'section'),
        u32(paragraph, 'paragraph'),
        u32(startUnit, 'startUnit'),
        u32(endUnit, 'endUnit'),
      ];
      if (endUnit < startUnit) throw new RangeError('InvalidTextPosition');
      if (typeof enabled !== 'boolean') throw new TypeError('InvalidCharacterProperties');
      if (typeof wasm.hwp5_edit_set_character_strike !== 'function')
        throw new Error('Hwp5CharacterStrikeAbiUnavailable');
      success(wasm.hwp5_edit_set_character_strike(...positions, Number(enabled)));
    },
    setCharacterUnderline({ section, paragraph, startUnit, endUnit, kind }) {
      check();
      const positions = [
        u32(section, 'section'),
        u32(paragraph, 'paragraph'),
        u32(startUnit, 'startUnit'),
        u32(endUnit, 'endUnit'),
      ];
      if (endUnit < startUnit) throw new RangeError('InvalidTextPosition');
      const value = characterUnderlineArg(kind);
      if (typeof wasm.hwp5_edit_set_character_underline !== 'function')
        throw new Error('Hwp5CharacterUnderlineAbiUnavailable');
      success(wasm.hwp5_edit_set_character_underline(...positions, value));
    },
    setCharacterStrikeColor({ section, paragraph, startUnit, endUnit, color }) {
      check();
      const positions = [
        u32(section, 'section'),
        u32(paragraph, 'paragraph'),
        u32(startUnit, 'startUnit'),
        u32(endUnit, 'endUnit'),
      ];
      if (endUnit < startUnit) throw new RangeError('InvalidTextPosition');
      const value = characterColorArg(color);
      if (typeof wasm.hwp5_edit_set_character_strike_color !== 'function')
        throw new Error('Hwp5CharacterStrikeColorAbiUnavailable');
      success(wasm.hwp5_edit_set_character_strike_color(...positions, value));
    },
    setCharacterUnderlineColor({ section, paragraph, startUnit, endUnit, color }) {
      check();
      const positions = [
        u32(section, 'section'),
        u32(paragraph, 'paragraph'),
        u32(startUnit, 'startUnit'),
        u32(endUnit, 'endUnit'),
      ];
      if (endUnit < startUnit) throw new RangeError('InvalidTextPosition');
      const value = characterColorArg(color);
      if (typeof wasm.hwp5_edit_set_character_underline_color !== 'function')
        throw new Error('Hwp5CharacterUnderlineColorAbiUnavailable');
      success(wasm.hwp5_edit_set_character_underline_color(...positions, value));
    },
    setCharacterFont({ section, paragraph, startUnit, endUnit, language, fontId }) {
      check();
      const positions = [
        u32(section, 'section'),
        u32(paragraph, 'paragraph'),
        u32(startUnit, 'startUnit'),
        u32(endUnit, 'endUnit'),
      ];
      if (endUnit < startUnit) throw new RangeError('InvalidTextPosition');
      const args = characterFontArgs(language, fontId);
      if (fontId > 65535) throw new RangeError('InvalidFontId');
      if (typeof wasm.hwp5_edit_set_character_font !== 'function')
        throw new Error('Hwp5CharacterFontAbiUnavailable');
      success(wasm.hwp5_edit_set_character_font(...positions, ...args));
    },
    setCharacterFontName({ section, paragraph, startUnit, endUnit, language, name }) {
      check();
      const positions = [
        u32(section, 'section'),
        u32(paragraph, 'paragraph'),
        u32(startUnit, 'startUnit'),
        u32(endUnit, 'endUnit'),
      ];
      if (endUnit < startUnit) throw new RangeError('InvalidTextPosition');
      const args = characterFontNameArgs(language, name);
      if (typeof wasm.hwp5_edit_set_character_font_name !== 'function')
        throw new Error('Hwp5CharacterFontNameAbiUnavailable');
      memory.withBytes(args.bytes, (ptr, size) =>
        success(wasm.hwp5_edit_set_character_font_name(...positions, args.language, ptr, size)),
      );
    },
    spliceWithCharacterProperties(input) {
      check();
      const { positions, bytes } = textTransactionArgs(input);
      const properties = characterPropertyArgs(input.properties);
      const action = wasm.hwp5_edit_splice_character_properties;
      if (typeof action !== 'function') throw new Error('Hwp5CharacterPropertyTextAbiUnavailable');
      memory.withBytes(bytes, (ptr, size) =>
        success(action(...positions, ptr, size, ...properties)),
      );
    },
    spliceWithFontName(input) {
      check();
      const { positions, bytes, font } = namedFontTextArgs(input);
      const properties =
        input.properties === undefined ? null : characterPropertyArgs(input.properties);
      const action = properties
        ? wasm.hwp5_edit_splice_font_name_properties
        : wasm.hwp5_edit_splice_font_name;
      if (typeof action !== 'function')
        throw new Error(
          properties
            ? 'Hwp5NamedFontPropertyTextAbiUnavailable'
            : 'Hwp5NamedFontTextAbiUnavailable',
        );
      memory.withBytes(bytes, (ptr, size) =>
        memory.withBytes(font.bytes, (namePtr, nameSize) =>
          success(
            action(
              ...positions,
              ptr,
              size,
              font.language,
              namePtr,
              nameSize,
              ...(properties ?? []),
            ),
          ),
        ),
      );
    },
    setCharacterTextColor({ section, paragraph, startUnit, endUnit, color }) {
      check();
      const positions = [
        u32(section, 'section'),
        u32(paragraph, 'paragraph'),
        u32(startUnit, 'startUnit'),
        u32(endUnit, 'endUnit'),
      ];
      if (endUnit < startUnit) throw new RangeError('InvalidTextPosition');
      const value = characterColorArg(color);
      if (typeof wasm.hwp5_edit_set_character_text_color !== 'function')
        throw new Error('Hwp5CharacterTextColorAbiUnavailable');
      success(wasm.hwp5_edit_set_character_text_color(...positions, value));
    },
    setCharacterShade({ section, paragraph, startUnit, endUnit, color }) {
      check();
      const positions = [
        u32(section, 'section'),
        u32(paragraph, 'paragraph'),
        u32(startUnit, 'startUnit'),
        u32(endUnit, 'endUnit'),
      ];
      if (endUnit < startUnit) throw new RangeError('InvalidTextPosition');
      const args = characterShadeArgs(color);
      if (typeof wasm.hwp5_edit_set_character_shade !== 'function')
        throw new Error('Hwp5CharacterShadeAbiUnavailable');
      success(wasm.hwp5_edit_set_character_shade(...positions, ...args));
    },
    setCharacterEffect({
      section,
      paragraph,
      startUnit,
      endUnit,
      effect,
      enabled,
      exclusive = false,
    }) {
      check();
      const positions = [
        u32(section, 'section'),
        u32(paragraph, 'paragraph'),
        u32(startUnit, 'startUnit'),
        u32(endUnit, 'endUnit'),
      ];
      if (endUnit < startUnit) throw new RangeError('InvalidTextPosition');
      const args = characterEffectArgs(effect, enabled);
      const method = characterEffectMode(exclusive)
        ? wasm.hwp5_edit_set_character_effect_exclusive
        : wasm.hwp5_edit_set_character_effect;
      if (typeof method !== 'function')
        throw new Error(
          exclusive
            ? 'Hwp5CharacterEffectExclusiveAbiUnavailable'
            : 'Hwp5CharacterEffectAbiUnavailable',
        );
      success(method(...positions, ...args));
    },
    setCharacterOutline({ section, paragraph, startUnit, endUnit, kind }) {
      check();
      const positions = [
        u32(section, 'section'),
        u32(paragraph, 'paragraph'),
        u32(startUnit, 'startUnit'),
        u32(endUnit, 'endUnit'),
      ];
      if (endUnit < startUnit) throw new RangeError('InvalidTextPosition');
      const value = hwp5CharacterOutlineArg(kind);
      const action =
        value > 1
          ? wasm.hwp5_edit_set_character_outline_extended
          : wasm.hwp5_edit_set_character_outline;
      if (typeof action !== 'function')
        throw new Error(
          value > 1
            ? 'Hwp5CharacterOutlineExtendedAbiUnavailable'
            : 'Hwp5CharacterOutlineAbiUnavailable',
        );
      success(action(...positions, value));
    },
    saveMeasuredPlainLayout: createBrowserStrictLayoutSaver(strictTransport),
    save({ allowStaleLayout = false } = {}) {
      check();
      if (typeof allowStaleLayout !== 'boolean')
        throw new TypeError('allowStaleLayout must be boolean');
      return output(() => wasm.hwp5_edit_save(allowStaleLayout ? 1 : 0));
    },
    close() {
      clearHwp5EquationScriptCaptures(wasm);
      if (!closed) wasm.hwp5_edit_close();
      closed = true;
    },
  };
  registerStrictLayoutTransport(api, strictTransport);
  return api;
}
