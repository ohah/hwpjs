import { automaticNumberSource } from './automatic-number-text.mjs';
import { groupedBareDrawingSolidFill } from './drawing-solid-fill.mjs';
import { paintedEquationObject } from './equation-object-selection.mjs';
import { groupAtPaintedChild, paintedGroupFrames } from './group-selection.mjs';
import { createDrawingSelectionObservationQuery } from './drawing-observation.mjs';
import {
  paintedEllipseSelectionFrame,
  paintedLineSelectionFrame,
  paintedPolygonSelectionFrame,
  paintedGroupedPolygonFrame,
  lineDrawingNode,
} from './drawing-stroke-selection.mjs';
import { objectMoving, paintChartResize } from './chart-resize-geometry.mjs';
import {
  captureObjectImage,
  groupPartBoxes,
  objectMovePlacement,
  paintObjectPreview,
  paintPictureResizeGuide,
  pictureMoveRectangle,
} from './object-move-geometry.mjs';
import { isInlineTableHostUnit } from './inline-table-host-run.mjs';
import { capturePictureSelection } from './picture-selection-capture.mjs';
import {
  createHwp5ChartResources,
  compatibleHwp5ChartPreviewKeys,
  readHwp5ChartPaintResource,
} from './hwp5-chart-resources.mjs';
import { inlineHwp5ChartIndex, previewHwp5ChartLayers } from './hwp5-chart-layers.mjs';
import {
  filledRectangleSelectionFrame,
  outlinedRectangleSelectionFrame,
  groupedTextboxAtPaintedBorder,
  objectSelectionRectangle,
  pressedInstance,
  paintObjectSelection,
  sameObjectSelection,
} from './object-selection-paint.mjs';
import { objectActivationTarget } from './object-activation-target.mjs';
import { standsInLine } from './inline-shape-host.mjs';
import { createFormTextDraftMeasurements } from './form-text-draft-measurements.mjs';
import { createFormAutoSizeFrames } from './form-autosize-frame.mjs';
import { createCanvasFormAutoSizer } from './form-autosize-provider.mjs';
import { measureSourceTableCellHeights } from './source-table-cell-height-measurement.mjs';
import { tableCellBlockContainsBox } from './table-cell-block.mjs';
import { getScenePageText, pageTextUnavailable } from './page-text-scene.mjs';
import {
  indexPrintLines,
  indexPrintPageScene,
  printBoundsContain,
  printDrawingKey,
  printLineKey,
} from './print-page-scene.mjs';
import { needsPrintPictureProof, verifyPrintPicturePages } from './print-picture-pages.mjs';
import {
  indexPrintEquations,
  printEquationInkInside,
  printEquationKey,
} from './print-equations.mjs';
import { indexPrintCharts, printChartResourceSupported } from './print-charts.mjs';
import { indexPrintRectangles, printRectangleSources } from './print-rectangles.mjs';
import { projectInheritedPageAreas } from './inherited-page-areas.mjs';
import { attachHwpxPageNumbers } from './hwpx-page-number-layout.mjs';
import { richTypingOwnerAllowed } from './caret-formatting-intent.mjs';
import {
  createdCellClipboardSource,
  createdCellTypingOwner,
  createdCellTypingObservation,
  createdCellTypingDraftRanges,
} from './created-cell-typing-observation.mjs';
import {
  createMeasurementPlacementPort,
  isMeasurementPlacementPort,
} from './measurement-placement-private.mjs';
import { createNativePictureRefreshGate } from './native-picture-refresh-gate.mjs';
import { createHostEpochReaders } from './host-epoch-readers.mjs';
import { historySelectionStamp, sameHistoryPaintStamp } from './history-paint-authority.mjs';
import {
  createOwnedBodyDraftProjection,
  createStatePaintParagraphLookup,
} from './owned-body-draft-paragraph-index.mjs';
import { createDecodedResourceGeometryEpoch } from './decoded-resource-geometry-epoch.mjs';
import { createCanvasMeasurementPolicy, measuresNatively } from './canvas-measurement-policy.mjs';
import { createNativeGeometryDeps } from './native-geometry-deps.mjs';
import { currentTextBoundaryIdentity } from './text-boundary-platform.mjs';
import { createParagraphFlowReuse } from './paragraph-flow-reuse.mjs';
import { createParagraphLookup } from './projection-paragraph-index.mjs';
import { watchProjectionFonts } from './projection-measure-memo.mjs';
import { DEFAULT_CANVAS_DISPLAY_OPTIONS, canvasDisplayOptions } from './canvas-display-options.mjs';
import { paragraphMarkPlan, paintParagraphMark } from './paragraph-mark-paint.mjs';
import { formattingMarkPlans } from './formatting-mark-plan.mjs';
import { createFormattingMarkCellScope } from './formatting-mark-cell-scope.mjs';
import { paintFormattingMarks } from './formatting-mark-paint.mjs';
import { decodeTableImageTone, tableImageLook } from './table-image-tone.mjs';
import { decodeLegacyWatermarkTone, LEGACY_WATERMARK_TONE } from './legacy-watermark-tone.mjs';
import {
  tableBackgroundTargets,
  tableBackgroundCoverage,
  tableBoxPaintBounds,
} from './table-background-targets.mjs';
import { FONT, LABEL_FONT, displayRunText } from './layout.mjs';
import { createPreviewTextMeasure } from './preview-text-measure.mjs';
import { createRendererGlyphMetrics } from './renderer-glyph-metrics.mjs';
import { inlineHwp5FormIndex, formPositionKey } from './hwp5-form-inline.mjs';
import { inlineHwpxFormTextIndex } from './hwpx-form-inline.mjs';
import { assertPrintFormCaption, indexPrintCheckBoxes } from './print-checkboxes.mjs';
import { paintHwp5Form } from './hwp5-form-paint.mjs';
import { visiblePictureTargets } from './visible-picture-targets.mjs';
import {
  tableBorderPaintIndex,
  tableBorderPlanForBox,
  tableBackgroundFillForSource,
} from './table-border-plan.mjs';
import { OPAQUE_TOTAL_JPEG } from './table-image-fill.mjs';
import { paintTableBorder, paintTransparentTableLines } from './table-border-paint.mjs';
import { createObjectPaintQueue } from './object-paint-queue.mjs';
import { chartLayerOrder } from './object-arrangement.mjs';
import { paintParagraphFrame, paragraphFrames } from './paragraph-borders.mjs';
import { characterBorderBoxes, paintCharacterBorders } from './character-borders.mjs';
import { tableLineOrigins } from './table-border-stroke.mjs';
import { paintTableDiagonals } from './table-diagonal-paint.mjs';
import { createdTableWidthHint } from './created-table-width-hint.mjs';
import { dutmalAt, dutmalPaintPlan, paintDutmal } from './dutmal-paint.mjs';
import { dutmalAnchorAtPoint } from './dutmal-anchor-geometry.mjs';
import { equationAnchorAtPoint } from './equation-anchor-geometry.mjs';
import { equationPaintAt } from './equation-render-content.mjs';
import { floatingEquationFrame } from './floating-equation.mjs';
import { floatingEquationItems } from './floating-equation-items.mjs';
import { paintEquation } from './equation-paint.mjs';
import { paintNoteSeparator } from './note-separator-paint.mjs';
import {
  overlayTableBox,
  pictureOpacityProbe,
  splitOverlayTables,
} from './overlay-table-scene.mjs';
import { tablePaintScene } from './table-text-paint-order.mjs';
import { hitPictureLayers } from './picture-hit-test.mjs';
import { chartAnchorAtPoint } from './chart-anchor-geometry.mjs';
import { paintPictureSelection } from './picture-selection-paint.mjs';
import { paintTextSelectionBackground } from './text-selection-paint.mjs';
import { canvasViewportMetrics } from './canvas-viewport-metrics.mjs';
import { canvasHorizontalExtent } from './canvas-horizontal-extent.mjs';
import { pictureResizeHandles, pictureResizeGuideGeometry } from './picture-resize-geometry.mjs';
import { characterShadeRangesState } from './character-shade-selection.mjs';
import { characterEffectRangesState } from './character-effect-selection.mjs';
import {
  characterOutlineRangesState,
  characterOutlineRangesKind,
} from './character-outline-selection.mjs';
import { paintCharacterRelief } from './character-relief-style.mjs';
import { paintCharacterShadow } from './character-shadow-style.mjs';
import { paintCharacterOutline } from './character-outline-paint.mjs';
import { selectedFontIds } from './character-font-selection.mjs';
import {
  rowAtY,
  rowLeft,
  rowVisualHeight,
  rowTop,
  rowItemBox,
  rowTextTop,
  TEXT_LEFT,
} from './row-geometry.mjs';
import {
  caretGeometry,
  selectionRects,
  rowSelectionRects,
  selectionIntersectsText,
} from './text-geometry.mjs';
import { createTextStyle } from './text-style.mjs';
import {
  canvasGlyphGeometry,
  cellGlyphTopOffset,
  paintCanvasGlyph,
} from './canvas-glyph-geometry.mjs';
import { inlineCellShadeWidth, trailingSpaceStart } from './trailing-space-flow.mjs';
import { layoutTableContent } from './table-flow.mjs';
import { attachCreatedTableFlow, createdCellParagraph } from './created-table-flow.mjs';
import { projectCreatedCellDraft } from './created-cell-draft.mjs';
import { adjacentCell, tableCellPlace, tableCellPoint } from './table-navigation.mjs';
import {
  characterTogglePatch,
  characterPropertyResourceValue,
  characterSelectionState,
  characterRangesState,
} from './character-property-selection.mjs';
import { characterSizeState, characterSizeRangesState } from './character-size-selection.mjs';
import {
  paragraphSelectionOwner,
  paragraphSelectionRanges,
  paragraphSelectionText,
  followingOwnerParagraph,
  ownerSelectionRanges,
  selectionHoldsObject,
} from './paragraph-selection.mjs';
import { caretLook, pasteLook, selectionLines } from './styled-clipboard.mjs';
import { movedText, planTextMove } from './text-move.mjs';
import { observedParagraphHeading, unavailableHeading } from './paragraph-heading.mjs';
import { adjacentOwnedParagraph } from './paragraph-navigation.mjs';
import { paintUnderline } from './underline-paint.mjs';
import { bulletPictureId } from '../../js/bullet-picture.mjs';
import { bulletPictureTargets, paintNumberPrefix } from './number-prefix-paint.mjs';
import { createPictureResources } from './picture-resources.mjs';
import { createChartDisplayResources } from './chart-display-resources.mjs';
import { projectChartSeries } from './chart-series-data.mjs';
import { chartBarPrimitives } from './chart-bar-primitives.mjs';
import { previewChartLayers } from './chart-preview-layers.mjs';
import { paintChartPreview } from './chart-preview-paint.mjs';
import { inlinePictureIndex, picturePositionKey, paintInlinePicture } from './picture-inline.mjs';
import { bodyColumnRules, paintBodyColumnRules } from './body-column-rules.mjs';
import { PAGE_BACKGROUND_NODE } from '../../js/page-border.mjs';
import { tableZoneBoxes } from './table-zones.mjs';
import {
  pageBackgroundSections,
  pageBackgroundTone,
  pageBorderPlan,
  paintPageBorders,
} from './page-border.mjs';
import { decodeTiff, isTiff } from './tiff-picture.mjs';
import { decodeWmf, isWmf } from './wmf-picture.mjs';
import { inlinePictureRowPlacement } from './inline-picture-row-placement.mjs';
import { attachRowBaselines, lineItemDescriber } from './row-baseline.mjs';
import { turnVerticalCells } from './vertical-cell-flow.mjs';
import { inlineTextlessShapes } from './textless-shape-anchors.mjs';
import { withRoundedSources } from './rounded-rectangle.mjs';
import { layoutMemoFallback } from './memo-fallback-layout.mjs';
import { paintMemoCards, paintMemoMarks } from './memo-pane-paint.mjs';
import { inlineChartIndex } from './chart-inline.mjs';
import { pageLayoutFailureSummary } from './page-layout-failure-summary.mjs';
import { previewPictureLayers } from './picture-layers.mjs';
import { pictureLayoutCoverage } from './picture-layout-coverage.mjs';
import { paintPictureQuad } from './picture-quad-paint.mjs';
import { previewLineLayers } from './line-layers.mjs';
import { paintLine } from './line-paint.mjs';
import { previewDrawingOutlineLayers } from './drawing-outline-layers.mjs';
import { paintDrawingOutline as paintSourceDrawingOutline } from './drawing-outline-paint.mjs';
import { createPageLayoutSession } from './page-layout-session.mjs';
import {
  paintedObjectKeys,
  paintObjectPlaceholders,
  placeholderLayers,
  undrawnObjectPlaceholders,
} from './object-placeholder-paint.mjs';
import { layoutHwp5PageContent } from './hwp5-page-layout.mjs';
import { withStatedTables } from './stated-table-height.mjs';
import { growTextBoxes } from './text-box-growth.mjs';
import { paintVerticalGlyph } from './drawing-vertical-text.mjs';
import { HWP5_WINDOW_LAYOUT_SCOPE, layoutHwp5WindowContent } from './hwp5-window-page-layout.mjs';
import { draftParagraph, projectDraftObjects, withoutLostCells } from './draft-content.mjs';
import { changedParagraph, patchDraftRows } from './draft-row-patch.mjs';
import {
  compatibleChartPreviewKeys,
  createChartPreviewResourceReader,
} from './chart-preview-resource-reader.mjs';
import { paintRowTransform, printCellPictureClip } from './row-transform-paint.mjs';
import { paintTabLeader } from './tab-leader-paint.mjs';
import {
  rectangleImages,
  rectangleImageId,
  rectangleImageTarget,
  visibleRectangleImages,
} from './rectangle-image.mjs';
import { paintDrawingFill } from './drawing-fill-paint.mjs';
import { drawingFillOccluder } from './drawing-fill-occluder.mjs';
import { previewRectangleLayers } from './rectangle-layers.mjs';
import { paintEllipse } from './ellipse-paint.mjs';
import { indexPrintEllipses, printEllipseKey } from './print-ellipses.mjs';
import { indexPrintPolygons, printPolygonSources } from './print-polygons.mjs';
import {
  assertPrintTextboxGlyph,
  assertPrintTextboxShade,
  indexPrintTextboxes,
  printTextboxSources,
} from './print-textboxes.mjs';
import {
  ownedColumnSeparators,
  paintColumnSeparator,
  printColumnSeparatorParts,
} from './owned-column-separators.mjs';
import { printTextboxGlyphText } from './print-textbox-caption.mjs';
import { paintCurve, paintedCurveChild } from './curve-paint.mjs';
import { groupedPaintOrder } from './grouped-paint-order.mjs';
import { selectFrontGroupPicture } from './front-group-picture.mjs';
import { drawingPageAnchor } from './drawing-page-anchor.mjs';
import { indexPrintGroups, printGroupSource } from './print-groups.mjs';
import { frontTextboxes } from './front-textboxes.mjs';
import {
  behindTextboxScene,
  behindTextboxObjects,
  paintBehindTextboxScene,
} from './behind-textbox-scene.mjs';
import { groupedLayoutCoverage } from './grouped-layout-coverage.mjs';
import { paintPagePaper } from './page-paper-paint.mjs';
import { emphasisedLetters, paintEmphasisMarks } from './character-emphasis-paint.mjs';
import { createOlePreviews } from './ole-previews.mjs';
import { createMasterPageUnderlay } from './master-page-underlay.mjs';
import { paintPageNumberGlyphs } from './page-number-glyphs.mjs';
import { pageTextLayer } from './page-text-layer.mjs';
import { compositionAt, compositionCopyText } from './character-composition-content.mjs';
import { checkBoxProxyBoxes, hitCheckBoxProxy } from './checkbox-proxy-geometry.mjs';
import { paintCheckBoxProxy } from './checkbox-proxy-paint.mjs';
import { rowPageClipContains } from './row-page-clip.mjs';
import { inlineCheckBoxIndex, checkBoxPositionKey } from './checkbox-inline-layout.mjs';
import { paintSourceCheckBox } from './checkbox-source-paint.mjs';
/** The curve of a watermark for pictures without the white edge that was measured. */
const WATERMARK_LOOK = tableImageLook({ brightness: 70, contrast: -50, gray: true });
export function createRenderer(
  canvas,
  viewportElement,
  spacer,
  onLayout = () => {},
  environment = {},
  privatePlacementPort = null,
  documentOutput = false,
) {
  const realm = canvas.ownerDocument?.defaultView ?? globalThis;
  const requestAnimationFrame =
    environment.requestFrame ?? realm.requestAnimationFrame?.bind(realm);
  const cancelAnimationFrame = environment.cancelFrame ?? realm.cancelAnimationFrame?.bind(realm);
  const ResizeObserver = environment.ResizeObserver ?? realm.ResizeObserver;
  const setInterval = environment.setInterval ?? realm.setInterval.bind(realm);
  const clearInterval = environment.clearInterval ?? realm.clearInterval.bind(realm);
  const setTimeout = environment.setTimeout ?? realm.setTimeout.bind(realm);
  const clearTimeout = environment.clearTimeout ?? realm.clearTimeout.bind(realm);
  const createImageBitmap = environment.createImageBitmap ?? realm.createImageBitmap?.bind(realm);
  const Blob = environment.Blob ?? realm.Blob;
  const OffscreenCanvas = environment.OffscreenCanvas ?? realm.OffscreenCanvas;
  const viewport = viewportElement;
  const ctx = canvas.getContext('2d');
  const measureContext = ctx;
  if (!ctx) throw new Error('Canvas2DUnavailable');
  const rendererGlyphMetrics = createRendererGlyphMetrics(ctx);
  let content = { paragraphs: [], limited: false },
    layout = { rows: [], limited: false };
  let projectionDeferred = false;
  const paragraphLookup = createParagraphLookup();
  const evidenceDescriptor = Object.getOwnPropertyDescriptor(
    environment,
    'nativeGeometryEvidenceReader',
  );
  const evidenceReader = evidenceDescriptor?.value;
  const readGeometryEvidence = (evidence, value) => {
    const current = Object.getOwnPropertyDescriptor(environment, 'nativeGeometryEvidenceReader');
    if (
      typeof evidenceReader !== 'function' ||
      !current ||
      current.value !== evidenceReader ||
      current.writable !== evidenceDescriptor.writable ||
      current.configurable !== evidenceDescriptor.configurable ||
      current.enumerable !== evidenceDescriptor.enumerable
    )
      return undefined;
    return evidenceReader(evidence, value);
  };
  const hostEpochs = createHostEpochReaders(environment);
  const pictureRefreshGate = createNativePictureRefreshGate(readGeometryEvidence);
  const nativeGeometry = createNativeGeometryDeps({
    readEvidence: readGeometryEvidence,
  });
  const canvasMeasurementPolicy = createCanvasMeasurementPolicy(ctx, realm);
  const readMeasurementPolicy = () =>
    canvasMeasurementPolicy.current(hostEpochs.geometryMeasurementEpoch());

  let cellHeightMeasurement = null,
    cellHeightCapture = null;
  let interactionRevision = 0,
    paintedInteractionStamp = null;
  const interactionStamp = () => [
    ...historySelectionStamp(interaction),
    interaction.historyPending === true,
    interaction.active === true,
    ...historySelectionStamp(interaction.composition),
  ];
  const paintedSize = { width: canvas.width, height: canvas.height };
  let geometryEvidence,
    measurementEpoch = 0;
  let draft = null,
    interaction = {},
    onGeometry = () => {},
    blink = 0,
    caretVisible = true;
  let resizeGuide = null;
  let displayOptions = DEFAULT_CANVAS_DISPLAY_OPTIONS;
  let viewScale = 1,
    closed = false;
  let selectedPicture = null;
  let pictureSelectionReceipt = null,
    objectSelectionReceipt = null;
  let selectedObject = null,
    selectedObjectSource = null,
    selectedObjectEpoch = null;
  // Where the selected object was pressed, as a header shows it on each of its pages.
  let selectionPress = null;
  const paintedSelectedPicture = () => {
    const items = [...paintedPictures.front, ...paintedPictures.behind].filter(
      ({ picture }) =>
        picture.section === selectedPicture?.section &&
        picture.pictureNode === selectedPicture.pictureNode,
    );
    return pressedInstance(items, selectionPress) ?? items[0] ?? null;
  };
  let selectableFrames = [];
  let chartResizeSelection = null;
  let pictureResizeSelection = null,
    pictureResizeGuide = null,
    // The object a drag moves or resizes, copied from the frame before its selection marks.
    objectPreview = null;
  let tableBackgroundReader = null;
  let resourceEpoch;
  let resourceDocument;
  let resourceProviderEpoch;
  let layoutGeneration = 0,
    resourceGeneration = 0,
    paintedStamp = null,
    holdingFrame = false;
  let paintedFrame = null,
    pictureWaitTimer = 0,
    pictureWaitExpired = false;
  const pictureWaitMs = environment.pictureWaitMs ?? 250;
  if (!Number.isFinite(pictureWaitMs) || pictureWaitMs < 0)
    throw new Error('InvalidPictureWaitTimeout');
  const stopPictureWait = () => {
    clearTimeout(pictureWaitTimer);
    pictureWaitTimer = 0;
  };
  let pictureReader = null,
    pictures = new Map();
  let chartReader = null;
  let hwp5ChartReader = null;
  let chartLayers = {
      items: [],
      unavailable: [],
      pending: 0,
      total: 0,
      height: 0,
      exact: false,
      mode: 'preview-overlay',
    },
    paintedCharts = [];
  const paragraphFlowReuse = createParagraphFlowReuse(
    undefined,
    isMeasurementPlacementPort(privatePlacementPort) ? privatePlacementPort : null,
  );
  const chartResources = createChartDisplayResources({
    read: (section, wrapper) =>
      chartReader
        ? chartReader(section, wrapper)
        : Promise.reject(new Error('ChartDisplayReaderUnavailable')),
    onChange: (_section, _wrapper, same) => {
      // A chart that comes back as it was moves nothing on the pages.
      if (!same) {
        measurementEpoch++;
        paragraphFlowReuse.clear();
      }
      reflow();
    },
  });
  const hwp5ChartResources = createHwp5ChartResources({
    current: () => content,
    read: (section, control) =>
      hwp5ChartReader
        ? hwp5ChartReader(section, control)
        : Promise.reject(new Error('Hwp5ChartReaderUnavailable')),
    onChange: () => {
      measurementEpoch++;
      paragraphFlowReuse.clear();
      reflow();
    },
  });
  let chartPreviewRead = (section, wrapper) => chartResources.status(section, wrapper);
  const beginChartReads = () => {
    const pending = [];
    if (!closed && content.hwp5ChartDisplayAvailable === true && hwp5ChartReader)
      for (const target of content.hwp5ChartTargets ?? [])
        if (!target.error_name)
          pending.push(hwp5ChartResources.load(target.section, target.controlNode).catch(() => {}));
    if (closed || content.chartDisplayAvailable !== true || !chartReader) return pending;
    for (const target of content.chartTargets ?? []) {
      if (
        !target.error_name &&
        Number.isInteger(target.paragraph) &&
        Number.isInteger(target.anchorUnit)
      )
        pending.push(chartResources.load(target.section, target.wrapper).catch(() => {}));
    }
    return pending;
  };
  let pictureLayers = { behind: [], front: [] };
  let paintedPictures = { behind: [], front: [] };
  let picturePaintOrder = [];
  let lineLayers = { behind: [], front: [], unavailable: [] };
  let objectPlaceholders = [];
  let imageRectangles = [];
  let paragraphFrameOwners = new Map();
  const pageLayoutSession = createPageLayoutSession();
  let columnSeparators = new Map();
  let bodyColumns = [];
  let pageBorders = [];
  let drawingOutlineLayers = { behind: [], front: [], unavailable: [] };
  let frontShapes = [];
  let paintedLineAnchors = new Set();
  let floatingEquationPreview = null;
  let paintedCheckBoxes = [],
    checkBoxPaintScrollTop = null;
  let checkBoxPaintScrollLeft = null;
  let inlineCheckBoxes = new Map();
  let inlineForms = new Map();
  const formAutoSizeFrames = createFormAutoSizeFrames();
  const requestAutoSize = createCanvasFormAutoSizer(ctx);
  const formTextDraftMeasurements = createFormTextDraftMeasurements(requestAutoSize);
  let currentFormDraftContexts = new WeakMap();
  let paintedFormTargets = [];
  let paintedFormTargetSet = new WeakSet();
  let paintedFormTargetByOwner = new WeakMap();
  const formGeometryWatchers = new Set();
  let pictureDecoder = (bytes) => createImageBitmap(new Blob([bytes]));
  const createPictureSurface = (width, height) => new OffscreenCanvas(width, height);
  // Browsers read neither a Windows Metafile nor, mostly, a TIFF, so every host decodes them here.
  const decodePicture = (bytes) => {
    if (isWmf(bytes))
      return decodeWmf(bytes, {
        createSurface: createPictureSurface,
        decodeBitmap: createImageBitmap,
      });
    if (!isTiff(bytes)) return pictureDecoder(bytes);
    const { rgba, width, height } = decodeTiff(bytes);
    return createImageBitmap(new ImageData(rgba, width, height));
  };
  const decodedResourceGeometry = createDecodedResourceGeometryEpoch(realm);
  let pictureTones = new Map();
  const bitmapDecodeOptions = {
    decode: decodePicture,
    createSurface: createPictureSurface,
  };
  const pictureResources = createPictureResources({
    read: (section, node) =>
      pictureReader
        ? pictureReader(section, node)
        : Promise.reject(new Error('PictureReaderUnavailable')),
    readBackground: (section, node) =>
      tableBackgroundReader
        ? tableBackgroundReader(section, node)
        : Promise.reject(new Error('TableBackgroundReaderUnavailable')),
    decodeIdentity: (source) => {
      if (source.kind !== 'table-background')
        return pictureTones.get(`${source.section}:${source.node}`) ?? null;
      if (source.node === PAGE_BACKGROUND_NODE)
        return pageBackgroundTone(pageBorders, source.section);
      if (bulletPictureId(source.node) !== null || rectangleImageId(source.node) !== null)
        return null;
      const fill = tableBackgroundFillForSource(tableBorders, source.section, source.node);
      return [fill.decodeProfile, fill.tone].filter(Boolean).join(' ') || null;
    },
    decode: (bytes, source) => {
      if (source.kind === 'picture' && source.identity === LEGACY_WATERMARK_TONE)
        // The measured raster has a white edge. The others take the same curve.
        return decodeLegacyWatermarkTone(bytes, bitmapDecodeOptions).catch(() =>
          decodeTableImageTone(bytes, WATERMARK_LOOK, bitmapDecodeOptions),
        );
      if (source.kind === 'picture' && source.identity)
        return decodeTableImageTone(bytes, source.identity, bitmapDecodeOptions);
      if (source.kind === 'table-background') {
        // What lies under a picture that covers it is not painted, so the picture must be opaque.
        const opaque = source.identity?.startsWith(OPAQUE_TOTAL_JPEG);
        if (opaque && (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff))
          throw new Error('UnsupportedTableBackgroundImageEncoding');
        const tone = opaque ? source.identity.slice(OPAQUE_TOTAL_JPEG.length + 1) : source.identity;
        if (tone === LEGACY_WATERMARK_TONE)
          return decodeLegacyWatermarkTone(bytes, bitmapDecodeOptions);
        if (tone) return decodeTableImageTone(bytes, tone, bitmapDecodeOptions);
      }
      return decodePicture(bytes);
    },
    onChange: (section, node, kind) => {
      decodedResourceGeometry.observe(pictureResources.status(section, node, kind));
      resourceGeneration++;
      schedule();
    },
  });
  const olePreviews = createOlePreviews({ decode: decodePicture, changed: () => schedule() });
  const masterPages = documentOutput
    ? null
    : createMasterPageUnderlay({
        realm,
        createSheet: createSheetRenderer,
        changed: () => schedule(),
      });
  const pictureStatus = (section, node, kind = 'picture') => {
    const entry = pictureResources.status(section, node, kind);
    return entry?.refreshing ? { ...entry, bitmap: null } : entry;
  };
  let pictureStamp;
  let strokeOwners, strokeOwnersOf;
  let sourceObservationState = null;
  // Detached print sheets can reuse the verified immutable paragraph coordinates across pages.
  let sheetParagraphLookup = null;
  let ownedBodyDraftProjection = null;
  // What the current layout was measured with, for a change of text that keeps its lines.
  let draftMeasurement = null;
  let display = content,
    pictureDisplay = content,
    fontAt = createTextStyle(content, FONT);
  let tableBorders = tableBorderPaintIndex(content);
  // Geometry is owned by reflow. A generation, rather than the mutable layout
  // object's identity or a deep copy, separates its model and painted versions.
  const frameStamp = (
    metrics = canvasViewportMetrics(
      viewportElement,
      viewScale,
      environment.devicePixelRatio?.() ?? realm.devicePixelRatio ?? 1,
    ),
  ) => {
    if (!metrics) return null;
    const bounds = canvas.getBoundingClientRect?.();
    return [
      layoutGeneration,
      displayOptions,
      resourceGeneration,
      content,
      display,
      layout,
      resourceEpoch,
      resourceDocument,
      metrics.scrollTop,
      metrics.scrollLeft,
      metrics.scale,
      metrics.width,
      metrics.height,
      metrics.ratio,
      metrics.pixelWidth,
      metrics.pixelHeight,
      canvas.width,
      canvas.height,
      viewport.clientWidth,
      viewport.clientHeight,
      viewScale,
      canvas.style.width,
      canvas.style.height,
      bounds?.width,
      bounds?.height,
    ];
  };
  // Opaque presentation lineage is derived solely from the existing full stamp.
  // Observation of any different/invalid scene retires its certificate, including ABA.
  let observedPaintSceneStamp = null,
    paintSceneCertificate = null;
  const selectionPaintFrames = new WeakMap();
  const samePaintStamp = (a, b) =>
    a !== null &&
    b !== null &&
    a.length === b.length &&
    a.every((value, index) => Object.is(value, b[index]));
  const observePaintScene = (stamp) => {
    if (!samePaintStamp(observedPaintSceneStamp, stamp)) {
      observedPaintSceneStamp = stamp?.slice() ?? null;
      paintSceneCertificate = stamp ? Object.freeze({}) : null;
    }
    return paintSceneCertificate;
  };
  const isPaintedFrameCurrent = () => {
    if (closed || projectionDeferred || holdingFrame || !paintedStamp) {
      observePaintScene(null);
      return false;
    }
    const current = frameStamp();
    observePaintScene(current);
    return samePaintStamp(paintedStamp, current);
  };
  const stopBlink = () => {
    clearInterval(blink);
    blink = 0;
  };
  const publishLayoutDataset = () => {
    const windowFragment = pictureDisplay.format === 'hwp5' && Boolean(pictureDisplay.window);
    canvas.dataset.horizontalExtentError =
      canvasHorizontalExtent(layout.pages, viewport.clientWidth, TEXT_LEFT, viewScale) === null
        ? 'InvalidPageScrollExtent'
        : '';
    canvas.dataset.rows = String(layout.rows.length);
    canvas.dataset.pageLayoutError = layout.pageLayoutError ?? '';
    canvas.dataset.pageNumberError = layout.pageNumberError ?? '';
    canvas.dataset.memoPaneCount = String(layout.memoPaneBoxes?.length ?? 0);
    canvas.dataset.memoPaneMode = layout.memoPaneMode ?? '';
    canvas.dataset.memoPaneError = layout.memoPaneError ?? '';
    canvas.dataset.pageLayoutFailure = layout.pageLayoutFailure
      ? JSON.stringify(layout.pageLayoutFailure)
      : '';
    canvas.dataset.pageLayoutTableNode =
      layout.pageLayoutTableNode === undefined ? '' : String(layout.pageLayoutTableNode);
    canvas.dataset.pageLayoutAnchorReason = layout.pageLayoutAnchorReason ?? '';
    canvas.dataset.pageLayoutPolicyReason = layout.pageLayoutPolicyReason ?? '';
    canvas.dataset.pageLayoutSourceCoverage = layout.sourceCoverage ?? '';
    canvas.dataset.pageLayoutUnverifiedDrawings = JSON.stringify(
      layout.unverifiedDrawingSources ?? [],
    );
    canvas.dataset.pageLayoutUnverifiedTables = JSON.stringify(layout.unverifiedTableSources ?? []);
    canvas.dataset.pageLayoutUnverifiedSections = JSON.stringify(
      layout.unverifiedSectionSources ?? [],
    );
    canvas.dataset.pageLayoutMode = layout.pageLayoutMode ?? 'logical-fallback';
    canvas.dataset.pageLayoutScope =
      layout.layoutScope ?? (windowFragment ? HWP5_WINDOW_LAYOUT_SCOPE : 'document-preview');
    canvas.dataset.documentPageNumbersExact =
      windowFragment || layout.documentPageNumbersExact === false ? 'false' : 'unverified';
    canvas.dataset.limited = String(layout.limited);
  };
  const bulletPicture = (node) => pictureResources.backgrounds.get(0, node)?.bitmap;
  const prepareVisibleResources = (
    metrics = canvasViewportMetrics(
      viewportElement,
      viewScale,
      environment.devicePixelRatio?.() ?? realm.devicePixelRatio ?? 1,
    ),
  ) => {
    if (closed || !metrics) return { pendingPictures: [], resourcesPending: false };
    const wantedPictures = visiblePictureTargets(pictures, pictureLayers, layout.rows, {
      x: metrics.logicalScrollLeft,
      y: metrics.logicalScrollTop,
      width: metrics.logicalWidth,
      height: metrics.logicalHeight,
    });
    const backgrounds = tableBackgroundTargets(layout.boxes, tableBorders, {
      x: metrics.logicalScrollLeft,
      y: metrics.logicalScrollTop,
      width: metrics.logicalWidth,
      height: metrics.logicalHeight,
    });
    const rectangleTargets = visibleRectangleImages(imageRectangles, metrics);
    const wantedBackgrounds = [
      ...rectangleTargets,
      ...backgrounds.visible,
      ...pageBackgroundSections(pageBorders, metrics.logicalScrollTop, metrics.logicalHeight).map(
        (section) => ({ section, listNode: PAGE_BACKGROUND_NODE }),
      ),
      ...bulletPictureTargets(layout),
    ];
    pictureResources.retain(wantedPictures, wantedBackgrounds);
    const pendingPictures = [];
    for (const target of wantedBackgrounds)
      pendingPictures.push(
        pictureResources.backgrounds.load(target.section, target.listNode).catch(() => {}),
      );
    layout.missingRectangleImages = rectangleTargets.filter(
      ({ section, listNode }) => !pictureResources.backgrounds.get(section, listNode)?.bitmap,
    );
    layout.tableBackgroundCoverage = tableBackgroundCoverage(backgrounds, {
      status: (section, node) => pictureStatus(section, node, 'table-background'),
    });
    for (const picture of wantedPictures)
      pendingPictures.push(
        pictureResources.load(picture.section, picture.pictureNode).catch(() => {}),
      );
    layout.pictureCache = pictureResources.stats();
    const waiting = (entry) => entry && (entry.refreshing || (!entry.bitmap && !entry.error));
    const resourcesPending =
      wantedPictures.some((p) => waiting(pictureResources.get(p.section, p.pictureNode))) ||
      wantedBackgrounds.some((p) =>
        waiting(pictureResources.backgrounds.get(p.section, p.listNode)),
      );
    return { pendingPictures, resourcesPending };
  };
  const paint = (output = null) => {
    const groupedTextboxFrames = [],
      paintedDrawingFrames = [],
      filledRectangles = [],
      strokeFrames = [],
      // Shapes in front of the text whose colour can be pressed, in the order they were painted.
      filledShapes = [],
      rectangleOutlinePaints = [];
    // A frozen content never changes, and a caret that blinks asks the same again.
    if (strokeOwnersOf !== content || !Object.isFrozen(content)) strokeOwners = undefined;
    strokeOwnersOf = content;
    const selectionObservation = (section, node) =>
      (strokeOwners ??= createDrawingSelectionObservationQuery(content)).get(section, node);
    const strokeOwner = (section, node) => selectionObservation(section, node)?.row;
    const recordStrokeFrame = (frame) => {
      if (frame) {
        paintedDrawingFrames.push(frame);
        strokeFrames.push(frame);
        if (frame.inside && !frame.polygonBehind) filledShapes.push(frame);
      }
    };
    const paintDrawingOutline = (ctx, source, origin, scrollTop, selectionFrame = origin) => {
      const painted = paintSourceDrawingOutline(ctx, source, origin, scrollTop);
      if (painted) {
        const frame = { source, rectangle: selectionFrame };
        paintedDrawingFrames.push(frame);
        if (Array.isArray(source?.rectangle?.points) && !source.hwpxPolygon && !source.hwp5Polygon)
          rectangleOutlinePaints.push(frame);
      }
      return painted;
    };
    if (closed) return;
    const held = queuedTypingHold;
    if (held && projectionDeferred) {
      let current = false;
      try {
        current = held.current() === true;
      } catch {
        /* 유예 검증 실패는 기존 fresh 경로다. */
      }
      if (!closed && queuedTypingHold === held && current) return;
      queuedTypingHold = null;
      if (closed) return;
    }
    flushProjection(false);
    const paintInteractionRevision = interactionRevision;
    const paintInteractionStamp = interactionStamp();
    const paintSelection = output || interaction.historyPending ? {} : interaction;
    const metrics =
      output?.metrics ??
      canvasViewportMetrics(
        viewportElement,
        viewScale,
        environment.devicePixelRatio?.() ?? realm.devicePixelRatio ?? 1,
      );
    if (!metrics) return;
    // Every painter in this frame receives the same logical scroll origin.
    const viewport = { scrollTop: metrics.logicalScrollTop };
    const formPaintScrollTop = viewportElement.scrollTop,
      formPaintScrollLeft = viewportElement.scrollLeft ?? 0;
    const { logicalWidth: width, logicalHeight: height, ratio, pixelWidth, pixelHeight } = metrics;
    if (!output) {
      const pendingCharts = beginChartReads();
      const { pendingPictures, resourcesPending: picturesPending } =
        prepareVisibleResources(metrics);
      const chartsPending = (content.chartTargets ?? []).some((target) => {
        if (target.error_name) return false;
        const entry = chartResources.status(target.section, target.wrapper);
        return entry && !entry.value && !entry.error;
      });
      const hwp5ChartsPending = (content.hwp5ChartTargets ?? []).some((target) => {
        if (target.error_name) return false;
        const entry = hwp5ChartResources.status(target.section, target.controlNode);
        return entry && !entry.value && !entry.previewValue && !entry.error;
      });
      const resourcesPending = picturesPending || chartsPending || hwp5ChartsPending;
      canvas.dataset.chartPending = String(chartsPending);
      // Keep the last complete frame until the visible sources have been checked.
      // In particular, never erase a picture while an unchanged payload is read
      // again after a text operation. Failed sources settle and paint diagnostics.
      canvas.dataset.picturePending = String(Boolean(picturesPending));
      if (resourcesPending && !pictureWaitExpired) {
        holdingFrame = true;
        canvas.dataset.paintPending = 'true';
        if (!pictureWaitTimer)
          pictureWaitTimer = setTimeout(() => {
            pictureWaitTimer = 0;
            // This is a frame latency budget, never a resource failure deadline.
            // Valid slow reads/decodes keep their slots and publish normally later.
            pictureWaitExpired = true;
            schedule();
          }, pictureWaitMs);
        Promise.all([...pendingPictures, ...pendingCharts]).then(schedule);
        return;
      }
      stopPictureWait();
      holdingFrame = false;
      if (!resourcesPending) pictureWaitExpired = false;
      canvas.dataset.paintPending = 'false';
    }
    const ctx = output?.context ?? measureContext;
    paintedStamp = null;
    paintedInteractionStamp = null;
    paintedCharts = [];
    let paintedParagraphMarks = 0;
    let paintedFormattingMarks = 0;
    const paintedForms = new Set();
    paintedFormTargets = [];
    paintedFormTargetSet = new WeakSet();
    paintedFormTargetByOwner = new WeakMap();
    paintedCheckBoxes = [];
    checkBoxPaintScrollTop = null;
    checkBoxPaintScrollLeft = null;
    paintedPictures = { behind: [], front: [] };
    picturePaintOrder = [];
    if (!output) {
      canvas.style.width = `${metrics.width}px`;
      canvas.style.height = `${metrics.height}px`;
      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight)
        rendererGlyphMetrics.clear();
      canvas.width = paintedSize.width = pixelWidth;
      canvas.height = paintedSize.height = pixelHeight;
    }
    // Both print paths map the whole sheet to the rounded raster, including
    // its last partial pixel. The PDF text layer uses this same transform.
    const printSheet = environment.sheetOnly && environment.printSheet && width > 0 && height > 0;
    ctx.setTransform(
      output?.scaleX ?? (printSheet ? pixelWidth / width : ratio * metrics.scale),
      0,
      0,
      output?.scaleY ?? (printSheet ? pixelHeight / height : ratio * metrics.scale),
      0,
      0,
    );
    const textLayer = pageTextLayer(ctx);
    textLayer?.begin();
    ctx.fillStyle = '#ffffff';
    if (!environment.clearPaper) ctx.fillRect(0, 0, width, height);
    ctx.translate(-metrics.logicalScrollLeft, 0);
    if (!output && !environment.sheetOnly)
      paintPagePaper(ctx, layout.pages, viewport.scrollTop, width, height);
    if (!output && !environment.clearPaper)
      paintPageBorders(
        ctx,
        pageBorders,
        viewport.scrollTop,
        height,
        (section) => pictureResources.backgrounds.get(section, PAGE_BACKGROUND_NODE)?.bitmap,
      );
    const paintMasterPages = (front) =>
      masterPages.paint(ctx, {
        front,
        scrollTop: viewport.scrollTop,
        height,
        ratio: ratio * metrics.scale,
      });
    if (!output) {
      masterPages.observe(content, layout, resourceDocument);
      paintMasterPages(false);
    }
    const pagePictures = output
      ? { behind: output.scene.behind, front: output.scene.front }
      : pictureLayers;
    const paintPendingPicture = (item, x, y, pending) => {
      if (!pending) return;
      ctx.save();
      try {
        ctx.fillStyle = '#eef2f5';
        ctx.fillRect(x, y, item.width, item.height);
        ctx.strokeStyle = '#9aa9b5';
        ctx.strokeRect(x, y, item.width, item.height);
        ctx.beginPath();
        ctx.rect(x, y, item.width, item.height);
        ctx.clip();
        ctx.fillStyle = '#536574';
        ctx.font = '12px sans-serif';
        ctx.fillText('그림 불러오는 중', x + 4, y + Math.min(16, item.height));
      } finally {
        ctx.restore();
      }
    };
    if (!output && !environment.sheetOnly) paintMemoCards(ctx, layout, viewport.scrollTop, height);
    paintPageNumberGlyphs(
      ctx,
      output?.scene.glyphs ?? layout.pageNumberGlyphs,
      viewport.scrollTop,
      (glyph) =>
        fontAt(
          glyph.styleOwner ??
            (output
              ? output.paragraphs.get(`${glyph.section}:${glyph.paragraph}`)
              : display.paragraphs.find(
                  (p) => p.section === glyph.section && p.paragraph === glyph.paragraph,
                )),
          glyph.unit,
        ),
    );
    const rectangleLayers = previewRectangleLayers(pictureDisplay, layout);
    const groupCommands =
      output?.scene.groups.commands ??
      groupedPaintOrder(pictureDisplay, layout, rectangleLayers, pagePictures, lineLayers);
    const previewGroup = output
      ? null
      : selectFrontGroupPicture(pictureDisplay, { allowTextbox: true });
    const previewGroupRectangle = groupCommands.find(
      (command) =>
        command.kind === 'rectangle' &&
        command.section === previewGroup?.root.section &&
        command.rootNode === previewGroup.root.containerNode,
    );
    const previewGroupAnchor =
      previewGroupRectangle &&
      groupCommands.some(
        (command) => command.kind === 'picture' && command.item.picture === previewGroup.picture,
      )
        ? drawingPageAnchor(
            previewGroupRectangle.item.drawing,
            pictureDisplay.paragraphs,
            layout.rows,
          )
        : null;
    const behindTextboxes = behindTextboxScene(layout, drawingOutlineLayers);
    const groupTextKeys = new Set(
      groupCommands
        .filter((c) => c.kind === 'text' || c.kind === 'curve')
        .map((c) => `${c.section}:${c.node}`),
    );
    const recordFill = (item) => {
      const occluder = drawingFillOccluder(item);
      if (occluder) picturePaintOrder.push({ kind: 'occluder', item: occluder });
    };
    const recordFilledShape = (drawing, { x, y, width, height }) => {
      if (drawing.source.flow?.text_wrap !== 2)
        filledShapes.push({
          drawing,
          inside: (px, py) => px >= x && py >= y && px < x + width && py < y + height,
        });
    };
    const recordFilledRectangle = (item, filled, group) => {
      const child =
        group &&
        filled &&
        !output &&
        groupedBareDrawingSolidFill(content, {
          kind: 'drawing',
          section: item.drawing.section,
          drawingNode: item.drawing.drawingNode,
        });
      const frame =
        child && item.fill?.color === child.fill.color
          ? {
              drawing: child.drawing,
              source: child.drawing.source,
              rectangle: item.rectangle,
              solidFillColor: child.fill.color,
            }
          : filledRectangleSelectionFrame(item, filled, display.format);
      if (frame) {
        paintedDrawingFrames.push(frame);
        filledRectangles.push(frame);
      }
    };
    const paintedGroupRectangles = [];
    const paintedGroupLines = [];
    const paintedPrintLines = output ? new Set() : null;
    let printGroupAnchorSeen = false;
    const paintedGroupEllipses = [];
    const paintedGroupCurves = [];
    const paintedEquations = [];
    const paintedInlinePictures = output ? new Set() : null;
    const printedDrawingParts = output ? [] : null;
    const printedEquations = output ? new Set() : null;
    const printedCheckBoxes = output ? new Set() : null;
    const paintedOverhangs = new Set();
    const createPrintPatternCanvas = output ? () => new OffscreenCanvas(1, 1) : undefined;
    const paintFill = (item) => {
      const target = rectangleImageTarget(item);
      const bitmap =
        target && pictureResources.backgrounds.get(target.section, target.listNode)?.bitmap;
      return paintDrawingFill(ctx, item, viewport.scrollTop, createPrintPatternCanvas, bitmap);
    };
    const paintRectangles = (list, group = false) => {
      for (const item of list) {
        const filled = paintFill(item);
        if (filled) recordFill(item);
        const outlined = paintDrawingOutline(
          ctx,
          item.drawing.source,
          item.origin,
          viewport.scrollTop,
          display.format === 'hwpx' && item.drawing.anchorNode === item.drawing.drawingNode
            ? item.rectangle
            : item.origin,
        );
        if (printedDrawingParts) {
          const key = printDrawingKey(item.drawing);
          if (filled) printedDrawingParts.push(`${key}:fill`);
          if (outlined) printedDrawingParts.push(`${key}:outline`);
        }
        const source = item.drawing.source;
        const polygon = source.hwpxPolygon === true || source.hwp5Polygon === true;
        if (filled && !group && !polygon) recordFilledShape(item.drawing, item.rectangle);
        if (polygon) {
          recordStrokeFrame(
            paintedPolygonSelectionFrame(
              item,
              strokeOwner(item.drawing.section, item.drawing.drawingNode),
              filled,
              outlined,
            ),
          );
        } else if (!outlined) recordFilledRectangle(item, filled, group);
        else {
          const frame = outlinedRectangleSelectionFrame(item, outlined, display.format);
          if (frame) filledRectangles.push(frame);
        }
        if (group && (filled || outlined)) {
          if (polygon) {
            const frame = paintedGroupedPolygonFrame(item, filled, outlined);
            if (frame) paintedGroupRectangles.push(frame);
          } else paintedGroupRectangles.push({ ...item, filled });
        }
      }
    };
    if (
      !output &&
      (floatingEquationPreview?.layout !== layout || floatingEquationPreview.display !== display)
    )
      floatingEquationPreview = {
        layout,
        display,
        items: floatingEquationItems(display, layout, printEquationKey),
      };
    const floatingEquations = [
      ...(output?.scene.equations ?? floatingEquationPreview.items),
    ].filter(([, item]) => !output || item.floating);
    const paintFloatingEquation = (key, item) => {
      const { paint, bounds, scale = 1 } = item;
      const y = item.y - viewport.scrollTop;
      if (!output && (bounds.y + bounds.height < viewport.scrollTop || y > height)) return;
      ctx.save();
      try {
        if (paint.color) ctx.fillStyle = paint.color;
        ctx.translate(item.x, y);
        if (scale !== 1) ctx.scale(scale, scale);
        paintEquation(
          ctx,
          paint.plan,
          paint.layout,
          paint.family,
          0,
          paint.layout.box.ascent,
          (left, top, right, bottom) =>
            printBoundsContain(
              bounds,
              item.x + scale * left,
              item.y + scale * top,
              item.x + scale * right,
              item.y + scale * bottom,
            ),
        );
        printedEquations?.add(key);
        if (!output && !draft && (scale === 1 || item.order !== undefined)) {
          const proof = paintedEquationObject(
            display,
            item.paragraph,
            item.row,
            paint.unit,
            paint,
            item.x,
            item.y,
          );
          if (proof)
            paintedEquations.push({
              ...proof,
              width: proof.width * scale,
              height: proof.height * scale,
            });
        }
      } catch (error) {
        if (output) throw error;
      } finally {
        ctx.restore();
      }
    };
    // Objects of every kind behind the text cover each other by their order in the document.
    const behindObjects = createObjectPaintQueue();
    const paintPlacedFill = (drawing) => {
      const filled = paintFill(drawing);
      if (filled && printedDrawingParts)
        printedDrawingParts.push(`${printDrawingKey(drawing)}:fill`);
      else if (filled && display.format === 'hwp5') {
        const source = display.drawings?.find(
          (item) => item.section === drawing.section && item.drawingNode === drawing.drawingNode,
        );
        recordFilledRectangle(
          { drawing: source, rectangle: drawing.rectangle, fill: drawing.fill },
          filled,
        );
        if (source) recordFilledShape(source, drawing.rectangle);
      }
    };
    const behindFills = new Set();
    for (const { section, drawingNode, source } of output ? [] : (pictureDisplay.drawings ?? [])) {
      const own = `${section}:${drawingNode}`;
      if (
        source?.flow?.text_wrap !== 2 ||
        behindTextboxes.owners.has(own) ||
        groupTextKeys.has(own)
      )
        continue;
      for (const item of layout.placedDrawings ?? [])
        if (`${item.section}:${item.drawingNode}` === own) {
          behindFills.add(own);
          behindObjects.add(source.flow.z_order, () => paintPlacedFill(item));
        }
    }
    for (const [key, item] of floatingEquations)
      if (item.behind) behindObjects.add(item.order, () => paintFloatingEquation(key, item));
    for (const item of output?.scene.behindPolygons ?? rectangleLayers.behind)
      behindObjects.add(item.zOrder, () => paintRectangles([item]), item.inTable);
    for (const item of (output ? [] : (layout.placedEllipses ?? [])).filter(
      (p) => p.layer === 'behind',
    ))
      behindObjects.add(item.zOrder, () => paintEllipse(ctx, item, viewport.scrollTop));
    for (const item of (layout.placedCurves ?? [])
      .filter((p) => p.layer === 'behind')
      .toSorted((a, b) => a.zOrder - b.zOrder || a.childOrder - b.childOrder))
      behindObjects.add(item.zOrder, () => paintCurve(ctx, item, viewport.scrollTop));
    const paintPictures = (list, behind = false) => {
      for (const item of list) {
        const resource = pictureStatus(item.picture.section, item.picture.pictureNode),
          bitmap = resource?.bitmap;
        const visual = item.visualBounds ?? item;
        if (visual.y + visual.height < viewport.scrollTop || visual.y > viewport.scrollTop + height)
          continue;
        const clip =
          item.cellClip && (output || printSheet)
            ? printCellPictureClip(item.cellClip, viewport.scrollTop, ctx.getTransform?.())
            : item.cellClip;
        const shown = clip ? { pageClip: clip } : item;
        if (!bitmap) {
          paintRowTransform(ctx, shown, viewport.scrollTop, () =>
            paintPendingPicture(item, item.x, item.y - viewport.scrollTop, resource?.refreshing),
          );
          continue;
        }
        try {
          let painted = false;
          paintRowTransform(ctx, shown, viewport.scrollTop, () => {
            painted =
              item.paintPlan.state === 'quad'
                ? paintPictureQuad(ctx, bitmap, item.picture, item.paintPlan.corners, {
                    x: item.paintOrigin?.x ?? item.x,
                    y: (item.paintOrigin?.y ?? item.y) - viewport.scrollTop,
                  })
                : paintInlinePicture(ctx, bitmap, item, item.x, item.y - viewport.scrollTop);
          });
          if (painted) {
            paintedPictures[behind ? 'behind' : 'front'].push(item);
            picturePaintOrder.push({ kind: 'picture', item, behind });
          }
        } catch {
          /* 개별 그림 실패는 텍스트를 차단하지 않습니다. */
        }
      }
    };
    for (const item of pagePictures.behind)
      behindObjects.add(item.zOrder, () => paintPictures([item], true));
    for (const item of output ? [] : lineLayers.behind)
      behindObjects.add(
        item.zOrder,
        () => paintLine(ctx, item.line, item.origin, viewport.scrollTop),
        item.inTable,
      );
    for (const item of output ? [] : drawingOutlineLayers.behind)
      if (!behindTextboxes.owners.has(`${item.drawing.section}:${item.drawing.drawingNode}`))
        behindObjects.add(item.zOrder, () =>
          paintDrawingOutline(ctx, item.drawing.source, item.origin, viewport.scrollTop),
        );
    const chartPaintFailures = [],
      chartAnnotations = [];
    const paintChart = (item) => {
      if (item.y + item.height <= viewport.scrollTop || item.y >= viewport.scrollTop + height)
        return;
      const failed = (reason) =>
        chartPaintFailures.push({
          section: item.target.section,
          wrapper: item.target.wrapper,
          reason,
        });
      try {
        if (
          paintChartPreview(
            ctx,
            item,
            viewport.scrollTop,
            (summary) =>
              chartAnnotations.push({
                section: item.target.section,
                wrapper: item.target.wrapper,
                ...summary,
              }),
            {
              requireTitleFit: !!output,
              requireLegendFit:
                !!output &&
                ((item.primitives?.lines ?? item.primitives?.area_rows)?.length > 1 ||
                  (item.primitives?.bar_3d && item.primitives.legend?.length > 1) ||
                  item.primitives?.of_pie?.membership?.combined?.global_fraction === 0),
            },
          )
        )
          paintedCharts.push(item);
        else failed('ChartPreviewPaintUnavailable');
      } catch (error) {
        failed(error?.message || 'ChartPreviewPaintFailed');
      }
    };
    const placeholders = placeholderLayers(
      objectPlaceholders,
      layout.hwp5OleFrames ?? pictureDisplay.oles,
    );
    const previewOf = ({ item, source }) => olePreviews.bitmap(resourceDocument, item, source);
    const paintPlaceholder = (placeholder) => {
      // Leave the space of a Contents-only chart clear on paper. The
      // editor still draws its marker and both paths count it as undrawn.
      if (
        printSheet &&
        placeholder.item.kind === 'oles' &&
        olePreviews.chartWithoutPicture(resourceDocument, placeholder.item, placeholder.source)
      )
        return;
      paintObjectPlaceholders(ctx, [placeholder.item], viewport.scrollTop, height, () =>
        previewOf(placeholder),
      );
    };
    layout.undrawnObjectCount = Object.values(placeholders)
      .flat()
      .filter((placeholder) => !placeholder.item.outline && !previewOf(placeholder)).length;
    if (olePreviews.pending()) canvas.dataset.olePending = 'true';
    else delete canvas.dataset.olePending;
    for (const placeholder of placeholders.behind)
      behindObjects.add(placeholder.order, () => paintPlaceholder(placeholder));
    const pageCharts = [];
    for (const item of output?.scene.charts ?? chartLayers.items) {
      const order = chartLayerOrder(content, item.target, 'behind');
      if (order === null) pageCharts.push(item);
      else behindObjects.add(order, () => paintChart(item));
    }
    // A filled shape in front of the text hides the text, which is painted first then.
    const coveringShapes = output
      ? []
      : frontShapes.filter((item) => !groupTextKeys.has(`${item.section}:${item.drawingNode}`));
    const coveringKeys = new Set(
      coveringShapes.map((item) => `${item.section}:${item.drawingNode}`),
    );
    // What stands behind the text comes first, with the letters of its boxes and tables.
    const paintUnderText = () => {
      for (const separator of output?.scene.separators ?? layout.noteSeparators ?? []) {
        const top = separator.y - viewport.scrollTop;
        if (top + separator.height < 0 || top > height) continue;
        paintNoteSeparator(ctx, separator, viewport.scrollTop);
      }
      paintBodyColumnRules(ctx, bodyColumns, viewport.scrollTop, height);
      for (const drawing of output?.scene.drawingFills ?? layout.placedDrawings ?? []) {
        const key = `${drawing.section}:${drawing.drawingNode}`;
        if (
          groupTextKeys.has(key) ||
          behindTextboxes.owners.has(key) ||
          coveringKeys.has(key) ||
          behindFills.has(key)
        )
          continue;
        paintPlacedFill(drawing);
      }
    };
    ctx.font = FONT;
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#7c8c99';
    layout.tableBorderCoverage = {
      none: 0,
      source: 0,
      proxy: 0,
      partial: 0,
      diagonalUnavailableCount: 0,
      paintFailureCount: 0,
      unavailableCount: 0,
      unavailable: [],
    };
    const showTableGrid = !output && displayOptions.showTableGrid === true;
    const showTransparentTableLines = !output && displayOptions.showTransparentTableLines === true;
    const showTableGuide = showTableGrid || showTransparentTableLines;
    let lineOrigins;
    // A block of cells with a style of its own paints as one cell, under or over those it holds.
    const paintZoneBoxes = (zones) => {
      for (const zone of zones ?? []) {
        const visual = tableBoxPaintBounds(zone);
        if (
          !visual ||
          visual.y + visual.height < viewport.scrollTop ||
          visual.y > viewport.scrollTop + height
        )
          continue;
        const bitmap =
          zone.zonePlan.fill?.state === 'image'
            ? pictureStatus(zone.section, zone.listNode, 'table-background')?.bitmap
            : undefined;
        ctx.save();
        try {
          paintRowTransform(ctx, zone, viewport.scrollTop, () =>
            paintTableBorder(ctx, zone, zone.zonePlan, viewport.scrollTop, {
              bitmap,
              createCanvas: createPrintPatternCanvas,
            }),
          );
        } finally {
          ctx.restore();
        }
      }
    };
    const paintTableBox = (box, underlay = false) => {
      const top = box.y - viewport.scrollTop;
      const visual = tableBoxPaintBounds(box);
      if (
        !visual ||
        visual.y + visual.height < viewport.scrollTop ||
        visual.y > viewport.scrollTop + height
      )
        return;
      ctx.save();
      try {
        ctx.fillStyle = '#7c8c99';
        const border = tableBorderPlanForBox(tableBorders, box);
        const backgroundResource =
          border.fill?.state === 'image'
            ? pictureStatus(box.section, box.listNode, 'table-background')
            : null;
        const bitmap = backgroundResource?.bitmap;
        if (backgroundResource?.refreshing && (underlay || !showTableGuide))
          paintRowTransform(ctx, box, viewport.scrollTop, () =>
            paintPendingPicture(box, box.x, top, true),
          );
        // Paint every background/guide in this layer before any cell ink. Adjacent
        // cells can share an edge; a later gray guide must not cover earlier ink.
        if (underlay) {
          paintRowTransform(ctx, box, viewport.scrollTop, () => {
            paintTableBorder(ctx, box, { state: 'none', fill: border.fill }, viewport.scrollTop, {
              bitmap,
              showTableGrid,
              createCanvas: createPrintPatternCanvas,
            });
            if (showTransparentTableLines)
              paintTransparentTableLines(ctx, box, border, viewport.scrollTop);
          });
          return;
        }
        const inkBorder = showTableGuide ? { ...border, fill: undefined } : border;
        if (border.state !== 'proxy') {
          const coverage = layout.tableBorderCoverage;
          const unavailable = (error, component) => {
            coverage.unavailableCount++;
            if (coverage.unavailable.length < 100)
              coverage.unavailable.push({
                section: box.section,
                tableNode: box.tableNode,
                listNode: box.listNode,
                error,
                ...(component ? { component } : {}),
              });
          };
          const diagonalDiagnostic = border.diagonalDiagnostic;
          if (diagonalDiagnostic) {
            coverage.diagonalUnavailableCount++;
            unavailable(diagonalDiagnostic.reason, 'diagonal');
          }
          if (border.state === 'unavailable') {
            // A known cell background is independent of an unsupported edge type.
            paintRowTransform(ctx, box, viewport.scrollTop, () =>
              paintTableBorder(
                ctx,
                box,
                { state: 'none', fill: inkBorder.fill },
                viewport.scrollTop,
                {
                  bitmap,
                  createCanvas: createPrintPatternCanvas,
                },
              ),
            );
            if (border.diagonals?.length) {
              let painted = false,
                transformed = false;
              try {
                transformed = paintRowTransform(ctx, box, viewport.scrollTop, () => {
                  painted =
                    paintTableDiagonals(ctx, box, border.diagonals, viewport.scrollTop) === true;
                });
              } catch {
                // A Canvas failure must not count this partial source as painted.
                painted = false;
              }
              if (transformed && painted) coverage.partial++;
              else {
                coverage.paintFailureCount++;
                // The outer diagnostic below already counts this unavailable cell.
              }
            }
            if (!diagonalDiagnostic) unavailable(border.error);
          } else {
            // paintRowTransform reports transform validity, not its callback's result.
            let painted = false;
            const transformed = paintRowTransform(ctx, box, viewport.scrollTop, () => {
              painted =
                paintTableBorder(ctx, box, inkBorder, viewport.scrollTop, {
                  onScreen: !output,
                  bitmap,
                  createCanvas: createPrintPatternCanvas,
                  origin: border.strokes?.some((stroke) => stroke.line)
                    ? (lineOrigins ??= tableLineOrigins(
                        scene.filter(({ kind }) => kind === 'box').map(({ item }) => item),
                      )).get(box)
                    : undefined,
                }) === true;
            });
            if (!transformed || !painted) {
              coverage.paintFailureCount++;
              if (!diagonalDiagnostic) unavailable('TableBorderPaintFailed');
            } else if (diagonalDiagnostic) {
              // Known siblings painted, but this cell is not complete source coverage.
              coverage.partial++;
            } else {
              coverage[border.state === 'none' && !border.diagonals?.length ? 'none' : 'source']++;
              const overhang = output?.headerTableOverhangs?.get(box);
              if (overhang) {
                if (box.pageOrdinal !== output.sheet.ordinal || paintedOverhangs.has(box))
                  throw Error(`PrintHeaderTablePaintIncomplete:${overhang.key}`);
                paintedOverhangs.add(box);
              }
            }
          }
          return;
        }
        layout.tableBorderCoverage.proxy++;
        paintRowTransform(ctx, box, viewport.scrollTop, () => {
          ctx.fillRect(box.x, top, box.width, 1);
          ctx.fillRect(box.x, top + box.height - 1, box.width, 1);
          ctx.fillRect(box.x, top, 1, box.height);
          ctx.fillRect(box.x + box.width - 1, top, 1, box.height);
        });
      } finally {
        ctx.restore();
      }
    };
    const displayRanges = paragraphSelectionRanges(
      content.paragraphs,
      paintSelection.anchor,
      paintSelection.focus,
      undefined,
      { sourcePositions: false },
    );
    let paintedChartAnchors = new Set();
    const paintPageCharts = () => {
      ctx.fillStyle = '#bad9f4';
      if (resizeGuide) {
        ctx.fillStyle = '#145b96';
        ctx.fillRect(
          resizeGuide.x + resizeGuide.width,
          resizeGuide.y - viewport.scrollTop,
          2,
          resizeGuide.height,
        );
        ctx.fillRect(
          resizeGuide.x,
          resizeGuide.y + resizeGuide.height - viewport.scrollTop,
          resizeGuide.width,
          2,
        );
        ctx.fillStyle = '#bad9f4';
      }
      for (const item of pageCharts) paintChart(item);
      for (const placeholder of placeholders.page) paintPlaceholder(placeholder);
      const chartPreviews = paintedCharts.filter((item) => !item.placeholder);
      const sourceSpacing = chartPreviews.filter(
        (item) =>
          item.primitives.spacing?.gap_width_defaulted === false &&
          item.primitives.spacing?.overlap_defaulted === false,
      ).length;
      const sourcePagePlacement =
        layout.pageLayoutMode === 'measured-chart-body' &&
        layout.chartWrapReservations?.length > 0 &&
        layout.chartWrapReservations.length === chartPreviews.length &&
        chartLayers.pending === 0 &&
        !chartLayers.unavailable.length &&
        !chartPaintFailures.length;
      layout.chartCoverage = {
        total: chartLayers.total,
        pending: chartLayers.pending,
        drawn: chartPreviews.length,
        sourceSpacing,
        sourcePagePlacement,
        warnings: chartPreviews.map((item) => ({
          section: item.target.section,
          wrapper: item.target.wrapper,
          codes: [...new Set(item.primitives.warnings ?? [])],
        })),
        unavailable: [...chartLayers.unavailable, ...chartPaintFailures],
        annotations: chartAnnotations,
        exact: false,
        mode: 'preview-overlay',
      };
      canvas.dataset.chartPreviewCount = String(chartPreviews.length);
      canvas.dataset.chartPreviewMode = 'preview-overlay';
      canvas.dataset.chartPagePlacement = sourcePagePlacement ? 'source' : 'preview';
      paintedChartAnchors = new Set([
        ...paintedCharts.map((item) =>
          picturePositionKey(item.target.section, item.target.paragraph, item.target.anchorUnit),
        ),
        ...objectPlaceholders.map((item) =>
          picturePositionKey(item.section, item.paragraph, item.anchorUnit),
        ),
      ]);
    };
    const shadowInsets = pictureLayers.inlineShadowInsets ?? { top: 0, bottom: 0 };
    const first = layout.spatialRows
      ? 0
      : Math.max(0, rowAtY(layout, viewport.scrollTop - shadowInsets.bottom));
    const paintParagraphLookup =
      output?.paragraphLookup ??
      ownedBodyDraftProjection?.beginFrame() ??
      (display === content ? sheetParagraphLookup : null) ??
      createStatePaintParagraphLookup(display.paragraphs, sourceObservationState, display);
    const formattingMarkCellScope = displayOptions.formattingMarks
      ? createFormattingMarkCellScope(display, layout.rows, layout.repeatedTableHeaderRows ?? [])
      : null;
    const outputFlowPictureAnchors = output?.flowPictureAnchors;
    const pageAreaTableAnchors = new Set(
      (layout.tableAnchors ?? [])
        .filter((anchor) => anchor.pageArea === 'header' || anchor.pageArea === 'footer')
        .map(
          (anchor) =>
            `${anchor.section}:${anchor.pageOrdinal}:${anchor.pageArea}:${anchor.hostParagraph}:${anchor.anchorUnit}`,
        ),
    );
    const paintLetterBorders = (row, i) => {
      const paragraph =
        createdCellParagraph(layout, row) ?? paintParagraphLookup.find(display.paragraphs, row);
      const boxes = characterBorderBoxes(row, (unit) => {
        const plan = fontAt.border(paragraph, unit);
        return (
          plan && {
            plan,
            top:
              rowTop(row, i) +
              rowItemBox(row, unit).top +
              (fontAt.script(paragraph, unit)?.offset ?? 0),
            height: fontAt.fontHeight(paragraph, unit),
          }
        );
      });
      paintCharacterBorders(ctx, boxes, rowLeft(row), viewport.scrollTop, {
        createCanvas: createPrintPatternCanvas,
      });
    };
    const paintTextRow = (row, i) => {
      const textbox = output?.scene.textboxRows.get(row);
      const pictureCell = output?.pictureCellRows.get(row);
      const boundedCell =
        pictureCell ?? output?.headerCellRows.get(row) ?? output?.columnCellRows.get(row);
      let paintedCellUnits = 0;
      const paintBounds = textbox ?? boundedCell;
      let textboxGlyphs = 0;
      if (output && row.memoPane) return;
      if (row.kind === 'gap') return;
      if (
        row.transform === undefined &&
        rowTop(row, i) - shadowInsets.top >= viewport.scrollTop + height
      )
        return;
      if (
        row.transform === undefined &&
        rowTop(row, i) + rowVisualHeight(row) + shadowInsets.bottom <= viewport.scrollTop
      )
        return;
      const textboxOwner =
        !output && row.drawingNode !== undefined && ['hwp5', 'hwpx'].includes(display.format)
          ? selectionObservation(row.section, row.drawingNode)
          : null;
      const groupedTextbox = textboxOwner?.groupedTextboxInsets === true;
      // A supported textbox with no stroke still has a current painted text frame.
      if (row.drawingNode !== undefined && !groupedTextbox) {
        for (const drawing of layout.placedDrawings ?? [])
          if (drawing.section === row.section && drawing.drawingNode === row.drawingNode)
            paintedDrawingFrames.push({
              source:
                drawing.source ??
                content.drawings?.find(
                  (v) => v.section === drawing.section && v.drawingNode === drawing.drawingNode,
                )?.source,
              rectangle: drawing.rectangle,
            });
      }
      const painted = paintRowTransform(ctx, row, viewport.scrollTop, () => {
        if (fontAt.hasBorders && row.kind === 'text') paintLetterBorders(row, i);
        paintTextSelectionBackground(
          ctx,
          rowSelectionRects(row, i, paintSelection.anchor, paintSelection.focus, displayRanges),
          viewport.scrollTop,
        );
        ctx.font = row.kind === 'label' ? LABEL_FONT : FONT;
        ctx.fillStyle = row.kind === 'label' ? '#526d80' : '#172b3b';
        if (row.kind === 'text') {
          const paragraph =
            createdCellParagraph(layout, row) ?? paintParagraphLookup.find(display.paragraphs, row);
          textLayer?.line();
          paintNumberPrefix(ctx, row, i, paragraph, fontAt, viewport.scrollTop, bulletPicture);
          const inlineCellRow =
            paragraph?.tableCell &&
            pictures.size &&
            row.text.includes('\ufffc') &&
            row.boundaries.some(
              ({ unit }) =>
                row.text[unit - row.startUnit] === '\ufffc' &&
                pictures.get(picturePositionKey(row.section, row.paragraph, unit)),
            );
          const hangingStart =
            inlineCellRow && row.lastLine && row.endUnit === paragraph.text.length
              ? trailingSpaceStart(row.text, row.startUnit)
              : Infinity;
          // Draw with the same grapheme advances used for hit-testing.
          for (let b = 0; b < row.boundaries.length - 1; b++) {
            const start = row.boundaries[b],
              end = row.boundaries[b + 1];
            if (
              row.text.slice(start.unit - row.startUnit, end.unit - row.startUnit) === '\ufffc' &&
              paintedChartAnchors.has(picturePositionKey(row.section, row.paragraph, start.unit))
            ) {
              if (pictureCell) paintedCellUnits += end.unit - start.unit;
              continue;
            }
            if (
              row.text.slice(start.unit - row.startUnit, end.unit - row.startUnit) === '\ufffc' &&
              pageAreaTableAnchors.has(
                `${row.section}:${row.pageOrdinal}:${row.pageArea}:${row.paragraph}:${start.unit}`,
              )
            )
              continue;
            if (
              output?.scene.groups.anchor?.row === row &&
              output.scene.groups.anchor.unit === start.unit &&
              row.text.slice(start.unit - row.startUnit, end.unit - row.startUnit) === '\ufffc'
            ) {
              if (printGroupAnchorSeen) throw Error('PrintGroupPaintIncomplete:anchor');
              printGroupAnchorSeen = true;
              continue;
            }
            if (
              previewGroupAnchor?.state === 'selected' &&
              previewGroupAnchor.host === row &&
              previewGroupRectangle.item.pageOrdinal === row.pageOrdinal &&
              previewGroup.root.anchorUnit === start.unit &&
              row.text.slice(start.unit - row.startUnit, end.unit - row.startUnit) === '\ufffc'
            )
              continue;
            if (
              layout.groupReservations?.some(
                (group) =>
                  group.section === row.section &&
                  group.paragraph === row.paragraph &&
                  group.anchorUnit === start.unit,
              )
            )
              continue;
            if (
              layout.placedEllipses?.some(
                (p) =>
                  p.paintPlan.state === 'planned' &&
                  p.section === row.section &&
                  p.paragraph === row.paragraph &&
                  p.anchorUnit === start.unit,
              )
            )
              continue;
            if (
              layout.placedCurves?.some(
                (p) =>
                  p.paintPlan.state === 'planned' &&
                  p.section === row.section &&
                  p.hostParagraph === row.paragraph &&
                  p.anchorUnit === start.unit,
              )
            )
              continue;
            if (
              [...rectangleLayers.behind, ...rectangleLayers.front].some(
                (item) =>
                  item.drawing.source.group_context === null &&
                  item.drawing.section === row.section &&
                  item.drawing.hostParagraph === row.paragraph &&
                  item.drawing.anchorUnit === start.unit,
              ) ||
              isInlineTableHostUnit(row, start.unit) ||
              layout.placedDrawings?.some(
                (d) =>
                  d.section === row.section &&
                  d.hostParagraph === row.paragraph &&
                  d.anchorUnit === start.unit,
              ) ||
              (outputFlowPictureAnchors
                ? outputFlowPictureAnchors.has(
                    picturePositionKey(row.section, row.paragraph, start.unit),
                  )
                : layout.flowPictures?.some(
                    (p) =>
                      p.section === row.section &&
                      p.paragraph === row.paragraph &&
                      p.anchorUnit === start.unit,
                  ))
            )
              continue;
            // An object that takes no room in its line has no mark there either.
            if (
              start.x === end.x &&
              row.text.slice(start.unit - row.startUnit, end.unit - row.startUnit) === '\ufffc'
            )
              continue;
            ctx.font = fontAt(paragraph, start.unit);
            ctx.fillStyle = fontAt.color(paragraph, start.unit) ?? '#172b3b';
            const field = row.hwpxHeaderTextboxPageField;
            const text =
              field?.unit === start.unit && end.unit === start.unit + 1
                ? field.text
                : displayRunText(
                    row.text.slice(start.unit - row.startUnit, end.unit - row.startUnit),
                    paragraph,
                    start.unit,
                    'text',
                    row.pageNumber,
                  );
            const x = rowLeft(row) + start.x,
              y = rowTop(row, i) - viewport.scrollTop + rowItemBox(row, start.unit).top;
            let glyphMetrics;
            const script = fontAt.script(paragraph, start.unit);
            const glyphY = y + (script?.offset ?? 0);
            const formKey = formPositionKey(row.section, row.paragraph, start.unit);
            const form = inlineForms.get(formKey);
            if (
              form &&
              row.text.slice(start.unit - row.startUnit, end.unit - row.startUnit) === '\ufffc'
            ) {
              if (output) {
                const receipt = output.scene.checkBoxes.get(formKey);
                if (
                  receipt?.form !== form ||
                  receipt.row !== row ||
                  receipt.x !== x ||
                  Math.abs(receipt.y - (y + viewport.scrollTop)) > 1e-7 ||
                  printedCheckBoxes.has(formKey)
                )
                  throw Error(`PrintCheckBoxPaintIncomplete:${formKey}`);
                assertPrintFormCaption(ctx, receipt, formKey);
                if (!paintHwp5Form(ctx, form, x, y))
                  throw Error(`PrintCheckBoxPaintIncomplete:${formKey}`);
                printedCheckBoxes.add(formKey);
                continue;
              }
              if (paintHwp5Form(ctx, form, x, y)) {
                paintedForms.add(formKey);
                // Transformed rows need transformed hit geometry before editing.
                if (row.transform === undefined && !form.pushButtonOwner) {
                  const target = {
                    form,
                    row,
                    x,
                    y: y + viewport.scrollTop,
                    width: form.width,
                    height: form.height,
                  };
                  paintedFormTargets.push(target);
                  paintedFormTargetSet.add(target);
                  if (form.autoSizeOwner)
                    paintedFormTargetByOwner.set(
                      form.autoSizeOwner,
                      paintedFormTargetByOwner.has(form.autoSizeOwner) ? null : target,
                    );
                  if (form.checkBox)
                    paintedCheckBoxes.push({
                      ...target,
                      pageClip: row.pageClip,
                      checkBox: form.checkBox,
                      sourceSized: true,
                    });
                }
                continue;
              }
            }
            const equation = equationPaintAt(paragraph, start.unit);
            if (equation) {
              const key = printEquationKey(row.section, row.paragraph, start.unit);
              if (floatingEquationFrame(paragraph, equation)) continue;
              const expected = output?.scene.equations.get(key);
              if (output) {
                if (
                  expected?.paint !== equation ||
                  expected.row !== row ||
                  expected.x !== x ||
                  Math.abs(expected.y - (y + viewport.scrollTop)) > 1e-7 ||
                  printedEquations.has(key)
                )
                  throw Error(`PrintEquationPaintIncomplete:${key}`);
              }
              ctx.save();
              try {
                if (equation.color) ctx.fillStyle = equation.color;
                paintEquation(
                  ctx,
                  equation.plan,
                  equation.layout,
                  equation.family,
                  x,
                  y + equation.layout.box.ascent,
                  output
                    ? (left, top, right, bottom) =>
                        printEquationInkInside(
                          output.sheet,
                          expected.cellBox,
                          left,
                          top + viewport.scrollTop,
                          right,
                          bottom + viewport.scrollTop,
                        )
                    : undefined,
                );
                printedEquations?.add(key);
                if (pictureCell) paintedCellUnits += end.unit - start.unit;
                if (!output && !draft) {
                  const proof = paintedEquationObject(
                    display,
                    paragraph,
                    row,
                    start.unit,
                    equation,
                    x,
                    y + viewport.scrollTop,
                    layout,
                  );
                  if (proof) paintedEquations.push(proof);
                }
              } finally {
                ctx.restore();
              }
              continue;
            }
            const dutmal = dutmalAt(paragraph, start.unit);
            if (
              dutmal &&
              paintDutmal(
                ctx,
                dutmalPaintPlan(
                  dutmal,
                  ctx.font,
                  fontAt.fontHeight(paragraph, start.unit),
                  (value, font) => {
                    ctx.save();
                    try {
                      ctx.font = font;
                      return ctx.measureText(value).width;
                    } finally {
                      ctx.restore();
                    }
                  },
                ),
                x,
                y,
              )
            )
              continue;
            const inlinePictureKey = picturePositionKey(row.section, row.paragraph, start.unit);
            const picture = pictures.get(inlinePictureKey);
            const inlinePlacement = picture && inlinePictureRowPlacement(picture, row, i);
            const proveInline =
              output &&
              picture &&
              (pictureDisplay.format === 'hwp5' ||
                output.scene.inlinePictures.has(inlinePictureKey));
            const printPicture = proveInline
              ? output.scene.inlinePictures.get(inlinePictureKey)
              : null;
            if (
              proveInline &&
              (printPicture?.item !== picture ||
                printPicture.row !== row ||
                inlinePlacement.state !== 'placed' ||
                inlinePlacement.origin.x !== printPicture.placement.origin.x ||
                inlinePlacement.origin.y !== printPicture.placement.origin.y ||
                row.text.slice(start.unit - row.startUnit, end.unit - row.startUnit) !== '\ufffc' ||
                end.unit !== start.unit + 1 ||
                paintedInlinePictures.has(printPicture))
            )
              throw Error(
                `PrintPicturePaintIncomplete:${picture.picture.section}:${picture.picture.pictureNode}`,
              );
            if (picture && inlinePlacement.state === 'placed') {
              const x = inlinePlacement.origin.x,
                y = inlinePlacement.origin.y - viewport.scrollTop;
              const resource = pictureStatus(picture.picture.section, picture.picture.pictureNode),
                bitmap = resource?.bitmap;
              if (printPicture && (bitmap !== printPicture.bitmap || resource?.refreshing))
                throw Error(
                  `PrintPicturePaintIncomplete:${picture.picture.section}:${picture.picture.pictureNode}`,
                );
              if (resource?.refreshing) {
                paintPendingPicture(picture, x, y, true);
                continue;
              }
              if (bitmap) {
                try {
                  const painted =
                    picture.paintPlan.state === 'quad'
                      ? paintPictureQuad(ctx, bitmap, picture.picture, picture.paintPlan.corners, {
                          x,
                          y,
                        })
                      : paintInlinePicture(ctx, bitmap, picture, x, y);
                  if (painted) {
                    const item = {
                      ...picture,
                      x,
                      y: y + viewport.scrollTop,
                      paintOrigin: { x, y: y + viewport.scrollTop },
                      transform: row.transform,
                      pageClip: row.pageClip,
                    };
                    if (printPicture) paintedInlinePictures.add(printPicture);
                    paintedPictures.front.push(item);
                    picturePaintOrder.push({ kind: 'picture', item });
                    continue;
                  }
                } catch {
                  /* 표시 실패 시 보호 표식을 유지합니다. */
                }
              }
            }
            if (
              text === '\ufffc' &&
              paintedCharts.some(
                (item) =>
                  item.target.section === row.section &&
                  item.target.paragraph === row.paragraph &&
                  item.target.anchorUnit === start.unit,
              )
            )
              continue;
            // A known composition owns the placeholder as one printed letter.
            // Suppress only the unresolved object mark or a line already drawn.
            const objectMark =
              row.text.slice(start.unit - row.startUnit, end.unit - row.startUnit) === '\ufffc';
            const composition =
              objectMark && text === '◇' ? compositionAt(paragraph, start.unit) : null;
            const paintedLine =
              objectMark &&
              ((text === '◇' && !composition && layout.pages?.length > 0 && !pictureCell) ||
                paintedLineAnchors.has(picturePositionKey(row.section, row.paragraph, start.unit)));
            const checkBoxKey = checkBoxPositionKey(row.section, row.paragraph, start.unit);
            const checkBox = inlineCheckBoxes.get(checkBoxKey);
            if (checkBox) {
              if (output) {
                const receipt = output.scene.checkBoxes.get(checkBoxKey);
                if (
                  receipt?.form !== checkBox ||
                  receipt.row !== row ||
                  end.unit !== start.unit + 1 ||
                  printedCheckBoxes.has(checkBoxKey)
                )
                  throw Error(`PrintCheckBoxPaintIncomplete:${checkBoxKey}`);
                printedCheckBoxes.add(checkBoxKey);
              }
              continue;
            }
            if (!paintedLine) {
              const tiny = fontAt.zeroHeightLetter?.(paragraph, start.unit, text);
              if (tiny) {
                textLayer?.letter(text, x, glyphY, 0, tiny, {
                  section: row.section,
                  paragraph: row.paragraph,
                  unit: start.unit,
                });
                continue;
              }
              const shade = fontAt.shade(paragraph, start.unit);
              const selected = selectionIntersectsText(
                row,
                start.unit,
                end.unit,
                paintSelection.anchor,
                paintSelection.focus,
                displayRanges,
              );
              if (pictureCell && shade && !pictureCell.pictures?.length)
                throw Error('PrintCellPictureShadeUnverified');
              const shadeWidth =
                shade && !selected && text !== '\ufffc'
                  ? inlineCellShadeWidth(row, hangingStart, start, end)
                  : null;
              if (shadeWidth !== null) {
                const shadeHeight = fontAt.fontHeight(paragraph, start.unit);
                if (paintBounds)
                  assertPrintTextboxShade(
                    paintBounds,
                    shade,
                    x,
                    glyphY + viewport.scrollTop,
                    shadeWidth,
                    shadeHeight,
                  );
                ctx.save();
                ctx.fillStyle = shade;
                ctx.fillRect(x, glyphY, shadeWidth, shadeHeight);
                ctx.restore();
              }
              const relief = fontAt.relief(paragraph, start.unit);
              const outlineStyle = fontAt.outlineStyle(paragraph, start.unit);
              const shadow = text.trim() ? fontAt.shadow(paragraph, start.unit) : null;
              if (pictureCell && (relief || outlineStyle))
                throw Error('PrintCellPictureTextEffectsUnverified');
              if (boundedCell && (relief || outlineStyle))
                throw Error(`PrintHeaderCellTextEffectsUnverified:${boundedCell.key}`);
              const isTab =
                row.text.slice(start.unit - row.startUnit, end.unit - row.startUnit) === '\t';
              let dots = null;
              if (isTab) {
                const tab = row.tabPlacements?.find(
                  (tab) => tab.unit === start.unit && tab.state === 'placed',
                );
                if (tab)
                  dots = paintTabLeader(
                    ctx,
                    tab.leader,
                    x,
                    end.x - start.x,
                    glyphY,
                    fontAt.fontHeight(paragraph, start.unit),
                    ctx.fillStyle,
                  );
              }
              const geometry = canvasGlyphGeometry(
                ctx,
                fontAt,
                paragraph,
                start.unit,
                'text',
                text,
              );
              if (composition && !geometry.composed) continue;
              if (
                pictureCell &&
                (geometry.seal || geometry.dots || geometry.boxed || geometry.composed)
              )
                throw Error('PrintCellPictureGlyphUnverified');
              glyphMetrics = geometry.metrics;
              // Shading covers the advance box at glyphY. Only the ink origin
              // moves within the row, including when the source sets a white shade.
              // A different line of this cell can own the inline picture.
              const letterShift = fontAt.letterShift(paragraph, start.unit);
              const lineY =
                paragraph?.tableCell &&
                (!script || script.state === 'none') &&
                !relief &&
                !outlineStyle
                  ? glyphY +
                    cellGlyphTopOffset(
                      glyphMetrics,
                      row.textHeight,
                      fontAt.fontHeight(paragraph, start.unit),
                    )
                  : glyphY;
              const inkY = lineY + letterShift;
              const paintGlyph = (paintX, paintY, glyphText = text) => {
                if (shadow) paintCharacterShadow(ctx, shadow, glyphText, paintX, paintY);
                if (relief) paintCharacterRelief(ctx, relief, glyphText, paintX, paintY);
                else if (!paintCharacterOutline(ctx, outlineStyle, glyphText, paintX, paintY)) {
                  if (textbox) {
                    if (glyphText !== printTextboxGlyphText(textbox, row, start.unit, end.unit))
                      return;
                    assertPrintTextboxGlyph(textbox, geometry, x, inkY + viewport.scrollTop);
                    textboxGlyphs++;
                  }
                  if (boundedCell && glyphText.trim())
                    assertPrintTextboxGlyph(boundedCell, geometry, x, inkY + viewport.scrollTop);
                  ctx.fillText(glyphText, paintX, paintY);
                  if (pictureCell) paintedCellUnits += end.unit - start.unit;
                }
              };
              if (isTab)
                textLayer?.tab(
                  dots,
                  x,
                  glyphY,
                  end.x - start.x,
                  fontAt.fontHeight(paragraph, start.unit),
                  { section: row.section, paragraph: row.paragraph, unit: start.unit },
                );
              else
                textLayer?.inline(
                  composition ? compositionCopyText(composition) : text,
                  x,
                  glyphY,
                  end.x - start.x,
                  fontAt.fontHeight(paragraph, start.unit),
                  { section: row.section, paragraph: row.paragraph, unit: start.unit },
                  // Reflowed note rows need not carry the initial line's numberMarks.
                  text.length > 1 && automaticNumberSource(paragraph, start.unit),
                );
              paintVerticalGlyph(
                ctx,
                row.vertical,
                text,
                {
                  x,
                  y: glyphY + letterShift,
                  width: end.x - start.x,
                  height: fontAt.fontHeight(paragraph, start.unit),
                },
                () => paintCanvasGlyph(ctx, geometry, x, inkY, paintGlyph),
              );
              const mark = row.vertical ? null : fontAt.emphasis(paragraph, start.unit);
              if (mark)
                paintEmphasisMarks(
                  ctx,
                  mark,
                  emphasisedLetters(row, start.unit, end.unit),
                  rowLeft(row),
                  inkY,
                  fontAt.fontHeight(paragraph, start.unit),
                );
            }
            const underline = fontAt.underline(paragraph, start.unit);
            if (underline && paintBounds)
              throw Error(`PrintTextboxTextEffectsUnverified:${paintBounds.key}`);
            if (underline)
              paintUnderline(
                ctx,
                underline,
                x,
                end.x - start.x,
                glyphY,
                glyphMetrics ?? ctx.measureText(text),
                fontAt.fontHeight(paragraph, start.unit),
                rowLeft(row),
              );
            const strike = fontAt.strike(paragraph, start.unit);
            if (strike && paintBounds)
              throw Error(`PrintTextboxTextEffectsUnverified:${paintBounds.key}`);
            if (strike)
              paintUnderline(
                ctx,
                strike,
                x,
                end.x - start.x,
                glyphY,
                glyphMetrics ?? ctx.measureText(text),
                fontAt.fontHeight(paragraph, start.unit),
                rowLeft(row),
              );
          }
          if (
            (displayOptions.paragraphMarks || displayOptions.formattingMarks) &&
            paintParagraphMark(
              ctx,
              paragraphMarkPlan(row, i, paragraph, formattingMarkCellScope),
              viewport.scrollTop,
            )
          )
            paintedParagraphMarks++;
          if (displayOptions.formattingMarks)
            paintedFormattingMarks += paintFormattingMarks(
              ctx,
              formattingMarkPlans(row, i, paragraph, formattingMarkCellScope),
              viewport.scrollTop,
            );
        } else
          ctx.fillText(
            row.text,
            rowLeft(row),
            rowTop(row, i) - viewport.scrollTop + rowTextTop(row),
          );
      });
      if (
        !output &&
        painted &&
        groupedTextbox &&
        row.kind === 'text' &&
        row.text.length &&
        row.transform === undefined &&
        row.pageClip == null
      ) {
        const match = (layout.placedDrawings ?? []).filter(
          (drawing) =>
            drawing.section === row.section &&
            drawing.drawingNode === row.drawingNode &&
            drawing.pageOrdinal === row.pageOrdinal &&
            drawing.pageClip == null,
        );
        if (
          match.length === 1 &&
          !groupedTextboxFrames.some((frame) => frame.source === textboxOwner.row.source)
        ) {
          const frame = {
            target: { kind: 'drawing', section: row.section, drawingNode: row.drawingNode },
            source: textboxOwner.row.source,
            rectangle: match[0].rectangle,
          };
          groupedTextboxFrames.push(frame);
          paintedDrawingFrames.push(frame);
        }
      }
      if (
        pictureCell &&
        (!painted ||
          paintedCellUnits !==
            row.text.length - (pictureCell.markerUnits ?? Number(row.text.startsWith('\ufffc'))) ||
          !output.pendingCellRows.delete(row))
      )
        throw Error(`PrintCellPictureTextIncomplete:${pictureCell.key}`);
      if (textbox && painted && textboxGlyphs === row.boundaries.length - 1)
        printedDrawingParts.push(`${textbox.key}:${textbox.part}`);
    };
    const textboxPainter = {
      fill(item) {
        if (paintFill(item)) recordFill(item);
      },
      outline(item) {
        paintDrawingOutline(ctx, item.drawing.source, item.origin, viewport.scrollTop);
      },
      row: paintTextRow,
    };
    for (const { order, commands } of behindTextboxObjects(behindTextboxes))
      behindObjects.add(order, () => paintBehindTextboxScene({ commands }, textboxPainter));
    const scene =
      output?.scene.commands ??
      tablePaintScene(
        [...(layout.boxes ?? []), ...(layout.repeatedTableHeaderBoxes ?? [])],
        [...layout.rows, ...(layout.repeatedTableHeaderRows ?? [])],
        first,
      );
    const zoneParts = (
      output
        ? [scene.filter(({ kind }) => kind === 'box').map(({ item }) => item)]
        : [layout.boxes, layout.repeatedTableHeaderBoxes]
    )
      .map((boxes) => tableZoneBoxes(boxes, tableBorders))
      .filter(Boolean);
    const zoneBoxes = (box) => {
      for (const { before, after } of zoneParts)
        if (before.has(box) || after.has(box))
          return { before: before.get(box), after: after.get(box) };
      return null;
    };
    const paintedParagraphFrames = new Set();
    const paintSceneCommands = (commands) => {
      let guideBatchEnd = 0;
      for (const [sceneIndex, command] of commands.entries()) {
        if (showTableGuide && command.kind === 'box' && sceneIndex >= guideBatchEnd) {
          guideBatchEnd = sceneIndex;
          while (guideBatchEnd < commands.length) {
            const next = commands[guideBatchEnd];
            if (
              next.kind !== 'box' ||
              next.item.tablePaintLayer !== command.item.tablePaintLayer ||
              next.item.tablePaintZOrder !== command.item.tablePaintZOrder
            )
              break;
            paintZoneBoxes(zoneBoxes(next.item)?.before);
            paintTableBox(next.item, true);
            guideBatchEnd++;
          }
        }
        if (command.kind === 'box') {
          const zones = zoneBoxes(command.item);
          if (!showTableGuide) paintZoneBoxes(zones?.before);
          paintTableBox(command.item);
          paintZoneBoxes(zones?.after);
          continue;
        }
        const row = command.item,
          i = command.index;
        if (behindTextboxes.owners.has(`${row.section}:${row.drawingNode}`)) continue;
        if (groupTextKeys.has(`${row.section}:${row.drawingNode}`)) continue;
        if (coveringKeys.has(`${row.section}:${row.drawingNode}`)) continue;
        // 문단 테두리는 셀 배경 위, 글자 아래에 그립니다.
        const frame = paragraphFrameOwners.get(row);
        if (frame && !paintedParagraphFrames.has(frame)) {
          paintedParagraphFrames.add(frame);
          paintParagraphFrame(ctx, frame, viewport.scrollTop, {
            createCanvas: createPrintPatternCanvas,
          });
        }
        const rule = columnSeparators.get(row);
        if (
          rule &&
          (output || (rule.bottom > viewport.scrollTop && rule.y < viewport.scrollTop + height))
        ) {
          paintColumnSeparator(ctx, rule, viewport.scrollTop);
          if (printedDrawingParts) printedDrawingParts.push(rule.part);
        }
        paintTextRow(row, i);
      }
    };
    // A table under or over the text has its place among the other objects of that layer.
    const overlayTables = splitOverlayTables(scene);
    for (const { order, commands } of overlayTables.behind)
      behindObjects.add(order, () => paintSceneCommands(commands));
    layout.behindCovers =
      output || !overlayTables.behind.length
        ? undefined
        : pagePictures.behind.map((item) => ({
            x: item.x,
            y: item.y,
            width: item.width,
            height: item.height,
            pageClip: item.pageClip,
            zOrder: item.zOrder,
            opaqueAt: pictureOpacityProbe(
              item,
              pictureStatus(item.picture.section, item.picture.pictureNode)?.bitmap,
              (width, height) => new OffscreenCanvas(width, height),
            ),
          }));
    behindObjects.paint();
    paintUnderText();
    paintPageCharts();
    paintSceneCommands(overlayTables.page);
    for (const prefix of output?.scene.prefixes ?? layout.hostNumberPrefixes ?? []) {
      if (prefix.y >= viewport.scrollTop + height || prefix.y + prefix.height <= viewport.scrollTop)
        continue;
      const paragraph = display.paragraphs.find(
        (p) => p.section === prefix.section && p.paragraph === prefix.paragraph,
      );
      ctx.fillStyle = '#172b3b';
      paintRowTransform(ctx, prefix, viewport.scrollTop, () =>
        paintNumberPrefix(ctx, prefix, 0, paragraph, fontAt, viewport.scrollTop, bulletPicture),
      );
    }
    // A shape in a line of the text stands below the shapes in front of the text.
    const inLine = (item) => !output && standsInLine(item.drawing.source?.geometry);
    const inlineRectangles = rectangleLayers.front.filter(inLine);
    paintRectangles(inlineRectangles);
    // The text of a box in front of the text was painted with the other lines.
    const covered = (row) =>
      inlineRectangles.some(
        ({ drawing, rectangle: { x, y, width, height } }) =>
          drawing.hostParagraph !== row.paragraph &&
          row.x < x + width &&
          x < row.x + row.width &&
          row.y < y + height &&
          y < row.y + row.height,
      );
    if (inlineRectangles.length)
      for (const [i, row] of layout.rows.entries())
        if (
          row.drawingNode !== undefined &&
          !coveringKeys.has(`${row.section}:${row.drawingNode}`) &&
          covered(row)
        )
          paintTextRow(row, i);
    // Objects of every kind in front of the text cover each other by their order in the document.
    const frontObjects = createObjectPaintQueue();
    const grouped = new Set(groupCommands.map((command) => command.item));
    const textboxOrder = new Map(
      (pictureDisplay.drawings ?? []).map(({ section, drawingNode, source }) => [
        `${section}:${drawingNode}`,
        source?.flow?.z_order,
      ]),
    );
    for (const item of coveringShapes)
      frontObjects.add(textboxOrder.get(`${item.section}:${item.drawingNode}`), () => {
        paintPlacedFill(item);
        for (const [i, row] of layout.rows.entries())
          if (row.section === item.section && row.drawingNode === item.drawingNode)
            paintTextRow(row, i);
      });
    for (const { order, commands } of overlayTables.front)
      frontObjects.add(order, () => {
        for (const { kind, item } of commands)
          if (kind === 'box') picturePaintOrder.push({ kind: 'occluder', item });
        paintSceneCommands(commands);
      });
    for (const item of pagePictures.front)
      if (!grouped.has(item)) frontObjects.add(item.zOrder, () => paintPictures([item]));
    for (const item of output?.scene.rectangles ??
      rectangleLayers.front.filter((item) => !inLine(item) && !grouped.has(item)))
      frontObjects.add(item.zOrder, () => paintRectangles([item]));
    for (const placeholder of placeholders.front)
      frontObjects.add(placeholder.order, () => paintPlaceholder(placeholder));
    // A chart in front of the text was painted with the page, and covers what is below it now.
    for (const item of paintedCharts) {
      const order = chartLayerOrder(content, item.target, 'front');
      if (order !== null)
        frontObjects.add(order, () =>
          paintChartPreview(ctx, item, viewport.scrollTop, () => {}, {}),
        );
    }
    const printedEllipses = output ? [] : null;
    for (const item of output?.scene.ellipses ??
      (layout.placedEllipses ?? []).filter((p) => p.layer === 'front' && !grouped.has(p)))
      frontObjects.add(item.zOrder, () => {
        if (!paintEllipse(ctx, item, viewport.scrollTop)) return;
        if (item.rootNode !== undefined && item.rootNode !== item.node)
          paintedGroupEllipses.push(item);
        if (printedEllipses) printedEllipses.push(printEllipseKey(item.section, item.node));
        else
          recordStrokeFrame(
            paintedEllipseSelectionFrame(item, strokeOwner(item.section, item.node)),
          );
      });
    const paintGroupCommand = (command) => {
      if (command.kind === 'rectangle') paintRectangles([command.item], true);
      else if (command.kind === 'picture') {
        const receipt = output?.scene.groups.pictureReceipt;
        const picture = command.item.picture;
        if (
          receipt &&
          (receipt.item !== command.item ||
            pictureStatus(picture.section, picture.pictureNode)?.bitmap !== receipt.bitmap)
        )
          throw Error(`PrintPicturePaintIncomplete:${picture.section}:${picture.pictureNode}`);
        paintPictures([command.item]);
        if (receipt && !paintedPictures.front.includes(command.item))
          throw Error(`PrintPicturePaintIncomplete:${picture.section}:${picture.pictureNode}`);
      } else if (command.kind === 'line') {
        if (paintLine(ctx, command.item.line, command.item.origin, viewport.scrollTop)) {
          paintedGroupLines.push(command.item);
          paintedPrintLines?.add(printLineKey(command.item.line));
        }
      } else if (command.kind === 'ellipse') {
        if (paintEllipse(ctx, command.item, viewport.scrollTop))
          paintedGroupEllipses.push(command.item);
      } else if (command.kind === 'curve') {
        if (paintCurve(ctx, command.item, viewport.scrollTop)) {
          const curve = paintedCurveChild(ctx, command.item);
          if (curve) paintedGroupCurves.push(curve);
        }
        for (const [i, row] of layout.rows.entries())
          if (row.section === command.section && row.drawingNode === command.node)
            paintTextRow(row, i);
      } else {
        if (paintFill(command.item)) recordFill(command.item);
        for (const [i, row] of layout.rows.entries())
          if (row.section === command.section && row.drawingNode === command.node)
            paintTextRow(row, i);
        for (const item of drawingOutlineLayers.front)
          if (item.drawing.section === command.section && item.drawing.drawingNode === command.node)
            paintDrawingOutline(ctx, item.drawing.source, item.origin, viewport.scrollTop);
      }
    };
    for (const command of groupCommands)
      frontObjects.add(command.zOrder, () => paintGroupCommand(command));
    for (const item of output?.scene.lines ?? lineLayers.front) {
      if (grouped.has(item)) continue;
      frontObjects.add(item.zOrder, () => {
        if (!paintLine(ctx, item.line, item.origin, viewport.scrollTop)) return;
        if (paintedPrintLines) paintedPrintLines.add(printLineKey(item.line));
        else
          recordStrokeFrame(
            paintedLineSelectionFrame(
              item,
              strokeOwner(item.line.section, lineDrawingNode(item.line, content.format)),
            ),
          );
      });
    }
    for (const item of output?.scene.drawingOutlines ?? drawingOutlineLayers.front) {
      if (groupTextKeys.has(`${item.drawing.section}:${item.drawing.drawingNode}`)) continue;
      frontObjects.add(item.zOrder, () => {
        if (
          paintDrawingOutline(ctx, item.drawing.source, item.origin, viewport.scrollTop) &&
          printedDrawingParts
        )
          printedDrawingParts.push(
            output.scene.textboxOutlineParts.get(item) ??
              `${printDrawingKey(item.drawing)}:outline`,
          );
      });
    }
    for (const [key, item] of floatingEquations)
      if (item.order !== undefined && !item.behind)
        frontObjects.add(item.order, () => paintFloatingEquation(key, item));
    frontObjects.paint();
    for (const [key, item] of floatingEquations)
      if (item.order === undefined) paintFloatingEquation(key, item);
    if (output && display.format === 'hwpx') {
      for (const [key, receipt] of output.scene.checkBoxes) {
        if (!printedCheckBoxes.has(key)) throw Error(`PrintCheckBoxPaintIncomplete:${key}`);
        if (!receipt.form.checkBox) continue;
        assertPrintFormCaption(ctx, receipt, key);
        paintSourceCheckBox(
          ctx,
          { ...receipt, font: receipt.form.font, checkBox: receipt.form.checkBox },
          viewport.scrollTop,
        );
      }
    }
    for (const box of output ? [] : checkBoxProxyBoxes(pictureDisplay, layout, inlineCheckBoxes)) {
      if (
        paintRowTransform(ctx, box, viewport.scrollTop, () =>
          box.sourceSized
            ? paintSourceCheckBox(ctx, box, viewport.scrollTop)
            : paintCheckBoxProxy(ctx, box, viewport.scrollTop),
        )
      )
        paintedCheckBoxes.push(box);
    }
    if (output) {
      if (printedCheckBoxes.size !== output.scene.checkBoxes.size)
        throw Error('PrintCheckBoxPaintIncomplete');
      if (printedEquations.size !== output.scene.equations.size)
        throw Error('PrintEquationPaintIncomplete');
      if (paintedCharts.filter((item) => !item.placeholder).length !== output.scene.charts.length)
        throw Error('PrintChartPaintIncomplete');
      if (output.scene.groups.anchor && !printGroupAnchorSeen)
        throw Error('PrintGroupPaintIncomplete:anchor');
      if (paintedInlinePictures.size !== output.scene.inlinePictures.size)
        throw Error('PrintPicturePaintIncomplete:inline');
      for (const layer of ['behind', 'front']) {
        const completed = new Set(paintedPictures[layer]);
        for (const item of output.scene[layer])
          if (needsPrintPictureProof(pictureDisplay.format, item.picture) && !completed.has(item))
            throw Error(
              `PrintPicturePaintIncomplete:${item.picture.section}:${item.picture.pictureNode}`,
            );
      }
      for (const [box, { key }] of output.headerTableOverhangs) {
        if (box.pageOrdinal === output.sheet.ordinal && !paintedOverhangs.has(box))
          throw Error(`PrintHeaderTablePaintIncomplete:${key}`);
      }
      return {
        pictures: new Set(
          [...paintedPictures.behind, ...paintedPictures.front].map(
            ({ picture }) => `${picture.section}:${picture.pictureNode}`,
          ),
        ),
        lines: paintedPrintLines,
        drawingParts: printedDrawingParts,
        ellipses: printedEllipses,
        tableBorders: layout.tableBorderCoverage,
      };
    }
    if (!environment.sheetOnly) paintMemoMarks(ctx, layout, viewport.scrollTop, height);
    const groupFrames = paintedGroupFrames(
      display,
      layout,
      paintedGroupRectangles,
      paintedPictures.front,
      paintedGroupLines,
      paintedGroupEllipses,
      paintedGroupCurves,
    );
    selectableFrames = [...paintedDrawingFrames, ...groupFrames];
    const selectionShown = !draft && !interaction.historyPending && !interaction.composition;
    const selectedRectangle =
      selectionShown && selectedObjectSource === content && selectedObjectEpoch === resourceEpoch
        ? objectSelectionRectangle(
            selectedObject,
            content,
            paintedCharts,
            selectableFrames,
            paintedEquations,
            selectionPress,
          )
        : null;
    const selectedPictureItem = selectedPicture && paintedSelectedPicture();
    // Copy a dragged object while the frame shows only the document.
    if (objectPreview && !objectPreview.image) {
      const rectangle =
        selectedRectangle ?? (selectedPictureItem && pictureMoveRectangle(selectedPictureItem));
      const group = groupFrames.find((frame) => frame.rectangle === rectangle);
      if (rectangle)
        objectPreview.image = captureObjectImage(
          ctx,
          rectangle,
          viewport.scrollTop,
          groupPartBoxes(group),
        );
    }
    if (!output) {
      paintMasterPages(true);
      canvas.dataset.masterPagePending = String(masterPages.pending());
    }
    let paintedCells = 0;
    if (paintSelection.cellBlock && interaction.active) {
      ctx.fillStyle = 'rgba(20, 91, 150, 0.24)';
      for (const box of layout.boxes ?? []) {
        const y = box.y - viewport.scrollTop;
        if (
          y >= height ||
          y + box.height <= 0 ||
          !tableCellBlockContainsBox(paintSelection.cellBlock, box)
        )
          continue;
        if (
          paintRowTransform(ctx, box, viewport.scrollTop, () =>
            ctx.fillRect(box.x, y, box.width, box.height),
          )
        )
          paintedCells++;
      }
    }
    canvas.dataset.paintedCellBlockCount = String(paintedCells);
    let paintedCaret = '';
    if (
      !paintSelection.cellBlock &&
      !interaction.historyPending &&
      interaction.active &&
      (caretVisible || interaction.composition)
    ) {
      const caret = caretGeometry(layout, interaction.composition?.focus ?? paintSelection.focus);
      if (caret) {
        ctx.fillStyle = '#145b96';
        const r = caret.paintGeometry ?? caret;
        paintRowTransform(ctx, r, viewport.scrollTop, () =>
          ctx.fillRect(r.x, r.y - viewport.scrollTop, 2, r.height),
        );
        const point = interaction.composition?.focus ?? paintSelection.focus;
        paintedCaret = `${point.section}:${point.paragraph}:${point.unit}`;
      }
    }
    if (!interaction.historyPending && interaction.composition) {
      ctx.fillStyle = '#145b96';
      for (const r of selectionRects(
        layout,
        interaction.composition.anchor,
        interaction.composition.focus,
      ))
        paintRowTransform(ctx, r, viewport.scrollTop, () =>
          ctx.fillRect(r.x, r.y + r.height + 1 - viewport.scrollTop, r.width, 1),
        );
    }
    let objectSelectionPaint = null,
      paintedObjectReceipt = null,
      paintedPictureProof = null;
    if (
      selectedRectangle &&
      paintRowTransform(ctx, selectedRectangle, viewport.scrollTop, () =>
        paintObjectSelection(ctx, selectedRectangle, viewport.scrollTop),
      )
    ) {
      objectSelectionPaint = { target: selectedObject, rectangle: selectedRectangle };
      paintedObjectReceipt = objectSelectionReceipt;
    }
    if (selectedPictureItem) {
      let painted = false;
      const target = { kind: 'picture', ...selectedPicture },
        receipt = pictureSelectionReceipt;
      if (
        paintRowTransform(ctx, selectedPictureItem, viewport.scrollTop, () => {
          painted = paintPictureSelection(ctx, selectedPictureItem, viewport.scrollTop);
        }) &&
        painted &&
        selectionShown
      )
        paintedPictureProof = { target, receipt };
    }
    // Publish hit targets only with the scroll origin of this completed frame.
    checkBoxPaintScrollTop = formPaintScrollTop;
    checkBoxPaintScrollLeft = formPaintScrollLeft;
    for (const watcher of new Set(formGeometryWatchers)) {
      const target = paintedFormTargetByOwner.get(watcher.owner);
      watcher.update(target?.form?.form?.editable === false ? null : (target ?? null));
    }
    canvas.dataset.paintedCaret = paintedCaret;
    canvas.dataset.formattingMarks = String(displayOptions.formattingMarks === true);
    canvas.dataset.formattingMarkCount = String(paintedFormattingMarks);
    canvas.dataset.effectiveParagraphMarks = String(
      displayOptions.paragraphMarks || displayOptions.formattingMarks === true,
    );
    canvas.dataset.showTableGrid = String(showTableGrid);
    canvas.dataset.showTransparentTableLines = String(showTransparentTableLines);
    canvas.dataset.paragraphMarks = String(displayOptions.paragraphMarks);
    canvas.dataset.paragraphMarkCount = String(paintedParagraphMarks);
    const intentSources = {
      content: display,
      layout,
      charts: paintedCharts.slice(),
      equations: paintedEquations.slice(),
      pictures: { front: paintedPictures.front.slice(), behind: paintedPictures.behind.slice() },
      outlines: {
        front: drawingOutlineLayers.front.slice(),
        behind: drawingOutlineLayers.behind.slice(),
      },
      filledRectangles: filledRectangles.slice(),
      strokeFrames: strokeFrames.slice(),
      filledShapes: filledShapes.slice(),
      paintOrder: picturePaintOrder.slice(),
      borderTolerance: 5 / viewScale,
    };
    paintedFrame = {
      groupIntentAtLogicalPoint: (x, y) =>
        groupAtPaintedChild(
          groupFrames,
          intentSources.pictures,
          intentSources.paintOrder,
          x,
          y,
          intentSources.borderTolerance,
        ),
      hasPaintedGroups: groupFrames.length !== 0,
      equations: intentSources.equations,
      filledRectangles: intentSources.filledRectangles,
      rectangleOutlinePaints: rectangleOutlinePaints.slice(),
      strokeFrames: intentSources.strokeFrames,
      objectIntentAtLogicalPoint: (x, y) =>
        groupedTextboxAtPaintedBorder(groupedTextboxFrames, x, y, intentSources.borderTolerance) ??
        objectActivationTarget(
          {
            ...intentSources,
            picture: hitPictureLayers(intentSources.pictures, x, y, () => true, {
              paintOrder: intentSources.paintOrder,
            }),
          },
          x,
          y,
        ),
      behindTextObjectIntentAtLogicalPoint: (x, y) =>
        objectActivationTarget(
          {
            ...intentSources,
            behindTextOnly: true,
            picture: hitPictureLayers(intentSources.pictures, x, y, () => true, {
              paintOrder: intentSources.paintOrder,
            }),
          },
          x,
          y,
        ),
      layout,
      layoutGeneration,
      content: display,
      resourceDocument,
      resourceEpoch,
      scrollTop: viewport.scrollTop,
      displayOptions,
      objectSelection: objectSelectionPaint,
      paragraphMarkCount: paintedParagraphMarks,
      formattingMarkCount: paintedFormattingMarks,
      caret: paintedCaret,
      selection:
        paintSelection.anchor && paintSelection.focus
          ? { anchor: { ...paintSelection.anchor }, focus: { ...paintSelection.focus } }
          : null,
    };
    publishLayoutDataset();
    paintedStamp = frameStamp(metrics);
    onGeometry();
    layout.rectangleCoverage = rectangleLayers;
    layout.groupCoverage = groupedLayoutCoverage(
      pictureDisplay,
      layout,
      rectangleLayers,
      pictureLayers,
      lineLayers,
    );
    layout.checkBoxCoverage = {
      sourceSized: paintedCheckBoxes.filter((box) => box.sourceSized).length,
      proxy: paintedCheckBoxes.filter((box) => !box.sourceSized).length,
      unavailable: inlineCheckBoxes.unavailable,
    };
    const formTextInputCandidates = new Set(
      paintedFormTargets
        .filter(
          (target) =>
            ((content.hwp5FormTextEditAvailable === true ||
              content.hwpxFormTextEditAvailable === true) &&
              ['edit', 'edit_box', 'combo_box'].includes(target.form.form.source.kind) &&
              target.form.form.editable !== false) ||
            target.form.checkBox?.editable === true,
        )
        .map((target) => `${target.form.form.section}:${target.form.form.formNode}`),
    ).size;
    layout.hwp5FormCoverage = {
      painted: paintedForms.size,
      available: [...inlineForms.values()].filter(Boolean).length,
      unavailable: inlineForms.unavailable ?? [],
      readOnly: formTextInputCandidates === 0,
      inputCandidates: formTextInputCandidates,
      frozenAutoSize: [...inlineForms.values()].filter((form) => form?.sourceAutoSize).length,
    };
    layout.pictureCoverage = pictureLayoutCoverage(
      pictureDisplay,
      pictures,
      pictureLayers,
      pictureStatus,
    );
    onLayout(layout, content);
    // 알림·후처리까지 성공한 프레임만 다음 입력의 근거로 게시합니다.
    paintedInteractionStamp =
      interactionRevision === paintInteractionRevision ? paintInteractionStamp : null;
    // Only a completed painter owns these receipts. Shapes/cross-renderer frames cannot forge them.
    selectionPaintFrames.set(paintedFrame, {
      certificate: observePaintScene(paintedStamp),
      object:
        objectSelectionPaint && paintedObjectReceipt
          ? { target: objectSelectionPaint.target, receipt: paintedObjectReceipt }
          : null,
      picture: paintedPictureProof,
    });
    const showObjectPreview = (from, to) =>
      paintObjectPreview(ctx, objectPreview?.image, from, to, viewport.scrollTop);
    // Host resize scopes require the completed frame and its private paint receipt.
    // Querying while paintedStamp is cleared would reject every handle and can
    // destructively retire the host's existing selected object.
    let moving = false;
    if (!output && chartResizeSelection && isPaintedFrameCurrent()) {
      const target = paintedPictureProof?.target ?? objectSelectionPaint?.target;
      const chart = target?.kind === 'chart' || target?.kind === 'hwp5-chart';
      const resize = chartResizeSelection(
        paintedPictureProof
          ? pictureMoveRectangle(selectedPictureItem)
          : objectSelectionPaint?.rectangle,
        target && !chart ? objectMovePlacement(content, target) : undefined,
      );
      moving = objectMoving(resize?.patch);
      if (resize)
        paintRowTransform(ctx, { pageClip: resize.basis.pageClip }, viewport.scrollTop, () =>
          paintChartResize(
            ctx,
            resize.basis,
            resize.patch,
            viewport.scrollTop,
            resize.handles,
            showObjectPreview,
            resize.anchor,
          ),
        );
    }
    if (!output && pictureResizeSelection && isPaintedFrameCurrent()) {
      const resize = pictureResizeSelection?.();
      if (resize && !moving) {
        paintRowTransform(ctx, { pageClip: resize.pageClip }, viewport.scrollTop, () => {
          ctx.fillStyle = '#145b96';
          for (const handle of pictureResizeHandles(resize))
            ctx.fillRect(handle.point[0] - 4, handle.point[1] - viewport.scrollTop - 4, 8, 8);
        });
      }
      if (resize && pictureResizeGuide) {
        const geometry = pictureResizeGuideGeometry(pictureResizeGuide);
        if (geometry) {
          const { basis } = pictureResizeGuide;
          paintRowTransform(ctx, { pageClip: basis.pageClip }, viewport.scrollTop, () =>
            paintPictureResizeGuide(ctx, basis, geometry, viewport.scrollTop, showObjectPreview),
          );
        }
      }
    }
  };
  let frame = 0;
  let queuedTypingHold = null;
  const preserveQueuedTyping = {};
  const schedule = (reason = null) => {
    if (reason !== preserveQueuedTyping) queuedTypingHold = null;
    if (!documentOutput && !closed && !frame)
      frame = requestAnimationFrame(() => {
        frame = 0;
        paint();
      });
  };
  // A layout does not depend on what was painted before it.
  const prepareMeasuring = () => {
    ctx.font = FONT;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
  };
  const readMeasuredEnvironment = (measurementPolicy) => [
    ...readLetterEnvironment(measurementPolicy),
    viewport.clientWidth,
    viewport.clientHeight,
  ];
  // What the size of a letter depends on. Pages stay as they are in a window of another size.
  const readLetterEnvironment = (measurementPolicy) => [
    canvas.ownerDocument,
    canvas.ownerDocument?.defaultView,
    canvas.ownerDocument?.fonts,
    // The size that painting gives the canvas says nothing about its letters. Another one does.
    canvas.width === paintedSize.width ? null : canvas.width,
    canvas.height === paintedSize.height ? null : canvas.height,
    viewScale,
    environment.devicePixelRatio?.() ?? realm.devicePixelRatio ?? 1,
    canvas.lang,
    canvas.dir,
    canvas.ownerDocument?.documentElement?.lang,
    canvas.ownerDocument?.documentElement?.dir,
    realm.getComputedStyle?.(canvas)?.direction,
    measurementPolicy,
    ctx.measureText,
    measurementEpoch,
  ];
  const reflow = ({ scrollOrigin = null, scheduleFrame = true } = {}) => {
    cellHeightMeasurement = cellHeightCapture = null;
    queuedTypingHold = null;
    refreshFontWatch();
    layoutGeneration++;
    paintedCharts = [];
    paintedCheckBoxes = [];
    checkBoxPaintScrollTop = null;
    paintedPictures = { behind: [], front: [] };
    picturePaintOrder = [];
    prepareMeasuring();
    ownedBodyDraftProjection = null;
    display = draft?.createdCell
      ? projectCreatedCellDraft(content, draft)
      : draft
        ? {
            ...content,
            paragraphs: (ownedBodyDraftProjection = createOwnedBodyDraftProjection(
              content.paragraphs,
              (p) =>
                p.section === draft.section && p.paragraph === draft.paragraph
                  ? draftParagraph(p, draft)
                  : p,
              sourceObservationState,
              content,
            )).paragraphs,
          }
        : content;
    fontAt = createTextStyle(display, FONT, { projectionMemo: true });
    tableBorders = tableBorderPaintIndex(display);
    pictureDisplay = withoutLostCells(
      { ...display, ...projectDraftObjects(content, draft) },
      content,
    );
    chartPreviewRead = createChartPreviewResourceReader(pictureDisplay, chartResources, {
      allowProvisional: !documentOutput,
    });
    pictures = inlinePictureIndex(pictureDisplay);
    const inlineCharts = inlineChartIndex(pictureDisplay, chartPreviewRead);
    for (const [key, item] of inlineHwp5ChartIndex(pictureDisplay))
      inlineCharts.set(key, inlineCharts.has(key) ? null : item);
    const formOwners = [
      ...new Set([
        ...(pictureDisplay.checkBoxes ?? []),
        ...(pictureDisplay.formTexts ?? []),
        ...(pictureDisplay.hwp5Forms ?? []),
      ]),
    ];
    formAutoSizeFrames.begin(pictureDisplay, formOwners);
    formTextDraftMeasurements.begin(pictureDisplay, formOwners);
    const autoSizeOptions = { autoSizeFrames: formAutoSizeFrames, requestAutoSize };
    inlineCheckBoxes = inlineCheckBoxIndex(pictureDisplay, autoSizeOptions);
    inlineForms = pictureDisplay.formTexts
      ? inlineHwpxFormTextIndex(pictureDisplay, autoSizeOptions)
      : inlineHwp5FormIndex(pictureDisplay, autoSizeOptions);
    currentFormDraftContexts = new WeakMap();
    for (const form of inlineForms.values())
      if (form?.autoSizeContext) currentFormDraftContexts.set(form, form.autoSizeContext);
    const measurementPolicy = readMeasurementPolicy();
    const measuredEnvironment = readMeasuredEnvironment(measurementPolicy);
    // 외부 측정 세대가 주어진 경우 기존 정책 검증 실패를 재사용 허가로 바꾸지 않습니다.
    const rawCanvasMetrics =
      !measurementPolicy || (resourceDocument === undefined && resourceEpoch === undefined)
        ? (rendererGlyphMetrics.clear(), undefined)
        : rendererGlyphMetrics.begin(measurementEpoch, measuredEnvironment);
    const measure = createPreviewTextMeasure(ctx, fontAt, {
      pictures,
      charts: inlineCharts,
      checkBoxes: inlineCheckBoxes,
      forms: inlineForms,
      projectionMemo: true,
      stableContext: true,
      rawCanvasMetrics,
    });
    const nativeScope = nativeGeometry.prepare(content, geometryEvidence, {
      width: viewport.clientWidth,
      scale: viewScale,
      dpr: environment.devicePixelRatio?.() ?? realm.devicePixelRatio ?? 1,
      fontEpoch: measurementEpoch,
      decodedResourceEpoch: decodedResourceGeometry.value,
      fontKey: FONT,
      textBoundaryIdentity: currentTextBoundaryIdentity(),
      measurementPolicy,
    });
    if (nativeScope) {
      paragraphFlowReuse.beginNative(nativeScope);
      measure.paragraphFlowReuse = paragraphFlowReuse;
    } else paragraphFlowReuse.clear();
    pictureDisplay = withStatedTables(growTextBoxes(pictureDisplay, measure));
    const windowFragment = pictureDisplay.format === 'hwp5' && Boolean(pictureDisplay.window);
    const pageLayout =
      pictureDisplay.format === 'hwp5'
        ? (windowFragment ? layoutHwp5WindowContent : layoutHwp5PageContent)(
            pictureDisplay,
            measure,
            undefined,
            windowFragment ? { wideTables: true } : { wideTables: true, documentOutput },
          )
        : pageLayoutSession.layout(
            pictureDisplay,
            measure,
            { chartDisplay: chartPreviewRead, wideTables: true },
            // A picture has the size that the document gives it, so its bitmap moves nothing.
            readLetterEnvironment(measurementPolicy),
          );
    const logicalWidth = Math.max(1, viewport.clientWidth / viewScale - 2 * TEXT_LEFT);
    const fallbackLayout =
      pictureDisplay.hwp5Memos?.length ||
      pictureDisplay.paragraphFlows?.some((flow) => flow.memo_context)
        ? layoutMemoFallback
        : layoutTableContent;
    layout =
      pageLayout.state === 'paginated'
        ? pageLayout
        : {
            ...fallbackLayout(pictureDisplay, logicalWidth, measure),
            pageLayoutFailure: pageLayoutFailureSummary(pageLayout),
            pageLayoutError: pageLayout.error,
            pageLayoutTableNode: pageLayout.tableNode,
            pageLayoutAnchorReason: pageLayout.anchorReason,
            pageLayoutPolicyReason: pageLayout.policyReason,
          };
    layout = attachCreatedTableFlow(pictureDisplay, layout, measure);
    const cellHeights =
      ['hwp5', 'hwpx'].includes(pictureDisplay.format) &&
      pageLayout.state === 'paginated' &&
      (pictureDisplay.chartTargets ?? []).every((target) =>
        Boolean(chartResources.get(target.section, target.wrapper)?.value),
      )
        ? () => ({
            source: content,
            content: pictureDisplay,
            createMeasure: () =>
              createPreviewTextMeasure(ctx, fontAt, {
                pictures,
                charts: inlineChartIndex(pictureDisplay, (section, wrapper) =>
                  chartResources.status(section, wrapper),
                ),
                checkBoxes: inlineCheckBoxes,
                forms: inlineForms,
                projectionMemo: true,
                stableContext: true,
              }),
          })
        : null;
    if (!draft && cellHeights) cellHeightMeasurement = cellHeights();
    if (pictureDisplay.format === 'hwpx') {
      layout = attachHwpxPageNumbers(pictureDisplay, layout, measure, {
        documentOutput: documentOutput || (environment.sheetOnly && environment.printSheet),
      });
      layout = projectInheritedPageAreas(pictureDisplay, layout, measure);
    }
    if (layout.placedDrawings?.length)
      layout.placedDrawings = withRoundedSources(layout.placedDrawings, pictureDisplay.drawings);
    const describe = lineItemDescriber({
      fontAt,
      pictures,
      forms: inlineForms,
      checkBoxes: inlineCheckBoxes,
      charts: inlineCharts,
      drawings: layout.placedDrawings,
      textlessShapes: inlineTextlessShapes(pictureDisplay),
    });
    attachRowBaselines(layout, pictureDisplay.paragraphs, describe);
    turnVerticalCells(layout, pictureDisplay.tables);
    draftMeasurement = {
      layout,
      content,
      measure,
      describe,
      cellHeights,
      environment: measuredEnvironment,
    };
    pictureLayers = previewPictureLayers(pictureDisplay, layout, logicalWidth);
    chartLayers = previewChartLayers(pictureDisplay, layout, logicalWidth, chartPreviewRead);
    const hwp5Layers = previewHwp5ChartLayers(pictureDisplay, layout, logicalWidth, (target) =>
      readHwp5ChartPaintResource(hwp5ChartResources, target),
    );
    chartLayers = {
      ...chartLayers,
      items: [...chartLayers.items, ...hwp5Layers.items],
      unavailable: [...chartLayers.unavailable, ...hwp5Layers.unavailable],
      total: chartLayers.total + hwp5Layers.total,
      pending: chartLayers.pending + hwp5Layers.pending,
      height: Math.max(chartLayers.height, hwp5Layers.height),
    };
    lineLayers = previewLineLayers(pictureDisplay, layout, logicalWidth);
    drawingOutlineLayers = previewDrawingOutlineLayers(pictureDisplay, layout);
    frontShapes = frontTextboxes(pictureDisplay, layout);
    columnSeparators = ownedColumnSeparators(pictureDisplay, layout);
    bodyColumns = bodyColumnRules(content, layout);
    pageBorders = pageBorderPlan(content, layout);
    layout.drawingOutlineCoverage = {
      placed: drawingOutlineLayers.behind.length + drawingOutlineLayers.front.length,
      unavailable: drawingOutlineLayers.unavailable,
    };
    paintedLineAnchors = new Set(
      [...lineLayers.behind, ...lineLayers.front].map(({ line }) =>
        picturePositionKey(line.section, line.paragraph, line.anchorUnit),
      ),
    );
    const unreserved = [];
    const shapes = layout.objectPlaceholders?.length
      ? previewRectangleLayers(pictureDisplay, layout, unreserved)
      : null;
    imageRectangles = rectangleImages(pictureDisplay, layout, shapes, previewRectangleLayers);
    objectPlaceholders = undrawnObjectPlaceholders(
      layout,
      paintedObjectKeys(layout, {
        lines: lineLayers,
        pictures: pictureLayers,
        shapes: [drawingOutlineLayers, shapes],
        inlinePictures: pictures,
      }),
      unreserved,
    );
    layout.approximateOutlineCount = objectPlaceholders.filter((item) => item.outline).length;
    layout.undrawnObjectCount = objectPlaceholders.length - layout.approximateOutlineCount;
    paragraphFrameOwners = paragraphFrames(pictureDisplay, layout);
    layout.lineCoverage = {
      placed: lineLayers.behind.length + lineLayers.front.length,
      unavailable: lineLayers.unavailable,
    };
    layout.pictureCoverage = pictureLayoutCoverage(pictureDisplay, pictures, pictureLayers);
    // Canvas occupies the viewport itself; the spacer adds only extra scroll.
    spacer.style.height = `${Math.max(0, Math.max(pictureLayers.height, lineLayers.height, drawingOutlineLayers.height, chartLayers.height) * viewScale - viewport.clientHeight)}px`;
    const horizontalExtent = canvasHorizontalExtent(
      layout.pages,
      viewport.clientWidth,
      TEXT_LEFT,
      viewScale,
    );
    let chartRight = viewport.clientWidth;
    for (const item of chartLayers.items)
      chartRight = Math.max(chartRight, (item.x + item.width + TEXT_LEFT) * viewScale);
    const memoRight =
      layout.memoPaneRight === undefined ? 0 : (layout.memoPaneRight + TEXT_LEFT) * viewScale;
    spacer.style.width = `${Math.max(horizontalExtent ?? viewport.clientWidth, chartRight, memoRight)}px`;
    if (scrollOrigin) {
      viewport.scrollTop = scrollOrigin.top;
      viewport.scrollLeft = scrollOrigin.left;
    }
    // Reserve source reads in this synchronous ACK turn, before the input
    // controller can enqueue its next edit. Paint uses the same visibility policy.
    if (!documentOutput) prepareVisibleResources();
    projectionDeferred = false;
    onLayout(layout, content);
    if (scheduleFrame) schedule();
    if (pageLayoutSession.pending()) continuePages();
  };
  // The pages in front of the reader are laid out first. Those behind follow while nothing else runs.
  const WHOLE_LAYOUT_DELAY = 3000;
  let pageStep = 0,
    pageWait = 0;
  const continuePages = (delay = 0) => {
    if (documentOutput) return;
    clearTimeout(pageStep);
    pageWait = delay;
    pageStep = setTimeout(() => {
      pageStep = 0;
      if (closed || !pageLayoutSession.pending()) return;
      prepareMeasuring();
      const done = pageLayoutSession.step();
      if (done === null) continuePages(WHOLE_LAYOUT_DELAY);
      else if (done) reflow();
      else continuePages();
    }, delay);
  };
  // Most typing keeps the lines of its paragraph: then only their text is new, and a page with ten
  // thousand paragraphs does not have to be laid out for a letter.
  const measuresAsLaidOut = (source) => {
    if (closed || draftMeasurement?.layout !== layout || draftMeasurement.content !== source)
      return false;
    refreshFontWatch();
    prepareMeasuring();
    const policy = readMeasurementPolicy();
    return (
      Boolean(policy || measuresNatively(ctx)) &&
      readMeasuredEnvironment(policy).every(
        (part, index) => part === draftMeasurement.environment[index],
      )
    );
  };
  const patchDraft = (value) => {
    if (
      projectionDeferred ||
      value.createdCell ||
      typeof value.text !== 'string' ||
      !measuresAsLaidOut(content) ||
      (draft &&
        (draft.createdCell ||
          draft.section !== value.section ||
          draft.paragraph !== value.paragraph))
    )
      return false;
    const at = content.paragraphs.findIndex(
      (row) => row.section === value.section && row.paragraph === value.paragraph,
    );
    if (at < 0) return false;
    const moved = projectDraftObjects(content, value);
    for (const [field, rows] of Object.entries(moved)) {
      if (field !== 'paragraphFlows' && field !== 'currentParagraphFlows') return false;
      if (rows.some((row, index) => row !== content[field][index])) return false;
    }
    const paragraph = draftParagraph(content.paragraphs[at], value);
    const rows = patchDraftRows(
      layout,
      display.paragraphs[at],
      paragraph,
      draftMeasurement.measure,
      content.format,
    );
    if (!rows) return false;
    adoptRows(rows, [paragraph]);
    draft = value;
    ownedBodyDraftProjection = createOwnedBodyDraftProjection(
      content.paragraphs,
      (row) => (row === content.paragraphs[at] ? paragraph : row),
      sourceObservationState,
      content,
    );
    display = { ...content, paragraphs: ownedBodyDraftProjection.paragraphs };
    pictureDisplay = { ...display, ...moved };
    onLayout(layout, content);
    schedule();
    return true;
  };
  // The saved text usually is the text shown already. Then the pages stay as they are.
  const patchContent = (laidOut) => {
    if (
      !laidOut ||
      content.format !== 'hwpx' ||
      !measuresAsLaidOut(laidOut.content) ||
      ['checkBoxes', 'formTexts'].some((field) => content[field]?.length)
    )
      return false;
    const at = changedParagraph(laidOut.content, content);
    if (at === null) return false;
    const paragraph = content.paragraphs[at];
    const drafted = laidOut.draft;
    if (
      drafted &&
      (drafted.createdCell ||
        !paragraph ||
        drafted.section !== paragraph.section ||
        drafted.paragraph !== paragraph.paragraph)
    )
      return false;
    const rows =
      at < 0
        ? layout.rows
        : patchDraftRows(
            layout,
            laidOut.display.paragraphs[at],
            paragraph,
            draftMeasurement.measure,
            content.format,
          );
    if (!rows) return false;
    adoptRows(rows, paragraph ? [paragraph] : []);
    pageLayoutSession.adopt(laidOut.content, content, rows);
    ownedBodyDraftProjection = null;
    display = pictureDisplay = content;
    draftMeasurement.content = content;
    cellHeightMeasurement = draftMeasurement.cellHeights?.() ?? null;
    if (!documentOutput) prepareVisibleResources();
    onLayout(layout, content);
    schedule();
    return true;
  };
  const adoptRows = (rows, paragraphs) => {
    cellHeightMeasurement = cellHeightCapture = null;
    queuedTypingHold = null;
    layoutGeneration++;
    const changed = rows.filter((row, index) => row !== layout.rows[index]);
    pageLayoutSession.setLines(layout.rows, rows);
    if (pageStep && pageWait) continuePages(pageWait);
    layout = { ...layout, rows };
    draftMeasurement.layout = layout;
    attachRowBaselines({ rows: changed }, paragraphs, draftMeasurement.describe);
  };
  const flushProjection = (scheduleFrame = true) => {
    queuedTypingHold = null;
    if (!closed && projectionDeferred) reflow({ scheduleFrame });
    return layout;
  };
  viewport.addEventListener('scroll', schedule);
  let watchedFonts,
    fontWatchReady = false,
    stopFontWatch = () => {};
  const invalidateFontMetrics = () => {
    rendererGlyphMetrics.clear();
    measurementEpoch++;
    paragraphFlowReuse.clear();
    if (!closed) reflow();
  };
  const refreshFontWatch = () => {
    const next = canvas.ownerDocument?.fonts;
    if (next === watchedFonts) return;
    stopFontWatch();
    watchedFonts = next;
    rendererGlyphMetrics.clear();
    if (fontWatchReady) {
      measurementEpoch++;
      paragraphFlowReuse.clear();
    }
    fontWatchReady = true;
    stopFontWatch = watchProjectionFonts(canvas, invalidateFontMetrics);
  };
  refreshFontWatch();
  const invalidateCanvasMetrics = () => {
    queuedTypingHold = null;
    rendererGlyphMetrics.clear();
    measurementEpoch++;
    paragraphFlowReuse.clear();
  };
  canvas.addEventListener?.('contextlost', invalidateCanvasMetrics);
  canvas.addEventListener?.('contextrestored', invalidateCanvasMetrics);
  const resize = new ResizeObserver(reflow);
  resize.observe(viewport);
  // Formatting reads and changes the text of the selected body, cell or text box only.
  const formattedRanges = (anchor, focus) =>
    paragraphSelectionRanges(content.paragraphs, anchor, focus, undefined, {
      sourcePositions: false,
      nested: false,
    });
  return {
    setGeometryEvidence(value, evidence) {
      queuedTypingHold = null;
      geometryEvidence =
        value === content && readGeometryEvidence(evidence, value) ? evidence : undefined;
      if (geometryEvidence !== undefined) nativeGeometry.observe(content, geometryEvidence);
      if (geometryEvidence === undefined) {
        pictureRefreshGate.clear();
        nativeGeometry.clear();
        paragraphFlowReuse.clear();
      }
    },
    suspendGeometryEvidence() {
      queuedTypingHold = null;
      geometryEvidence = undefined;
      pictureRefreshGate.clear();
      nativeGeometry.clear();
      paragraphFlowReuse.clear();
    },
    getDisplayOptions: () => displayOptions,
    setDisplayOptions(options) {
      if (closed) return false;
      const parsed = canvasDisplayOptions(options);
      const next = Object.freeze({
        ...parsed,
        showTableGrid: parsed.showTableGrid === true,
        showTransparentTableLines: parsed.showTransparentTableLines === true,
      });
      if (
        next.paragraphMarks === displayOptions.paragraphMarks &&
        (next.formattingMarks === true) === (displayOptions.formattingMarks === true) &&
        next.showTableGrid === displayOptions.showTableGrid &&
        next.showTransparentTableLines === displayOptions.showTransparentTableLines
      )
        return true;
      displayOptions = next;
      schedule();
      return true;
    },
    viewScale: () => viewScale,
    revealChart(section, wrapper) {
      if (closed || draft) return false;
      flushProjection();
      const matches = chartLayers.items.filter(
        (item) => item.target.section === section && item.target.wrapper === wrapper,
      );
      if (matches.length !== 1) return false;
      const item = matches[0];
      viewport.scrollTop = Math.max(0, (item.y - 8) * viewScale);
      viewport.scrollLeft = Math.max(0, (item.x - TEXT_LEFT) * viewScale);
      schedule();
      return true;
    },
    setViewScale(value) {
      if (closed || !isViewScale(value)) return false;
      if (value === viewScale) return true;
      const metrics = canvasViewportMetrics(viewport, viewScale);
      if (!metrics || !canvasViewportMetrics(viewport, value)) return false;
      const scrollOrigin = {
        top: metrics.logicalScrollTop * value,
        left: metrics.logicalScrollLeft * value,
      };
      if (!Object.values(scrollOrigin).every(Number.isFinite)) return false;
      viewScale = value;
      resizeGuide = null;
      pictureResizeGuide = null;
      reflow({ scrollOrigin });
      return true;
    },
    checkBoxProxies: () => paintedCheckBoxes.slice(),
    currentHwp5Choice(section, formNode) {
      flushProjection();
      const matches = [...inlineForms.values()].filter(
        (form) => form?.checkBox?.section === section && form.checkBox.formNode === formNode,
      );
      return matches.length === 1 ? matches[0].checkBox : null;
    },
    formTextAtLogicalPoint(x, y) {
      if (
        checkBoxPaintScrollTop !== viewport.scrollTop ||
        checkBoxPaintScrollLeft !== (viewport.scrollLeft ?? 0)
      )
        return null;
      const matches = paintedFormTargets.filter(
        (box) =>
          rowPageClipContains(box.row, x, y) &&
          x >= box.x &&
          x < box.x + box.width &&
          y >= box.y &&
          y < box.y + box.height,
      );
      return matches.length === 1 ? matches[0] : null;
    },
    watchFormTextGeometry(target, update) {
      if (
        closed ||
        !paintedFormTargetSet.has(target) ||
        !target.form?.autoSizeOwner ||
        typeof update !== 'function'
      )
        return () => {};
      const watcher = { owner: target.form.autoSizeOwner, update };
      formGeometryWatchers.add(watcher);
      return () => formGeometryWatchers.delete(watcher);
    },
    formTextDraftAdmission(target) {
      return (
        !closed &&
        formTextDraftMeasurements.admits(target, paintedFormTargetSet, currentFormDraftContexts)
      );
    },
    measureFormTextDraft(target, text) {
      if (closed) return null;
      return formTextDraftMeasurements.measure(
        target,
        text,
        paintedFormTargetSet,
        currentFormDraftContexts,
      );
    },
    checkBoxAtLogicalPoint: (x, y) =>
      checkBoxPaintScrollTop === viewport.scrollTop &&
      checkBoxPaintScrollLeft === (viewport.scrollLeft ?? 0)
        ? hitCheckBoxProxy(paintedCheckBoxes, x, y)
        : null,
    characterShadeAvailable: () => content.characterShadeAvailable === true,
    characterEffectAvailable: () => content.characterEffectAvailable === true,
    characterEffectExclusiveAvailable: () => content.characterEffectExclusiveAvailable === true,
    characterEffectRangesExclusiveAvailable: () =>
      content.characterEffectRangesExclusiveAvailable === true,
    characterOutlineAvailable: () => content.characterOutlineAvailable === true,
    characterOutlineRangesAvailable: () => content.characterOutlineRangesAvailable === true,
    characterOutlineExtendedAvailable: () => content.characterOutlineExtendedAvailable === true,
    characterOutlineRangesExtendedAvailable: () =>
      content.characterOutlineRangesExtendedAvailable === true,
    characterOutlineState: (anchor, focus) =>
      characterOutlineRangesState(content, formattedRanges(anchor, focus)),
    characterOutline: (point, startUnit, endUnit) =>
      characterOutlineRangesState(content, [
        { section: point.section, paragraph: point.paragraph, startUnit, endUnit },
      ]),
    characterOutlineKindState: (anchor, focus) =>
      characterOutlineRangesKind(content, formattedRanges(anchor, focus)),
    characterOutlineKind: (point, startUnit, endUnit) =>
      characterOutlineRangesKind(content, [
        { section: point.section, paragraph: point.paragraph, startUnit, endUnit },
      ]),
    characterEffectRangesAvailable: () => content.characterEffectRangesAvailable === true,
    characterEffectState: (anchor, focus, flag) =>
      characterEffectRangesState(content, formattedRanges(anchor, focus), flag),
    characterEffect: (point, startUnit, endUnit, flag) =>
      characterEffectRangesState(
        content,
        [{ section: point.section, paragraph: point.paragraph, startUnit, endUnit }],
        flag,
      ),
    characterFontIds: (point, startUnit, endUnit, language) =>
      selectedFontIds(
        content,
        [{ section: point.section, paragraph: point.paragraph, startUnit, endUnit }],
        language,
      ),
    selectionFontIds: (anchor, focus, language) =>
      selectedFontIds(content, formattedRanges(anchor, focus), language),
    characterShadeState: (anchor, focus) =>
      characterShadeRangesState(content, formattedRanges(anchor, focus)),
    characterShade: (point, startUnit, endUnit) =>
      characterShadeRangesState(content, [
        { section: point.section, paragraph: point.paragraph, startUnit, endUnit },
      ]),
    characterShadeRangesAvailable: () => content.characterShadeRangesAvailable === true,
    pictureReader(read) {
      queuedTypingHold = null;
      pictureRefreshGate.clear();
      pictureReader = read;
    },
    tableBackgroundReader(read) {
      queuedTypingHold = null;
      pictureRefreshGate.clear();
      tableBackgroundReader = read;
    },
    olePreviewReader(read) {
      olePreviews.connect(read);
      schedule();
    },
    masterPageReader(read) {
      masterPages?.connect(read);
      schedule();
    },
    pictureDecoder(decode) {
      queuedTypingHold = null;
      pictureRefreshGate.clear();
      if (typeof decode !== 'function') throw new Error('InvalidPictureDecoder');
      pictureDecoder = decode;
      resourceGeneration++;
      pictureResources.clear();
      decodedResourceGeometry.clear();
    },
    hwp5ChartReader(read) {
      queuedTypingHold = null;
      if (hwp5ChartReader !== read) {
        hwp5ChartReader = read;
        resourceGeneration++;
        hwp5ChartResources.clear();
        if (content.hwp5ChartDisplayAvailable) reflow();
      }
    },
    chartReader(read) {
      queuedTypingHold = null;
      if (chartReader !== read) {
        chartReader = read;
        resourceGeneration++;
        chartResources.clear();
        if (content.chartDisplayAvailable) reflow();
      }
    },
    chartDisplay(section, wrapper) {
      return chartResources.get(section, wrapper);
    },
    chartSeries(section, wrapper) {
      const value = chartResources.get(section, wrapper)?.value;
      return value ? projectChartSeries(value) : null;
    },
    chartBars(section, wrapper, plotNode) {
      const value = chartResources.get(section, wrapper)?.value;
      return value ? chartBarPrimitives(value, plotNode) : null;
    },
    selectObject(target, press = null) {
      if (press) selectionPress = { x: press.x, y: press.y };
      objectSelectionReceipt = target ? Object.freeze({}) : null;
      selectedObject = target ? Object.freeze({ ...target }) : null;
      selectedObjectSource = target ? content : null;
      selectedObjectEpoch = target ? resourceEpoch : null;
      schedule();
    },
    // Mode intent has no target or selection receipt. Only an identical scene certificate
    // can survive an intervening completed caret/presentation repaint before pointerdown.
    canAcknowledgeObjectSelectionMode(previousFrame, nextFrame) {
      if (
        nextFrame !== paintedFrame ||
        !isPaintedFrameCurrent() ||
        draft ||
        interaction.historyPending ||
        interaction.composition
      )
        return false;
      const before = selectionPaintFrames.get(previousFrame),
        after = selectionPaintFrames.get(nextFrame);
      return (
        !!before?.certificate &&
        before.certificate === after?.certificate &&
        after.certificate === paintSceneCertificate
      );
    },
    /**
     * Whether an object is still the selected one in another frame of the same content. The page can
     * have scrolled away from it or changed its size meanwhile.
     */
    canAcknowledgeObjectSelectionPaint(previousFrame, nextFrame, target) {
      if (
        nextFrame !== paintedFrame ||
        !isPaintedFrameCurrent() ||
        draft ||
        interaction.historyPending ||
        interaction.composition ||
        !selectionPaintFrames.get(previousFrame)?.certificate ||
        selectionPaintFrames.get(nextFrame)?.certificate !== paintSceneCertificate
      )
        return false;
      return target.kind === 'picture'
        ? pictureSelectionReceipt !== null &&
            selectedPicture?.section === target.section &&
            selectedPicture.pictureNode === target.pictureNode
        : objectSelectionReceipt !== null &&
            sameObjectSelection(selectedObject, target) &&
            selectedObjectSource === content &&
            selectedObjectEpoch === resourceEpoch;
    },
    isObjectSelectionPainted(target) {
      return (
        isPaintedFrameCurrent() &&
        !draft &&
        sameObjectSelection(paintedFrame?.objectSelection?.target, target) &&
        sameObjectSelection(selectedObject, target) &&
        selectedObjectSource === content &&
        selectedObjectEpoch === resourceEpoch
      );
    },
    selectPicture(picture, press = null) {
      if (!picture && !selectedPicture) return;
      if (press) selectionPress = { x: press.x, y: press.y };
      pictureSelectionReceipt = picture ? Object.freeze({}) : null;
      selectedPicture = picture
        ? { section: picture.section, pictureNode: picture.pictureNode }
        : null;
      canvas.dataset.selectedPicture = selectedPicture
        ? `${selectedPicture.section}:${selectedPicture.pictureNode}`
        : '';
      schedule();
    },
    // Selection witness only, independent from resize or Native edit capability.
    capturePictureSelection() {
      return capturePictureSelection(() => ({
        picture: selectedPicture,
        receipt: pictureSelectionReceipt,
        source: content,
        epoch: resourceEpoch,
      }));
    },
    selectedPicture() {
      return selectedPicture
        ? (content.pictures?.find(
            (picture) =>
              picture.section === selectedPicture.section &&
              picture.pictureNode === selectedPicture.pictureNode,
          ) ?? null)
        : null;
    },
    selectedPicturePaint() {
      return selectedPicture ? paintedSelectedPicture() : null;
    },
    /** Where any object was last painted, in document coordinates. Null for one out of view. */
    objectBox(target) {
      if (!target || !isPaintedFrameCurrent() || draft) return null;
      if (target.kind === 'table') return overlayTableBox(layout, target);
      if (target.kind === 'ole')
        return (
          objectPlaceholders.find(
            (item) => item.section === target.section && item.node === target.node,
          )?.rectangle ?? null
        );
      if (target.kind !== 'picture')
        return objectSelectionRectangle(
          target,
          content,
          paintedCharts,
          selectableFrames,
          paintedFrame?.equations,
          null,
        );
      const items = [...paintedPictures.front, ...paintedPictures.behind].filter(
        ({ picture }) =>
          picture.section === target.section && picture.pictureNode === target.pictureNode,
      );
      return items.length === 1 ? pictureMoveRectangle(items[0]) : null;
    },
    /** What the offsets of a floating object are measured from. Null for one in a line of text. */
    objectPlacement(target) {
      return target?.kind === 'chart' || target?.kind === 'hwp5-chart'
        ? (this.objectBox(target)?.movePlacement ?? null)
        : objectMovePlacement(content, target);
    },
    /** Where the selected object was last painted, in document coordinates. */
    selectedObjectBox() {
      const item = this.selectedPicturePaint();
      return item ? pictureMoveRectangle(item) : (paintedFrame?.objectSelection?.rectangle ?? null);
    },
    chartResizeSelection(read) {
      chartResizeSelection = read;
      schedule();
    },
    repaintChartResize(dragging = false) {
      objectPreview = dragging ? (objectPreview ?? {}) : null;
      schedule();
    },
    pictureResizeSelection(read) {
      pictureResizeSelection = read;
      schedule();
    },
    pictureResizeGuide(value) {
      pictureResizeGuide = value;
      objectPreview = value ? (objectPreview ?? {}) : null;
      schedule();
    },
    pictureAtLogicalPoint(x, y, options) {
      return hitPictureLayers(paintedPictures, x, y, () => true, {
        ...options,
        paintOrder: picturePaintOrder,
      });
    },
    cellResizeGuide(value) {
      resizeGuide = value;
      schedule();
    },
    show(value, options = {}) {
      queuedTypingHold = null;
      const {
        preserveScroll = false,
        resourceEpoch: nextResourceEpoch = resourceEpoch,
        resourceDocument: nextResourceDocument,
        deferLayout = false,
        geometryEvidence: nextGeometryEvidence,
      } = options;
      sourceObservationState = null;
      try {
        const sourceStateDescriptor = Object.getOwnPropertyDescriptor(options, 'sourceState');
        if (sourceStateDescriptor && Object.hasOwn(sourceStateDescriptor, 'value'))
          sourceObservationState = sourceStateDescriptor.value;
      } catch {
        /* 읽기 전용 witness 확인 실패는 일반 경로로 남긴다. */
      }
      // Callers without a separate document identity retain the conservative
      // epoch boundary. A node number alone never identifies a source document.
      const changedResourceDocument =
        nextResourceDocument === undefined
          ? nextResourceEpoch !== resourceEpoch
          : nextResourceDocument !== resourceDocument;
      if (
        changedResourceDocument ||
        (nextResourceDocument === undefined && !Object.hasOwn(options, 'resourceEpoch'))
      )
        rendererGlyphMetrics.clear();
      if (changedResourceDocument) pictureRefreshGate.clear();
      const nextProviderEpoch = hostEpochs.resourceProviderEpoch();
      const providerEpochChanged = nextProviderEpoch !== resourceProviderEpoch;
      const nativeContinuity = pictureRefreshGate.observe(
        value,
        nextGeometryEvidence,
        nextProviderEpoch,
      );
      const nextPictureTones = new Map();
      for (const picture of value.pictures ?? [])
        if (picture.bitmapTone)
          nextPictureTones.set(`${picture.section}:${picture.pictureNode}`, picture.bitmapTone);
      const pictureTonesChanged =
        nextPictureTones.size !== pictureTones.size ||
        [...nextPictureTones].some(([key, tone]) => tone !== pictureTones.get(key));
      pictureTones = nextPictureTones;
      // Pictures that no edit has touched keep their bytes, so nobody has to read them again.
      const onlyText = value.pictureStamp !== undefined && value.pictureStamp === pictureStamp,
        samePictures = onlyText && !pictureTonesChanged;
      pictureStamp = value.pictureStamp;
      const retainNativePictures =
        !pictureTonesChanged && nativeContinuity && pictureResources.canRetainSettled();
      const retainNativeGeometry =
        nativeContinuity && (retainNativePictures || pictureResources.hasOnlyNullBitmaps());
      if (changedResourceDocument) {
        nativeGeometry.clear();
        paragraphFlowReuse.clear();
        stopPictureWait();
        pictureWaitExpired = false;
        paintedFrame = null;
        canvas.dataset.paintedCaret = '';
        stopBlink();
        interaction = {};
        caretVisible = true;
        pictureResources.clear();
        decodedResourceGeometry.clear();
        const resetWidth = canvas.width;
        canvas.width = resetWidth;
      } else if (
        (nextResourceEpoch !== resourceEpoch || providerEpochChanged || pictureTonesChanged) &&
        !retainNativePictures
      ) {
        // An unverified/in-flight provider cannot preserve geometry from its prior bytes.
        if (providerEpochChanged) {
          // A changed provider contract also invalidates same-byte decoder results.
          pictureResources.clear();
          decodedResourceGeometry.clear();
        } else pictureResources.refresh(samePictures);
        if (!retainNativeGeometry) {
          nativeGeometry.clear();
          paragraphFlowReuse.clear();
        }
      }
      if (
        changedResourceDocument ||
        providerEpochChanged ||
        !Object.hasOwn(options, 'resourceEpoch')
      )
        chartResources.clear();
      else if (nextResourceEpoch !== resourceEpoch)
        chartResources.refresh(
          value.chartTargets,
          compatibleChartPreviewKeys(content, value),
          onlyText,
        );
      if (
        changedResourceDocument ||
        providerEpochChanged ||
        !Object.hasOwn(options, 'resourceEpoch')
      )
        hwp5ChartResources.clear();
      else if (nextResourceEpoch !== resourceEpoch)
        hwp5ChartResources.refresh(
          value.hwp5ChartTargets,
          compatibleHwp5ChartPreviewKeys(value, hwp5ChartResources),
        );
      resourceProviderEpoch = nextProviderEpoch;
      resourceEpoch = nextResourceEpoch;
      resourceDocument = nextResourceDocument;
      ownedBodyDraftProjection = null;
      if (value !== content || nextResourceEpoch !== selectedObjectEpoch)
        selectedObject = selectedObjectSource = selectedObjectEpoch = null;
      const laidOut = projectionDeferred ? null : { content, display, draft };
      content = value;
      sheetParagraphLookup =
        environment.sheetOnly && sourceObservationState
          ? createStatePaintParagraphLookup(content.paragraphs, sourceObservationState, content)
          : null;
      geometryEvidence = nextGeometryEvidence;
      // Source version continuity must survive skipped intermediate layouts.
      // observe issues no measurement scope or geometry/selection authority.
      nativeGeometry.observe(content, geometryEvidence);
      paragraphLookup.clear();
      draft = null;
      resizeGuide = null;
      if (documentOutput || !Object.hasOwn(options, 'resourceEpoch')) beginChartReads();
      if (!preserveScroll) {
        selectedPicture = null;
        canvas.dataset.selectedPicture = '';
        viewport.scrollTop = 0;
        viewport.scrollLeft = 0;
      }
      if (preserveScroll && !changedResourceDocument && patchContent(laidOut)) return layout;
      if (deferLayout === true && !changedResourceDocument) {
        // ACK 모델과 자원 세대는 이미 갱신했지만 중간 geometry는 게시하지 않습니다.
        projectionDeferred = true;
        layoutGeneration++;
        canvas.dataset.paintPending = 'true';
        schedule();
        return undefined;
      }
      reflow();
      return layout;
    },
    flushProjection,
    // Only the disposable document host may drive a non-viewport paint.
    documentOutputPort: documentOutput
      ? {
          reflow() {
            reflow();
            return layout;
          },
          generations: () => [layoutGeneration, resourceGeneration, measurementEpoch],
          async settleChartResources() {
            await Promise.all(beginChartReads());
            for (const target of content.hwp5ChartTargets ?? []) {
              const status = hwp5ChartResources.get(target.section, target.controlNode);
              if (status?.error || !printChartResourceSupported(status?.value?.data))
                throw Error(
                  `PrintChartResourceUnavailable:${target.section}:${target.controlNode}`,
                );
            }
            for (const target of content.chartTargets ?? []) {
              const status = chartResources.status(target.section, target.wrapper);
              if (
                status?.provisional ||
                status?.error ||
                !printChartResourceSupported(status?.value)
              )
                throw Error(`PrintChartResourceUnavailable:${target.section}:${target.wrapper}`);
            }
          },
          async settleResources() {
            const backgroundTargets = tableBackgroundTargets(
              [...(layout.boxes ?? []), ...(layout.repeatedTableHeaderBoxes ?? [])],
              tableBorders,
              { x: 0, y: 0, width: Number.MAX_SAFE_INTEGER, height: Number.MAX_SAFE_INTEGER },
            );
            if (backgroundTargets.total !== backgroundTargets.visible.length)
              throw Error('PrintTableBackgroundPlacementIncomplete');
            const targets = new Map();
            for (const picture of content.pictures ?? [])
              targets.set(`picture:${picture.section}:${picture.pictureNode}`, {
                section: picture.section,
                node: picture.pictureNode,
                kind: 'picture',
              });
            for (const target of backgroundTargets.visible)
              targets.set(`table-background:${target.section}:${target.listNode}`, {
                section: target.section,
                node: target.listNode,
                kind: 'table-background',
              });
            for (const { section, listNode } of bulletPictureTargets(layout))
              targets.set(`table-background:${section}:${listNode}`, {
                section,
                node: listNode,
                kind: 'table-background',
              });
            if (targets.size > 256) throw Error('PrintResourceCountLimitExceeded');
            await Promise.all(
              [...targets.values()].map(async ({ section, node, kind }) => {
                if (!pictureStatus(section, node, kind)?.bitmap)
                  await pictureResources.load(section, node, kind);
                const entry = pictureStatus(section, node, kind);
                if (!entry?.bitmap)
                  throw Error(
                    `PrintResourceUnavailable:${kind}:${section}:${node}:${entry?.error ?? 'NoBitmap'}`,
                  );
              }),
            );
          },
          preparePages(pages, headerTableOverhangs = new Map()) {
            const headerCellRows = new Map();
            for (const [frame, { key, cellRows }] of headerTableOverhangs)
              for (const row of cellRows) headerCellRows.set(row, { key, frame });
            const nested = selectFrontGroupPicture(pictureDisplay, {
              allowTextbox: true,
            })?.textboxes;
            const textboxes = printTextboxSources(pictureDisplay, nested);
            const group = printGroupSource(pictureDisplay);
            const rectangles = group ? new Map() : printRectangleSources(pictureDisplay, textboxes);
            const pageLines = group
              ? pages.map(() => [])
              : indexPrintLines(pages, pictureDisplay, lineLayers);
            const pageCharts = indexPrintCharts(
              pages,
              pictureDisplay,
              layout,
              chartLayers,
              (target) =>
                pictureDisplay.format === 'hwp5'
                  ? hwp5ChartResources.get(target.section, target.controlNode)?.value?.data
                  : chartResources.status(target.section, target.wrapper)?.value,
            );
            const pageEquations = indexPrintEquations(pages, pictureDisplay, layout.rows, [
              ...(layout.boxes ?? []),
              ...(layout.repeatedTableHeaderBoxes ?? []),
            ]);
            const pageEllipses = indexPrintEllipses(
              pages,
              pictureDisplay,
              layout.placedEllipses ?? [],
              layout.rows,
            );
            const layers = previewRectangleLayers(pictureDisplay, layout);
            const bitmapFor = (picture) =>
              pictureStatus(picture.section, picture.pictureNode)?.bitmap;
            const pageGroups = indexPrintGroups(
              pictureDisplay,
              group,
              layout,
              pages,
              layers,
              lineLayers,
              pictureLayers,
              bitmapFor,
            );
            const polygons = printPolygonSources(pictureDisplay);
            const polygonItem = (item) =>
              item.drawing.source.hwpxPolygon === true || item.drawing.source.hwp5Polygon === true;
            const pagePolygons = indexPrintPolygons(pages, polygons, {
              behind: layers.behind.filter(polygonItem),
              front: layers.front.filter(polygonItem),
            });
            const separateRectangles = {
              ...layers,
              behind: layers.behind.filter((item) => !polygonItem(item)),
              front: group ? [] : layers.front.filter((item) => !polygonItem(item)),
            };
            const placedDrawings = layout.placedDrawings ?? [];
            const isTextbox = (row) => textboxes.has(printDrawingKey(row));
            const pageCheckBoxes = indexPrintCheckBoxes(
              pages,
              pictureDisplay,
              layout.rows,
              new Map([...inlineForms, ...inlineCheckBoxes]),
            );
            const pageTextboxes = indexPrintTextboxes(
              pages,
              textboxes,
              placedDrawings.filter(isTextbox),
              drawingOutlineLayers.front.filter((item) => isTextbox(item.drawing)),
              layout.rows,
              layout,
              headerTableOverhangs,
            );
            const pageRectangles = indexPrintRectangles(
              pages,
              pictureDisplay,
              rectangles,
              separateRectangles,
              placedDrawings.filter((row) => !isTextbox(row)),
              {
                ...drawingOutlineLayers,
                front: drawingOutlineLayers.front.filter((item) => !isTextbox(item.drawing)),
              },
            );
            const outlineOrder = new Map(
              drawingOutlineLayers.front.map((item, index) => [item, index]),
            );
            const fillOrder = new Map(placedDrawings.map((item, index) => [item, index]));
            for (const [index, page] of pageRectangles.entries()) {
              page.rectangles = [...page.rectangles, ...pagePolygons[index].front].sort(
                (a, b) => a.zOrder - b.zOrder,
              );
              page.behindPolygons = pagePolygons[index].behind;
              page.drawingFills = [...page.drawingFills, ...pageTextboxes[index].fills].sort(
                (a, b) => fillOrder.get(a) - fillOrder.get(b),
              );
              page.drawingOutlines = [
                ...page.drawingOutlines,
                ...pageTextboxes[index].outlines,
              ].sort((a, b) => outlineOrder.get(a) - outlineOrder.get(b));
              page.textboxRows = pageTextboxes[index].rows;
              page.textboxOutlineParts = pageTextboxes[index].outlineParts;
            }
            const commands = tablePaintScene(
              [...(layout.boxes ?? []), ...(layout.repeatedTableHeaderBoxes ?? [])],
              [...layout.rows, ...(layout.repeatedTableHeaderRows ?? [])],
            );
            const shadows = pictureLayers.inlineShadowInsets ?? { top: 0, bottom: 0 };
            const commandBounds = ({ kind, item, index }) => {
              if (kind === 'box') return tableBoxPaintBounds(item);
              if (item.memoPane || item.kind === 'gap') return null;
              // A verified empty textbox contributes its source outline only.
              if (pageTextboxes[item.pageOrdinal]?.emptyRows.has(item)) return null;
              if (item.transform !== undefined) {
                const worldFrame = pageTextboxes[item.pageOrdinal]?.rows.get(item)?.worldFrame;
                if (worldFrame) return worldFrame;
                if (!item.pageClip) throw Error('UnboundedPrintRowTransform');
                return item.pageClip;
              }
              return {
                y: rowTop(item, index) - shadows.top,
                height: rowVisualHeight(item) + shadows.top + shadows.bottom,
              };
            };
            const pictureBounds = (item) => item.visualBounds ?? item;
            const bounds = (item) => item.pageClip ?? item;
            const { pageScenes, visits } = indexPrintPageScene(pages, [
              { key: 'commands', items: commands, bounds: commandBounds },
              { key: 'behind', items: pictureLayers.behind, bounds: pictureBounds },
              {
                key: 'front',
                items: pictureLayers.front.filter(({ picture }) => picture !== group?.picture),
                bounds: pictureBounds,
              },
              { key: 'glyphs', items: layout.pageNumberGlyphs ?? [], bounds },
              { key: 'prefixes', items: layout.hostNumberPrefixes ?? [], bounds },
              { key: 'separators', items: layout.noteSeparators ?? [], bounds },
            ]);
            const pictureCellPages = pages.map(() => new Map());
            const pictureChecks = pages.map(() => []);
            const inlinePictures = verifyPrintPicturePages(
              pictureDisplay,
              pages,
              pageScenes,
              layout,
              bitmapFor,
              pictures,
              group?.picture,
              pictureCellPages,
              pictureChecks,
            );
            const paragraphs = new Map(
              display.paragraphs.map((p) => [`${p.section}:${p.paragraph}`, p]),
            );
            const paragraphLookup = createStatePaintParagraphLookup(
              display.paragraphs,
              sourceObservationState,
              display,
            );
            const flowPictureAnchors = new Set(
              (layout.flowPictures ?? []).map((p) =>
                picturePositionKey(p.section, p.paragraph, p.anchorUnit),
              ),
            );
            const textboxParts = pageTextboxes.flatMap(({ fills, outlineParts, rows }) => [
              ...fills.map((item) => `${printDrawingKey(item)}:fill`),
              ...outlineParts.values(),
              ...Array.from(rows.values(), ({ key, part }) => `${key}:${part}`),
            ]);
            const separators = printColumnSeparatorParts(
              pictureDisplay,
              layout,
              pages,
              columnSeparators,
            );
            textboxParts.push(...separators.parts);
            return {
              visits,
              textboxParts,
              paintPage(page, context) {
                for (const check of pictureChecks[page.ordinal]) check(page);
                const pictureCellRows = pictureCellPages[page.ordinal];
                const pendingCellRows = new Set(pictureCellRows.keys());
                const result = paint({
                  pendingCellRows,
                  columnCellRows: separators.cellRows,
                  pictureCellRows,
                  scene: {
                    ...pageScenes[page.ordinal],
                    inlinePictures: inlinePictures[page.ordinal],
                    groups: pageGroups[page.ordinal],
                    ...pageRectangles[page.ordinal],
                    lines: pageLines[page.ordinal],
                    charts: pageCharts[page.ordinal],
                    equations: pageEquations[page.ordinal],
                    checkBoxes: pageCheckBoxes[page.ordinal],
                    ellipses: pageEllipses[page.ordinal],
                  },
                  context,
                  sheet: page,
                  paragraphs,
                  headerCellRows,
                  headerTableOverhangs,
                  paragraphLookup,
                  flowPictureAnchors,
                  scaleX: page.pixelWidth / page.width,
                  scaleY: page.pixelHeight / page.height,
                  metrics: {
                    logicalWidth: page.width,
                    logicalHeight: page.height,
                    logicalScrollTop: page.y,
                    logicalScrollLeft: page.x,
                  },
                });
                if (pendingCellRows.size) throw Error('PrintCellPictureTextIncomplete');
                for (const check of pictureChecks[page.ordinal]) check(page);
                return result;
              },
            };
          },
        }
      : undefined,
    // surface의 실제 현재 snapshot과 show가 소비한 모델이 같은 경우에만 유예합니다.
    observeSourceState(state) {
      if (
        closed ||
        !sourceObservationState ||
        state?.status !== 'ready' ||
        state.content !== content ||
        !Number.isSafeInteger(state.stateVersion) ||
        state.stateVersion <= sourceObservationState.stateVersion ||
        ['editorId', 'documentId', 'generation', 'operationRevision', 'viewRevision'].some(
          (key) => state[key] !== sourceObservationState[key],
        )
      )
        return false;
      sourceObservationState = state;
      sheetParagraphLookup = null;
      return true;
    },
    captureSourceTableCellHeightMinimums(table, rectangle) {
      flushProjection();
      const saved = cellHeightMeasurement,
        savedLayout = layout;
      const sourceCurrent = () =>
        !closed &&
        !draft &&
        saved === cellHeightMeasurement &&
        saved?.source === content &&
        layout === savedLayout;
      if (!saved || !sourceCurrent()) throw Error('SourceTableCellHeightLayoutUnavailable');
      const key = JSON.stringify(rectangle);
      if (
        cellHeightCapture?.table === table &&
        cellHeightCapture.key === key &&
        cellHeightCapture.value.current()
      )
        return cellHeightCapture.value;
      const sourceTable = saved.content.tables?.find(
        (value) => value.section === table.section && value.tableNode === table.tableNode,
      );
      if (!sourceTable) throw Error('SourceTableCellHeightLayoutUnavailable');
      const probe = () => {
        ctx.save();
        try {
          const measure = saved.createMeasure();
          return measureSourceTableCellHeights(saved.content, sourceTable, rectangle, measure);
        } finally {
          ctx.restore();
        }
      };
      const minimums = probe();
      const policy = readMeasurementPolicy();
      const current = () => {
        if (!sourceCurrent()) return false;
        if (policy && policy === readMeasurementPolicy()) return true;
        // The default host has no cache-authorizing measurement epoch. Recheck at admission.
        try {
          const next = probe();
          return (
            sourceCurrent() &&
            next.length === minimums.length &&
            next.every(
              (value, index) =>
                value.listNode === minimums[index].listNode &&
                value.height === minimums[index].height,
            )
          );
        } catch {
          return false;
        }
      };
      if (!current()) throw Error('StaleSourceTableCellHeightMeasurement');
      const value = { minimums, current };
      cellHeightCapture = { table, key, value };
      return value;
    },
    historyModelMatches(state) {
      return !closed && sourceObservationState === state && state?.content === content;
    },
    clear() {
      pictureSelectionReceipt = objectSelectionReceipt = null;
      selectedObject = selectedObjectSource = selectedObjectEpoch = null;
      cellHeightMeasurement = cellHeightCapture = null;
      queuedTypingHold = null;
      rendererGlyphMetrics.clear();
      nativeGeometry.clear();
      paragraphFlowReuse.clear();
      geometryEvidence = undefined;
      pictureRefreshGate.clear();
      stopPictureWait();
      pictureWaitExpired = false;
      paintedFrame = null;
      canvas.dataset.paintedCaret = '';
      chartResources.clear();
      hwp5ChartResources.clear();
      pictureResizeGuide = null;
      selectedPicture = null;
      canvas.dataset.selectedPicture = '';
      pictureResources.clear();
      decodedResourceGeometry.clear();
      const resetWidth = canvas.width;
      canvas.width = resetWidth;
      ownedBodyDraftProjection = null;
      sourceObservationState = null;
      sheetParagraphLookup = null;
      content = { paragraphs: [], limited: false };
      paragraphLookup.clear();
      draft = null;
      resizeGuide = null;
      interaction = {};
      stopBlink();
      viewport.scrollTop = 0;
      viewport.scrollLeft = 0;
      reflow();
    },
    dutmalAtLogicalPoint: (x, y) => {
      flushProjection();
      return dutmalAnchorAtPoint(display, layout, x, y);
    },
    equationAtLogicalPoint: (x, y) => {
      flushProjection();
      return equationAnchorAtPoint(display, layout, x, y);
    },
    getHeadingString(state, target, point) {
      if (
        closed ||
        projectionDeferred ||
        draft ||
        sourceObservationState !== state ||
        state.content !== content
      )
        return unavailableHeading('scene-not-current');
      const paragraph = paragraphLookup.find(content.paragraphs, point);
      if (
        !paragraph ||
        paragraph.clipped ||
        point.createdCell ||
        paragraphSelectionOwner(paragraph) !== target.owner ||
        !caretGeometry(layout, point)
      )
        return unavailableHeading('caret-not-observed');
      return observedParagraphHeading(
        content.format,
        paragraph.paragraphShape,
        paragraph.numberingLabel,
      );
    },
    getPageText(state, pageIndex, filter) {
      if (closed || projectionDeferred || draft || sourceObservationState !== state)
        return pageTextUnavailable('scene-not-current');
      return getScenePageText(content, layout, pageIndex, filter);
    },
    layout: () => flushProjection(),
    paintedFrame: () => paintedFrame,
    // Waiting for visible paint resources does not invalidate the layout.
    pageGeometryFrame: () =>
      !closed &&
      !projectionDeferred &&
      paintedFrame?.layoutGeneration === layoutGeneration &&
      paintedFrame.resourceDocument === resourceDocument &&
      paintedFrame.resourceEpoch === resourceEpoch
        ? paintedFrame
        : null,
    isPaintedFrameCurrent,
    isSelectionPainted(selection) {
      return (
        isPaintedFrameCurrent() &&
        !interaction.historyPending &&
        !interaction.composition &&
        sameHistoryPaintStamp(paintedInteractionStamp, interactionStamp()) &&
        sameHistoryPaintStamp(historySelectionStamp(selection), historySelectionStamp(interaction))
      );
    },
    chartPreviews: () => paintedCharts.slice(),
    objectAtLogicalPoint(x, y) {
      if (!isPaintedFrameCurrent() || draft) return null;
      return paintedFrame?.objectIntentAtLogicalPoint(x, y) ?? null;
    },
    /** Mouse pointer over an object a press would select, or null over the text. */
    objectCursorAtLogicalPoint(x, y) {
      const target =
        isPaintedFrameCurrent() && !draft && paintedFrame?.objectIntentAtLogicalPoint(x, y);
      if (!target) return null;
      const placement =
        target.kind === 'chart' || target.kind === 'hwp5-chart'
          ? paintedCharts.find(
              (item) =>
                x >= item.x && y >= item.y && x < item.x + item.width && y < item.y + item.height,
            )?.movePlacement
          : objectMovePlacement(content, target);
      return placement && content.readOnly !== true ? 'move' : 'default';
    },
    groupAtLogicalPoint(x, y) {
      return isPaintedFrameCurrent() && !draft
        ? (paintedFrame?.groupIntentAtLogicalPoint(x, y) ?? null)
        : null;
    },
    behindTextObjectAtLogicalPoint(x, y) {
      if (!isPaintedFrameCurrent() || draft) return null;
      return paintedFrame?.behindTextObjectIntentAtLogicalPoint(x, y) ?? null;
    },
    chartAtLogicalPoint: (x, y) => {
      flushProjection();
      return (
        [...paintedCharts]
          .reverse()
          .find(
            (item) =>
              x >= item.x && y >= item.y && x < item.x + item.width && y < item.y + item.height,
          )?.target ?? chartAnchorAtPoint(content, layout, x, y)
      );
    },
    tableCreationAvailable: () =>
      content.tableCreationAvailable === true &&
      content.tableCreationResources !== null &&
      content.tableCreationResources !== undefined,
    tableCreationResources: () =>
      content.tableCreationResources
        ? Object.fromEntries(
            Object.entries(content.tableCreationResources).map(([key, ids]) => [key, ids.slice()]),
          )
        : null,
    viewContent: () => content,
    findText: (query) => findText(content.paragraphs, query),
    adjacentCell: (point, backward) => {
      flushProjection();
      return adjacentCell(content, layout, point, backward);
    },
    tableCellPlace: (point) => tableCellPlace(content, point),
    tablePlace({ section, paragraph, startUnit, owner }) {
      const { rows, pages } = flushProjection();
      const row = rows.find(
        (item) => item.kind === 'text' && item.section === section && item.paragraph === paragraph,
      );
      // A paragraph of the body that only holds objects has no line of its own.
      const page = pages?.find((item) => (item.section ?? section) === section)?.page;
      const width = row?.width ?? (owner === `section:${section}:body` ? page?.width : null);
      const base = caretLook(content, { section, paragraph, unit: startUnit });
      // A pixel is 75 HWPUNIT.
      return width > 0 && base
        ? { room: Math.floor(width * 75), tall: Math.floor((page?.height ?? 700) * 75), base }
        : null;
    },
    tableCellPoint: (place) => {
      flushProjection();
      return tableCellPoint(content, layout, place);
    },
    adjacentParagraph: (point, forward) => {
      flushProjection();
      const next = adjacentOwnedParagraph(content.paragraphs, point, forward);
      return next && caretGeometry(layout, next) ? next : null;
    },
    paragraph: (point) => {
      if (projectionDeferred && point?.createdCell) flushProjection();
      return createdCellParagraph(layout, point) ?? paragraphLookup.find(content.paragraphs, point);
    },
    selectionRanges: (anchor, focus, options) =>
      paragraphSelectionRanges(content.paragraphs, anchor, focus, undefined, options),
    textColorRangesAvailable: () => content.characterTextColorRangesAvailable === true,
    characterStrikeColorAvailable: () => content.characterStrikeColorAvailable === true,
    characterFontAvailable: () => content.characterFontAvailable === true,
    characterFontNameAvailable: () => content.characterFontNameAvailable === true,
    createdCellClipboardSource(point) {
      return createdCellClipboardSource(content, createdCellParagraph(layout, point), point);
    },
    createdCellTypingOwner(point) {
      return createdCellTypingOwner(content, createdCellParagraph(layout, point), point);
    },
    createdCellTypingObservation(point) {
      return createdCellTypingObservation(content, createdCellParagraph(layout, point), point);
    },
    createdCellCanonicalRuns(point) {
      return createdCellParagraph(layout, point)?.hasCanonicalCharacterRuns === true;
    },
    createdCellTypingDraftRanges(point, text, selection, baseText) {
      return createdCellTypingDraftRanges(
        content,
        createdCellParagraph(layout, point),
        point,
        text,
        selection,
        baseText,
      );
    },
    richTypingScope(point) {
      if (point?.createdCell) return this.createdCellTypingOwner(point)?.scope ?? null;
      if (!Number.isSafeInteger(content.richTypingScope)) return null;
      const row = paragraphLookup.find(content.paragraphs, point);
      return richTypingOwnerAllowed(content.format, row) ? content.richTypingScope : null;
    },
    emptyCaretDecoration(point, property) {
      if (this.richTypingScope(point) === null) return null;
      const row = paragraphLookup.find(content.paragraphs, point);
      const spans = row?.characterRanges;
      if (row?.text !== '' || !spans?.length) return null;
      // An empty paragraph may keep several empty runs. They have to agree.
      const values = new Set(
        spans.map(({ start, end, charShapeId: id }) =>
          start === 0 && end === 0 && Number.isInteger(id) && id >= 0
            ? characterPropertyResourceValue(
                property,
                null,
                content.characterUnderlines?.find((entry) => entry.id === id),
                content.characterStrikes?.find((entry) => entry.id === id),
              )
            : null,
        ),
      );
      const [value] = values;
      return values.size === 1 && typeof value === 'boolean' ? value : null;
    },
    namedFontTextAvailable: () => content.namedFontTextAvailable === true,
    characterPropertyTextAvailable: () => content.characterPropertyTextAvailable === true,
    namedFontPropertyTextAvailable: () => content.namedFontPropertyTextAvailable === true,
    namedFontReplacementAvailable: () => content.namedFontReplacementAvailable === true,
    characterPropertyReplacementAvailable: () =>
      content.characterPropertyReplacementAvailable === true,
    namedFontPropertyReplacementAvailable: () =>
      content.namedFontPropertyReplacementAvailable === true,
    characterFontNameRangesAvailable: () => content.characterFontNameRangesAvailable === true,
    characterFontRangesAvailable: () => content.characterFontRangesAvailable === true,
    replacementRanges: (anchor, focus) =>
      paragraphSelectionRanges(content.paragraphs, anchor, focus, undefined, {
        includeEmpty: true,
      }),
    ownerReplacementRanges: (anchor, focus) =>
      ownerSelectionRanges(content.paragraphs, anchor, focus),
    followingOwnerParagraph: (point, count) =>
      followingOwnerParagraph(content.paragraphs, point, count),
    paragraphReplacementAvailable: () => content.paragraphReplacementAvailable === true,
    objectRangeReplacementAvailable: () => content.objectRangeReplacementAvailable === true,
    selectionText: (anchor, focus) => paragraphSelectionText(content.paragraphs, anchor, focus),
    selectionLines: (anchor, focus) =>
      selectionLines(
        content,
        paragraphSelectionRanges(content.paragraphs, anchor, focus, undefined, {
          sourcePositions: false,
          includeEmpty: true,
        }),
      ),
    pasteLook: (start, end, lines) => pasteLook(content, start, end, lines),
    planTextMove: (move) => planTextMove(content, move),
    movedText: (plan) => movedText(plan, content),
    selectionHoldsObject: (anchor, focus) =>
      selectionHoldsObject(content.paragraphs, anchor, focus),
    selectionCharacterState: (anchor, focus, property) =>
      (property === 'strike'
        ? content.characterStrikeRangesAvailable
        : property === 'underline'
          ? content.characterUnderlineRangesAvailable
          : content.characterPropertiesRangesAvailable) === true
        ? characterRangesState(content, formattedRanges(anchor, focus), property)
        : null,
    characterToggle: (point, start, end, property) =>
      characterTogglePatch(
        content,
        paragraphLookup.find(content.paragraphs, point),
        start,
        end,
        property,
      ),
    characterState: (point, start, end, property) =>
      characterSelectionState(
        content,
        paragraphLookup.find(content.paragraphs, point),
        start,
        end,
        property,
      ),
    characterSize: (point, start, end) =>
      characterSizeState(content, paragraphLookup.find(content.paragraphs, point), start, end),
    characterPropertyRangesAvailable: () => content.characterPropertiesRangesAvailable === true,
    characterUnderlineRangesAvailable: () => content.characterUnderlineRangesAvailable === true,
    characterStrikeRangesAvailable: () => content.characterStrikeRangesAvailable === true,
    selectionCharacterSize: (anchor, focus) =>
      characterSizeRangesState(content, formattedRanges(anchor, focus)),
    tableCreationWidthHint: (point) => createdTableWidthHint(content, point),
    cell: (point, { includeTableNode = false } = {}) => {
      if (content.format !== 'hwpx' && content.format !== 'hwp5') return null;
      const p = paragraphLookup.find(content.paragraphs, point);
      const table = content.tables?.find(
        (t) => t.section === point.section && t.tableNode === p?.tableCell?.tableNode,
      );
      if (!table || table.partial) return null;
      const cell = table.cells.find((c) => c.listNode === p.tableCell.listNode);
      return cell && Number.isInteger(cell.width) && Number.isInteger(cell.height)
        ? {
            section: point.section,
            listNode: cell.listNode,
            width: cell.width,
            height: cell.height,
            ...(includeTableNode ? { tableNode: table.tableNode } : {}),
          }
        : null;
    },
    formula: (point) => formulaAtParagraph(content, point),
    preview(value) {
      // An explicit preview(null) also refreshes a caller's mutable model.
      // Acknowledgements of already published content use clearDraft instead.
      if (value && patchDraft(value)) return;
      draft = value;
      try {
        reflow();
      } catch (error) {
        if (!value) throw error;
        // The saved text stays on the pages. What was typed still goes to the document.
        draft = null;
        reflow();
      }
    },
    stageQueuedTypingPreview(value, current = null) {
      if (closed) return false;
      draft = value;
      projectionDeferred = true;
      layoutGeneration++;
      canvas.dataset.paintPending = 'true';
      queuedTypingHold = typeof current === 'function' ? { current } : null;
      schedule(preserveQueuedTyping);
      return !closed && draft === value && projectionDeferred;
    },
    clearDraft() {
      if (closed) return;
      // 새 모델의 투영이 이미 확정됐으면 초안 제거만으로 다시 계산하지 않습니다.
      // 외부 mutable 입력을 다시 읽는 preview(null)의 기존 계약은 유지합니다.
      if (draft === null && !projectionDeferred) return;
      draft = null;
      reflow();
    },
    select(value, preserve = false) {
      if (closed) return;
      interaction = value;
      interactionRevision++;
      caretVisible = true;
      // A new input/selection starts a full visible phase. Reusing the previous
      // interval can hide the caret immediately before this frame is painted.
      stopBlink();
      if (interaction.active && !interaction.composition && !interaction.historyPending)
        blink = setInterval(() => {
          caretVisible = !caretVisible;
          schedule();
        }, 500);
      schedule(preserve === true ? preserveQueuedTyping : null);
    },
    onGeometry(callback) {
      onGeometry = callback;
    },
    close() {
      pictureSelectionReceipt = objectSelectionReceipt = null;
      selectedObject = selectedObjectSource = selectedObjectEpoch = null;
      formAutoSizeFrames.dispose();
      formTextDraftMeasurements.dispose();
      currentFormDraftContexts = new WeakMap();
      for (const watcher of new Set(formGeometryWatchers)) watcher.update(null);
      formGeometryWatchers.clear();
      cellHeightMeasurement = cellHeightCapture = null;
      queuedTypingHold = null;
      rendererGlyphMetrics.close();
      sheetParagraphLookup = null;
      clearTimeout(pageStep);
      pageLayoutSession.clear();
      nativeGeometry.clear();
      paragraphFlowReuse.clear();
      geometryEvidence = undefined;
      pictureRefreshGate.clear();
      if (closed) return;
      ownedBodyDraftProjection = null;
      sourceObservationState = null;
      closed = true;
      projectionDeferred = false;
      paragraphLookup.clear();
      stopPictureWait();
      chartResources.close();
      hwp5ChartResources.close();
      pictureResources.close();
      masterPages?.close();
      decodedResourceGeometry.clear();
      stopBlink();
      resize.disconnect();
      stopFontWatch();
      canvas.removeEventListener?.('contextlost', invalidateCanvasMetrics);
      canvas.removeEventListener?.('contextrestored', invalidateCanvasMetrics);
      viewport.removeEventListener('scroll', schedule);
      cancelAnimationFrame(frame);
    },
  };
}
import { formulaAtParagraph } from './formula-selection.mjs';
import { isViewScale } from './view-scale.mjs';
import { findText } from './text-search.mjs';

