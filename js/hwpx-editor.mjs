import { decodeObjectDetails } from './object-details.mjs';
import {
  createHwpxDrawingOutlineColorApi,
  createHwpxDrawingOutlineWidthApi,
  createHwpxDrawingOutlineStyleApi,
  createHwpxDrawingFillColorApi,
} from './hwpx-drawing-outline-color.mjs';
import {
  createHwpxTableCaptionSideApi,
  createHwpxTableCaptionLateralApi,
} from './hwpx-table-caption-side.mjs';
import { createHwpxEquationColorApi } from './hwp5-equation-color.mjs';
import { readPageBorder } from './page-border.mjs';
import {
  readDocumentInfo,
  readHwpxSectionProperties,
  readReferenceSources,
} from './document-properties.mjs';
import { readHwpxMasterPages } from './master-page-edit.mjs';
import { createHwpxTextboxInnerInsetsApi } from './hwpx-textbox-inner-insets.mjs';
import { createHwpxEquationDeletionApi } from './hwpx-equation-deletion.mjs';
import { createHwpxDrawingDeletionApi } from './hwpx-drawing-deletion.mjs';
import { createHwpxPictureDeletionApi } from './hwpx-picture-deletion.mjs';
import { createCreatedTableDefaultInsetsApi } from './created-table-default-insets.mjs';
import { createOriginalTableDefaultInsetsApi } from './original-table-default-insets.mjs';
import {
  createChartObjectDeleteApi,
  createHwpxTableDeleteApi,
  createGeneratedTableDeleteApi,
} from './chart-object-delete.mjs';
import { createHwpxHyperlinkApi } from './hwpx-hyperlink-api.mjs';
import { createCreatedCellInsetsApi } from './created-cell-insets-api.mjs';
import { createHwpxChartSeriesRenameApi } from './hwpx-chart-series-rename.mjs';
import { createHwpxChartTitleEditApi } from './hwpx-chart-title-edit.mjs';
import { createHwpxChartLineAreaGroupingApi } from './hwpx-chart-line-area-grouping.mjs';
import { createHwpxChartBarGroupingApi } from './hwpx-chart-bar-grouping.mjs';
import { createHwpxChartBarDirectionApi } from './hwpx-chart-bar-direction.mjs';
import { createHwpxChartKind3DApi } from './hwpx-chart-kind-3d.mjs';
import { createHwpxChartKindApi } from './hwpx-chart-kind.mjs';
import { createHwpxChartRightAxisBoundsApi } from './hwpx-chart-right-axis-bounds.mjs';
import { createHwpxChartXYPointApi } from './hwpx-chart-xy-point.mjs';
import { createHwpxChartCategoryStructureApi } from './hwpx-chart-category-structure.mjs';
import { createHwpxChartSeriesStructureApi } from './hwpx-chart-series-structure.mjs';
import { createPictureCropEditApi } from './picture-crop-edit.mjs';
import { createPageRestartApi } from './page-restart-api.mjs';
import { createPictureAnchoredResizeApi } from './picture-anchored-resize-api.mjs';
import { createOriginalCellVerticalAlignmentBatchApi } from './original-cell-vertical-alignment-batch.mjs';
import { createOriginalCellInsetsApi } from './original-cell-insets.mjs';
import { createOriginalCellVerticalAlignmentApi } from './original-cell-vertical-alignment.mjs';
import { createObjectBodyFlowApi } from './object-body-flow.mjs';
import { createObjectOuterMarginsApi } from './object-outer-margins.mjs';
import { createLivePictureReplacementApi } from './live-picture-replacement.mjs';
import { createLiveImageInsertApi } from './live-image-insertion.mjs';
import { createCreatedCellPropertiesApi } from './created-cell-properties-api.mjs';
import { createHwpxNoteDeleteApi } from './hwpx-note-delete.mjs';
import { createHwpxControlInsertApi } from './control-insert.mjs';
import { createHwpxFieldRemoveApi } from './field-remove.mjs';
import { createHwpxParagraphMoveApi } from './paragraph-move.mjs';
import { createHwpxNoteCreateApi } from './hwpx-note-create.mjs';
import { createHwpxControlTextBatchApi } from './hwpx-control-text-batch.mjs';
import { createObjectGeometryApi } from './object-geometry-api.mjs';
import { createPageSettingsEditApi } from './page-settings-edit.mjs';
import {
  decodeNamedFieldParameters,
  checkedNamedFieldParameterValues,
} from './named-field-parameters.mjs';
import { checkedBulletDefinitionEdit } from './paragraph-bullet-definition-write.mjs';
import { decodeParagraphBulletDefinitions } from './paragraph-bullet-definitions.mjs';
import { createHwpxDocumentInsertApi } from './hwpx-document-insert.mjs';
import { createHwpxInlineObjectInsertApi } from './hwpx-inline-object-insert.mjs';
import { decodeHwpxPageNumberDisplaySource } from './hwpx-page-number-display-wire.mjs';
import { encodeCellDiagonals } from './cell-diagonal-command.mjs';
import { encodeCellBorderPatches } from './cell-border-patch-command.mjs';
import { validateCellStyles } from './cell-style-command.mjs';
import { validateCellFills, encodeCellFills } from './cell-fill-command.mjs';
import { createSourceTableGridApi } from './source-table-grid.mjs';
import {
  createSourceTableCellMergeApi,
  createSourceTableCellSplitApi,
} from './source-table-cell-merge.mjs';
import { createAtomicFormattingApi } from './atomic-formatting-api.mjs';
import { createIndependentTextApi } from './independent-text-api.mjs';
import { createDocumentTextApi } from './document-text-api.mjs';
import { createHwpxReadScopeApi } from './hwpx-read-scope.mjs';
import { drawingTextRequest, decodeDrawingTextRequested } from './hwpx-drawing-text-requested.mjs';
import { encodeLineDisplayNodes, decodeLineDisplayBatch } from './hwpx-line-display-batch.mjs';
import { encodeTableBorderSections, decodeTableBorderBatch } from './hwpx-table-border-batch.mjs';
import { createMemory } from './wasm-memory.mjs';
import { createCreatedTableGridApi } from './created-table-grid.mjs';
import { decodeSourceTablePlacement } from './source-table-insert.mjs';
import { captureTableInitialTexts, encodeTableTextRequest } from './table-initial-texts.mjs';
import { decodeTableBorderSources } from './hwpx-table-border-sources.mjs';
import { decodeCurveGeometry } from './hwpx-curve-geometry.mjs';
import { decodeCurveOwner } from './hwpx-curve-owner.mjs';
import { decodeTabSources } from './hwpx-tab-sources.mjs';
import { decodeTabDefinitions } from './hwpx-tab-definitions.mjs';
import { decodeSectionTabs } from './hwpx-section-tabs.mjs';
import { encodeCellSizes } from './cell-size-batch.mjs';
import { encodeCellBorders } from './cell-border-batch.mjs';
import { validateCellAppearance } from './cell-appearance-command.mjs';
import { validateCellBackground } from './cell-background-command.mjs';
import { validateCellBorder, cellBorderStyleCode } from './cell-border-command.mjs';
import { decodeCharacterFontMetrics } from './character-font-metrics.mjs';
import { createEquationEngine } from './equation-engine.mjs';
import { decodeEquationStyles } from './hwpx-equation-styles.mjs';
import { createHwpxChartApi } from './hwpx-chart-api.mjs';
import { decodePictureOwners } from './hwpx-picture-owners.mjs';
import { decodeInlineStringSources } from './hwpx-inline-string-sources.mjs';
import { dutmalKind } from './hwpx-dutmal-kind.mjs';
import { decodeDutmalSites } from './hwpx-dutmal-sites.mjs';
import { decodeCharacterCompositions } from './character-composition-wire.mjs';
import { decodeEquationSources } from './hwpx-equation-sources.mjs';
import { decodeEquationScripts } from './hwpx-equation-scripts.mjs';
import { decodeEquationSites } from './hwpx-equation-sites.mjs';
import { decodeHwpxNamedFields } from './hwpx-named-fields.mjs';
import { decodeBookmarks } from './bookmarks.mjs';
import { decodeFieldTargets } from './hwpx-field-target-wire.mjs';
import { decodeFormulaResultParagraphs } from './formula-result-paragraphs.mjs';
import { decodeFormulaResultDisplaySnapshot } from './formula-result-display-snapshot.mjs';
import { decodePageAreaDeclarations } from './hwpx-page-area-declarations.mjs';
import { decodeCreatedTables } from './hwpx-created-tables.mjs';
import { decodeTableCreationResources } from './table-creation-resources.mjs';
import { createdTableIdentity } from './created-table-identity.mjs';
import {
  decodeFormSourceNodes,
  decodeFormSourceAttributes,
  decodeFormSites,
  decodeFormSourceLayout,
} from './hwpx-form-source.mjs';
import { decodeCharacterEffects } from './character-effects.mjs';
import { decodeCharacterEmphasisMarks } from './character-emphasis-marks.mjs';
import { characterEffectArgs, characterEffectMode } from './character-effect-args.mjs';
import { characterOutlineArg } from './character-outline-args.mjs';
import { decodeCharacterOutlines } from './character-outlines.mjs';
import { decodeCharacterShadows } from './character-shadows.mjs';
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
import { decodeDocumentProvenance } from './hwpx-document-provenance.mjs';
import { decodeCharacterTextColors } from './character-text-colors.mjs';
import { decodeFontFaces } from './font-faces.mjs';
import { decodeHwpxFontFaceMetadata } from './hwpx-font-face-metadata.mjs';
import { decodeCharacterFontReferences } from './character-font-references.mjs';
import { decodeCharacterUnderlineStyles } from './character-underline-styles.mjs';
import { decodeHwpxParagraphShapes } from './hwpx-paragraph-shapes.mjs';
import { decodeHwpxParagraphBorders } from './paragraph-border-sources.mjs';
import { decodeTableBindings } from './table-bindings-wire.mjs';
import { decodeTablePlacements } from './table-placements-wire.mjs';
import { decodeDrawingTextBindings } from './hwpx-drawing-text-bindings.mjs';
import { decodeDrawingTextSnapshot } from './hwpx-drawing-text-snapshot.mjs';
import { decodeDrawingTextSnapshots } from './hwpx-drawing-text-snapshots.mjs';
import { decodeContainerSource } from './hwpx-container-source.mjs';
import { decodeRectangleRenderingSource } from './hwpx-rectangle-rendering-source.mjs';
import { decodeRectangleRenderingSources } from './hwpx-rectangle-rendering-sources.mjs';
import { decodeEllipseSources } from './hwpx-ellipse-sources.mjs';
import { decodePolygonSources } from './hwpx-polygon-sources.mjs';
import { decodeFillBrushes } from './hwpx-fill-brushes.mjs';
import { decodePictureSites } from './hwpx-picture-sites-wire.mjs';
import { decodeOleSites, decodeOleSource, decodeOleBytes } from './hwpx-ole-source.mjs';
import { decodePictureOwner } from './hwpx-picture-owner-wire.mjs';
import { decodePictureRenderingCorners } from './hwpx-picture-corners-wire.mjs';
import { decodePicturePosition } from './hwpx-picture-position-wire.mjs';
import { decodePictureFlow } from './hwpx-picture-flow-wire.mjs';
import { decodePictureGeometry } from './hwpx-picture-geometry-wire.mjs';
import {
  decodeLineNodes,
  decodeLineDisplay,
  decodeLinePlacement,
} from './hwpx-line-display-wire.mjs';
import {
  decodeConnectorNodes,
  decodeConnectorSource,
  decodeConnectorOwner,
  decodeConnectorRenderingSource,
} from './hwpx-connector-source.mjs';
import { decodeDrawingStrokeSource } from './hwpx-drawing-stroke-source.mjs';
import { decodeLineGeometry } from './hwpx-line-geometry.mjs';
import { decodeDrawingPlacement } from './hwpx-drawing-placement-wire.mjs';
import { decodePageSettings, decodeParagraphFlow } from './hwpx-page-settings.mjs';
import { decodeNoteShapes } from './hwpx-note-shapes.mjs';
import { decodeTablePagination } from './hwpx-table-pagination.mjs';
import { decodeTableGeometry } from './hwpx-table-geometry.mjs';
import { decodeTableCaption } from './hwpx-table-caption.mjs';
import { decodeTableCaptionBindings } from './hwpx-table-caption-bindings.mjs';
import { decodeCaptionBindings } from './caption-bindings-wire.mjs';
import { decodeAutomaticNumberSites } from './hwpx-automatic-number-sites.mjs';
import { decodeAutomaticNumberSources } from './hwpx-automatic-number-sources.mjs';
import { decodeNoteReferenceSites } from './hwpx-note-reference-sites.mjs';
import { decodeParagraphTextSnapshot } from './hwpx-paragraph-text-snapshot.mjs';
import { decodeFormulaFieldSources } from './hwpx-formula-field-sources.mjs';
import { decodeTableCellMargin } from './hwpx-table-cell-margin.mjs';
import { decodeFormulaSources } from './hwpx-formula-sources.mjs';
import { decodePictureCrop } from './hwpx-picture-crop-wire.mjs';
import { decodePictureTransform } from './hwpx-picture-transform-wire.mjs';
import { decodeCharacterShapes, decodeCharacterRanges } from './hwpx-character-shapes-wire.mjs';
import { validateAbi } from './abi.mjs';
import { createParagraphBreakApi } from './paragraph-break-api.mjs';
import { inputBytes } from './input.mjs';
import { createHistoryApi } from './editor-history.mjs';

/** Experimental plain-paragraph editing; paragraph numbers are document-wide, 1-based. */
export async function createHwpxEditor(source) {
  const module = source instanceof WebAssembly.Module ? source : await WebAssembly.compile(source);
  const { exports: wasm } = await WebAssembly.instantiate(module, {});
  validateAbi(wasm);
  for (const suffix of [
    'open',
    'close',
    'section_count',
    'can_edit',
    'splice',
    'save',
    'output_ptr',
    'output_len',
    'output_free',
  ])
    if (typeof wasm[`hwpx_edit_${suffix}`] !== 'function')
      throw new Error('HwpxEditAbiUnavailable');
  const memory = createMemory(wasm);
  let closed = false;
  function ready() {
    if (closed) throw new Error('EditorClosed');
  }
  function tableCreationArguments(section, paragraph, unit, options) {
    [section, paragraph, unit].forEach(uint);
    if (!options || typeof options !== 'object' || Array.isArray(options))
      throw new TypeError('InvalidTableCreationOptions');
    const { rows, columns, width, rowHeight, resources } = options;
    if (!resources || typeof resources !== 'object' || Array.isArray(resources))
      throw new TypeError('InvalidTableCreationResources');
    const args = [
      rows,
      columns,
      width,
      rowHeight,
      resources.paragraph,
      resources.character,
      resources.style,
      resources.border_fill,
    ];
    args.forEach(uint);
    return args;
  }
  function tableCreationRequest(section, paragraph, unit, options, args) {
    if (Object.hasOwn(options, 'defaultGrid') && typeof options.defaultGrid !== 'boolean')
      throw new TypeError('InvalidTableCreationOptions');
    const [rows, columns, width, rowHeight, ...ids] = args;
    return encodeTableTextRequest({
      version: 1,
      section,
      paragraph,
      unit,
      rows,
      columns,
      width,
      row_height: rowHeight,
      resources: { paragraph: ids[0], character: ids[1], style: ids[2], border_fill: ids[3] },
      ...(Object.hasOwn(options, 'cellTexts')
        ? { cell_texts: captureTableInitialTexts(rows, columns, options.cellTexts) }
        : {}),
      ...(options.defaultGrid === true ? { default_grid: true } : {}),
    });
  }
  function uint(value) {
    if (!Number.isInteger(value) || value < 0 || value > 0xffffffff)
      throw new RangeError('InvalidInteger');
    return value;
  }
  function encodedText(text) {
    if (typeof text !== 'string' || !text.isWellFormed()) throw new TypeError('InvalidText');
    const bytes = new TextEncoder().encode(text);
    if (bytes.length > 4 * 1024 * 1024) throw new RangeError('LimitExceeded');
    return bytes;
  }
  function manualFormulaResultBytes(text, action, unavailable) {
    if (
      typeof wasm[action] !== 'function' ||
      typeof wasm.hwpx_edit_manual_formula_result_max_bytes !== 'function'
    )
      throw new Error(unavailable);
    const maxBytes = wasm.hwpx_edit_manual_formula_result_max_bytes();
    if (!Number.isInteger(maxBytes) || maxBytes <= 0 || maxBytes > 0xffffffff)
      throw new Error('InvalidManualFormulaResultLimit');
    const bytes = encodedText(text);
    if (bytes.length > maxBytes) throw new Error('LimitExceeded');
    return bytes;
  }
  function fieldLabels(section, paragraph) {
    ready();
    uint(section);
    uint(paragraph);
    if (typeof wasm.hwpx_edit_field_labels !== 'function')
      throw new Error('HwpxFieldEditAbiUnavailable');
    try {
      if (!wasm.hwpx_edit_field_labels(section, paragraph)) throw memory.error();
      return decodeFieldTargets(
        memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
      );
    } finally {
      wasm.hwpx_edit_output_free();
    }
  }
  function paragraphIds(suffix, args = []) {
    ready();
    args.forEach(uint);
    const action = wasm[`hwpx_edit_${suffix}`];
    if (typeof action !== 'function') throw new Error('HwpxParagraphFormatAbiUnavailable');
    try {
      if (!action(...args)) throw memory.error();
      const bytes = memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len());
      if (bytes.length % 4 || (suffix === 'paragraph_shape_id' && bytes.length !== 4))
        throw new Error('InvalidParagraphShapeIds');
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      return Array.from({ length: bytes.length / 4 }, (_, index) =>
        view.getUint32(index * 4, true),
      );
    } finally {
      wasm.hwpx_edit_output_free();
    }
  }
  const cellProperties = createCreatedCellPropertiesApi({
    wasm,
    memory,
    check: ready,
    prefix: 'hwpx_edit',
  });
  const documentInsert = createHwpxDocumentInsertApi({ wasm, memory, check: ready });
  return {
    ...createOriginalCellInsetsApi({ wasm, memory, check: ready, prefix: 'hwpx_edit' }),
    ...createOriginalTableDefaultInsetsApi({ wasm, memory, check: ready, prefix: 'hwpx_edit' }),
    ...createCreatedTableDefaultInsetsApi({ wasm, memory, check: ready, prefix: 'hwpx_edit' }),
    ...createOriginalCellVerticalAlignmentApi({ wasm, memory, check: ready, prefix: 'hwpx_edit' }),
    ...createPictureCropEditApi({ wasm, memory, check: ready, prefix: 'hwpx_edit' }),
    ...createHwpxChartLineAreaGroupingApi({ wasm, memory, check: ready }),
    ...createHwpxChartBarGroupingApi({ wasm, memory, check: ready }),
    ...createHwpxChartBarDirectionApi({ wasm, memory, check: ready }),
    ...createHwpxChartKind3DApi({ wasm, memory, check: ready }),
    ...createHwpxEquationDeletionApi({ wasm, memory, check: ready }),
    ...createHwpxTextboxInnerInsetsApi({ wasm, memory, check: ready }),
    ...createHwpxEquationColorApi({ wasm, memory, check: ready }),
    ...createHwpxTableCaptionLateralApi({ wasm, memory, check: ready }),
    ...createHwpxTableCaptionSideApi({ wasm, memory, check: ready }),
    ...createHwpxDrawingFillColorApi({ wasm, memory, check: ready }),
    ...createHwpxDrawingOutlineColorApi({ wasm, memory, check: ready }),
    ...createHwpxDrawingOutlineWidthApi({ wasm, memory, check: ready }),
    ...createHwpxDrawingOutlineStyleApi({ wasm, memory, check: ready }),
    ...createHwpxDrawingDeletionApi({ wasm, memory, check: ready }),
    ...createHwpxPictureDeletionApi({ wasm, memory, check: ready }),
    ...createHwpxChartKindApi({ wasm, memory, check: ready }),
    ...createHwpxChartRightAxisBoundsApi({ wasm, memory, check: ready }),
    ...createHwpxChartXYPointApi({ wasm, memory, check: ready }),
    ...createHwpxChartCategoryStructureApi({ wasm, memory, check: ready }),
    ...createHwpxChartSeriesStructureApi({ wasm, memory, check: ready }),
    ...createHwpxChartSeriesRenameApi({ wasm, memory, ready, uint, encodedText }),
    ...createHwpxChartTitleEditApi({ wasm, memory, ready, uint, encodedText }),
    ...createCreatedCellInsetsApi({ wasm, memory, ready, prefix: 'hwpx_edit' }),
    ...createChartObjectDeleteApi({ format: 'hwpx', wasm, memory, check: ready }),
    ...createHwpxTableDeleteApi({ wasm, memory, check: ready }),
    ...createGeneratedTableDeleteApi({ format: 'hwpx', wasm, memory, check: ready }),
    ...createPictureAnchoredResizeApi({ wasm, memory, check: ready, prefix: 'hwpx_edit' }),
    ...createPageRestartApi({ wasm, memory, check: ready, prefix: 'hwpx_edit' }),
    ...createOriginalCellVerticalAlignmentBatchApi({
      wasm,
      memory,
      check: ready,
      prefix: 'hwpx_edit',
    }),
    ...createCreatedCellPropertiesApi({ wasm, memory, check: ready, prefix: 'hwpx_edit' }),
    ...createObjectGeometryApi({ wasm, memory, check: ready, format: 'hwpx' }),
    ...createObjectOuterMarginsApi({ wasm, memory, check: ready }),
    ...createHwpxHyperlinkApi({ wasm, memory, check: ready }),
    ...createObjectBodyFlowApi({ wasm, memory, check: ready }),
    ...createLivePictureReplacementApi({
      format: 'hwpx',
      wasm,
      memory,
      check: ready,
      output(action) {
        try {
          if (action() !== 1) throw memory.error();
          return { bytes: memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()) };
        } finally {
          wasm.hwpx_edit_output_free();
        }
      },
    }),
    ...createPageSettingsEditApi({ wasm, memory, check: ready }),
    ...createCreatedTableGridApi({
      wasm,
      memory,
      check: ready,
      prefix: 'hwpx_edit',
      unavailable: 'HwpxCreatedTableGridAbiUnavailable',
    }),
    ...createHwpxReadScopeApi({ wasm, ready, uint, error: () => memory.error() }),
    ...createSourceTableGridApi({
      wasm,
      memory,
      check: ready,
      prefix: 'hwpx_edit',
      unavailable: 'HwpxSourceTableGridAbiUnavailable',
    }),
    ...createAtomicFormattingApi({ wasm, memory, check: ready, prefix: 'hwpx_edit' }),
    ...createIndependentTextApi({ wasm, memory, check: ready, prefix: 'hwpx_edit' }),
    ...createDocumentTextApi({ wasm, memory, check: ready, prefix: 'hwpx_edit' }),
    ...documentInsert,
    ...createLiveImageInsertApi({ wasm, memory, check: ready }),
    ...createHwpxInlineObjectInsertApi({ wasm, memory, check: ready }),
    ...createHwpxControlInsertApi({ wasm, memory, check: ready }),
    ...createHwpxFieldRemoveApi({ wasm, memory, check: ready }),
    ...createHwpxParagraphMoveApi({ wasm, memory, check: ready }),
    ...createHwpxNoteCreateApi({ wasm, memory, check: ready }),
    ...createHwpxNoteDeleteApi({ wasm, memory, check: ready }),
    ...createSourceTableCellMergeApi({ wasm, memory, check: ready, documentInsert }),
    ...createSourceTableCellSplitApi({ wasm, memory, check: ready, documentInsert }),
    ...createParagraphBreakApi({
      wasm,
      memory,
      check: ready,
      uint,
      prefix: 'hwpx_edit',
      endAsCount: true,
      unavailable: 'HwpxParagraphBreakAbiUnavailable',
    }),
    paragraphShapeIds() {
      return paragraphIds('paragraph_shape_ids');
    },
    paragraphNeighbors(section) {
      const values = paragraphIds('paragraph_neighbors', [section]);
      if (values.length < 2 || values[0] < 1 || values[1] !== values.length - 2)
        throw new Error('InvalidParagraphNeighbors');
      const firstParagraph = values[0],
        next = values.slice(2);
      for (const [index, value] of next.entries())
        if (
          value !== 0 &&
          (value <= firstParagraph + index || value >= firstParagraph + next.length)
        )
          throw new Error('InvalidParagraphNeighbors');
      return { firstParagraph, next: next.map((value) => (value === 0 ? null : value)) };
    },
    paragraphShapeRefs(section) {
      const values = paragraphIds('paragraph_shape_refs', [section]);
      if (values.length < 2 || values[0] < 1 || values[1] !== values.length - 2)
        throw new Error('InvalidParagraphShapeIds');
      return { firstParagraph: values[0], ids: values.slice(2) };
    },
    paragraphShapeId(section, paragraph) {
      return paragraphIds('paragraph_shape_id', [section, paragraph])[0];
    },
    setParagraphFormat({ section, paragraph, paraShapeId }) {
      ready();
      [section, paragraph, paraShapeId].forEach(uint);
      if (typeof wasm.hwpx_edit_set_paragraph_format !== 'function')
        throw new Error('HwpxParagraphFormatAbiUnavailable');
      if (!wasm.hwpx_edit_set_paragraph_format(section, paragraph, paraShapeId))
        throw memory.error();
    },
    setParagraphAlignment({ section, paragraph, alignment }) {
      ready();
      [section, paragraph].forEach(uint);
      const value = [
        'LEFT',
        'RIGHT',
        'CENTER',
        'JUSTIFY',
        'DISTRIBUTE',
        'DISTRIBUTE_SPACE',
      ].indexOf(alignment);
      if (value < 0) throw new RangeError('InvalidParagraphAlignment');
      if (typeof wasm.hwpx_edit_set_paragraph_alignment !== 'function')
        throw new Error('HwpxParagraphAlignmentAbiUnavailable');
      if (!wasm.hwpx_edit_set_paragraph_alignment(section, paragraph, value)) throw memory.error();
    },
    setParagraphMargins({ section, paragraph, margins }) {
      ready();
      [section, paragraph].forEach(uint);
      const args = paragraphMarginArgs(margins);
      if (typeof wasm.hwpx_edit_set_paragraph_margins !== 'function')
        throw new Error('HwpxParagraphMarginsAbiUnavailable');
      if (!wasm.hwpx_edit_set_paragraph_margins(section, paragraph, ...args)) throw memory.error();
    },
    setParagraphSpacing({ section, paragraph, type, value }) {
      ready();
      [section, paragraph].forEach(uint);
      const args = paragraphSpacingArgs(type, value);
      if (typeof wasm.hwpx_edit_set_paragraph_spacing !== 'function')
        throw new Error('HwpxParagraphSpacingAbiUnavailable');
      if (!wasm.hwpx_edit_set_paragraph_spacing(section, paragraph, ...args)) throw memory.error();
    },
    ...createHistoryApi({
      wasm,
      memory,
      check: ready,
      uint,
      prefix: 'hwpx_edit',
      unavailable: 'HwpxHistoryAbiUnavailable',
    }),
    canEditOutsideField(section, paragraph, startUnit, endUnit) {
      ready();
      [section, paragraph, startUnit, endUnit].forEach(uint);
      if (typeof wasm.hwpx_edit_can_edit_outside_field !== 'function')
        throw new Error('HwpxOutsideFieldQueryAbiUnavailable');
      const result = wasm.hwpx_edit_can_edit_outside_field(section, paragraph, startUnit, endUnit);
      if (result > 1) throw memory.error();
      return result === 1;
    },
    createdTableHostMode(section, anchored = false) {
      ready();
      uint(section);
      if (typeof anchored !== 'boolean') throw new TypeError('InvalidCreatedTableHostMode');
      if (typeof wasm.hwpx_edit_created_table_host_mode !== 'function') return false;
      const result = wasm.hwpx_edit_created_table_host_mode(section, Number(anchored));
      if (result > 1) throw memory.error();
      return result === 1;
    },
    createdTableFieldLabelMode(section) {
      ready();
      uint(section);
      if (typeof wasm.hwpx_edit_created_table_field_label_mode !== 'function') return false;
      const result = wasm.hwpx_edit_created_table_field_label_mode(section);
      if (result > 1) throw memory.error();
      return result === 1;
    },
    canEdit(section, paragraph) {
      ready();
      uint(section);
      uint(paragraph);
      const result = wasm.hwpx_edit_can_edit(section, paragraph);
      if (result > 1) throw memory.error();
      return result === 1;
    },
    canSplitParagraph({ section, paragraph, atUnit, endUnit = atUnit }) {
      ready();
      [section, paragraph, atUnit, endUnit].forEach(uint);
      if (endUnit < atUnit) throw new RangeError('InvalidTextPosition');
      if (typeof wasm.hwpx_edit_can_split !== 'function')
        throw new Error('HwpxSplitQueryAbiUnavailable');
      const result = wasm.hwpx_edit_can_split(section, paragraph, atUnit, endUnit - atUnit);
      if (result > 1) throw memory.error();
      return result === 1;
    },
    supportsAnchoredSplitQuery() {
      return typeof wasm.hwpx_edit_can_split_anchored === 'function';
    },
    canSplitParagraphAnchored({ section, paragraph, atUnit, endUnit = atUnit }) {
      ready();
      [section, paragraph, atUnit, endUnit].forEach(uint);
      if (endUnit < atUnit) throw new RangeError('InvalidTextPosition');
      if (typeof wasm.hwpx_edit_can_split_anchored !== 'function')
        throw new Error('HwpxAnchoredSplitQueryAbiUnavailable');
      const result = wasm.hwpx_edit_can_split_anchored(
        section,
        paragraph,
        atUnit,
        endUnit - atUnit,
      );
      if (result > 1) throw memory.error();
      return result === 1;
    },
    open(data, options = {}) {
      ready();
      if (!options || typeof options !== 'object' || Array.isArray(options))
        throw new TypeError('InvalidEditorOptions');
      const allow =
        options.allowObservedChartOleDeviations === undefined
          ? false
          : options.allowObservedChartOleDeviations;
      if (typeof allow !== 'boolean') throw new TypeError('InvalidChartOlePolicy');
      if (allow && typeof wasm.hwpx_edit_open_with_chart_ole_policy !== 'function')
        throw new Error('HwpxChartOlePolicyAbiUnavailable');
      const bytes = inputBytes(data);
      if (bytes.length > 64 * 1024 * 1024) throw new RangeError('LimitExceeded');
      memory.withBytes(bytes, (ptr, size) => {
        const result = allow
          ? wasm.hwpx_edit_open_with_chart_ole_policy(ptr, size, 1)
          : wasm.hwpx_edit_open(ptr, size);
        if (!result) throw memory.error();
      });
      return { sectionCount: wasm.hwpx_edit_section_count() };
    },
    splice(section, paragraph, start, deleted, text) {
      ready();
      [section, paragraph, start, deleted].forEach(uint);
      const bytes = encodedText(text);
      memory.withBytes(bytes, (ptr, size) => {
        if (!wasm.hwpx_edit_splice(section, paragraph, start, deleted, ptr, size))
          throw memory.error();
      });
    },
    splitParagraph({ section, paragraph, atUnit, endUnit = atUnit }) {
      ready();
      [section, paragraph, atUnit, endUnit].forEach(uint);
      if (endUnit < atUnit) throw new RangeError('InvalidTextPosition');
      if (typeof wasm.hwpx_edit_split !== 'function')
        throw new Error('HwpxStructureAbiUnavailable');
      if (!wasm.hwpx_edit_split(section, paragraph, atUnit, endUnit - atUnit)) throw memory.error();
    },
    splitParagraphAnchored({ section, paragraph, atUnit, endUnit = atUnit }) {
      ready();
      [section, paragraph, atUnit, endUnit].forEach(uint);
      if (endUnit < atUnit) throw new RangeError('InvalidTextPosition');
      if (typeof wasm.hwpx_edit_split_anchored !== 'function')
        throw new Error('HwpxStructureAbiUnavailable');
      if (!wasm.hwpx_edit_split_anchored(section, paragraph, atUnit, endUnit - atUnit))
        throw memory.error();
    },
    mergeParagraph({ section, paragraph }) {
      ready();
      [section, paragraph].forEach(uint);
      if (typeof wasm.hwpx_edit_merge !== 'function')
        throw new Error('HwpxStructureAbiUnavailable');
      if (!wasm.hwpx_edit_merge(section, paragraph)) throw memory.error();
    },
    mergeParagraphPair({ section, paragraph, rightParagraph }) {
      ready();
      [section, paragraph, rightParagraph].forEach(uint);
      if (typeof wasm.hwpx_edit_merge_pair !== 'function')
        throw new Error('HwpxStructureAbiUnavailable');
      if (!wasm.hwpx_edit_merge_pair(section, paragraph, rightParagraph)) throw memory.error();
    },
    setCharacterFormat({ section, paragraph, startUnit, endUnit, charShapeId }) {
      ready();
      [section, paragraph, startUnit, endUnit, charShapeId].forEach(uint);
      if (endUnit < startUnit) throw new RangeError('InvalidTextPosition');
      if (typeof wasm.hwpx_edit_set_character_format !== 'function')
        throw new Error('HwpxCharacterFormatAbiUnavailable');
      if (!wasm.hwpx_edit_set_character_format(section, paragraph, startUnit, endUnit, charShapeId))
        throw memory.error();
    },
    setCharacterProperties({ section, paragraph, startUnit, endUnit, properties }) {
      ready();
      [section, paragraph, startUnit, endUnit].forEach(uint);
      if (endUnit < startUnit) throw new RangeError('InvalidTextPosition');
      const args = characterPropertyArgs(properties);
      if (typeof wasm.hwpx_edit_set_character_properties !== 'function')
        throw new Error('HwpxCharacterPropertiesAbiUnavailable');
      if (!wasm.hwpx_edit_set_character_properties(section, paragraph, startUnit, endUnit, ...args))
        throw memory.error();
    },
    replaceParagraphRangesWithFontName({ ranges, text, language, name, properties }) {
      ready();
      const bytes = encodeCharacterRanges(ranges),
        inserted = encodeParagraphReplacement(text),
        font = characterFontNameArgs(language, name);
      const args = properties === undefined ? null : characterPropertyArgs(properties);
      const action = args
        ? wasm.hwpx_edit_replace_paragraph_ranges_font_name_properties
        : wasm.hwpx_edit_replace_paragraph_ranges_font_name;
      if (typeof action !== 'function')
        throw new Error(
          args
            ? 'HwpxNamedFontPropertyReplacementAbiUnavailable'
            : 'HwpxNamedFontReplacementAbiUnavailable',
        );
      memory.withBytes(bytes, (ptr, size) =>
        memory.withBytes(inserted, (tp, ts) =>
          memory.withBytes(font.bytes, (np, ns) => {
            if (!action(ptr, size, tp, ts, font.language, np, ns, ...(args ?? [])))
              throw memory.error();
          }),
        ),
      );
    },
    /** A selection that may hold objects, notes and whole fields, unlike the text edits. */
    /** Each group is a list of neighbouring ranges that becomes one empty paragraph. */
    emptyParagraphGroups(groups) {
      ready();
      const bytes = encodeCharacterRanges(groups.flat()),
        counts = new Uint8Array(Uint32Array.from(groups, (group) => group.length).buffer);
      if (typeof wasm.hwpx_edit_empty_paragraph_groups !== 'function')
        throw new Error('ParagraphGroupAbiUnavailable');
      memory.withBytes(bytes, (ptr, size) =>
        memory.withBytes(counts, (cp, cs) => {
          if (!wasm.hwpx_edit_empty_paragraph_groups(ptr, size, cp, cs)) throw memory.error();
        }),
      );
    },
    replaceObjectRanges({ ranges, text, language, name, properties }) {
      ready();
      const bytes = encodeCharacterRanges(ranges),
        inserted = encodeParagraphReplacement(text),
        font =
          language === undefined && name === undefined
            ? { language: 0, bytes: new Uint8Array() }
            : characterFontNameArgs(language, name),
        style = properties === undefined ? [0, 0, 0, 0] : characterPropertyArgs(properties);
      if (typeof wasm.hwpx_edit_replace_object_ranges !== 'function')
        throw new Error('HwpxObjectRangeReplacementAbiUnavailable');
      memory.withBytes(bytes, (ptr, size) =>
        memory.withBytes(inserted, (tp, ts) =>
          memory.withBytes(font.bytes, (np, ns) => {
            const done = wasm.hwpx_edit_replace_object_ranges(
              ptr,
              size,
              tp,
              ts,
              font.language,
              np,
              ns,
              ...style,
            );
            if (!done) throw memory.error();
          }),
        ),
      );
    },
    /** The same edit with a look for the runs and lines of the text, as `pasteLook` writes it. */
    replaceStyledRanges({ ranges, text, look }) {
      ready();
      const action = wasm.hwpx_edit_replace_styled_ranges;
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
      ready();
      const bytes = encodeCharacterRanges(ranges),
        inserted = encodeParagraphReplacement(text);
      const args = properties === undefined ? null : characterPropertyArgs(properties);
      const action = args
        ? wasm.hwpx_edit_replace_paragraph_ranges_properties
        : wasm.hwpx_edit_replace_paragraph_ranges;
      if (typeof action !== 'function')
        throw new Error(
          args ? 'HwpxPropertyReplacementAbiUnavailable' : 'HwpxParagraphReplacementAbiUnavailable',
        );
      memory.withBytes(bytes, (ptr, size) =>
        memory.withBytes(inserted, (tp, ts) => {
          if (!action(ptr, size, tp, ts, ...(args ?? []))) throw memory.error();
        }),
      );
    },
    setCharacterStrikeRanges({ ranges, enabled }) {
      ready();
      const bytes = encodeCharacterRanges(ranges);
      if (typeof enabled !== 'boolean') throw new TypeError('InvalidCharacterProperties');
      if (typeof wasm.hwpx_edit_set_character_strike_ranges !== 'function')
        throw new Error('HwpxCharacterStrikeRangesAbiUnavailable');
      memory.withBytes(bytes, (ptr, size) => {
        if (!wasm.hwpx_edit_set_character_strike_ranges(ptr, size, Number(enabled)))
          throw memory.error();
      });
    },
    setCharacterUnderlineRanges({ ranges, kind }) {
      ready();
      const bytes = encodeCharacterRanges(ranges),
        value = characterUnderlineArg(kind);
      if (typeof wasm.hwpx_edit_set_character_underline_ranges !== 'function')
        throw new Error('HwpxCharacterUnderlineRangesAbiUnavailable');
      memory.withBytes(bytes, (ptr, size) => {
        if (!wasm.hwpx_edit_set_character_underline_ranges(ptr, size, value)) throw memory.error();
      });
    },
    setCharacterPropertiesRanges({ ranges, properties }) {
      ready();
      const bytes = encodeCharacterRanges(ranges);
      const args = characterPropertyArgs(properties);
      if (typeof wasm.hwpx_edit_set_character_properties_ranges !== 'function')
        throw new Error('HwpxCharacterPropertiesRangesAbiUnavailable');
      memory.withBytes(bytes, (ptr, size) => {
        if (!wasm.hwpx_edit_set_character_properties_ranges(ptr, size, ...args))
          throw memory.error();
      });
    },
    setCharacterFontNameRanges({ ranges, language, name }) {
      ready();
      const bytes = encodeCharacterRanges(ranges),
        args = characterFontNameArgs(language, name);
      if (typeof wasm.hwpx_edit_set_character_font_name_ranges !== 'function')
        throw new Error('HwpxCharacterFontNameRangesAbiUnavailable');
      memory.withBytes(bytes, (ptr, size) =>
        memory.withBytes(args.bytes, (namePtr, nameSize) => {
          if (
            !wasm.hwpx_edit_set_character_font_name_ranges(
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
      ready();
      const bytes = encodeCharacterRanges(ranges),
        args = characterFontArgs(language, fontId);
      if (typeof wasm.hwpx_edit_set_character_font_ranges !== 'function')
        throw new Error('HwpxCharacterFontRangesAbiUnavailable');
      memory.withBytes(bytes, (ptr, size) => {
        if (!wasm.hwpx_edit_set_character_font_ranges(ptr, size, ...args)) throw memory.error();
      });
    },
    setCharacterTextColorRanges({ ranges, color }) {
      ready();
      const bytes = encodeCharacterRanges(ranges),
        value = characterColorArg(color);
      if (typeof wasm.hwpx_edit_set_character_text_color_ranges !== 'function')
        throw new Error('HwpxCharacterTextColorRangesAbiUnavailable');
      memory.withBytes(bytes, (ptr, size) => {
        if (!wasm.hwpx_edit_set_character_text_color_ranges(ptr, size, value)) throw memory.error();
      });
    },
    setCharacterShadeRanges({ ranges, color }) {
      ready();
      const bytes = encodeCharacterRanges(ranges),
        args = characterShadeArgs(color);
      if (typeof wasm.hwpx_edit_set_character_shade_ranges !== 'function')
        throw new Error('HwpxCharacterShadeRangesAbiUnavailable');
      memory.withBytes(bytes, (ptr, size) => {
        if (!wasm.hwpx_edit_set_character_shade_ranges(ptr, size, ...args)) throw memory.error();
      });
    },
    setCharacterEffectRanges({ ranges, effect, enabled, exclusive = false }) {
      ready();
      const bytes = encodeCharacterRanges(ranges),
        args = characterEffectArgs(effect, enabled);
      const method = characterEffectMode(exclusive)
        ? wasm.hwpx_edit_set_character_effect_ranges_exclusive
        : wasm.hwpx_edit_set_character_effect_ranges;
      if (typeof method !== 'function')
        throw new Error(
          exclusive
            ? 'HwpxCharacterEffectRangesExclusiveAbiUnavailable'
            : 'HwpxCharacterEffectRangesAbiUnavailable',
        );
      memory.withBytes(bytes, (ptr, size) => {
        if (!method(ptr, size, ...args)) throw memory.error();
      });
    },
    setCharacterOutlineRanges({ ranges, kind }) {
      ready();
      const bytes = encodeCharacterRanges(ranges),
        value = characterOutlineArg(kind);
      if (typeof wasm.hwpx_edit_set_character_outline_ranges !== 'function')
        throw new Error('HwpxCharacterOutlineRangesAbiUnavailable');
      memory.withBytes(bytes, (ptr, size) => {
        if (!wasm.hwpx_edit_set_character_outline_ranges(ptr, size, value)) throw memory.error();
      });
    },
    setCharacterStrike({ section, paragraph, startUnit, endUnit, enabled }) {
      ready();
      [section, paragraph, startUnit, endUnit].forEach(uint);
      if (endUnit < startUnit) throw new RangeError('InvalidTextPosition');
      if (typeof enabled !== 'boolean') throw new TypeError('InvalidCharacterProperties');
      if (typeof wasm.hwpx_edit_set_character_strike !== 'function')
        throw new Error('HwpxCharacterStrikeAbiUnavailable');
      if (
        !wasm.hwpx_edit_set_character_strike(
          section,
          paragraph,
          startUnit,
          endUnit,
          Number(enabled),
        )
      )
        throw memory.error();
    },
    setCharacterUnderline({ section, paragraph, startUnit, endUnit, kind }) {
      ready();
      [section, paragraph, startUnit, endUnit].forEach(uint);
      if (endUnit < startUnit) throw new RangeError('InvalidTextPosition');
      const value = characterUnderlineArg(kind);
      if (typeof wasm.hwpx_edit_set_character_underline !== 'function')
        throw new Error('HwpxCharacterUnderlineAbiUnavailable');
      if (!wasm.hwpx_edit_set_character_underline(section, paragraph, startUnit, endUnit, value))
        throw memory.error();
    },
    setCharacterStrikeColor({ section, paragraph, startUnit, endUnit, color }) {
      ready();
      [section, paragraph, startUnit, endUnit].forEach(uint);
      if (endUnit < startUnit) throw new RangeError('InvalidTextPosition');
      const value = characterColorArg(color);
      if (typeof wasm.hwpx_edit_set_character_strike_color !== 'function')
        throw new Error('HwpxCharacterStrikeColorAbiUnavailable');
      if (!wasm.hwpx_edit_set_character_strike_color(section, paragraph, startUnit, endUnit, value))
        throw memory.error();
    },
    setCharacterUnderlineColor({ section, paragraph, startUnit, endUnit, color }) {
      ready();
      [section, paragraph, startUnit, endUnit].forEach(uint);
      if (endUnit < startUnit) throw new RangeError('InvalidTextPosition');
      const value = characterColorArg(color);
      if (typeof wasm.hwpx_edit_set_character_underline_color !== 'function')
        throw new Error('HwpxCharacterUnderlineColorAbiUnavailable');
      if (
        !wasm.hwpx_edit_set_character_underline_color(section, paragraph, startUnit, endUnit, value)
      )
        throw memory.error();
    },
    setCharacterFont({ section, paragraph, startUnit, endUnit, language, fontId }) {
      ready();
      for (const [name, value] of Object.entries({ section, paragraph, startUnit, endUnit })) {
        if (!Number.isInteger(value) || value < 0 || value > 0xffffffff)
          throw new RangeError(`Invalid ${name}`);
      }
      if (endUnit < startUnit) throw new RangeError('InvalidTextPosition');
      const args = characterFontArgs(language, fontId);
      if (typeof wasm.hwpx_edit_set_character_font !== 'function')
        throw new Error('HwpxCharacterFontAbiUnavailable');
      if (!wasm.hwpx_edit_set_character_font(section, paragraph, startUnit, endUnit, ...args))
        throw memory.error();
    },
    setCharacterFontName({ section, paragraph, startUnit, endUnit, language, name }) {
      ready();
      for (const [key, value] of Object.entries({ section, paragraph, startUnit, endUnit })) {
        if (!Number.isInteger(value) || value < 0 || value > 0xffffffff)
          throw new RangeError(`Invalid ${key}`);
      }
      if (endUnit < startUnit) throw new RangeError('InvalidTextPosition');
      const args = characterFontNameArgs(language, name);
      if (typeof wasm.hwpx_edit_set_character_font_name !== 'function')
        throw new Error('HwpxCharacterFontNameAbiUnavailable');
      memory.withBytes(args.bytes, (ptr, size) => {
        if (
          !wasm.hwpx_edit_set_character_font_name(
            section,
            paragraph,
            startUnit,
            endUnit,
            args.language,
            ptr,
            size,
          )
        )
          throw memory.error();
      });
    },
    spliceWithCharacterProperties(input) {
      ready();
      const { positions, bytes } = textTransactionArgs(input);
      const properties = characterPropertyArgs(input.properties);
      const mode = input.textMode ?? 'plain';
      if (!['plain', 'anchored', 'field'].includes(mode)) throw new RangeError('InvalidTextKind');
      const begin = input.beginElement ?? 0;
      uint(begin);
      const action =
        mode === 'plain'
          ? wasm.hwpx_edit_splice_character_properties
          : wasm.hwpx_edit_splice_character_properties_protected;
      if (typeof action !== 'function') throw new Error('HwpxCharacterPropertyTextAbiUnavailable');
      memory.withBytes(bytes, (ptr, size) => {
        const extra = mode === 'plain' ? [] : [mode === 'anchored' ? 1 : 2, begin];
        if (!action(...positions, ptr, size, ...properties, ...extra)) throw memory.error();
      });
    },
    spliceWithFontName(input) {
      ready();
      const { positions, bytes, font } = namedFontTextArgs(input);
      const mode = input.textMode ?? 'plain',
        begin = input.beginElement ?? 0;
      if (!['plain', 'anchored', 'field'].includes(mode)) throw new RangeError('InvalidTextKind');
      uint(begin);
      const properties =
        input.properties === undefined ? null : characterPropertyArgs(input.properties);
      const action = properties
        ? wasm.hwpx_edit_splice_font_name_properties
        : mode === 'plain'
          ? wasm.hwpx_edit_splice_font_name
          : wasm.hwpx_edit_splice_font_name_protected;
      if (typeof action !== 'function')
        throw new Error(
          properties
            ? 'HwpxNamedFontPropertyTextAbiUnavailable'
            : 'HwpxNamedFontTextAbiUnavailable',
        );
      memory.withBytes(bytes, (ptr, size) =>
        memory.withBytes(font.bytes, (namePtr, nameSize) => {
          const extra = properties
            ? [...properties, mode === 'plain' ? 0 : mode === 'anchored' ? 1 : 2, begin]
            : mode === 'plain'
              ? []
              : [mode === 'anchored' ? 1 : 2, begin];
          if (!action(...positions, ptr, size, font.language, namePtr, nameSize, ...extra))
            throw memory.error();
        }),
      );
    },
    setCharacterTextColor({ section, paragraph, startUnit, endUnit, color }) {
      ready();
      [section, paragraph, startUnit, endUnit].forEach(uint);
      if (endUnit < startUnit) throw new RangeError('InvalidTextPosition');
      const value = characterColorArg(color);
      if (typeof wasm.hwpx_edit_set_character_text_color !== 'function')
        throw new Error('HwpxCharacterTextColorAbiUnavailable');
      if (!wasm.hwpx_edit_set_character_text_color(section, paragraph, startUnit, endUnit, value))
        throw memory.error();
    },
    setCharacterShade({ section, paragraph, startUnit, endUnit, color }) {
      ready();
      [section, paragraph, startUnit, endUnit].forEach(uint);
      if (endUnit < startUnit) throw new RangeError('InvalidTextPosition');
      const args = characterShadeArgs(color);
      if (typeof wasm.hwpx_edit_set_character_shade !== 'function')
        throw new Error('HwpxCharacterShadeAbiUnavailable');
      if (!wasm.hwpx_edit_set_character_shade(section, paragraph, startUnit, endUnit, ...args))
        throw memory.error();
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
      ready();
      [section, paragraph, startUnit, endUnit].forEach(uint);
      if (endUnit < startUnit) throw new RangeError('InvalidTextPosition');
      const args = characterEffectArgs(effect, enabled);
      const method = characterEffectMode(exclusive)
        ? wasm.hwpx_edit_set_character_effect_exclusive
        : wasm.hwpx_edit_set_character_effect;
      if (typeof method !== 'function')
        throw new Error(
          exclusive
            ? 'HwpxCharacterEffectExclusiveAbiUnavailable'
            : 'HwpxCharacterEffectAbiUnavailable',
        );
      if (!method(section, paragraph, startUnit, endUnit, ...args)) throw memory.error();
    },
    setCharacterOutline({ section, paragraph, startUnit, endUnit, kind }) {
      ready();
      [section, paragraph, startUnit, endUnit].forEach(uint);
      if (endUnit < startUnit) throw new RangeError('InvalidTextPosition');
      const value = characterOutlineArg(kind);
      if (typeof wasm.hwpx_edit_set_character_outline !== 'function')
        throw new Error('HwpxCharacterOutlineAbiUnavailable');
      if (!wasm.hwpx_edit_set_character_outline(section, paragraph, startUnit, endUnit, value))
        throw memory.error();
    },
    setCellStyles(input) {
      ready();
      const value = validateCellStyles(input),
        borders = encodeCellBorderPatches(value.borders),
        fills = encodeCellFills(value.fills);
      if (Object.hasOwn(value, 'diagonals')) {
        if (typeof wasm.hwpx_edit_set_cell_styles_v2 !== 'function')
          throw Error('CellDiagonalAbiUnavailable');
        const diagonals = encodeCellDiagonals(value.diagonals);
        memory.withBytes(borders, (borderPtr, borderLength) =>
          memory.withBytes(fills, (fillPtr, fillLength) =>
            memory.withBytes(diagonals, (diagonalPtr, diagonalLength) => {
              if (
                !wasm.hwpx_edit_set_cell_styles_v2(
                  borderPtr,
                  borderLength,
                  fillPtr,
                  fillLength,
                  diagonalPtr,
                  diagonalLength,
                )
              )
                throw memory.error();
            }),
          ),
        );
        return;
      }
      if (typeof wasm.hwpx_edit_set_cell_styles !== 'function')
        throw Error('CellStylesAbiUnavailable');
      memory.withBytes(borders, (borderPtr, borderLength) =>
        memory.withBytes(fills, (fillPtr, fillLength) => {
          if (!wasm.hwpx_edit_set_cell_styles(borderPtr, borderLength, fillPtr, fillLength))
            throw memory.error();
        }),
      );
    },
    setCellFills(input) {
      ready();
      const values = validateCellFills(input),
        bytes = encodeCellFills(values);
      if (typeof wasm.hwpx_edit_set_cell_fills !== 'function')
        throw Error('CellFillBatchAbiUnavailable');
      memory.withBytes(bytes, (ptr, length) => {
        if (!wasm.hwpx_edit_set_cell_fills(ptr, length)) throw memory.error();
      });
    },
    setCellAppearance(input) {
      ready();
      const value = validateCellAppearance(input),
        bytes = encodeCellBorders(value.cells),
        bg = value.background;
      if (typeof wasm.hwpx_edit_set_cell_appearance !== 'function')
        throw Error('HwpxCellAppearanceAbiUnavailable');
      memory.withBytes(bytes, (ptr, size) => {
        if (
          !wasm.hwpx_edit_set_cell_appearance(
            ptr,
            size,
            bg ? 1 : 0,
            bg?.section ?? 0,
            bg?.tableNode ?? 0,
            bg?.listNode ?? 0,
            bg?.color ?? 0,
          )
        )
          throw memory.error();
      });
    },
    setCellBorders(cells) {
      ready();
      const bytes = encodeCellBorders(cells);
      if (typeof wasm.hwpx_edit_set_cell_borders !== 'function')
        throw Error('HwpxCellBorderBatchAbiUnavailable');
      memory.withBytes(bytes, (ptr, size) => {
        if (!wasm.hwpx_edit_set_cell_borders(ptr, size)) throw memory.error();
      });
    },
    setCellBorder(input) {
      ready();
      const value = validateCellBorder(input);
      if (typeof wasm.hwpx_edit_set_cell_border !== 'function')
        throw new Error('HwpxCellBorderAbiUnavailable');
      if (
        !wasm.hwpx_edit_set_cell_border(
          value.section,
          value.tableNode,
          value.listNode,
          value.edges,
          cellBorderStyleCode(value.style),
          value.width,
          value.color,
        )
      )
        throw memory.error();
    },
    setCellBackground(input) {
      ready();
      const value = validateCellBackground(input);
      if (typeof wasm.hwpx_edit_set_cell_background !== 'function')
        throw new Error('HwpxCellBackgroundAbiUnavailable');
      if (
        !wasm.hwpx_edit_set_cell_background(
          value.section,
          value.tableNode,
          value.listNode,
          value.color,
        )
      )
        throw memory.error();
    },
    setCellSize({ section, listNode, width, height }) {
      ready();
      [section, listNode, width, height].forEach(uint);
      if (typeof wasm.hwpx_edit_set_cell_size !== 'function')
        throw new Error('HwpxCellSizeAbiUnavailable');
      if (!wasm.hwpx_edit_set_cell_size(section, listNode, width, height)) throw memory.error();
    },
    setCellSizes(cells) {
      ready();
      const bytes = encodeCellSizes(cells);
      if (typeof wasm.hwpx_edit_set_cell_sizes !== 'function')
        throw new Error('HwpxCellSizeBatchAbiUnavailable');
      memory.withBytes(bytes, (ptr, size) => {
        if (!wasm.hwpx_edit_set_cell_sizes(ptr, size)) throw memory.error();
      });
    },
    setPictureDimensions({ section, pictureNode, display, original, current }) {
      ready();
      [section, pictureNode].forEach(uint);
      let mask = 0;
      const values = [];
      for (const [index, pair] of [display, original, current].entries()) {
        if (pair === undefined || pair === null) {
          values.push(0, 0);
          continue;
        }
        if (!Array.isArray(pair) || pair.length !== 2)
          throw new TypeError('InvalidPictureDimensionPair');
        const width = pair[0],
          height = pair[1];
        uint(width);
        uint(height);
        mask |= 1 << index;
        values.push(width, height);
      }
      if (typeof wasm.hwpx_edit_set_picture_dimensions !== 'function')
        throw new Error('HwpxPictureDimensionsAbiUnavailable');
      if (!wasm.hwpx_edit_set_picture_dimensions(section, pictureNode, mask, ...values))
        throw memory.error();
    },
    resizePicture({ section, pictureNode, width, height }) {
      ready();
      [section, pictureNode, width, height].forEach(uint);
      if (width === 0 || height === 0) throw new RangeError('InvalidResizeAxisSize');
      if (typeof wasm.hwpx_edit_resize_picture !== 'function')
        throw new Error('HwpxPictureResizeAbiUnavailable');
      if (!wasm.hwpx_edit_resize_picture(section, pictureNode, width, height)) throw memory.error();
    },
    groupedPictureResizeAvailable(section, pictureNode) {
      ready();
      [section, pictureNode].forEach(uint);
      if (typeof wasm.hwpx_edit_group_picture_resize_available !== 'function')
        throw new Error('HwpxGroupedPictureResizeAbiUnavailable');
      if (!wasm.hwpx_edit_group_picture_resize_available(section, pictureNode))
        throw memory.error();
      return true;
    },
    characterShapeIds() {
      ready();
      if (typeof wasm.hwpx_edit_character_shape_ids !== 'function')
        throw new Error('HwpxCharacterFormatAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_character_shape_ids()) throw memory.error();
        const bytes = memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len());
        if (bytes.length % 4 !== 0) throw new Error('InvalidCharacterShapeIds');
        const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        return Array.from({ length: bytes.length / 4 }, (_, index) =>
          view.getUint32(index * 4, true),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    /** Names the header resources as they are now. Null while nothing vouches for them. */
    displayResourceKey() {
      ready();
      if (typeof wasm.hwpx_edit_display_resource_receipt_v1 !== 'function') return null;
      try {
        if (!wasm.hwpx_edit_display_resource_receipt_v1()) return null;
        const bytes = memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len());
        const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        if (bytes.length !== 24 || view.getUint32(0, true) !== 1 || view.getUint32(4, true) !== 1)
          return null;
        return `${view.getBigUint64(8, true)}:${view.getBigUint64(16, true)}`;
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    paragraphShapes(options) {
      ready();
      const query =
        options?.forLayout === true && typeof wasm.hwpx_edit_paragraph_layout_shapes === 'function'
          ? wasm.hwpx_edit_paragraph_layout_shapes
          : wasm.hwpx_edit_paragraph_shapes;
      if (typeof query !== 'function') throw new Error('HwpxParagraphShapesAbiUnavailable');
      try {
        if (!query()) throw memory.error();
        return decodeHwpxParagraphShapes(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    ...(typeof wasm.hwpx_edit_character_border_sources === 'function' && {
      characterBorderSources() {
        ready();
        try {
          if (!wasm.hwpx_edit_character_border_sources()) throw memory.error();
          return decodeHwpxParagraphBorders(
            memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
          );
        } finally {
          wasm.hwpx_edit_output_free();
        }
      },
    }),
    ...(typeof wasm.hwpx_edit_paragraph_border_sources === 'function' && {
      paragraphBorderSources() {
        ready();
        try {
          if (!wasm.hwpx_edit_paragraph_border_sources()) throw memory.error();
          return decodeHwpxParagraphBorders(
            memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
          );
        } finally {
          wasm.hwpx_edit_output_free();
        }
      },
    }),
    writeParagraphBulletDefinition(edit, section = 0, paragraph = 0) {
      ready();
      uint(section);
      uint(paragraph);
      checkedBulletDefinitionEdit(edit);
      if (typeof wasm.hwpx_edit_bullet_definition_write !== 'function')
        throw Error('BulletDefinitionWriteAbiUnavailable');
      const bytes = new TextEncoder().encode(JSON.stringify({ ...edit, section, paragraph }));
      return memory.withBytes(bytes, (ptr, len) => {
        const status = wasm.hwpx_edit_bullet_definition_write(ptr, len);
        if (status === 1) return true;
        if (status === 2) return false;
        throw memory.error();
      });
    },
    paragraphBulletDefinitions() {
      ready();
      if (typeof wasm.hwpx_edit_bullet_definitions !== 'function')
        return { state: 'unavailable', reason: 'ParagraphBulletDefinitionsAbiUnavailable' };
      try {
        if (!wasm.hwpx_edit_bullet_definitions()) throw memory.error();
        return decodeParagraphBulletDefinitions(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    paragraphNumberingSource() {
      ready();
      if (typeof wasm.hwpx_edit_paragraph_numbering_source !== 'function') return null;
      try {
        if (!wasm.hwpx_edit_paragraph_numbering_source()) throw memory.error();
        const bytes = memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len());
        return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    characterShapes(options) {
      ready();
      const withSpace =
        options?.includeFontSpace === true &&
        typeof wasm.hwpx_edit_character_shapes_with_font_space === 'function';
      const read = withSpace
        ? wasm.hwpx_edit_character_shapes_with_font_space
        : wasm.hwpx_edit_character_shapes;
      if (typeof read !== 'function') throw new Error('HwpxCharacterShapesAbiUnavailable');
      try {
        if (!read()) throw memory.error();
        return decodeCharacterShapes(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
          withSpace,
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    characterFontReferences() {
      ready();
      if (typeof wasm.hwpx_edit_character_font_references !== 'function')
        throw new Error('HwpxCharacterFontReferencesAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_character_font_references()) throw memory.error();
        return decodeCharacterFontReferences(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    fontFaces() {
      ready();
      if (typeof wasm.hwpx_edit_font_faces !== 'function')
        throw new Error('HwpxFontFacesAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_font_faces()) throw memory.error();
        return decodeFontFaces(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    fontFaceMetadata() {
      ready();
      if (typeof wasm.hwpx_edit_font_face_metadata !== 'function')
        throw new Error('HwpxFontFaceMetadataAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_font_face_metadata()) throw memory.error();
        return decodeHwpxFontFaceMetadata(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    characterFontMetrics() {
      ready();
      if (typeof wasm.hwpx_edit_character_font_metrics !== 'function')
        throw new Error('HwpxCharacterFontMetricsAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_character_font_metrics()) throw memory.error();
        return decodeCharacterFontMetrics(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
          'hwpx',
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    supportsDocumentProvenance() {
      return typeof wasm.hwpx_edit_document_provenance === 'function';
    },
    documentProvenance() {
      ready();
      if (typeof wasm.hwpx_edit_document_provenance !== 'function')
        throw new Error('HwpxDocumentProvenanceAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_document_provenance()) throw memory.error();
        return decodeDocumentProvenance(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    characterTextColors() {
      ready();
      if (typeof wasm.hwpx_edit_character_text_colors !== 'function')
        throw new Error('HwpxCharacterTextColorsAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_character_text_colors()) throw memory.error();
        return decodeCharacterTextColors(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    characterShades() {
      ready();
      if (typeof wasm.hwpx_edit_character_shades !== 'function')
        throw new Error('HwpxCharacterShadesAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_character_shades()) throw memory.error();
        return decodeCharacterShades(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    characterEffects() {
      ready();
      if (typeof wasm.hwpx_edit_character_effects !== 'function')
        throw new Error('HwpxCharacterEffectsAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_character_effects()) throw memory.error();
        return decodeCharacterEffects(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    /** Null where the engine does not tell them. */
    characterEmphasisMarks() {
      ready();
      if (typeof wasm.hwpx_edit_character_emphasis_marks !== 'function') return null;
      try {
        if (!wasm.hwpx_edit_character_emphasis_marks()) throw memory.error();
        return decodeCharacterEmphasisMarks(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    characterOutlines() {
      ready();
      if (typeof wasm.hwpx_edit_character_outlines !== 'function')
        throw new Error('HwpxCharacterOutlinesAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_character_outlines()) throw memory.error();
        return decodeCharacterOutlines(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    characterShadows() {
      ready();
      if (typeof wasm.hwpx_edit_character_shadows !== 'function')
        throw new Error('HwpxCharacterShadowsAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_character_shadows()) throw memory.error();
        return decodeCharacterShadows(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    characterStrikeStyles() {
      ready();
      if (typeof wasm.hwpx_edit_character_strike_styles !== 'function')
        throw new Error('HwpxCharacterStrikeStylesAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_character_strike_styles()) throw memory.error();
        return decodeCharacterStrikeStyles(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    characterStrikes() {
      ready();
      if (typeof wasm.hwpx_edit_character_strikes !== 'function')
        throw new Error('HwpxCharacterStrikesAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_character_strikes()) throw memory.error();
        return decodeCharacterStrikes(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    characterUnderlines() {
      ready();
      if (typeof wasm.hwpx_edit_character_underlines !== 'function')
        throw new Error('HwpxCharacterUnderlinesAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_character_underlines()) throw memory.error();
        return decodeCharacterUnderlines(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    characterUnderlineStyles() {
      ready();
      if (typeof wasm.hwpx_edit_character_underline_styles !== 'function')
        throw new Error('HwpxCharacterUnderlineStylesAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_character_underline_styles()) throw memory.error();
        return decodeCharacterUnderlineStyles(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    tableBindings(section) {
      ready();
      uint(section);
      if (typeof wasm.hwpx_edit_table_bindings !== 'function')
        throw new Error('HwpxTableBindingsAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_table_bindings(section)) throw memory.error();
        return decodeTableBindings(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    tablePlacements(section) {
      ready();
      uint(section);
      if (typeof wasm.hwpx_edit_table_placements !== 'function')
        throw new Error('HwpxTablePlacementsAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_table_placements(section)) throw memory.error();
        return decodeTablePlacements(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    drawingTextBindings(section) {
      ready();
      uint(section);
      if (typeof wasm.hwpx_edit_drawing_text_bindings !== 'function')
        throw new Error('HwpxDrawingTextBindingsAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_drawing_text_bindings(section)) throw memory.error();
        return decodeDrawingTextBindings(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    drawingTextSnapshot(section, drawingNode, options) {
      ready();
      uint(section);
      uint(drawingNode);
      if (typeof wasm.hwpx_edit_drawing_text_snapshot !== 'function')
        throw new Error('HwpxDrawingTextSnapshotAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_drawing_text_snapshot(section, drawingNode)) throw memory.error();
        return decodeDrawingTextSnapshot(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
          options,
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    ...(typeof wasm.hwpx_edit_drawing_text_requested === 'function' &&
    typeof wasm.hwpx_edit_drawing_text_requested_max_nodes === 'function'
      ? {
          drawingTextRequestedMaxNodes: wasm.hwpx_edit_drawing_text_requested_max_nodes(),
          drawingTextRequested(section, nodes, options) {
            ready();
            uint(section);
            const { requested, bytes } = drawingTextRequest(
              nodes,
              wasm.hwpx_edit_drawing_text_requested_max_nodes(),
            );
            return memory.withBytes(bytes, (ptr, size) => {
              try {
                if (!wasm.hwpx_edit_drawing_text_requested(section, ptr, size))
                  throw memory.error();
                return decodeDrawingTextRequested(
                  memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
                  requested,
                  options,
                );
              } finally {
                wasm.hwpx_edit_output_free();
              }
            });
          },
        }
      : {}),
    drawingTextSnapshots(section, options) {
      ready();
      uint(section);
      if (typeof wasm.hwpx_edit_drawing_text_snapshots !== 'function')
        throw new Error('HwpxDrawingTextSnapshotsAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_drawing_text_snapshots(section)) throw memory.error();
        return decodeDrawingTextSnapshots(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
          options,
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    sectionFillBrushes(section) {
      ready();
      uint(section);
      if (typeof wasm.hwpx_edit_section_fill_brushes !== 'function')
        throw new Error('HwpxFillBrushesAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_section_fill_brushes(section)) throw memory.error();
        return decodeFillBrushes(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    rectangleNodes(section) {
      ready();
      uint(section);
      if (typeof wasm.hwpx_edit_rectangle_nodes !== 'function')
        throw new Error('HwpxRectangleNodesAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_rectangle_nodes(section)) throw memory.error();
        const nodes = JSON.parse(
          new TextDecoder('utf-8', { fatal: true }).decode(
            memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
          ),
        );
        if (
          !Array.isArray(nodes) ||
          !nodes.every(
            (n, i) =>
              Number.isInteger(n) && n >= 0 && n <= 0xffffffff && (i === 0 || n > nodes[i - 1]),
          )
        )
          throw new Error('InvalidRectangleNodes');
        return nodes;
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    rectangleRenderingSource(section, rectangleNode) {
      ready();
      uint(section);
      uint(rectangleNode);
      if (typeof wasm.hwpx_edit_rectangle_rendering_source !== 'function')
        throw new Error('HwpxRectangleRenderingSourceAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_rectangle_rendering_source(section, rectangleNode))
          throw memory.error();
        return decodeRectangleRenderingSource(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    rectangleRenderingSources(section) {
      ready();
      uint(section);
      if (typeof wasm.hwpx_edit_rectangle_rendering_sources !== 'function')
        throw new Error('HwpxRectangleRenderingSourcesAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_rectangle_rendering_sources(section)) throw memory.error();
        return decodeRectangleRenderingSources(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    ellipseSources(section) {
      ready();
      uint(section);
      if (typeof wasm.hwpx_edit_ellipse_sources !== 'function')
        throw new Error('HwpxEllipseSourcesAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_ellipse_sources(section)) throw memory.error();
        return decodeEllipseSources(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    polygonSources(section) {
      ready();
      uint(section);
      if (typeof wasm.hwpx_edit_polygon_sources !== 'function')
        throw new Error('HwpxPolygonSourcesAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_polygon_sources(section)) throw memory.error();
        return decodePolygonSources(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    objectDetails(section) {
      ready();
      uint(section);
      if (typeof wasm.hwpx_edit_object_details !== 'function') return [];
      try {
        if (!wasm.hwpx_edit_object_details(section)) throw memory.error();
        return decodeObjectDetails(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    curveGeometry(section, node) {
      ready();
      uint(section);
      uint(node);
      if (typeof wasm.hwpx_edit_curve_geometry !== 'function')
        throw new Error('HwpxCurveGeometryAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_curve_geometry(section, node)) throw memory.error();
        const value = decodeCurveGeometry(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
        if (value.node !== node) throw new Error('CurveGeometryNodeMismatch');
        return value;
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    curveOwner(section, node) {
      ready();
      uint(section);
      uint(node);
      if (typeof wasm.hwpx_edit_curve_owner !== 'function')
        throw new Error('HwpxCurveOwnerAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_curve_owner(section, node)) throw memory.error();
        const value = decodeCurveOwner(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
        if (value.node !== node) throw new Error('CurveOwnerNodeMismatch');
        return value;
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    tabSources(section, paragraph) {
      ready();
      uint(section);
      uint(paragraph);
      if (typeof wasm.hwpx_edit_tab_sources !== 'function')
        throw new Error('HwpxTabSourcesAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_tab_sources(section, paragraph)) throw memory.error();
        const value = decodeTabSources(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
        if (value.section !== section || value.paragraph !== paragraph)
          throw new Error('TabSourcesParagraphMismatch');
        return value;
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    tabDefinitions() {
      ready();
      if (typeof wasm.hwpx_edit_tab_definitions !== 'function')
        throw new Error('HwpxTabDefinitionsAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_tab_definitions()) throw memory.error();
        return decodeTabDefinitions(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    sectionTabSources() {
      ready();
      if (typeof wasm.hwpx_edit_section_tabs !== 'function')
        throw new Error('HwpxSectionTabsAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_section_tabs()) throw memory.error();
        return decodeSectionTabs(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    supportsCreatedCellSoftLineBreaks() {
      return (
        typeof wasm.hwpx_edit_created_cell_soft_line_breaks === 'function' &&
        wasm.hwpx_edit_created_cell_soft_line_breaks() === 1
      );
    },
    tableCreationResources() {
      ready();
      if (typeof wasm.hwpx_edit_table_creation_resources !== 'function')
        throw new Error('HwpxTableCreationResourcesAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_table_creation_resources()) throw memory.error();
        return decodeTableCreationResources(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    saveForDisplay() {
      ready();
      try {
        const save =
          typeof wasm.hwpx_edit_save_for_display === 'function'
            ? wasm.hwpx_edit_save_for_display
            : wasm.hwpx_edit_save;
        if (!save()) throw memory.error();
        return memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len());
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    supportsTableInitialTexts() {
      ready();
      return typeof wasm.hwpx_edit_insert_table_with_texts === 'function';
    },
    supportsSourceTableInsertion() {
      ready();
      return typeof wasm.hwpx_edit_insert_source_table === 'function';
    },
    /** Insert a table whose cells are ordinary source cells at once. */
    insertSourceTable(section, paragraph, unit, options) {
      ready();
      const args = tableCreationArguments(section, paragraph, unit, options);
      if (typeof wasm.hwpx_edit_insert_source_table !== 'function')
        throw new Error('HwpxSourceTableInsertionAbiUnavailable');
      const request = tableCreationRequest(section, paragraph, unit, options, args);
      try {
        if (
          !memory.withBytes(request, (ptr, size) => wasm.hwpx_edit_insert_source_table(ptr, size))
        )
          throw memory.error();
        return decodeSourceTablePlacement(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    insertTable(section, paragraph, unit, options) {
      ready();
      const args = tableCreationArguments(section, paragraph, unit, options);
      if (typeof wasm.hwpx_edit_insert_table !== 'function')
        throw new Error('HwpxTableCreationAbiUnavailable');
      if (Object.hasOwn(options, 'defaultGrid') && typeof options.defaultGrid !== 'boolean')
        throw new TypeError('InvalidTableCreationOptions');
      const withJson = Object.hasOwn(options, 'cellTexts') || options.defaultGrid === true;
      if (withJson && typeof wasm.hwpx_edit_insert_table_with_texts !== 'function')
        throw new Error('HwpxTableInitialTextsAbiUnavailable');
      const request = withJson
        ? tableCreationRequest(section, paragraph, unit, options, args)
        : undefined;
      try {
        const changed = withJson
          ? memory.withBytes(request, (ptr, size) =>
              wasm.hwpx_edit_insert_table_with_texts(ptr, size),
            )
          : wasm.hwpx_edit_insert_table(section, paragraph, unit, ...args);
        if (!changed) throw memory.error();
        const identity = JSON.parse(
          new TextDecoder('utf-8', { fatal: true }).decode(
            memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
          ),
        );
        createdTableIdentity(identity);
        return identity;
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    createdTables(section) {
      ready();
      if (cellProperties.supportsCreatedCellPropertiesProjection())
        return cellProperties.createdCellPropertiesProjection(section);
      uint(section);
      if (typeof wasm.hwpx_edit_created_tables !== 'function')
        throw new Error('HwpxCreatedTablesAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_created_tables(section)) throw memory.error();
        return decodeCreatedTables(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    setCreatedCellText(section, identity, row, column, text) {
      ready();
      [section, row, column].forEach(uint);
      const id = createdTableIdentity(identity);
      const bytes = encodedText(text);
      if (typeof wasm.hwpx_edit_set_created_cell_text !== 'function')
        throw new Error('HwpxCreatedCellTextAbiUnavailable');
      memory.withBytes(bytes, (ptr, size) => {
        if (
          !wasm.hwpx_edit_set_created_cell_text(
            section,
            Number(id & 0xffffffffn),
            Number(id >> 32n),
            row,
            column,
            ptr,
            size,
          )
        )
          throw memory.error();
      });
    },
    containerSourceSnapshot(section, containerNode) {
      ready();
      uint(section);
      uint(containerNode);
      if (typeof wasm.hwpx_edit_container_source_snapshot !== 'function')
        throw new Error('HwpxContainerSourceAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_container_source_snapshot(section, containerNode)) throw memory.error();
        return decodeContainerSource(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    containerCaptionBindings(section) {
      ready();
      uint(section);
      if (typeof wasm.hwpx_edit_container_caption_bindings !== 'function')
        throw new Error('HwpxContainerCaptionBindingsAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_container_caption_bindings(section)) throw memory.error();
        return decodeCaptionBindings(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
          'container_node',
          'InvalidContainerCaptionBindings',
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    oleBytes(section, oleNode, { allowExternalPackagedCopy = false } = {}) {
      ready();
      uint(section);
      uint(oleNode);
      if (typeof allowExternalPackagedCopy !== 'boolean')
        throw new Error('InvalidOleSourceOptions');
      if (typeof wasm.hwpx_edit_ole_bytes !== 'function')
        throw new Error('HwpxOleBytesAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_ole_bytes(section, oleNode, Number(allowExternalPackagedCopy)))
          throw memory.error();
        return decodeOleBytes(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    oleSites(section) {
      ready();
      uint(section);
      if (typeof wasm.hwpx_edit_ole_sites !== 'function')
        throw new Error('HwpxOleSourceAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_ole_sites(section)) throw memory.error();
        return decodeOleSites(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    oleSource(section, oleNode) {
      ready();
      uint(section);
      uint(oleNode);
      if (typeof wasm.hwpx_edit_ole_source !== 'function')
        throw new Error('HwpxOleSourceAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_ole_source(section, oleNode)) throw memory.error();
        return decodeOleSource(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    pictureSites(section) {
      ready();
      uint(section);
      if (typeof wasm.hwpx_edit_picture_sites !== 'function')
        throw new Error('HwpxPictureSitesAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_picture_sites(section)) throw memory.error();
        return decodePictureSites(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    pictureFlow(section, pictureNode) {
      ready();
      uint(section);
      uint(pictureNode);
      if (typeof wasm.hwpx_edit_picture_flow !== 'function')
        throw new Error('HwpxPictureFlowAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_picture_flow(section, pictureNode)) throw memory.error();
        return decodePictureFlow(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    picturePosition(section, pictureNode) {
      ready();
      uint(section);
      uint(pictureNode);
      if (typeof wasm.hwpx_edit_picture_position !== 'function')
        throw new Error('HwpxPicturePositionAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_picture_position(section, pictureNode)) throw memory.error();
        return decodePicturePosition(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    pictureRenderingCorners(section, pictureNode) {
      ready();
      uint(section);
      uint(pictureNode);
      if (typeof wasm.hwpx_edit_picture_rendering_corners !== 'function')
        throw new Error('HwpxPictureCornersAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_picture_rendering_corners(section, pictureNode)) throw memory.error();
        return decodePictureRenderingCorners(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    pictureOwner(section, pictureNode) {
      ready();
      uint(section);
      uint(pictureNode);
      if (typeof wasm.hwpx_edit_picture_owner !== 'function')
        throw new Error('HwpxPictureOwnerAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_picture_owner(section, pictureNode)) throw memory.error();
        return decodePictureOwner(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    pictureOwners(section, options) {
      ready();
      uint(section);
      if (typeof wasm.hwpx_edit_picture_owners !== 'function')
        throw new Error('HwpxPictureOwnersAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_picture_owners(section)) throw memory.error();
        return decodePictureOwners(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
          options,
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    lineNodes(section) {
      ready();
      uint(section);
      if (typeof wasm.hwpx_edit_line_nodes !== 'function')
        throw new Error('HwpxLineDisplayAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_line_nodes(section)) throw memory.error();
        return decodeLineNodes(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    lineGeometry(section, node) {
      ready();
      uint(section);
      uint(node);
      if (typeof wasm.hwpx_edit_line_geometry !== 'function')
        throw new Error('HwpxLineGeometryAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_line_geometry(section, node)) throw memory.error();
        return decodeLineGeometry(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
          node,
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    connectorNodes(section) {
      ready();
      uint(section);
      if (typeof wasm.hwpx_edit_connector_nodes !== 'function')
        throw new Error('HwpxConnectorSourceAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_connector_nodes(section)) throw memory.error();
        return decodeConnectorNodes(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    connectorGeometrySource(section, node) {
      ready();
      uint(section);
      uint(node);
      if (typeof wasm.hwpx_edit_connector_geometry_source !== 'function')
        throw new Error('HwpxConnectorSourceAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_connector_geometry_source(section, node)) throw memory.error();
        return decodeConnectorSource(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    drawingStrokeSource(section, node) {
      ready();
      uint(section);
      uint(node);
      if (typeof wasm.hwpx_edit_drawing_stroke_source !== 'function')
        throw new Error('HwpxDrawingStrokeSourceAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_drawing_stroke_source(section, node)) throw memory.error();
        return decodeDrawingStrokeSource(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
          node,
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    connectorOwner(section, node) {
      ready();
      uint(section);
      uint(node);
      if (typeof wasm.hwpx_edit_connector_owner !== 'function')
        throw new Error('HwpxConnectorOwnerAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_connector_owner(section, node)) throw memory.error();
        return decodeConnectorOwner(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
          node,
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    connectorRenderingSource(section, node) {
      ready();
      uint(section);
      uint(node);
      if (typeof wasm.hwpx_edit_connector_rendering_source !== 'function')
        throw new Error('HwpxConnectorRenderingSourceAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_connector_rendering_source(section, node)) throw memory.error();
        return decodeConnectorRenderingSource(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
          node,
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    connectorPlacementSource(section, node) {
      ready();
      uint(section);
      uint(node);
      if (typeof wasm.hwpx_edit_connector_placement_source !== 'function')
        throw new Error('HwpxConnectorPlacementSourceAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_connector_placement_source(section, node)) throw memory.error();
        return {
          sourceOnly: true,
          ...decodeDrawingPlacement(
            memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
            'InvalidConnectorPlacementSource',
          ),
        };
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    pageNumberDisplaySource() {
      ready();
      if (typeof wasm.hwpx_edit_page_number_display_source !== 'function') return null;
      try {
        if (!wasm.hwpx_edit_page_number_display_source()) throw memory.error();
        return decodeHwpxPageNumberDisplaySource(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    /** The border and the background of the pages of a section, or null without support. */
    pageBorder(section) {
      ready();
      return readPageBorder(wasm, memory, 'hwpx_edit', section);
    },
    sectionCount() {
      ready();
      return wasm.hwpx_edit_section_count();
    },
    /** What the file says about itself, or null without support. */
    documentInfo() {
      ready();
      return readDocumentInfo(wasm, memory, 'hwpx_edit');
    },
    /** Captions, notes, cross references and the styles of paragraphs, or null without support. */
    referenceSources() {
      ready();
      return readReferenceSources(wasm, memory, 'hwpx_edit', 1);
    },
    /** The start number of a section and what its first page hides, or null without support. */
    sectionProperties(section) {
      ready();
      return readHwpxSectionProperties(wasm, memory, section);
    },
    /** The master pages of a section and the words in them, or null without support. */
    masterPages(section) {
      ready();
      return readHwpxMasterPages(wasm, memory, section);
    },
    /** Zero without master pages, and otherwise another number whenever they change. */
    masterPageStamp() {
      ready();
      return (wasm.hwpx_edit_master_page_stamp?.() ?? 0) >>> 0;
    },
    pageSettings() {
      ready();
      if (typeof wasm.hwpx_edit_page_settings !== 'function')
        throw new Error('HwpxPageSettingsAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_page_settings()) throw memory.error();
        return decodePageSettings(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    noteShapes() {
      ready();
      if (typeof wasm.hwpx_edit_note_shapes !== 'function')
        throw new Error('HwpxNoteShapesAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_note_shapes()) throw memory.error();
        return decodeNoteShapes(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    paragraphFlow(section) {
      ready();
      uint(section);
      if (typeof wasm.hwpx_edit_paragraph_flow !== 'function')
        throw new Error('HwpxParagraphFlowAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_paragraph_flow(section)) throw memory.error();
        return decodeParagraphFlow(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    /** What the flow of one paragraph says of an empty line, without that of the others. */
    emptyLineEligible(section, paragraph) {
      ready();
      uint(section);
      uint(paragraph);
      if (typeof wasm.hwpx_edit_empty_line_eligible !== 'function')
        return (
          this.paragraphFlow(section).find((row) => row.paragraph === paragraph)
            ?.empty_line_eligible === true
        );
      const state = wasm.hwpx_edit_empty_line_eligible(section, paragraph);
      if (state === 0) throw memory.error();
      return state === 2;
    },
    tablePagination(section) {
      ready();
      uint(section);
      if (typeof wasm.hwpx_edit_table_pagination !== 'function')
        throw new Error('HwpxTablePaginationAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_table_pagination(section)) throw memory.error();
        return decodeTablePagination(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    ...(typeof wasm.hwpx_edit_line_display_batch === 'function' &&
    typeof wasm.hwpx_edit_line_display_batch_max_nodes === 'function'
      ? {
          lineDisplayBatchMaxNodes: wasm.hwpx_edit_line_display_batch_max_nodes(),
          lineDisplayBatch(section, nodes) {
            ready();
            uint(section);
            const bytes = encodeLineDisplayNodes(
              nodes,
              wasm.hwpx_edit_line_display_batch_max_nodes(),
            );
            return memory.withBytes(bytes, (ptr, size) => {
              try {
                if (!wasm.hwpx_edit_line_display_batch(section, ptr, size)) throw memory.error();
                return decodeLineDisplayBatch(
                  memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
                  nodes,
                );
              } finally {
                wasm.hwpx_edit_output_free();
              }
            });
          },
        }
      : {}),
    ...(typeof wasm.hwpx_edit_table_border_sources_batch === 'function' &&
    typeof wasm.hwpx_edit_table_border_sources_batch_max_sections === 'function'
      ? {
          tableBorderSourcesBatchMaxSections:
            wasm.hwpx_edit_table_border_sources_batch_max_sections(),
          tableBorderSourcesBatch(sections) {
            ready();
            const bytes = encodeTableBorderSections(
              sections,
              wasm.hwpx_edit_table_border_sources_batch_max_sections(),
            );
            return memory.withBytes(bytes, (ptr, size) => {
              try {
                if (!wasm.hwpx_edit_table_border_sources_batch(ptr, size)) throw memory.error();
                return decodeTableBorderBatch(
                  memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
                  sections,
                );
              } finally {
                wasm.hwpx_edit_output_free();
              }
            });
          },
        }
      : {}),
    tableBorderSources(section) {
      ready();
      uint(section);
      if (typeof wasm.hwpx_edit_table_border_sources !== 'function')
        throw new Error('HwpxTableBorderSourcesAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_table_border_sources(section)) throw memory.error();
        return decodeTableBorderSources(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    tableGeometry(section, tableNode) {
      ready();
      uint(section);
      uint(tableNode);
      if (typeof wasm.hwpx_edit_table_geometry !== 'function')
        throw new Error('HwpxTableGeometryAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_table_geometry(section, tableNode)) throw memory.error();
        return decodeTableGeometry(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    automaticNumberSources(section) {
      ready();
      uint(section);
      if (typeof wasm.hwpx_edit_automatic_number_sources !== 'function')
        throw new Error('HwpxAutomaticNumberSourcesAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_automatic_number_sources(section)) throw memory.error();
        return decodeAutomaticNumberSources(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    automaticNumberSites(section) {
      ready();
      uint(section);
      if (typeof wasm.hwpx_edit_automatic_number_sites !== 'function')
        throw new Error('HwpxAutomaticNumberSitesAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_automatic_number_sites(section)) throw memory.error();
        return decodeAutomaticNumberSites(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    noteReferenceSites(section) {
      ready();
      uint(section);
      if (typeof wasm.hwpx_edit_note_reference_sites !== 'function')
        throw new Error('HwpxNoteReferenceSitesAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_note_reference_sites(section)) throw memory.error();
        return decodeNoteReferenceSites(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    ...createHwpxControlTextBatchApi({ wasm, memory, check: ready }),
    paragraphTextSnapshot(section) {
      ready();
      uint(section);
      if (typeof wasm.hwpx_edit_paragraph_text_snapshot !== 'function')
        throw new Error('HwpxParagraphTextSnapshotAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_paragraph_text_snapshot(section)) throw memory.error();
        return decodeParagraphTextSnapshot(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    formulaFieldSources(section) {
      ready();
      uint(section);
      if (typeof wasm.hwpx_edit_formula_field_sources !== 'function')
        throw new Error('HwpxFormulaFieldSourcesAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_formula_field_sources(section)) throw memory.error();
        return decodeFormulaFieldSources(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    tableCaptionBindings(section) {
      ready();
      uint(section);
      if (typeof wasm.hwpx_edit_table_caption_bindings !== 'function')
        throw new Error('HwpxTableCaptionBindingsAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_table_caption_bindings(section)) throw memory.error();
        return decodeTableCaptionBindings(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    tableCaption(section, tableNode) {
      ready();
      uint(section);
      uint(tableNode);
      if (typeof wasm.hwpx_edit_table_caption !== 'function')
        throw new Error('HwpxTableCaptionAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_table_caption(section, tableNode)) throw memory.error();
        return decodeTableCaption(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    pictureCaptionBindings(section) {
      ready();
      uint(section);
      if (typeof wasm.hwpx_edit_picture_caption_bindings !== 'function')
        throw new Error('HwpxPictureCaptionBindingsAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_picture_caption_bindings(section)) throw memory.error();
        return decodeCaptionBindings(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
          'picture_node',
          'InvalidPictureCaptionBindings',
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    pictureCaption(section, pictureNode) {
      ready();
      uint(section);
      uint(pictureNode);
      if (typeof wasm.hwpx_edit_picture_caption !== 'function')
        throw new Error('HwpxPictureCaptionAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_picture_caption(section, pictureNode)) throw memory.error();
        return decodeTableCaption(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    tableCellMargin(section, listNode) {
      ready();
      uint(section);
      uint(listNode);
      if (typeof wasm.hwpx_edit_table_cell_margin !== 'function')
        throw new Error('HwpxTableCellMarginAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_table_cell_margin(section, listNode)) throw memory.error();
        return decodeTableCellMargin(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    formulaSources(section) {
      ready();
      uint(section);
      if (typeof wasm.hwpx_edit_formula_sources !== 'function')
        throw new Error('HwpxFormulaSourcesAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_formula_sources(section)) throw memory.error();
        return decodeFormulaSources(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    formulaCurrent(section) {
      ready();
      uint(section);
      if (typeof wasm.hwpx_edit_formula_current !== 'function')
        throw new Error('HwpxFormulaCurrentAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_formula_current(section)) throw memory.error();
        return decodeFormulaSources(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
          { current: true },
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    linePlacement(section, lineNode) {
      ready();
      uint(section);
      uint(lineNode);
      if (typeof wasm.hwpx_edit_line_placement !== 'function')
        throw new Error('HwpxLinePlacementAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_line_placement(section, lineNode)) throw memory.error();
        return decodeLinePlacement(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    lineDisplay(section, lineNode) {
      ready();
      uint(section);
      uint(lineNode);
      if (typeof wasm.hwpx_edit_line_display !== 'function')
        throw new Error('HwpxLineDisplayAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_line_display(section, lineNode)) throw memory.error();
        return decodeLineDisplay(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    tableBackgroundBytes(section, listNode) {
      ready();
      uint(section);
      uint(listNode);
      if (typeof wasm.hwpx_edit_table_background_bytes !== 'function')
        throw new Error('HwpxTableBackgroundBytesAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_table_background_bytes(section, listNode)) throw memory.error();
        return memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len());
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    pictureBytes(section, pictureNode) {
      ready();
      uint(section);
      uint(pictureNode);
      if (typeof wasm.hwpx_edit_picture_bytes !== 'function')
        throw new Error('HwpxPictureBytesAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_picture_bytes(section, pictureNode)) throw memory.error();
        return memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len());
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    pictureGeometry(section, pictureNode) {
      ready();
      uint(section);
      uint(pictureNode);
      if (typeof wasm.hwpx_edit_picture_geometry !== 'function')
        throw new Error('HwpxPictureGeometryAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_picture_geometry(section, pictureNode)) throw memory.error();
        return decodePictureGeometry(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    pictureSizeProtection(section, pictureNode) {
      ready();
      uint(section);
      uint(pictureNode);
      if (typeof wasm.hwpx_edit_picture_size_protection !== 'function')
        throw new Error('HwpxPictureSizeProtectionAbiUnavailable');
      const value = wasm.hwpx_edit_picture_size_protection(section, pictureNode);
      if (value === 3) throw memory.error();
      if (![0, 1, 2].includes(value)) throw new Error('InvalidPictureSizeProtection');
      return value === 0 ? null : value === 2;
    },
    pictureCrop(section, pictureNode) {
      ready();
      uint(section);
      uint(pictureNode);
      if (typeof wasm.hwpx_edit_picture_crop !== 'function')
        throw new Error('HwpxPictureCropAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_picture_crop(section, pictureNode)) throw memory.error();
        return decodePictureCrop(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    pictureTransform(section, pictureNode) {
      ready();
      uint(section);
      uint(pictureNode);
      if (typeof wasm.hwpx_edit_picture_transform !== 'function')
        throw new Error('HwpxPictureTransformAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_picture_transform(section, pictureNode)) throw memory.error();
        return decodePictureTransform(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    characterRanges(section, paragraph) {
      ready();
      uint(section);
      uint(paragraph);
      if (typeof wasm.hwpx_edit_character_ranges !== 'function')
        throw new Error('HwpxCharacterRangesAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_character_ranges(section, paragraph)) throw memory.error();
        return decodeCharacterRanges(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    anchorText(section, paragraph) {
      ready();
      uint(section);
      uint(paragraph);
      if (typeof wasm.hwpx_edit_anchor_text !== 'function')
        throw new Error('HwpxAnchorEditAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_anchor_text(section, paragraph)) throw memory.error();
        return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    spliceAnchored(section, paragraph, start, deleted, text) {
      ready();
      [section, paragraph, start, deleted].forEach(uint);
      if (typeof wasm.hwpx_edit_splice_anchored !== 'function')
        throw new Error('HwpxAnchorEditAbiUnavailable');
      const bytes = encodedText(text);
      memory.withBytes(bytes, (ptr, size) => {
        if (!wasm.hwpx_edit_splice_anchored(section, paragraph, start, deleted, ptr, size))
          throw memory.error();
      });
    },
    spliceFieldLabel(section, paragraph, beginElement, start, deleted, text) {
      ready();
      [section, paragraph, beginElement, start, deleted].forEach(uint);
      if (typeof wasm.hwpx_edit_splice_field_label !== 'function')
        throw new Error('HwpxFieldEditAbiUnavailable');
      const bytes = encodedText(text);
      memory.withBytes(bytes, (ptr, size) => {
        if (
          !wasm.hwpx_edit_splice_field_label(
            section,
            paragraph,
            beginElement,
            start,
            deleted,
            ptr,
            size,
          )
        )
          throw memory.error();
      });
    },
    setFormulaDefinition(section, beginElement, formula) {
      ready();
      [section, beginElement].forEach(uint);
      if (typeof wasm.hwpx_edit_set_formula_definition !== 'function')
        throw new Error('HwpxFormulaEditAbiUnavailable');
      const bytes = encodedText(formula);
      if (bytes.length > 4096) throw new Error('LimitExceeded');
      memory.withBytes(bytes, (ptr, size) => {
        if (!wasm.hwpx_edit_set_formula_definition(section, beginElement, ptr, size))
          throw memory.error();
      });
    },
    setManualFormulaResult(section, beginElement, display) {
      ready();
      [section, beginElement].forEach(uint);
      const bytes = manualFormulaResultBytes(
        display,
        'hwpx_edit_set_manual_formula_result',
        'HwpxManualFormulaResultAbiUnavailable',
      );
      memory.withBytes(bytes, (ptr, size) => {
        if (!wasm.hwpx_edit_set_manual_formula_result(section, beginElement, ptr, size))
          throw memory.error();
      });
    },
    spliceManualFormulaResult(section, beginElement, start, deleted, text) {
      ready();
      [section, beginElement, start, deleted].forEach(uint);
      const bytes = manualFormulaResultBytes(
        text,
        'hwpx_edit_splice_manual_formula_result',
        'HwpxManualFormulaResultSpliceAbiUnavailable',
      );
      memory.withBytes(bytes, (ptr, size) => {
        if (
          !wasm.hwpx_edit_splice_manual_formula_result(
            section,
            beginElement,
            start,
            deleted,
            ptr,
            size,
          )
        )
          throw memory.error();
      });
    },
    ...createHwpxChartApi({ wasm, memory, ready, uint, encodedText }),
    formSourceNodes(section) {
      ready();
      uint(section);
      if (typeof wasm.hwpx_edit_form_source_nodes !== 'function')
        throw new Error('HwpxFormSourceAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_form_source_nodes(section)) throw memory.error();
        return decodeFormSourceNodes(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    inlineStringSources() {
      ready();
      if (typeof wasm.hwpx_edit_inline_string_sources !== 'function')
        throw new Error('HwpxInlineStringSourcesAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_inline_string_sources()) throw memory.error();
        return decodeInlineStringSources(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    dutmalText(section, node, kind) {
      ready();
      [section, node].forEach(uint);
      const selected = dutmalKind(kind);
      if (typeof wasm.hwpx_edit_dutmal_text !== 'function')
        throw new Error('HwpxDutmalTextAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_dutmal_text(section, node, selected)) throw memory.error();
        return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    equationScript(section, node) {
      ready();
      [section, node].forEach(uint);
      if (typeof wasm.hwpx_edit_equation_script !== 'function')
        throw new Error('HwpxEquationScriptAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_equation_script(section, node)) throw memory.error();
        return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    measureEquation(source, settings) {
      ready();
      return createEquationEngine(wasm).measure(source, settings);
    },
    equationStyles(section) {
      ready();
      uint(section);
      if (typeof wasm.hwpx_edit_equation_styles !== 'function')
        throw new Error('HwpxEquationStylesAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_equation_styles(section)) throw memory.error();
        return decodeEquationStyles(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    layoutEquation(source, settings, measurements, options) {
      ready();
      return createEquationEngine(wasm).layout(source, settings, measurements, options);
    },
    equationSources(section) {
      ready();
      uint(section);
      if (typeof wasm.hwpx_edit_equation_sources !== 'function')
        throw new Error('HwpxEquationSourcesAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_equation_sources(section)) throw memory.error();
        return decodeEquationSources(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    equationScripts(section) {
      ready();
      uint(section);
      if (typeof wasm.hwpx_edit_equation_scripts !== 'function')
        throw new Error('HwpxEquationSnapshotAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_equation_scripts(section)) throw memory.error();
        return decodeEquationScripts(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    /** The box, in HWPUNIT with the baseline in percent, is left out by engines that cannot write it. */
    setEquationScript(section, node, value, box = null) {
      ready();
      [section, node].forEach(uint);
      if (
        typeof wasm.hwpx_edit_set_equation_script !== 'function' ||
        typeof wasm.hwpx_edit_equation_script_max_bytes !== 'function'
      )
        throw new Error('HwpxEquationScriptAbiUnavailable');
      const maxBytes = wasm.hwpx_edit_equation_script_max_bytes();
      if (!Number.isInteger(maxBytes) || maxBytes <= 0 || maxBytes > 0xffffffff)
        throw new Error('InvalidEquationScriptLimit');
      const bytes = encodedText(value);
      if (bytes.length > maxBytes) throw new Error('LimitExceeded');
      memory.withBytes(bytes, (ptr, size) => {
        const done =
          box && typeof wasm.hwpx_edit_set_equation === 'function'
            ? wasm.hwpx_edit_set_equation(
                section,
                node,
                ptr,
                size,
                box.width,
                box.height,
                box.baseLine,
              )
            : wasm.hwpx_edit_set_equation_script(section, node, ptr, size);
        if (!done) throw memory.error();
      });
    },
    equationSites(section, options) {
      ready();
      uint(section);
      if (typeof wasm.hwpx_edit_equation_sites !== 'function')
        throw new Error('HwpxEquationSitesAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_equation_sites(section)) throw memory.error();
        return decodeEquationSites(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
          options,
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    dutmalSites(section) {
      ready();
      uint(section);
      if (typeof wasm.hwpx_edit_dutmal_sites !== 'function')
        throw new Error('HwpxDutmalSitesAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_dutmal_sites(section)) throw memory.error();
        return decodeDutmalSites(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    characterCompositions(section) {
      ready();
      uint(section);
      if (typeof wasm.hwpx_edit_character_compositions !== 'function') return [];
      try {
        if (!wasm.hwpx_edit_character_compositions(section)) throw memory.error();
        return decodeCharacterCompositions(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    dutmalDisplayText(section, node) {
      ready();
      [section, node].forEach(uint);
      if (typeof wasm.hwpx_edit_dutmal_display_text !== 'function')
        throw new Error('HwpxDutmalDisplayTextAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_dutmal_display_text(section, node)) throw memory.error();
        return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    fieldLabelDisplayText(section, paragraph) {
      ready();
      [section, paragraph].forEach(uint);
      if (typeof wasm.hwpx_edit_field_label_display_text !== 'function')
        throw new Error('HwpxFieldLabelDisplayTextAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_field_label_display_text(section, paragraph)) throw memory.error();
        return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    setDutmalText(section, node, kind, value) {
      ready();
      [section, node].forEach(uint);
      const selected = dutmalKind(kind);
      if (
        typeof wasm.hwpx_edit_set_dutmal_text !== 'function' ||
        typeof wasm.hwpx_edit_dutmal_text_max_bytes !== 'function'
      )
        throw new Error('HwpxDutmalTextAbiUnavailable');
      const maxBytes = wasm.hwpx_edit_dutmal_text_max_bytes();
      if (!Number.isInteger(maxBytes) || maxBytes <= 0 || maxBytes > 0xffffffff)
        throw new Error('InvalidDutmalTextLimit');
      const bytes = encodedText(value);
      if (bytes.length > maxBytes) throw new Error('LimitExceeded');
      memory.withBytes(bytes, (ptr, size) => {
        if (!wasm.hwpx_edit_set_dutmal_text(section, node, selected, ptr, size))
          throw memory.error();
      });
    },
    formSites(section) {
      ready();
      uint(section);
      if (typeof wasm.hwpx_edit_form_sites !== 'function')
        throw new Error('HwpxFormSitesAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_form_sites(section)) throw memory.error();
        return decodeFormSites(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    formSourceAttributes(section, formNode) {
      ready();
      [section, formNode].forEach(uint);
      if (typeof wasm.hwpx_edit_form_source_attributes !== 'function')
        throw new Error('HwpxFormSourceAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_form_source_attributes(section, formNode)) throw memory.error();
        return decodeFormSourceAttributes(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    supportsRadioButtonSelect() {
      ready();
      return ['hwpx_edit_select_form_radio', 'hwpx_edit_radio_state'].every(
        (name) => typeof wasm[name] === 'function',
      );
    },
    supportsUnnamedRadioSelect() {
      ready();
      return (
        typeof wasm.hwpx_edit_select_form_radio === 'function' &&
        typeof wasm.hwpx_edit_radio_unnamed_singleton === 'function' &&
        wasm.hwpx_edit_radio_unnamed_singleton() === 1
      );
    },
    supportsFormTextEdit() {
      ready();
      return ['hwpx_edit_set_form_text', 'hwpx_edit_form_text'].every(
        (name) => typeof wasm[name] === 'function',
      );
    },
    supportsFormTextLayoutRetention() {
      ready();
      return (
        typeof wasm.hwpx_edit_set_form_text === 'function' &&
        typeof wasm.hwpx_edit_form_text_retains_layout_flags === 'function' &&
        wasm.hwpx_edit_form_text_retains_layout_flags() === 1
      );
    },
    radioButtonState(section, formNode) {
      ready();
      [section, formNode].forEach(uint);
      if (typeof wasm.hwpx_edit_radio_state !== 'function')
        throw new Error('HwpxRadioStateAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_radio_state(section, formNode)) throw memory.error();
        const value = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
        if (!['UNCHECKED', 'CHECKED'].includes(value)) throw new Error('InvalidRadioButtonState');
        return value;
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    selectRadioButton(section, formNode) {
      ready();
      [section, formNode].forEach(uint);
      if (typeof wasm.hwpx_edit_select_form_radio !== 'function')
        throw new Error('HwpxRadioSelectAbiUnavailable');
      if (!wasm.hwpx_edit_select_form_radio(section, formNode)) throw memory.error();
    },
    formEmptyStaticDisplay(section, formNode) {
      ready();
      [section, formNode].forEach(uint);
      const read = wasm.hwpx_edit_form_empty_static_display;
      if (typeof read !== 'function') return false;
      const status = read(section, formNode);
      if (status === 1) return true;
      if (status === 2) return false;
      if (status === 0) throw memory.error();
      throw new Error('InvalidHwpxFormEmptyStaticDisplayStatus');
    },
    formDefaultStaticDisplay(section, formNode) {
      ready();
      [section, formNode].forEach(uint);
      const read = wasm.hwpx_edit_form_default_static_display;
      if (typeof read !== 'function') return null;
      try {
        const status = read(section, formNode);
        if (status === 2) return null;
        if (status === 0) throw memory.error();
        if (status !== 1) throw new Error('InvalidHwpxFormDefaultStaticDisplayStatus');
        const size = wasm.hwpx_edit_output_len();
        if (!Number.isInteger(size) || size < 1 || size > 4096)
          throw new Error('InvalidHwpxFormDefaultStaticDisplayLength');
        const value = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
          memory.copy(wasm.hwpx_edit_output_ptr(), size),
        );
        if (!value || /[\r\n]/u.test(value)) throw new Error('InvalidHwpxFormDefaultStaticDisplay');
        return value;
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    formText(section, formNode) {
      ready();
      [section, formNode].forEach(uint);
      if (typeof wasm.hwpx_edit_form_text !== 'function')
        throw new Error('HwpxFormTextAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_form_text(section, formNode)) throw memory.error();
        return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    setFormText({ section, formNode, text }) {
      ready();
      [section, formNode].forEach(uint);
      if (typeof wasm.hwpx_edit_set_form_text !== 'function')
        throw new Error('HwpxFormTextEditAbiUnavailable');
      if (typeof text !== 'string') throw new TypeError('Form text must be a string');
      if (text.length > 65535) throw new RangeError('LimitExceeded');
      const bytes = encodedText(text);
      if (bytes.length > 196605) throw new RangeError('LimitExceeded');
      memory.withBytes(bytes, (ptr, size) => {
        if (!wasm.hwpx_edit_set_form_text(section, formNode, ptr, size)) throw memory.error();
      });
    },
    checkBoxState(section, formNode) {
      ready();
      [section, formNode].forEach(uint);
      if (typeof wasm.hwpx_edit_checkbox_state !== 'function')
        throw new Error('HwpxCheckBoxStateAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_checkbox_state(section, formNode)) throw memory.error();
        return new TextDecoder('utf-8', { fatal: true }).decode(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    formSourceLayout(section, formNode) {
      ready();
      [section, formNode].forEach(uint);
      if (typeof wasm.hwpx_edit_form_source_layout !== 'function')
        throw new Error('HwpxFormLayoutAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_form_source_layout(section, formNode)) throw memory.error();
        return decodeFormSourceLayout(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    setCheckBoxState(section, formNode, state) {
      ready();
      [section, formNode].forEach(uint);
      if (typeof wasm.hwpx_edit_set_checkbox_state !== 'function')
        throw new Error('HwpxCheckBoxStateAbiUnavailable');
      const bytes = encodedText(state);
      if (bytes.length > 32) throw new RangeError('LimitExceeded');
      memory.withBytes(bytes, (ptr, size) => {
        if (!wasm.hwpx_edit_set_checkbox_state(section, formNode, ptr, size)) throw memory.error();
      });
    },
    namedFieldParameters(section, paragraph, beginElement, expectedName) {
      ready();
      [section, paragraph, beginElement].forEach(uint);
      if (typeof wasm.hwpx_edit_named_field_parameters !== 'function')
        throw Error('NamedFieldParametersUnavailable');
      const name = encodedText(expectedName);
      return memory.withBytes(name, (ptr, len) => {
        try {
          if (!wasm.hwpx_edit_named_field_parameters(section, paragraph, beginElement, ptr, len))
            throw memory.error();
          return decodeNamedFieldParameters(
            memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
          );
        } finally {
          wasm.hwpx_edit_output_free();
        }
      });
    },
    setNamedFieldParameters(
      section,
      paragraph,
      beginElement,
      expectedName,
      expected,
      direction,
      memo,
    ) {
      ready();
      [section, paragraph, beginElement].forEach(uint);
      if (typeof wasm.hwpx_edit_set_named_field_parameters !== 'function')
        throw Error('NamedFieldParametersUnavailable');
      const request = {
        section,
        paragraph,
        beginElement,
        expectedName,
        expected: checkedNamedFieldParameterValues(expected),
        direction,
        memo,
      };
      if (typeof expectedName !== 'string' || !expectedName.length || !expectedName.isWellFormed())
        throw Error('InvalidNamedFieldName');
      for (const value of [direction, memo]) {
        if (typeof value !== 'string' || !value.isWellFormed())
          throw Error('InvalidNamedFieldParameters');
        if (new TextEncoder().encode(value).length > 4096) throw Error('LimitExceeded');
      }
      return memory.withBytes(encodedText(JSON.stringify(request)), (ptr, len) => {
        const status = wasm.hwpx_edit_set_named_field_parameters(ptr, len);
        if (status === 1) return true;
        if (status === 2) return false;
        throw memory.error();
      });
    },
    createNamedField(
      section,
      paragraph,
      startUnit,
      endUnit,
      expectedText,
      name,
      direction = '',
      memo = '',
    ) {
      ready();
      [section, paragraph, startUnit, endUnit].forEach(uint);
      if (typeof wasm.hwpx_edit_create_named_field !== 'function')
        throw Error('NamedFieldCreateUnavailable');
      if (typeof name !== 'string' || !/[^ \t\r\n]/.test(name) || !name.isWellFormed())
        throw Error('InvalidNamedFieldName');
      const expected = encodedText(expectedText);
      const encodedName = encodedText(name);
      const prompt = encodedText(direction);
      const help = encodedText(memo);
      if ([encodedName, prompt, help].some((bytes) => bytes.length > 4096))
        throw Error('LimitExceeded');
      return memory.withBytes(expected, (expectedPtr, expectedLen) =>
        memory.withBytes(encodedName, (namePtr, nameLen) =>
          memory.withBytes(prompt, (directionPtr, directionLen) =>
            memory.withBytes(help, (memoPtr, memoLen) => {
              const status = wasm.hwpx_edit_create_named_field(
                section,
                paragraph,
                startUnit,
                endUnit,
                expectedPtr,
                expectedLen,
                namePtr,
                nameLen,
                directionPtr,
                directionLen,
                memoPtr,
                memoLen,
              );
              if (status === 1) return true;
              throw memory.error();
            }),
          ),
        ),
      );
    },
    renameNamedField(section, paragraph, beginElement, expectedName, newName) {
      ready();
      [section, paragraph, beginElement].forEach(uint);
      if (typeof wasm.hwpx_edit_rename_named_field !== 'function')
        throw new Error('NamedFieldRenameUnavailable');
      const expected = encodedText(expectedName);
      const name = encodedText(newName);
      if (!expected.length || !name.length) throw new Error('InvalidNamedFieldName');
      if (expected.length > 4096 || name.length > 4096) throw new Error('LimitExceeded');
      return memory.withBytes(expected, (expectedPtr, expectedLen) =>
        memory.withBytes(name, (namePtr, nameLen) => {
          const status = wasm.hwpx_edit_rename_named_field(
            section,
            paragraph,
            beginElement,
            expectedPtr,
            expectedLen,
            namePtr,
            nameLen,
          );
          if (status === 1) return true;
          if (status === 2) return false;
          throw memory.error();
        }),
      );
    },
    namedFields() {
      ready();
      if (typeof wasm.hwpx_edit_named_fields !== 'function')
        throw new Error('NamedFieldsUnavailable');
      try {
        if (!wasm.hwpx_edit_named_fields()) throw memory.error();
        return decodeHwpxNamedFields(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    bookmarks() {
      ready();
      if (typeof wasm.hwpx_edit_bookmarks !== 'function') throw new Error('BookmarksUnavailable');
      try {
        if (!wasm.hwpx_edit_bookmarks()) throw memory.error();
        return decodeBookmarks(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
          1,
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    fieldLabels,
    manualFormulaResultDisplaySnapshot(section) {
      ready();
      uint(section);
      if (typeof wasm.hwpx_edit_manual_formula_result_display_snapshot !== 'function')
        throw new Error('HwpxFormulaResultSnapshotAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_manual_formula_result_display_snapshot(section)) throw memory.error();
        return decodeFormulaResultDisplaySnapshot(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    pageAreaDeclarations(section) {
      ready();
      uint(section);
      if (typeof wasm.hwpx_edit_page_area_declarations !== 'function')
        throw new Error('HwpxPageAreaDeclarationsAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_page_area_declarations(section)) throw memory.error();
        return decodePageAreaDeclarations(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    manualFormulaResultParagraphs(section) {
      ready();
      uint(section);
      if (typeof wasm.hwpx_edit_manual_formula_result_paragraphs !== 'function')
        throw new Error('HwpxManualFormulaResultParagraphAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_manual_formula_result_paragraphs(section)) throw memory.error();
        return decodeFormulaResultParagraphs(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    manualFormulaResultTargets(section, paragraph) {
      ready();
      [section, paragraph].forEach(uint);
      if (typeof wasm.hwpx_edit_manual_formula_result_targets !== 'function')
        throw new Error('HwpxManualFormulaResultTargetAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_manual_formula_result_targets(section, paragraph)) throw memory.error();
        return decodeFieldTargets(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    manualFormulaResultDisplayText(section, paragraph) {
      ready();
      [section, paragraph].forEach(uint);
      if (typeof wasm.hwpx_edit_manual_formula_result_display_text !== 'function')
        throw new Error('HwpxManualFormulaResultTargetAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_manual_formula_result_display_text(section, paragraph))
          throw memory.error();
        return new TextDecoder('utf-8', { fatal: true }).decode(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    manualFormulaResultRangeTarget(section, paragraph, start, end) {
      ready();
      [section, paragraph, start, end].forEach(uint);
      if (end < start) throw new Error('InvalidTextPosition');
      if (typeof wasm.hwpx_edit_manual_formula_result_range_target !== 'function')
        throw new Error('HwpxManualFormulaResultTargetAbiUnavailable');
      try {
        if (!wasm.hwpx_edit_manual_formula_result_range_target(section, paragraph, start, end))
          throw memory.error();
        const targets = decodeFieldTargets(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
        if (targets.length > 1) throw new Error('InvalidFieldTargets');
        return targets[0] ?? null;
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    fieldRangeTarget(section, paragraph, start, end) {
      ready();
      [section, paragraph, start, end].forEach(uint);
      if (end < start) throw new Error('InvalidTextPosition');
      if (typeof wasm.hwpx_edit_field_range_target !== 'function') {
        // Older artifacts retain their unique-label policy, never first-match.
        const targets = fieldLabels(section, paragraph).filter(
          (t) => start >= t.start && end <= t.end,
        );
        if (targets.length > 1) throw new Error('UnsupportedFieldLabelRange');
        return targets[0] ?? null;
      }
      try {
        if (!wasm.hwpx_edit_field_range_target(section, paragraph, start, end))
          throw memory.error();
        const targets = decodeFieldTargets(
          memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len()),
        );
        if (targets.length > 1) throw new Error('InvalidFieldTargets');
        return targets[0] ?? null;
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    save() {
      ready();
      try {
        if (!wasm.hwpx_edit_save()) throw memory.error();
        return memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len());
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    close() {
      if (!closed) wasm.hwpx_edit_close();
      closed = true;
    },
  };
}
import { paragraphMarginArgs } from './paragraph-margin-args.mjs';