// mutable layout을 외부에 반환하지 않는 surface 내부 소비자 전용이다.
export function createSurfaceRenderer(canvas, viewport, spacer, onLayout, environment) {
  return createRenderer(
    canvas,
    viewport,
    spacer,
    onLayout,
    environment,
    createMeasurementPlacementPort(),
  );
}

/** Own a detached measurement context. Output painting takes its own full-document context. */
const detachedViewport = (realm) =>
  Object.assign(new realm.EventTarget(), {
    clientWidth: 1,
    clientHeight: 1,
    scrollLeft: 0,
    scrollTop: 0,
  });
const detachedEnvironment = {
  devicePixelRatio: () => 1,
  ResizeObserver: class {
    observe() {}
    disconnect() {}
  },
};

export function createDocumentOutputRenderer(canvas) {
  return createRenderer(
    canvas,
    detachedViewport(canvas.ownerDocument.defaultView),
    { style: {} },
    undefined,
    detachedEnvironment,
    null,
    true,
  );
}

/** Paints like the editor, on bare sheets and only when the caller runs its frames. */
export function createSheetRenderer(canvas, environment) {
  const viewport = detachedViewport(canvas.ownerDocument.defaultView);
  return {
    viewport,
    renderer: createRenderer(canvas, viewport, { style: {} }, undefined, {
      ...detachedEnvironment,
      ...environment,
      sheetOnly: true,
    }),
  };
}
