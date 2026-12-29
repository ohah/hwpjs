import {
  createDrawingOutlineWidthTool,
  type DrawingOutlineWidthSelection,
} from './drawing-outline-width-tool.ts';
import {
  createDrawingOutlineStyleTool,
  type DrawingOutlineStyleSelection,
} from './drawing-outline-style-tool.ts';
import { createObjectColorTool, type ObjectColorSelection } from './object-color-tool.ts';
import {
  createHwp5ChartDataEditor,
  createHwpxDrawingOutlineColorEditor,
  createHwpxDrawingFillColorEditor,
  createHwp5DrawingFillColorEditor,
  type HwpxDrawingFillColorTarget,
  createHwp5DrawingOutlineColorEditor,
  createHwp5DrawingOutlineWidthEditor,
  createHwp5DrawingOutlineStyleEditor,
  createHwpxDrawingOutlineWidthEditor,
  createHwpxDrawingOutlineStyleEditor,
  type HwpxDrawingOutlineColorTarget,
  createHwp5ChartCategoryStructureEditor,
  createHwp5ChartPointStructureEditor,
  createHwpxChartBarDirectionEditor,
  createHwpxChartBarGroupingEditor,
  createHwpxChartLineAreaGroupingEditor,
  createHwpxChartCategoryStructureEditor,
  createHwpxChartKindEditor,
  createHwpxChartKind3DEditor,
  createHwpxChartRightAxisBoundsEditor,
  createHwpxChartXYPointEditor,
  createHwp5ChartSeriesStructureEditor,
  DELETE_ORIGINAL_TABLE_COMMAND,
  DELETE_CREATED_TABLE_COMMAND,
  createHwpxChartSeriesRenameEditor,
  createHwpxChartTitleEditor,
  createHwpxTextboxInnerInsetsEditor,
  createHwpxTableCaptionSideEditor,
  createHwp5TableCaptionSideEditor,
  createHwp5TableCaptionLateralEditor,
  createHwpxTableCaptionLateralEditor,
  createHwp5TextboxInnerInsetsEditor,
  createHwp5EquationColorEditor,
  createHwpxEquationColorEditor,
} from '@hwpjs/core';
import { createHyperlinkTool, type HyperlinkCommands } from './hyperlink-tool.ts';
import { createFieldRemoveTool } from './field-remove-tool.ts';
import {
  INSERT_PAGE_BREAK_COMMAND,
  INSERT_COLUMN_BREAK_COMMAND,
  type SelectionTarget,
} from '@hwpjs/core';
import {
  behindTextObjectSelectionAvailability,
  requestBehindTextObjectSelection,
} from './behind-text-object-selection.ts';
import {
  arrangeObjects,
  isObjectArrangeCommand,
  objectArrangeAvailability,
} from './object-arrange-commands.ts';
import {
  extendedEditAvailability,
  isExtendedEditCommand,
  runExtendedEdit,
} from './extended-edit-commands.ts';
import { apartTextBox } from './apart-text-box.ts';
import { createImageInsertTool } from './image-insert-tool.ts';
import { mountStrictLayoutSaveTool } from './strict-layout-save-tool.ts';
import { createMeasuredPlainLayoutSaver } from '@hwpjs/core/runtime';
import { createHwp5ChartPropertiesTool } from './hwp5-chart-properties-tool.ts';
import { createNoteDeleteTool } from './note-delete-tool.ts';
import { createNoteInsertTool } from './note-insert-tool.ts';
import {
  blockEndRow,
  blockInsertionCommands,
  blockInsertionPresentation,
  type BlockInsertionHost,
} from './block-insertion.ts';
import { createBookmarkTool } from './bookmark-tool.ts';
import { createCheckBulletClick } from './check-bullet-click.ts';
import { createContentsTool, type ContentsHost } from './contents-tool.ts';
import { createDropCapTool } from './drop-cap-tool.ts';
import { createCrossReferenceTool } from './cross-reference-tool.ts';
import { createNavigationTool } from './navigation-tool.ts';
import { createOutlineTool, outlineDefinition, outlineLevels } from './outline-tool.ts';
import { createRefreshFieldsTool } from './refresh-fields-tool.ts';
import { createParagraphShapeApi } from './paragraph-shape-api.ts';
import { createDocumentPropertiesTool } from './document-properties-tool.ts';
import { takesBack } from './edit-steps.ts';
import { createMasterPageTool } from './master-page-tool.ts';
import { createControlInsertTool, type ControlInsertHost } from './control-insert-tool.ts';
import { createChartPropertiesTool } from './chart-properties-tool.ts';
import { connectObjectActivation } from './object-activation-bridge.ts';
import { createDrawingPropertiesTool } from './drawing-properties-tool.ts';
import type { CanvasObjectActivation, CanvasObjectPropertiesRequest } from '@hwpjs/vanilla';
import { createInlineObjectInsertTool } from './inline-object-insert-tool.ts';
import { createShapeCopyTool } from './shape-copy-tool.ts';
import { createPageRestartTool } from './page-restart-tool.ts';
import { createPageSettingsTool } from './page-settings-tool.ts';
import { createTableCellSplitTool, type TableCellSplitCapture } from './table-cell-split-tool.ts';
import { createTableGridPort, type TableGridHost } from './table-grid-port.ts';
import { createGeneratedTableGridTool } from './generated-table-grid-tool.ts';
import { createPresentationRefresh, observeSelectionPresentation } from './presentation-refresh.ts';
import { pageStatusLabel, type DemoPageStatusHost } from './page-status.ts';
import { captureFormattingPresentation } from './surface-formatting-capture.ts';
import { cellBlockDialogs, cellBlockFormat, cellBlockFormats } from './cell-block-format.ts';
import { cellBlockAvailability, closesCellBlock } from './cell-block-commands.ts';
import { createCellBlockValueTool } from './cell-block-value-tool.ts';
import type { SurfaceFormattingHost } from './surface-formatting-port.ts';
import type { SurfaceClipboardPort } from './clipboard-bridge.ts';
import { createCharacterQuickTool } from './character-quick-tool.ts';
import { createCharacterShapePort } from './character-shape-port.ts';
import { decorateParagraphAlignmentFallback } from './paragraph-shape-fallback-view.ts';
import * as paragraphShapeCore from '@hwpjs/core';
import { createParagraphBulletTool } from './paragraph-bullet-tool.ts';
import { isMarginCommand, marginCommands } from './margin-commands.ts';
import {
  createParagraphNumberTool,
  isParagraphNumberCommand,
  paragraphNumberCommands,
} from './paragraph-number-tool.ts';
import { createParagraphMoveTool, type ParagraphMoveHost } from './paragraph-move-tool.ts';
import { createParagraphShapeTool } from './paragraph-shape-tool.ts';
import { createParagraphStyleTool } from './paragraph-style-tool.ts';
import type {
  CanvasDisplayOptions,
  CanvasPrintAvailability,
  CanvasPrintPreview,
  CanvasPrintPreviewOptions,
  CellBlockEdit,
  CellBlockPlace,
  CellBlockReach,
  TableCellPlace,
} from '@hwpjs/vanilla';
import { createViewOptionsBridge } from './view-options-bridge.ts';
import { VIEW_ZOOM_LEVELS, isMenuZoomPercent, stepViewZoom } from './view-zoom.ts';
import { zoomWithFingers } from './pinch-zoom.ts';
import { mountTabRuler } from './tab-ruler.ts';
import { createRulerTabs } from './tab-ruler-apply.ts';
import { openingError } from './opening-error.ts';
import { mountShortcutSettings } from './shortcut-settings.ts';
import {
  getHistoryAvailability,
  MERGE_SOURCE_TABLE_CELLS_COMMAND,
  EQUALIZE_SOURCE_TABLE_CELL_WIDTH_COMMAND,
  EQUALIZE_SOURCE_TABLE_CELL_HEIGHT_COMMAND,
  type SourceTableCellHeightTarget,
  type SourceTableCellWidthTarget,
  type SourceTableCellMergeTarget,
  getSelectionFormatting,
  SET_CHARACTER_FONT_NAME_COMMAND,
} from '@hwpjs/core';
import {
  createEditor,
  createParagraphSelection,
  type HeadlessEditor,
  type SaveResult,
} from '@hwpjs/core';
// The fixed structural boundary is shared with Canvas navigation.
import { hwp5StructuralEditableStart } from '../../../js/hwp5-structural-edit-boundary.mjs';
import { createWorkerRuntimeFactory } from '@hwpjs/core/runtime';
import { demoRuntimeAssets } from './runtime-assets.ts';
import { createFormattingDialogController } from './formatting-dialog-controller.ts';
import { createFontNameTool } from './font-name-tool.ts';
import { createTextColorTool } from './text-color-tool.ts';
import { createFormattingBridge } from './formatting-bridge.ts';
import { createTextToolsBridge } from './text-tools-bridge.ts';
import { createSymbolDialogController } from './symbol-dialog-controller.ts';
import { createSymbolInsertionPort } from './symbol-insertion-port.ts';
import { createTableInsertTool } from './table-insert-tool.ts';
import { createObjectLookTool } from './object-look-tool.ts';
import { createObjectPropertiesTool } from './object-properties-tool.ts';
import { createChartDataTool } from './chart-data-tool.ts';
import { createEquationTool } from './equation-tool.ts';
import { createTableCellPropertiesTool } from './table-cell-properties-tool.ts';
import type { CreatedCellPropertiesHost } from './created-cell-properties-port.ts';
import { createCreatedCellPropertiesTool } from './created-cell-properties-tool.ts';
import { createTableCellAppearanceTool } from './table-cell-appearance-tool.ts';
import { createClipboardBridge } from './clipboard-bridge.ts';
import {
  commandSupportActions,
  DEMO_COMMANDS,
  DEMO_COMMAND_REGISTRY,
  waitsForInput,
  holdsInput,
} from './command-support.ts';
import {
  mountDemoContextMenu,
  contextTarget,
  type ContextTarget,
  type TableDeletionCapture,
  selectedObjectContext,
  withTableDeletion,
  type ContextPicture,
} from './context-menu.ts';
import { createDemoShell } from './shell.ts';
import { acceptDroppedFiles } from './document-drop.ts';
import { keepTypingFocus } from './typing-focus.ts';
import { askBeforeLeaving, carryUnsaved, isUnsaved, settleUnsaved } from './unsaved-document.ts';
import { browserHandoverStore, createDocumentHandover } from './document-handover.ts';
import type {
  ActionAvailability,
  DemoAction,
  DemoCommand,
  DemoFramework,
  DemoShellState,
  DemoTraceEntry,
} from './shell-contract.ts';
import { mountHeadlessPanel } from './headless-panel.ts';
import { requireOpenConsent } from './document-open-consent.ts';
import { askNewDocumentFormat, newDocumentName } from './new-document-dialog.ts';
import { askSaveAs, saveAsFailure } from './save-as-dialog.ts';
import { focusNewDocumentAfterPaint } from './new-document-focus.ts';
import { statusText } from './status-text.ts';
import { confirmDocumentReplacement } from './new-document-replacement.ts';
import { askConsent } from './consent-dialog.ts';
import { DocumentOpenCancelledError } from './document-open-consent.ts';
import { createDocumentAdmission } from './document-admission.ts';
import { mountSavePolicy } from './save-policy.ts';
import { askDocumentPassword } from './password-dialog.ts';
import { documentDownloadName } from './download-name.ts';
import { createDocumentInsertTool } from './document-insert-tool.ts';
import { askObservedDocInfoConsent } from './observed-docinfo-dialog.ts';
import { mountObservedDocInfoNotice } from './observed-docinfo-notice.ts';
import { createDocumentLoader } from './document-loader.ts';
import { askDistributionConsent, askAvailableSectionsConsent } from './source-policy-dialog.ts';
import { mountPageRuler } from './page-ruler.ts';
import { mountParagraphRuler } from './paragraph-ruler.ts';
import { askNormalizationConsent } from './normalization-dialog.ts';
import { mountSourcePolicyNotice } from './source-policy-notice.ts';
import { mountNormalizationNotice } from './normalization-notice.ts';
import { getInitialAvailableFixtures, fetchAvailableFixtures } from './available-fixtures.ts';
// @ts-ignore Canonical fixture catalog is shared with the server.
import { fixtureUrl } from '../../../web/preview/fixture-catalog.mjs';

import { isFailedOperation } from './editor-error.ts';
import { createEquationColorTool, type EquationColorSelection } from './equation-color-tool.ts';
import type { DocumentSearchSelectionPort } from './document-search-controller.ts';

type DrawingOutlineColorSelection = ObjectColorSelection<HwpxDrawingOutlineColorTarget> &
  Readonly<{ format: 'hwp5' | 'hwpx' }>;

type DrawingFillColorSelection = ObjectColorSelection<HwpxDrawingFillColorTarget> &
  Readonly<{ format: 'hwp5' | 'hwpx' }>;

export interface DemoHost
  extends
    SurfaceFormattingHost,
    SurfaceClipboardPort,
    DemoPageStatusHost,
    TableGridHost,
    CreatedCellPropertiesHost,
    ControlInsertHost,
    Pick<ContentsHost, 'getPlacePage'>,
    BlockInsertionHost,
    ParagraphMoveHost {
  /** 누른 자리에 있는 글머리표. */
  getBulletAt?: import('./check-bullet-click.ts').CheckBulletHost['getBulletAt'];
  captureInlineObjectInsertCaret(
    purpose?: 'image',
  ): import('./inline-object-insert-port.ts').InlineObjectCaretCapture | null;
  selectDocumentText?: DocumentSearchSelectionPort;
  prepareDocumentTextReadView?: (
    current: () => boolean,
  ) => Promise<'current' | 'refreshed' | 'unavailable'>;
  captureDocumentTextCaret?: import('./document-search-controller.ts').DocumentSearchCaretPort;
  /** undefined는 관측 미연결/불확실, null은 현재 그림 선택 없음입니다. */
  getContextPicture?(): ContextPicture | null | undefined;
  capturePictureReplacementSelection?():
    | import('./picture-replacement-port.ts').PictureReplacementSelection
    | null;
  prepareObjectContextMenu?(event: MouseEvent): Promise<(() => boolean) | null> | undefined;
  hasSelectedChartPlaceholder?(): boolean;
  getSelectedObject?(): import('@hwpjs/vanilla').CanvasSelectedObject | null;
  requestSelectedObjectProperties?(): boolean;
  resumeObjectSelection?(
    selection: import('@hwpjs/vanilla').CanvasSelectedObject,
  ): Promise<boolean>;
  canDeleteSelectedChart?(): boolean;
  canDeleteSelectedPicture?(): boolean;
  canDeleteSelectedDrawing?(): boolean;
  canDeleteSelectedEquation?(): boolean;
  captureSelectedEquationColor?(): EquationColorSelection | null;
  captureSelectedDrawingOutlineColor?(): DrawingOutlineColorSelection | null;
  captureSelectedDrawingOutlineWidth?(): DrawingOutlineWidthSelection | null;
  captureSelectedDrawingOutlineStyle?(): DrawingOutlineStyleSelection | null;
  captureSelectedDrawingFillColor?(): DrawingFillColorSelection | null;
  requestDeleteSelectedChart?(): boolean;
  requestDeleteSelectedPicture?(): boolean;
  requestDeleteSelectedDrawing?(): boolean;
  requestDeleteSelectedEquation?(): boolean;
  canOrderSelectedObject?(): boolean;
  orderSelectedObject?(place: import('@hwpjs/core').ObjectOrderPlace): boolean;
  /** Selects the same objects again after a dialog. */
  holdSelectedObjects?(
    selection?: import('@hwpjs/vanilla').CanvasSelectedObject,
  ): import('@hwpjs/vanilla').HeldObjects | null;
  canAlignSelectedObjects?(): boolean;
  alignSelectedObjects?(alignment: import('@hwpjs/vanilla').ObjectAlignment): boolean;
  canChangeSelectedObjects?(change: import('@hwpjs/vanilla').ObjectChange): boolean;
  changeSelectedObjects?(change: import('@hwpjs/vanilla').ObjectChange, value?: number): boolean;
  captureTableEdit?(): CellBlockEdit | null;
  requestBehindTextObjectSelection?(): boolean;
  requestGroupSelection?(): boolean;
  registerObjectPropertiesControl?(element: HTMLElement): () => void;
  subscribeObjectSelection?(listener: () => void): () => void;
  registerObjectPropertiesRequest?(
    listener: (event: CanvasObjectPropertiesRequest) => void,
  ): () => void;
  registerObjectActivation?(listener: (event: CanvasObjectActivation) => void): () => void;
  canRequestHistory?(kind: 'undo' | 'redo'): boolean;
  canEditCellProperties(section: number, listNode: number): boolean;
  captureOriginalCellAlignmentBlock?: NonNullable<
    import('./table-cell-properties-port.ts').TableCellCore['captureOriginalCellAlignmentBlock']
  >;
  captureOriginalCellPropertiesSelection?: NonNullable<
    import('./table-cell-properties-port.ts').TableCellCore['captureOriginalCellPropertiesSelection']
  >;
  captureCreatedTableDeletionSelection?(): Omit<
    Extract<TableDeletionCapture, { kind: 'created' }>,
    'kind'
  > | null;
  requestHistory?(kind: 'undo' | 'redo'): boolean;
  commitComposition?(): boolean;
  isInputSettling?(): boolean;
  whenInputSettled?(run: () => void | Promise<void>, hold?: boolean): boolean;
  focus?(): boolean;
  canPasteInput?(): boolean;
  focusForPaste?(): boolean;
  canRequestBlockSelection?(): boolean;
  requestBlockSelection?(): boolean;
  canRequestCellBlock?(requireFocus?: boolean): boolean;
  requestCellBlock?(extend?: boolean, fromContext?: boolean): boolean;
  setTableExtension?(run: (() => Promise<boolean>) | undefined): void;
  setParagraphIndent?(run: ((outdent: boolean) => Promise<boolean>) | undefined): void;
  setParagraphHanging?(
    run: ((offset: number, firstLine: boolean) => Promise<boolean>) | undefined,
  ): void;
  captureTableCell?(): TableCellPlace | null;
  placeCaretInTableCell?(place: TableCellPlace): boolean;
  hasCellBlock?(): boolean;
  getCellBlockReach?(): CellBlockReach | null;
  getCellBlockPlace?(): CellBlockPlace | null;
  selectCellBlock?(block: CellBlockPlace): boolean;
  captureCellBlockEdit?(): CellBlockEdit | null;
  captureCellAppearanceSelection?(): import('./shape-copy-cell-port.ts').CellCopySelection | null;
  registerObjectContextMenu?(menu: HTMLElement, current: () => boolean): () => void;
  registerCellBlockMenu?(menu: HTMLElement, ownsInput?: (input: HTMLElement) => boolean): void;
  captureSourceTableCellSplit?(): TableCellSplitCapture | null;
  captureSourceTableCellMerge?(): {
    state: ReturnType<HeadlessEditor['getEditorState']>;
    target: SourceTableCellMergeTarget;
    current(): boolean;
  } | null;
  captureSourceTableCellWidth?(): {
    state: ReturnType<HeadlessEditor['getEditorState']>;
    target: SourceTableCellWidthTarget;
    current(): boolean;
  } | null;
  captureSourceTableCellHeight?(): {
    state: ReturnType<HeadlessEditor['getEditorState']>;
    target: SourceTableCellHeightTarget;
    current(): boolean;
  } | null;
  getSourceTableCellHeightAvailability?(): { available: boolean; reason: string | null };
  getSourceTableCellWidthAvailability?(): { available: boolean; reason?: string };
  setScale(value: number): boolean;
  setDisplayOptions?(options: CanvasDisplayOptions): boolean;
  getDisplayOptions?(): Readonly<CanvasDisplayOptions> | undefined;
  getPrintAvailability?(): CanvasPrintAvailability;
  openPrintPreview?(options?: CanvasPrintPreviewOptions): CanvasPrintPreview;
  dispose(): void | Promise<void>;
}
export type MountDemoHost = (
  root: HTMLElement,
  editor: HeadlessEditor,
  onStatus: (message: string) => void,
) => DemoHost | Promise<DemoHost>;

const printReasons = {
  detached: '문서 화면을 준비하는 중입니다.',
  unsupported: '이 환경에서는 인쇄 미리보기를 사용할 수 없습니다.',
  'not-ready': '문서를 먼저 열어주세요.',
  busy: '입력이나 편집 작업이 끝난 뒤 인쇄 미리보기를 열어주세요.',
};

/** Core가 아는 선택과, Core에 없는 화면 선택(여러 문단·셀 블록·개체)의 종류를 표시합니다. */
export function selectionStatusLabel(
  state: ReturnType<HeadlessEditor['getEditorState']>,
  view: { object?: boolean; cells?: boolean; range?: boolean } = {},
): string {
  if (view.object) return '개체 선택';
  if (view.cells) return '셀 선택';
  const selected = getSelectionFormatting(state).target;
  if (selected && selected.startUnit === selected.endUnit) return '커서 위치';
  return selected || view.range ? '텍스트 선택' : '선택 없음';
}

/** The app owns transport, file admission and downloads; framework hosts own the surface. */
function groupSelectionAvailable(
  state: ReturnType<HeadlessEditor['getEditorState']>,
  host: DemoHost | undefined,
) {
  const content = state.content as
    | {
        format?: unknown;
        hwpxDrawingDeletionAvailable?: unknown;
        hwp5DrawingDeletionAvailable?: unknown;
        containers?: { source?: { group_context?: unknown } }[];
      }
    | undefined;
  return (
    state.status === 'ready' &&
    ((content?.format === 'hwpx' && content.hwpxDrawingDeletionAvailable === true) ||
      (content?.format === 'hwp5' && content.hwp5DrawingDeletionAvailable === true)) &&
    Array.isArray(content.containers) &&
    content.containers.some((row) => row.source?.group_context === null) &&
    typeof host?.requestGroupSelection === 'function'
  );
}

export async function mountDemo(
  root: HTMLElement,
  framework: DemoFramework,
  mountHost?: MountDemoHost,
  options: { fetch?: typeof globalThis.fetch; hyperlinkCommands?: HyperlinkCommands } = {},
) {
  let closed = false,
    busy = false,
    filename = '',
    status = '문서를 열어주세요.',
    zoom = 100;
  const fetcher = options.fetch ?? globalThis.fetch.bind(globalThis);
  let fixtures = getInitialAvailableFixtures();
  let fixtureGeneration = 0,
    fixtureAbort: AbortController | undefined;
  const cancelFixtureRefresh = () => {
    fixtureGeneration++;
    fixtureAbort?.abort();
    fixtureAbort = undefined;
  };
  let host: DemoHost | undefined;
  let dialogObject: import('@hwpjs/vanilla').CanvasSelectedObject | undefined;
  /** An object stays selected after its properties dialog closes. */
  const returnToObject = () => {
    const selection = dialogObject;
    dialogObject = undefined;
    host?.focus?.();
    if (selection)
      void host?.resumeObjectSelection?.(selection).catch((error) => note(String(error)));
  };
  const traces: DemoTraceEntry[] = [];
  const workerFactory = createWorkerRuntimeFactory(
    import.meta.env?.DEV
      ? { workerURL: '/hwpjs/worker.js', wasmURL: '/hwpjs/hwpjs.wasm' }
      : demoRuntimeAssets(import.meta.url),
  );
  const runtimeFactory = workerFactory;
  const editor = createEditor({
    runtimeFactory,
    onError: (event) => {
      if (closed || !isFailedOperation(event)) return;
      const reason = event.error instanceof Error ? event.error.message : String(event.error);
      note(`문서 작업에 실패했습니다. ${reason.slice(0, 80)}`);
    },
  });
  const formatting = createFormattingBridge({
    editor,
    onFocus: () => {
      if (!closed) host?.focus?.();
    },
    onStatus: note,
    getSurfaceFormattingHost: () => host,
  });
  const characterShapePort = createCharacterShapePort(editor, () => host);
  const characterQuick = createCharacterQuickTool({ port: characterShapePort, onStatus: note });
  const shapeCopy = createShapeCopyTool({
    getCellSelection: () => host?.captureCellAppearanceSelection?.() ?? null,
    hasCellBlock: () => host?.hasCellBlock?.() ?? false,
    caret: {
      capture: () => host?.captureTableCell?.() ?? null,
      place: (cell) => host?.placeCaretInTableCell?.(cell as TableCellPlace),
    },
    getHost: () => host,
    root,
    editor,
    onStatus: note,
    onClose: () => {
      host?.focus?.();
    },
    onPresentationChange: () => shell.update(),
  });
  const textColor = createTextColorTool({
    getSurfaceFormattingHost: () => host,
    root,
    editor,
    onStatus: note,
    onClose: () => {
      host?.focus?.();
    },
    onPresentationChange: () => shell.update(),
    onUIError: () => note('글자색 표시를 갱신하지 못했습니다.'),
  });
  const cellBlockValue = createCellBlockValueTool({
    root,
    capture: () => host?.captureCellBlockEdit?.(),
    fontFaces: () =>
      (editor.getEditorState().content as { fontFaces?: [] } | undefined)?.fontFaces ?? [],
  });
  const fontName = createFontNameTool({
    atomicCharacterPort: characterShapePort,
    getSurfaceFormattingHost: () => host,
    root,
    editor,
    api: { command: SET_CHARACTER_FONT_NAME_COMMAND, observe: getSelectionFormatting },
    onStatus: note,
    onClose: () => {
      host?.focus?.();
    },
    onPresentationChange: () => shell.update(),
    onUIError: () => note('글꼴 창 표시를 갱신하지 못했습니다.'),
  });
  const formatDialogs = createFormattingDialogController({
    decorateParagraphView: decorateParagraphAlignmentFallback,
    root,
    characterPort: characterShapePort,
    port: formatting,
    getState: () => editor.getEditorState(),
    subscribe: (listener) => editor.registerStateListener(listener),
    onStatus: note,
    onClose: () => {
      host?.focus?.();
    },
    onPresentationChange: () => shell.update(),
  });
  const pageRestartTool = createPageRestartTool({
    root,
    editor,
    onStatus: note,
    onClose: () => host?.focus?.(),
  });
  const pageSettingsTool = createPageSettingsTool({
    root,
    editor,
    breakSection: () => documentProperties.breakSection(),
    onStatus: note,
    onClose: () => host?.focus?.(),
  });
  const paragraphStyle = createParagraphStyleTool({
    root,
    editor,
    core: paragraphShapeCore,
    getHost: () => host,
    define: (make, done) => controlInsert.define(make, done),
    onClose: () => host?.focus?.(),
    onStatus: note,
    onPresentationChange: () => shell.update(),
  });
  const paragraphNumber = createParagraphNumberTool({
    editor,
    core: paragraphShapeCore,
    getHost: () => host,
    define: (make, done) => controlInsert.define(make, done),
    prepareOutline: () => outline.prepare(),
    onStatus: note,
  });
  const paragraphMove = createParagraphMoveTool({ editor, getHost: () => host, onStatus: note });
  const paragraphBullet = createParagraphBulletTool({
    root,
    editor,
    core: paragraphShapeCore,
    getHost: () => host,
    onClose: () => host?.focus?.(),
    onStatus: note,
    onPresentationChange: () => shell.update(),
    onPicture: (picture, id) => void pictureBullet(picture, id).catch(reportError),
    onCheck: () => void checkBullet().catch(reportError),
  });
  const paragraphShape = createParagraphShapeTool({
    onBullet: () => requestAnimationFrame(() => paragraphBullet.open()),
    root,
    editor,
    core: paragraphShapeCore,
    getHost: () => host,
    fallback: () => {
      formatDialogs.action({ command: 'paragraph-properties' });
    },
    onClose: () => {
      host?.focus?.();
    },
    onPresentationChange: () => shell.update(),
    onUIError: () => note('문단 모양 창을 갱신하지 못했습니다.'),
  });
  const textTools = createTextToolsBridge({
    editor,
    root,
    prepareDocumentTextReadView: (current) =>
      host?.prepareDocumentTextReadView?.(current) ?? Promise.resolve('unavailable'),
    captureDocumentTextCaret: () =>
      host?.captureDocumentTextCaret?.() ?? {
        status: 'unavailable',
        reason: 'DocumentSearchCaretUnavailable',
      },
    selectDocumentText: (observation, current, match) =>
      host?.selectDocumentText?.(observation, current, match) ?? Promise.resolve(null),
    getHost: () => host,
    onStatus: note,
    onClose: () => {
      // The search leaves the object alone, unless something else was selected meanwhile.
      if (host?.getSelectedObject?.()) dialogObject = undefined;
      returnToObject();
    },
    onPresentationChange: () => shell.update(),
    resolveShortcut: (event) => shortcuts?.resolveCommand(event),
  });
  const generatedTableGrid = createGeneratedTableGridTool({
    root,
    port: createTableGridPort(editor, paragraphShapeCore, () => host),
    caret: {
      capture: () => host?.captureTableCell?.() ?? null,
      place: (cell) => host?.placeCaretInTableCell?.(cell as TableCellPlace) === true,
    },
    block: () => host?.getCellBlockReach?.() ?? null,
    takesBack: () => takesBack(editor),
    // 이미 순서를 얻어 도는 명령이라 다시 기다리지 않는다.
    removeTable: () =>
      runAction(
        { command: 'delete-original-table' },
        false,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        true,
      ),
    onStatus: note,
    onPresentationChange: () => shell.update(),
  });
  const cellCore = {
    ...paragraphShapeCore,
    captureOriginalCellAlignmentBlock: () => host?.captureOriginalCellAlignmentBlock?.() ?? null,
    captureOriginalCellPropertiesSelection: () =>
      host?.captureOriginalCellPropertiesSelection?.() ?? null,
    canEditCellProperties: (section: number, listNode: number) =>
      host?.canEditCellProperties(section, listNode) === true,
  };
  const createdCellProperties = createCreatedCellPropertiesTool({
    root,
    editor,
    getHost: () => host,
    onStatus: note,
    onClose: () => {
      host?.focus?.();
    },
  });
  const captureTableDelete = (): TableDeletionCapture | null => {
    const state = editor.getEditorState();
    const content = state.content as
      | {
          originalTableDeletionAvailable?: boolean;
          createdTableDeletionAvailable?: boolean;
        }
      | undefined;
    if (content?.createdTableDeletionAvailable === true) {
      const created = host?.captureCreatedTableDeletionSelection?.();
      if (created?.state === state && created.current()) return { kind: 'created', ...created };
    }
    if (content?.originalTableDeletionAvailable !== true) return null;
    const original = host?.captureOriginalCellPropertiesSelection?.();
    return original?.state === state && original.current()
      ? { kind: 'original', ...original }
      : null;
  };
  const tableCellProperties = createTableCellPropertiesTool({
    captionSideEditors: {
      hwpx: createHwpxTableCaptionSideEditor(editor),
      hwp5: createHwp5TableCaptionSideEditor(editor),
    },
    captionLateralEditors: {
      hwpx: createHwpxTableCaptionLateralEditor(editor),
      hwp5: createHwp5TableCaptionLateralEditor(editor),
    },
    root,
    editor,
    core: cellCore,
    onStatus: note,
    onClose: () => {
      host?.focus?.();
    },
    onPresentationChange: () => shell.update(),
    onAppearance: () => tableCellAppearance.open(),
    appearanceAvailable: () => tableCellAppearance.presentation().enabled,
  });
  const tableCellAppearance = createTableCellAppearanceTool({
    root,
    editor,
    core: cellCore,
    blocks: {
      capture() {
        const span = host?.getCellBlockReach?.() ?? null,
          block = host?.getCellBlockPlace?.() ?? null;
        return span && block ? { span, restore: () => chooseCells(block) } : null;
      },
    },
    onStatus: note,
    onClose: () => {
      host?.focus?.();
    },
    onPresentationChange: () => shell.update(),
  });
  const tableInsert = createTableInsertTool({
    root,
    editor,
    core: paragraphShapeCore,
    onStatus: note,
    onPresentationChange: () => shell.update(),
    onClose: () => {
      host?.focus?.();
    },
  });
  const objectLook = createObjectLookTool({
    root,
    editor,
    onStatus: note,
    onClose: (held) => {
      dialogObject = undefined;
      host?.focus?.();
      void held.again().catch((error) => note(String(error)));
    },
  });
  const objectProperties = createObjectPropertiesTool({
    root,
    editor,
    host: () => host,
    onStatus: note,
    onClose: returnToObject,
    onPresentationChange: () => shell.update(),
  });
  const chartPlaceholderReason = '이 차트의 Canvas 미리보기를 지원하지 않습니다.';
  const chartDataPresentation = () =>
    host?.hasSelectedChartPlaceholder?.()
      ? { enabled: false, reason: chartPlaceholderReason }
      : chartData.presentation();
  const chartProperties = createChartPropertiesTool({
    titlePort: createHwpxChartTitleEditor(editor),
    root,
    editor,
    onStatus: note,
    onClose: returnToObject,
    onEditData: (target) => chartData.open(target),
    getDataEditAvailability: chartDataPresentation,
  });
  const hwp5ChartTitleEditor = createHwp5ChartDataEditor(editor);
  const hwp5ChartProperties = createHwp5ChartPropertiesTool({
    titlePort: {
      current: hwp5ChartTitleEditor.current,
      apply: hwp5ChartTitleEditor.apply,
      capture: async (target) =>
        host?.hasSelectedChartPlaceholder?.() ? null : hwp5ChartTitleEditor.capture(target),
    },
    root,
    editor,
    onStatus: note,
    onEditData: (target) => chartData.open(target),
    onClose: returnToObject,
  });
  const drawingProperties = createDrawingPropertiesTool({
    root,
    editor,
    innerInsets: {
      hwpx: createHwpxTextboxInnerInsetsEditor(editor),
      hwp5: createHwp5TextboxInnerInsetsEditor(editor),
    },
    onStatus: note,
    onClose: returnToObject,
    onPresentationChange: () => shell.update(),
  });
  const hwp5EquationColor = createEquationColorTool({
    port: createHwp5EquationColorEditor(editor),
    root,
    editor,
    onClose: () => host?.focus?.(),
  });
  const hwpxEquationColor = createEquationColorTool({
    port: createHwpxEquationColorEditor(editor),
    root,
    editor,
    onClose: () => host?.focus?.(),
  });
  const drawingFillColorOptions = {
    root,
    editor,
    onClose: () => host?.focus?.(),
    title: '채우기 색상',
    subject: '도형',
    fieldLabel: '채우기 색',
    fieldPrefix: 'drawing-fill',
  };
  const hwpxDrawingFillColor = createObjectColorTool({
    ...drawingFillColorOptions,
    port: createHwpxDrawingFillColorEditor(editor),
    role: () => 'hwpx-drawing-fill-color',
  });
  const hwp5DrawingFillColor = createObjectColorTool({
    ...drawingFillColorOptions,
    port: createHwp5DrawingFillColorEditor(editor),
    role: () => 'hwp5-drawing-fill-color',
  });
  const drawingFillColorFor = (format: DrawingFillColorSelection['format']) =>
    format === 'hwp5' ? hwp5DrawingFillColor : hwpxDrawingFillColor;
  const drawingOutlineWidth = createDrawingOutlineWidthTool({
    root,
    editor,
    onClose: () => host?.focus?.(),
    ports: {
      hwp5: createHwp5DrawingOutlineWidthEditor(editor),
      hwpx: createHwpxDrawingOutlineWidthEditor(editor),
    },
  });
  const drawingOutlineStyle = createDrawingOutlineStyleTool({
    root,
    editor,
    onClose: () => host?.focus?.(),
    ports: {
      hwp5: createHwp5DrawingOutlineStyleEditor(editor),
      hwpx: createHwpxDrawingOutlineStyleEditor(editor),
    },
  });
  const drawingOutlineColorOptions = {
    root,
    editor,
    onClose: () => host?.focus?.(),
    title: '윤곽선 색상',
    subject: '선',
    fieldLabel: '윤곽선 색',
    fieldPrefix: 'drawing-outline',
  };
  const hwpxDrawingOutlineColor = createObjectColorTool({
    ...drawingOutlineColorOptions,
    port: createHwpxDrawingOutlineColorEditor(editor),
    role: () => 'hwpx-drawing-outline-color',
  });
  const hwp5DrawingOutlineColor = createObjectColorTool({
    ...drawingOutlineColorOptions,
    port: createHwp5DrawingOutlineColorEditor(editor),
    role: () => 'hwp5-drawing-outline-color',
  });
  const drawingOutlineColorFor = (format: DrawingOutlineColorSelection['format']) =>
    format === 'hwp5' ? hwp5DrawingOutlineColor : hwpxDrawingOutlineColor;
  const equationColorFor = (format: EquationColorSelection['format']) =>
    format === 'hwp5' ? hwp5EquationColor : hwpxEquationColor;
  const symbolPort = createSymbolInsertionPort(editor);
  const symbols = createSymbolDialogController({
    root,
    port: symbolPort,
    onStatus: note,
    onClose: () => {
      host?.focus?.();
    },
  });
  const clipboard = createClipboardBridge({
    editor,
    captureImagePaste: () => imageInsert.capturePaste(),
    getSurface: () => host,
    onPresentationChange: () => shell.update(),
    onStatus: note,
    onReadDenied: () => {
      host?.focus?.();
    },
    clipboard: root.ownerDocument.defaultView?.navigator.clipboard ?? null,
  });
  const viewOptions = createViewOptionsBridge({ getHost: () => host, onStatus: note });
  const documentInsert = createDocumentInsertTool({
    root,
    editor,
    onStatus: note,
    onPresentationChange: () => shell.update(),
    pageView: () =>
      host?.getPageStatus?.()
        ? 'pages'
        : shell.surfaceMount?.querySelector<HTMLCanvasElement>('canvas[data-selection-authority]')
              ?.dataset.pageLayoutError
          ? 'lost'
          : 'pending',
    onClose: () => host?.focus?.(),
  });
  const imageInsert = createImageInsertTool({
    root,
    editor,
    core: paragraphShapeCore,
    captureCaret: () => host?.captureInlineObjectInsertCaret('image') ?? null,
    textBox: (state) => apartTextBox(state, host?.getCaretLineWidth?.()),
    getDocumentInput: () =>
      shell.surfaceMount?.querySelector<HTMLTextAreaElement>(
        'textarea[data-hwpjs-document-input]',
      ) ?? null,
    onStatus: note,
    onPresentationChange: () => shell.update(),
    onClose: () => {
      host?.focus?.();
    },
  });
  const inlineObjectInsert = createInlineObjectInsertTool({
    root,
    editor,
    core: paragraphShapeCore,
    captureCaret: () => host?.captureInlineObjectInsertCaret() ?? null,
    textBox: (state) => apartTextBox(state, host?.getCaretLineWidth?.()),
    onStatus: note,
    onPresentationChange: () => shell.update(),
    onClose: () => {
      host?.focus?.();
    },
  });
  const fieldRemove = createFieldRemoveTool({
    editor,
    onStatus: note,
    onClose: () => host?.focus?.(),
  });
  const hyperlink = createHyperlinkTool({
    root,
    state: () => editor.getEditorState(),
    commands: options.hyperlinkCommands ?? {
      canDiscover: () => editor.canDiscoverHyperlink(),
      discover: async () => {
        const target = await editor.discoverHyperlink();
        return target ? { operation: 'retarget', target } : null;
      },
      option: () => {
        const option = { operation: 'insert' } as const;
        return editor.canEditHyperlink(option) || editor.canInsertHwp5Hyperlink() ? option : null;
      },
      apply: async (capture, url) => {
        const result =
          capture.operation === 'insert' && capture.selection.format === 'hwp5'
            ? await editor.insertHwp5Hyperlink(url)
            : capture.operation === 'retarget' && 'controlNode' in capture.target
              ? await editor.retargetHwp5Hyperlink(capture.target, url)
              : await editor.applyHyperlinkEdit(
                  await editor.getHyperlinkEditTarget(
                    capture.operation === 'insert'
                      ? { operation: 'insert' }
                      : { operation: 'retarget', target: capture.target },
                  ),
                  url,
                );
        if (result.status !== 'committed-with-snapshot' && result.status !== 'known-no-op')
          throw Error('HyperlinkApplyFailed');
      },
      remove: async () => {
        if (!(await fieldRemove.remove('hyperlink'))) throw Error('HyperlinkRemoveFailed');
      },
      canInsertText: () => editor.canInsertHyperlinkText(),
      insertText: async (text, url) => {
        const result = await editor.insertHyperlinkText({ text, url });
        if (result.status !== 'committed-with-snapshot') throw Error('HyperlinkApplyFailed');
      },
    },
    onStatus: note,
    onClose: () => host?.focus?.(),
  });
  const noteDelete = createNoteDeleteTool({
    editor,
    captureCaret: () => host?.captureInlineObjectInsertCaret() ?? null,
    onStatus: note,
    onPresentationChange: () => shell.update(),
    onClose: () => host?.focus?.(),
  });
  const noteInsert = createNoteInsertTool({
    editor,
    captureCaret: () => host?.captureInlineObjectInsertCaret() ?? null,
    onStatus: note,
    onClose: () => host?.focus?.(),
    onPresentationChange: () => shell.update(),
  });
  const bookmark = createBookmarkTool({
    root,
    editor,
    onStatus: note,
    onClose: () => host?.focus?.(),
  });
  const controlInsert = createControlInsertTool({
    root,
    editor,
    host: () => host,
    captureCaret: () => host?.captureInlineObjectInsertCaret() ?? null,
    onStatus: note,
    onClose: () => host?.focus?.(),
    onPresentationChange: () => shell.update(),
  });
  async function breakPage(command: typeof INSERT_PAGE_BREAK_COMMAND): Promise<boolean> {
    const target = paragraphBreakTarget(editor.getEditorState());
    if (!target) return false;
    const result = await editor.dispatchCommand(command, { target });
    return result.status === 'committed-with-snapshot';
  }
  const documentProperties = createDocumentPropertiesTool({
    root,
    editor,
    insert: controlInsert.insertAt,
    moveCaret: controlInsert.moveCaret,
    pagePlace: () => host?.getPageOpening?.() ?? host?.getPageArea?.('footer')?.anchor,
    breakPage: () => breakPage(INSERT_PAGE_BREAK_COMMAND),
    openStatistics: () => void textTools.action({ command: 'word-count' }),
    onStatus: note,
    onClose: () => host?.focus?.(),
  });
  const masterPage = createMasterPageTool({
    root,
    editor,
    insert: controlInsert.insertAt,
    moveCaret: controlInsert.moveCaret,
    pagePlace: () => host?.getPageOpening?.() ?? host?.getPageArea?.('footer')?.anchor,
    onStatus: note,
    onClose: () => host?.focus?.(),
  });
  const crossReference = createCrossReferenceTool({
    root,
    editor,
    placePage: (place) => host?.getPlacePage?.(place),
    insert: controlInsert.insertAt,
    moveCaret: controlInsert.moveCaret,
    presentation: () => controlInsert.presentation('text'),
    onStatus: note,
    onClose: () => host?.focus?.(),
  });
  const contents = createContentsTool({
    root,
    editor,
    host: () => host,
    insert: controlInsert.insertAt,
    moveCaret: controlInsert.moveCaret,
    undo: () => editor.undo(),
    async styles() {
      const api = createParagraphShapeApi(editor, paragraphShapeCore, () => host);
      const found = await api.capabilities({ token: editor.getEditorState().token });
      return found.atomic ? (found.styles ?? []) : [];
    },
    presentation: () => controlInsert.presentation('text'),
    onStatus: note,
    onClose: () => host?.focus?.(),
  });
  const setRulerTabs = createRulerTabs({
    editor,
    insert: controlInsert.insertAt,
    moveCaret: controlInsert.moveCaret,
  });
  const checkBulletClick = createCheckBulletClick({
    root,
    host: () => host,
    toggle: async (place, ticked) => {
      const done = await controlInsert.insertAt(
        place,
        { kind: 'numbering', numbering: { ticked } },
        ticked ? '체크했습니다.' : '체크를 풀었습니다.',
        '체크할 수 없는 글머리표입니다.',
      );
      if (done) await controlInsert.moveCaret(place).catch(() => {});
    },
  });
  const dropCap = createDropCapTool({
    root,
    editor,
    moveCaret: controlInsert.moveCaret,
    presentation: () => controlInsert.presentation('text'),
    onStatus: note,
    onClose: () => host?.focus?.(),
  });
  const placePage = (place: Parameters<NonNullable<ContentsHost['getPlacePage']>>[0]) =>
    host?.getPlacePage?.(place);
  const refreshFields = createRefreshFieldsTool({
    editor,
    placePage,
    insert: controlInsert.insertAt,
    moveCaret: controlInsert.moveCaret,
    contents: () => contents.refresh(),
    presentation: () => controlInsert.presentation('page'),
    onStatus: note,
    onClose: () => host?.focus?.(),
  });
  const navigation = createNavigationTool({
    root,
    editor,
    placePage,
    pageCount: () => host?.getPageStatus?.()?.total ?? 1,
    moveCaret: controlInsert.moveCaret,
    async link() {
      const target = editor.canDiscoverHyperlink() ? await editor.discoverHyperlink() : null;
      return target ? { operation: 'retarget', target } : null;
    },
    onStatus: note,
    onClose: () => host?.focus?.(),
  });
  const outline = createOutlineTool({
    root,
    editor,
    placePage,
    define: controlInsert.define,
    moveCaret: controlInsert.moveCaret,
    onStatus: note,
    onClose: () => host?.focus?.(),
  });
  const chartData = createChartDataTool({
    hwp5SeriesPort: createHwp5ChartSeriesStructureEditor(editor),
    hwp5CategoryPort: createHwp5ChartCategoryStructureEditor(editor),
    hwp5PointPort: createHwp5ChartPointStructureEditor(editor),
    hwpxCategoryPort: createHwpxChartCategoryStructureEditor(editor),
    hwpxBarDirectionPort: createHwpxChartBarDirectionEditor(editor),
    hwpxBarGroupingPort: createHwpxChartBarGroupingEditor(editor),
    hwpxLineAreaGroupingPort: createHwpxChartLineAreaGroupingEditor(editor),
    hwpxKindPort: createHwpxChartKindEditor(editor),
    hwpxKind3DPort: createHwpxChartKind3DEditor(editor),
    hwpxRightAxisPort: createHwpxChartRightAxisBoundsEditor(editor),
    hwpxPointPort: createHwpxChartXYPointEditor(editor),
    hwpxRenamePort: createHwpxChartSeriesRenameEditor(editor),
    root,
    editor,
    onStatus: note,
    onPresentationChange: () => shell.update(),
    onClose: returnToObject,
  });
  const equation = createEquationTool({
    root,
    editor,
    onStatus: note,
    onPresentationChange: () => shell.update(),
    onClose: () => {
      host?.focus?.();
    },
  });
  const cellSplit = createTableCellSplitTool(root, editor, () => host, note);
  function paragraphBreakTarget(state: ReturnType<HeadlessEditor['getEditorState']>) {
    const selection = state.selection as SelectionTarget | null | undefined;
    if (
      state.status === 'ready' &&
      (state.content as { paragraphBreakAvailable?: boolean })?.paragraphBreakAvailable === true &&
      selection?.coordinateSpace === 'display' &&
      selection.owner === `section:${selection.section}:body` &&
      !host?.hasCellBlock?.() &&
      !host?.getSelectedObject?.()
    )
      return selection;
  }
  const selectedBlockEnd = () =>
    host?.hasCellBlock?.()
      ? null
      : blockEndRow(editor.getEditorState(), host?.getTextSelection?.());
  /** Closes the selected text and waits until the command sees the caret at its end. */
  async function closeBlockFor(command: DemoCommand): Promise<ActionAvailability | undefined> {
    // 번호는 고른 셀의 첫 문단부터 새로 센다.
    if (host?.closeTextSelection?.(command === 'restart-paragraph-number') !== true)
      return undefined;
    let available: ActionAvailability | undefined;
    for (let turn = 0; turn < 30 && !closed; turn++) {
      available = currentPresentation().actions?.[command];
      if (available?.enabled && !selectedBlockEnd() && !host?.hasCellBlock?.()) break;
      await new Promise((resolve) => setTimeout(resolve, 16));
    }
    return available;
  }
  // 친 글자가 저장되는 동안에는 직전 표시를 유지한다. 단추가 글자마다 꺼졌다 켜지지 않게 한다.
  let settledPresentation: { documentId: unknown; value: DemoShellState } | null = null;
  const presentation = (): DemoShellState => {
    const documentId = editor.getEditorState().documentId;
    const kept = settledPresentation;
    if (kept && kept.documentId === documentId && !closed && !busy && host?.isInputSettling?.())
      return {
        ...kept.value,
        status,
        actions: {
          ...kept.value.actions,
          undo: { enabled: host.canRequestHistory?.('undo') ?? false },
        },
      };
    const value = currentPresentation();
    settledPresentation = { documentId, value };
    return value;
  };
  const currentPresentation = (): DemoShellState => {
    const widthAvailability = host?.getSourceTableCellWidthAvailability?.();
    const sharedFormatting = captureFormattingPresentation(editor, () => host);
    const dialogAvailability = formatDialogs.presentation(sharedFormatting);
    const state = sharedFormatting.state,
      ready = state.status === 'ready';
    const paragraphBreakAvailability = {
      enabled: !!paragraphBreakTarget(state),
      reason: '편집 가능한 본문에 커서를 놓으세요.',
    };
    const formatState = formatting.getPresentation(sharedFormatting),
      history = getHistoryAvailability(state),
      fontAvailability = fontName.presentation(sharedFormatting);
    const print = host?.openPrintPreview && host.getPrintAvailability?.();
    const cellBlock = {
      enabled: host?.canRequestCellBlock?.() === true,
      reason: '표에서 선택할 수 있는 셀에 커서를 놓으세요.',
    };
    const height = host?.getSourceTableCellHeightAvailability?.();
    const heightReasons: Record<string, string> = {
      ProtectedSourceTableSize: '크기가 고정되었거나 잠긴 표입니다.',
      SourceTableCellHeightLayoutUnavailable: '현재 조판에서 셀 높이 전체를 확인할 수 없습니다.',
      InvalidSourceTableCellHeightRectangle: '두 행 이상의 셀 블록을 선택하세요.',
    };
    const cellAppearance = tableCellAppearance.presentation(),
      paragraphShapeState = paragraphShape.presentation(sharedFormatting),
      lineSpacing = {
        enabled: ready && paragraphShapeState.enabled,
        surfaceSelection: paragraphShapeState.surfaceSelection ?? false,
      };
    const availability = {
      ...formatState.actions,
      ...textColor.presentation(sharedFormatting),
      'format-copy': shapeCopy.presentation(sharedFormatting),
      'font-name': {
        enabled: fontAvailability.enabled,
        surfaceSelection: fontAvailability.surfaceSelection,
        reason: !ready
          ? '문서를 먼저 열어주세요.'
          : !fontAvailability.enabled
            ? (fontAvailability.reason ?? '글꼴 이름을 반영하고 있습니다.')
            : undefined,
      },
      ...textTools.presentation(),
      'insert-table': tableInsert.presentation(),
      'insert-image': imageInsert.presentation(),
      'insert-link': hyperlink.presentation(),
      'insert-chart': inlineObjectInsert.presentation('chart'),
      'insert-equation': inlineObjectInsert.presentation('equation'),
      'delete-note': noteDelete.presentation(),
      'insert-footnote': noteInsert.presentation(),
      'insert-endnote': noteInsert.presentation(),
      'insert-shape': controlInsert.presentation('shape'),
      'insert-header': controlInsert.presentation('header'),
      'insert-footer': controlInsert.presentation('footer'),
      'page-area-options': controlInsert.presentation('page-area'),
      'page-area-pages': controlInsert.presentation('page-area'),
      'insert-page-number': controlInsert.presentation('page-number'),
      'insert-new-number': controlInsert.presentation('page'),
      'hide-page-parts': controlInsert.presentation('page'),
      'column-settings': controlInsert.presentation('columns'),
      'page-border': controlInsert.presentation('page'),
      'paragraph-number-shape': controlInsert.presentation('text'),
      'restart-paragraph-number': controlInsert.presentation('text'),
      'insert-comment': controlInsert.presentation('memo'),
      'insert-caption': controlInsert.presentation('caption'),
      'insert-click-field': controlInsert.presentation('text'),
      'insert-bookmark': bookmark.presentation(),
      'document-info': controlInsert.presentation('text'),
      'make-contents': contents.presentation(),
      'drop-cap': dropCap.presentation(),
      'cross-reference': crossReference.presentation(),
      'refresh-fields': refreshFields.presentation(),
      'outline-shape': controlInsert.presentation('text'),
      'follow-link': { enabled: ready },
      'go-to': { enabled: ready },
      'outline-view': { enabled: ready },
      'section-break': controlInsert.presentation('text'),
      'section-settings': controlInsert.presentation('page'),
      'master-page': controlInsert.presentation('page'),
      'insert-date': controlInsert.presentation('text'),
      'insert-dutmal': controlInsert.presentation('text'),
      'insert-overlap': controlInsert.presentation('text'),
      'insert-band': controlInsert.presentation('text'),
      'delete-comment': fieldRemove.presentation(),
      'delete-page-area': fieldRemove.presentation('page-area'),
      'move-paragraph-up': paragraphMove.presentation(),
      'move-paragraph-down': paragraphMove.presentation(),
      'edit-chart-data': chartDataPresentation(),
      'delete-chart-object': { enabled: host?.canDeleteSelectedChart?.() === true },
      'delete-picture-object': { enabled: host?.canDeleteSelectedPicture?.() === true },
      'edit-drawing-fill-color': {
        enabled: (() => {
          const selected = host?.captureSelectedDrawingFillColor?.();
          return !!selected && drawingFillColorFor(selected.format).available();
        })(),
      },
      'edit-drawing-outline-width': {
        enabled: (() => {
          const selected = host?.captureSelectedDrawingOutlineWidth?.();
          return !!selected && drawingOutlineWidth.available(selected.format);
        })(),
      },
      'edit-drawing-outline-style': {
        enabled: (() => {
          const selected = host?.captureSelectedDrawingOutlineStyle?.();
          return !!selected && drawingOutlineStyle.available(selected.format);
        })(),
      },
      'edit-drawing-outline-color': {
        enabled: (() => {
          const selected = host?.captureSelectedDrawingOutlineColor?.();
          return !!selected && drawingOutlineColorFor(selected.format).available();
        })(),
      },
      'edit-equation-color': {
        enabled: (() => {
          const selected = host?.captureSelectedEquationColor?.();
          return !!selected && equationColorFor(selected.format).available();
        })(),
      },
      'delete-equation-object': { enabled: host?.canDeleteSelectedEquation?.() === true },
      'delete-drawing-object': { enabled: host?.canDeleteSelectedDrawing?.() === true },
      ...objectArrangeAvailability(host),
      ...extendedEditAvailability(host),
      'edit-equation': equation.presentation(),
      ...(host?.requestCellBlock
        ? { 'table-cell-block': cellBlock, 'table-cell-block-extend': cellBlock }
        : {}),
      'table-cell-split': {
        enabled: host?.captureSourceTableCellSplit?.() != null,
        reason: '문서에서 연 표의 셀이나 직사각형 셀 블록을 고르세요.',
      },
      'table-cell-height-equal': {
        enabled: height?.available === true,
        reason:
          heightReasons[height?.reason ?? ''] ??
          '문서에서 연 표에서 두 행 이상의 셀 블록을 선택하세요.',
      },
      'table-cell-width-equal': {
        enabled: widthAvailability?.available ?? host?.captureSourceTableCellWidth?.() != null,
        reason:
          (
            {
              ProtectedSourceTableSize: '크기가 고정되었거나 잠긴 표입니다.',
              UnsupportedSourceTableCellWidthGeometry: '너비를 알 수 없는 셀이 있는 표입니다.',
              UnsupportedSourceTableCellWidthInsets:
                '셀 안여백을 확인할 수 없거나 균등 너비가 안여백보다 작습니다.',
              NonRectangularSourceTableCellWidthGeometry:
                '너비의 합이 서로 다른 행에 걸쳐 병합된 셀이 있습니다.',
              SourceTableCellWidthInputPending: '입력이나 문서 처리가 끝난 뒤 다시 선택하세요.',
            } as Record<string, string>
          )[widthAvailability?.reason ?? ''] ??
          '문서에서 연 표에서 두 칸 이상의 셀 블록을 선택하세요.',
      },
      'table-cell-merge': {
        enabled: host?.captureSourceTableCellMerge?.() != null,
        reason: '편집 가능한 표에서 연속된 셀을 두 개 이상 선택하세요.',
      },
      'select-behind-text-object': behindTextObjectSelectionAvailability(state, host),
      'select-group-object': {
        enabled: groupSelectionAvailable(state, host),
        reason: '그룹이 있는 편집 가능한 HWP 문서를 여세요.',
      },
      'object-properties': {
        enabled: host?.getSelectedObject?.() != null,
        reason: '문서에서 차트, 그림 또는 글상자 테두리를 선택하세요.',
      },
      ...generatedTableGrid.presentation(),
      'delete-original-table': {
        enabled: captureTableDelete() !== null,
        surfaceSelection: true,
        reason: '삭제할 기존 표의 셀을 선택하세요.',
      },
      'table-cell-properties': createdCellProperties.presentation().enabled
        ? createdCellProperties.presentation()
        : tableCellProperties.presentation(),
      'table-cell-background': cellAppearance,
      'table-cell-border': cellAppearance,
      'table-cell-appearance': cellAppearance,
      'table-cell-picture': controlInsert.presentation('cell'),
      'insert-symbol': {
        enabled: ready && !!state.selection,
        reason: !ready
          ? '문서를 먼저 열어주세요.'
          : !state.selection
            ? '문서에서 넣을 위치를 선택하세요.'
            : undefined,
      },
      ...dialogAvailability,
      ...characterQuick.presentation(dialogAvailability['character-properties']),
      'paragraph-bullets': paragraphBullet.presentation(),
      'page-settings': pageSettingsTool.presentation(),
      'insert-page-break': paragraphBreakAvailability,
      'insert-column-break': paragraphBreakAvailability,
      'edit-page-restart': pageRestartTool.presentation(),
      ...(paragraphShape.available
        ? {
            'narrow-line-spacing': lineSpacing,
            'widen-line-spacing': lineSpacing,
            'paragraph-style': lineSpacing,
            ...Object.fromEntries(paragraphNumberCommands.map((command) => [command, lineSpacing])),
            ...Object.fromEntries(marginCommands.map((command) => [command, lineSpacing])),
            'paragraph-properties': {
              ...lineSpacing,
              reason: paragraphShapeState.reason ?? undefined,
            },
          }
        : {}),
      ...viewOptions.presentation(ready),
      ...clipboard.getPresentation().actions,
      'new-document': { enabled: !busy },
      ...(host?.requestBlockSelection
        ? {
            'block-selection': {
              enabled: host.canRequestBlockSelection?.() === true,
              reason: '문서의 현재 입력 위치에서 블록을 설정할 수 없습니다.',
            },
          }
        : {}),
      'insert-document': documentInsert.presentation(state, sharedFormatting.formatting.target),
      save: { enabled: ready, reason: ready ? undefined : '문서를 먼저 열어주세요.' },
      'save-as': { enabled: ready, reason: ready ? undefined : '문서를 먼저 열어주세요.' },
      ...(print
        ? {
            'print-preview': print.available
              ? { enabled: true }
              : { enabled: false, reason: printReasons[print.reason] },
          }
        : {}),
      undo: {
        enabled: host?.canRequestHistory?.('undo') ?? history.canUndo,
        reason: !ready
          ? '문서를 먼저 열어주세요.'
          : history.available
            ? history.canUndo
              ? '현재 상태에서는 실행 취소 명령을 접수할 수 없습니다.'
              : '실행 취소할 편집이 없습니다.'
            : '편집 이력 상태를 확인할 수 없습니다.',
      },
      redo: {
        enabled: host?.canRequestHistory?.('redo') ?? history.canRedo,
        reason: !ready
          ? '문서를 먼저 열어주세요.'
          : history.available
            ? history.canRedo
              ? '현재 상태에서는 다시 실행 명령을 접수할 수 없습니다.'
              : '다시 실행할 편집이 없습니다.'
            : '편집 이력 상태를 확인할 수 없습니다.',
      },
      'set-zoom': { enabled: !!host },
      'zoom-reset': { enabled: !!host },
      'zoom-in': {
        enabled: !!host && stepViewZoom(zoom, 'in') !== null,
        reason: !host ? 'Canvas 표시 기능이 연결되지 않았습니다.' : '최대 배율입니다.',
      },
      'zoom-out': {
        enabled: !!host && stepViewZoom(zoom, 'out') !== null,
        reason: !host ? 'Canvas 표시 기능이 연결되지 않았습니다.' : '최소 배율입니다.',
      },
    };
    const blockEnd = selectedBlockEnd();
    if (blockEnd)
      for (const command of blockInsertionCommands)
        Object.assign(availability, {
          [command]: blockInsertionPresentation(
            command,
            (availability as Partial<Record<DemoCommand, ActionAvailability>>)[command],
            blockEnd,
          ),
        });
    // Block properties require a current Surface-owned batch target.
    if (host?.hasCellBlock?.())
      for (const command of DEMO_COMMANDS) {
        const cells = cellBlockAvailability(
          command,
          (availability as Partial<Record<DemoCommand, ActionAvailability>>)[command],
          state,
          host,
        );
        if (cells) Object.assign(availability, { [command]: cells });
        else if (
          command !== 'format-copy' &&
          !(
            ['table-cell-properties', 'copy', 'cut', 'paste'].includes(command) &&
            (availability as Partial<Record<DemoCommand, ActionAvailability>>)[command]
              ?.surfaceSelection === true &&
            availability[command]?.enabled === true
          ) &&
          DEMO_COMMAND_REGISTRY[command].selection &&
          command in availability
        )
          Object.assign(availability, {
            [command]: { enabled: false, reason: '셀 블록을 해제한 뒤 실행하세요.' },
          });
      }
    const chosenCells = host?.captureCellBlockEdit?.();
    if (chosenCells)
      for (const command of [...cellBlockFormats, ...cellBlockDialogs])
        Object.assign(availability, {
          [command]: chosenCells.writable
            ? { enabled: true, surfaceSelection: true }
            : { enabled: false, reason: 'ReadOnlyDocument' },
        });
    for (const [command, value] of Object.entries(availability)) {
      const { reason } = value as { reason?: string };
      if (reason)
        Object.assign(availability, { [command]: { ...value, reason: statusText(reason) } });
    }
    const actions = commandSupportActions({
      connectedCommands: new Set(Object.keys(availability) as DemoCommand[]),
      availability,
      document:
        state.status === 'ready' ? 'ready' : state.status === 'loading' ? 'loading' : 'none',
      hasSelection: state.selection != null,
      busy,
      disposed: closed,
    });
    return {
      ...formatState,
      title: filename || '새 문서',
      documentLabel: filename || undefined,
      status,
      busy,
      openFile: { enabled: !busy },
      openFixture: { enabled: !busy },
      zoomPercent: zoom,
      pageLabel: pageStatusLabel(ready && !closed, busy, host),
      selectionLabel: selectionStatusLabel(state, {
        object: host?.getSelectedObject?.() != null,
        cells: host?.hasCellBlock?.() === true,
        range: sharedFormatting.capture?.mode === 'range',
      }),
      actions,
    };
  };
  function note(message: string) {
    if (closed) return;
    // 보일 말이 없는 알림은 앞의 결과를 지우지 않는다.
    status = statusText(message) || status;
    shell.update();
  }
  // The refused first attempt has just reported a failure. Say what is needed instead.
  const openingNotice = '문서를 열기 전에 안내를 확인하세요.';
  const open = createDocumentLoader({
    editor,
    askPassword: (signal, message) => {
      note('문서 암호를 입력하세요.');
      return askDocumentPassword(root, signal, message);
    },
    askNormalization: (signal) => {
      note(openingNotice);
      return askNormalizationConsent(root, signal);
    },
    askObservedDocInfo: (signal) => {
      note(openingNotice);
      return askObservedDocInfoConsent(root, signal);
    },
    askDistribution: (signal) => {
      note(openingNotice);
      return requireOpenConsent(signal, () => askDistributionConsent(root, signal));
    },
    askAvailableSections: (signal) => {
      note(openingNotice);
      return requireOpenConsent(signal, () => askAvailableSectionsConsent(root, signal));
    },
  });
  const admission = createDocumentAdmission({
    cancelLoad: () => editor.cancelLoad(),
    confirmReplace: (signal) =>
      confirmDocumentReplacement(editor, signal, () =>
        askConsent(root, signal, {
          role: 'replace-unsaved-document',
          label: '저장하지 않은 변경 사항',
          message: '저장하지 않은 변경 사항이 있습니다. 문서를 교체하면 이 변경 사항은 사라집니다.',
          accept: '저장하지 않고 계속',
          acceptRole: 'accept-unsaved-replacement',
          cancelRole: 'cancel-unsaved-replacement',
        }),
      ),
    load: async (bytes, name, signal) => {
      await open(bytes, name, signal);
      if (!signal.aborted) await startAtFirstParagraph(signal);
    },
    loading: (name) => {
      busy = true;
      note(`${name} 읽는 중…`);
    },
    loaded: (name) => {
      filename = name;
      note('문서를 열었습니다.');
    },
    settled: () => {
      busy = false;
      if (!closed) shell.update();
    },
  });
  /** Returns the keyboard to the document once it has been painted, unless the user moved on. */
  function focusDocument(signal = new AbortController().signal) {
    const doc = root.ownerDocument,
      view = doc.defaultView,
      held = doc.activeElement,
      { documentId } = editor.getEditorState();
    if (view && host?.focus)
      focusNewDocumentAfterPaint({
        signal,
        current: () =>
          !closed &&
          (doc.activeElement === held || doc.activeElement === doc.body) &&
          editor.getEditorState().documentId === documentId,
        focus: () => host?.focus?.() === true,
        requestFrame: (callback) => view.requestAnimationFrame(callback),
        cancelFrame: (handle) => view.cancelAnimationFrame(handle),
      });
  }
  /** An opened document takes input at its first paragraph without a click. */
  async function startAtFirstParagraph(signal: AbortSignal) {
    const state = editor.getEditorState();
    const content = state.content as
      | { readOnly?: boolean; paragraphs?: { editable?: boolean }[] }
      | undefined;
    const first = content?.paragraphs?.[0];
    if (!first?.editable || content?.readOnly || !editor.setSelection) return;
    const caret = createParagraphSelection(state, {
      section: 0,
      paragraph: 0,
      startUnit: hwp5StructuralEditableStart(first),
    });
    await editor.setSelection(caret, { stateVersion: state.stateVersion });
    focusDocument(signal);
  }
  async function openFixture(id: string) {
    if (closed) throw Error('DemoDisposed');
    const entry = fixtures.find((item) => item.id === id);
    if (!entry) throw Error('UnknownDemoFixture');
    if (!entry.available) throw Error('FixtureUnavailable');
    if (busy) throw Error('DemoBusy');
    await admission.open(entry.name, async (signal) => {
      const response = await fetcher(fixtureUrl(id), { signal });
      if (!response.ok) throw Error(`FixtureFetchFailed:${response.status}`);
      return new Uint8Array(await response.arrayBuffer());
    });
  }
  /** 편집이 화면에 나타난 뒤 같은 셀을 다시 고른다. */
  async function chooseCells(block: CellBlockPlace): Promise<boolean> {
    for (let turn = 0; turn < 30 && !closed; turn++) {
      if (host?.selectCellBlock?.(block)) {
        // 고른 셀의 숨은 커서가 상태에 들어온다.
        await new Promise((resolve) => setTimeout(resolve, 32));
        return host?.hasCellBlock?.() === true;
      }
      await new Promise((resolve) => setTimeout(resolve, 16));
    }
    return false;
  }
  /** 새 번호 모양은 커서의 문단에 붙는다. 셀 블록이었으면 다시 골라 나머지 셀에도 붙인다. */
  async function numberCells(block: CellBlockPlace | null) {
    await paragraphNumber.remember();
    if (block && (await chooseCells(block))) await paragraphNumber.spread();
  }
  async function pictureBullet(picture: Uint8Array, id?: number) {
    const block = host?.getCellBlockPlace?.() ?? null;
    if (block && !(await closeBlockFor('paragraph-number-shape'))) return;
    if ((await controlInsert.pictureBullet(picture, id)) && id === undefined)
      await numberCells(block);
  }
  async function checkBullet() {
    const block = host?.getCellBlockPlace?.() ?? null;
    if (block && !(await closeBlockFor('paragraph-number-shape'))) return;
    if (await controlInsert.checkBullet()) await numberCells(block);
  }
  /** Changes the cells around the caret. It stays in its cell, or in the one that took its place. */
  async function inTableCell(change: () => Promise<import('@hwpjs/core').CommandResult>) {
    const cell = host?.captureTableCell?.() ?? null;
    const result = await change();
    if (!closed && cell && result.status === 'committed-with-snapshot')
      host?.placeCaretInTableCell?.(cell);
    return result;
  }
  async function runAction(
    action: DemoAction,
    fromContext = false,
    mergeTarget?: SourceTableCellMergeTarget,
    splitCapture?: TableCellSplitCapture,
    widthTarget?: SourceTableCellWidthTarget,
    heightTarget?: SourceTableCellHeightTarget,
    tableDeletion?: TableDeletionCapture,
    inOrder = false,
  ) {
    if (closed) return;
    // A toolbar button that leaves the focus in the document does not end a composition by itself.
    if (!inOrder && waitsForInput(action.command)) host?.commitComposition?.();
    if (!inOrder && !fromContext && holdsInput(action.command)) {
      let finish!: () => void, fail!: (reason: unknown) => void;
      const outcome = new Promise<void>((resolve, reject) => {
        finish = resolve;
        fail = reject;
      });
      if (
        host?.whenInputSettled?.(
          () =>
            runAction(
              action,
              false,
              undefined,
              undefined,
              undefined,
              undefined,
              undefined,
              true,
            ).then(finish, fail),
          true,
        )
      )
        return outcome;
    }
    if (
      !inOrder &&
      !fromContext &&
      waitsForInput(action.command) &&
      host?.whenInputSettled?.(() =>
        runAction(action, false, undefined, undefined, undefined, undefined, undefined, true),
      )
    )
      return;
    const available = presentation().actions?.[action.command];
    if (!available?.enabled) {
      note(available?.reason ?? '현재 사용할 수 없습니다.');
      return;
    }
    const cells = host?.hasCellBlock?.() === true;
    if (
      cells
        ? closesCellBlock(action.command)
        : blockInsertionCommands.has(action.command) && selectedBlockEnd()
    ) {
      const atEnd = await closeBlockFor(action.command);
      if (closed) return;
      if (!atEnd?.enabled) {
        note(atEnd?.reason ?? '블록이 끝나는 자리에는 넣을 수 없습니다.');
        return;
      }
    }
    if (cellBlockFormats.includes(action.command) && host?.hasCellBlock?.()) {
      const format = cellBlockFormat(action);
      if (format) host.captureCellBlockEdit?.()?.format(format);
      return;
    }
    if (cellBlockDialogs.includes(action.command) && host?.hasCellBlock?.()) {
      cellBlockValue.open(action as Parameters<typeof cellBlockValue.open>[0]);
      return;
    }
    if (action.command === 'print-preview') {
      if (!host?.openPrintPreview) throw Error('PrintSurfaceDetached');
      const name = filename.replace(/\.(?:hwp|hwpx)$/i, '') || '문서';
      const preview = host.openPrintPreview({ filename: name + '.pdf' });
      void preview.closed.then(() => {
        if (!closed && editor.getEditorState().selection) focusDocument();
      });
      await preview.ready;
      return;
    }
    if (action.command === 'insert-document') {
      documentInsert.open();
      return;
    }
    if (action.command === 'table-cell-block' || action.command === 'table-cell-block-extend') {
      // Both menu routes restore input focus through the same live cell check.
      if (host?.requestCellBlock?.(action.command === 'table-cell-block-extend', true) !== true)
        note('표에서 선택할 수 있는 셀에 커서를 놓으세요.');
      return;
    }
    if (action.command === 'table-cell-split') {
      cellSplit.open(fromContext ? splitCapture : undefined);
      return;
    }
    if (action.command === 'table-cell-width-equal') {
      const target = fromContext ? widthTarget : host?.captureSourceTableCellWidth?.()?.target;
      if (!target) {
        note('현재 셀 블록을 다시 선택하세요.');
        return;
      }
      const result = await inTableCell(() =>
        editor.dispatchCommand(EQUALIZE_SOURCE_TABLE_CELL_WIDTH_COMMAND, target),
      );
      if (result.status === 'committed-with-snapshot') note('선택한 셀의 너비를 같게 했습니다.');
      else if (result.status === 'known-no-op') note('선택한 셀의 너비가 이미 같습니다.');
      else if (result.status === 'committed-refresh-required')
        note('셀 너비 변경이 반영됐습니다. 화면을 복구한 뒤 계속하세요.');
      else note(result.error || '셀 너비를 변경하지 못했습니다.');
      return;
    }
    if (action.command === 'table-cell-height-equal') {
      const target = fromContext ? heightTarget : host?.captureSourceTableCellHeight?.()?.target;
      if (!target) {
        note('현재 셀 블록을 다시 선택하세요.');
        return;
      }
      const result = await inTableCell(() =>
        editor.dispatchCommand(EQUALIZE_SOURCE_TABLE_CELL_HEIGHT_COMMAND, target),
      );
      if (result.status === 'committed-with-snapshot') note('선택한 셀의 높이를 같게 했습니다.');
      else if (result.status === 'known-no-op') note('선택한 셀의 높이가 이미 같습니다.');
      else if (result.status === 'committed-refresh-required')
        note('셀 높이 변경이 반영됐습니다. 화면을 복구한 뒤 계속하세요.');
      else note(result.error || '셀 높이를 변경하지 못했습니다.');
      return;
    }
    if (action.command === 'table-cell-merge') {
      const target = fromContext ? mergeTarget : host?.captureSourceTableCellMerge?.()?.target;
      if (!target) {
        note('현재 셀 블록을 다시 선택하세요.');
        return;
      }
      const result = await inTableCell(() =>
        editor.dispatchCommand(MERGE_SOURCE_TABLE_CELLS_COMMAND, target),
      );
      if (result.status === 'committed-with-snapshot') note('셀을 합쳤습니다.');
      else if (result.status === 'committed-refresh-required')
        note('셀 합치기가 반영됐습니다. 화면을 복구한 뒤 계속하세요.');
      else note(result.error || '셀을 합치지 못했습니다.');
      return;
    }
    if (action.command === 'block-selection') {
      if (host?.requestBlockSelection?.() !== true)
        note('문서의 현재 입력 위치에서 블록을 설정할 수 없습니다.');
      return;
    }
    if (action.command === 'new-document') {
      await admission.replace('새 문서', async (signal) => {
        const format = await askNewDocumentFormat(root, signal);
        if (signal.aborted) return;
        if (!format) throw new DocumentOpenCancelledError();
        await editor.createDocument({ format });
        if (signal.aborted) return;
        // The constructor publishes its verified initial caret with the document.
        if (editor.getEditorState().selection) focusDocument(signal);
        return newDocumentName(format);
      });
      return;
    }
    if (generatedTableGrid.handles(action.command)) {
      await (cells
        ? generatedTableGrid.executeBlock(action.command)
        : generatedTableGrid.execute(action.command));
      return;
    }
    if (action.command === 'table-cell-appearance') {
      tableCellAppearance.open();
      return;
    }
    if (action.command === 'delete-original-table') {
      const captured = fromContext ? tableDeletion : captureTableDelete();
      if (!captured || captured.state !== editor.getEditorState() || !captured.current()) {
        note('삭제할 표의 셀을 다시 선택하세요.');
        return;
      }
      const result =
        captured.kind === 'created'
          ? await editor.dispatchCommand(DELETE_CREATED_TABLE_COMMAND, {
              selection: captured.target,
            })
          : await editor.dispatchCommand(DELETE_ORIGINAL_TABLE_COMMAND, {
              selection: captured.target,
            });
      note(
        result.status.startsWith('committed')
          ? '표를 삭제했습니다.'
          : 'error' in result
            ? String(result.error)
            : '표를 삭제하지 못했습니다.',
      );
      return;
    }
    if (action.command === 'table-cell-properties') {
      if (createdCellProperties.presentation().enabled) createdCellProperties.open();
      else tableCellProperties.open();
      return;
    }
    if (action.command === 'table-cell-background') {
      tableCellAppearance.open();
      return;
    }
    if (action.command === 'table-cell-border') {
      tableCellAppearance.open();
      return;
    }
    if (action.command === 'insert-table') {
      tableInsert.open();
      return;
    }
    if (action.command === 'select-group-object') {
      if (host?.requestGroupSelection?.() !== true)
        note('현재 화면에서 선택할 수 있는 그룹을 찾지 못했습니다.');
      return;
    }
    if (action.command === 'select-behind-text-object') {
      requestBehindTextObjectSelection(() => editor.getEditorState(), host, note);
      return;
    }
    if (action.command === 'object-properties') {
      host?.requestSelectedObjectProperties?.();
      return;
    }
    if (action.command === 'edit-drawing-fill-color') {
      if (!fromContext) return;
      const owner = host;
      const selected = owner?.captureSelectedDrawingFillColor?.();
      if (selected)
        drawingFillColorFor(selected.format).open(selected, () => host === owner && !closed);
      return;
    }
    if (action.command === 'edit-drawing-outline-width') {
      if (!fromContext) return;
      const owner = host;
      const selected = owner?.captureSelectedDrawingOutlineWidth?.();
      if (selected) drawingOutlineWidth.open(selected, () => host === owner && !closed);
      return;
    }
    if (action.command === 'edit-drawing-outline-style') {
      if (!fromContext) return;
      const owner = host;
      const selected = owner?.captureSelectedDrawingOutlineStyle?.();
      if (selected) drawingOutlineStyle.open(selected, () => host === owner && !closed);
      return;
    }
    if (action.command === 'edit-drawing-outline-color') {
      if (!fromContext) return;
      const owner = host;
      const selected = owner?.captureSelectedDrawingOutlineColor?.();
      if (selected)
        drawingOutlineColorFor(selected.format).open(selected, () => host === owner && !closed);
      return;
    }
    if (action.command === 'edit-equation-color') {
      if (!fromContext) return;
      const owner = host;
      const selected = owner?.captureSelectedEquationColor?.();
      if (selected)
        equationColorFor(selected.format).open(selected, () => host === owner && !closed);
      return;
    }
    if (isExtendedEditCommand(action.command)) {
      runExtendedEdit(host, action.command);
      return;
    }
    if (action.command === 'object-turn') {
      const held = host?.holdSelectedObjects?.();
      controlInsert.openTurn(async (degrees) => {
        // The dialog closes after this call and has taken the selection with it.
        await new Promise((resolve) => setTimeout(resolve));
        if (closed || !(await held?.again())) return;
        host?.changeSelectedObjects?.('turn-to', degrees);
      });
      return;
    }
    if (isObjectArrangeCommand(action.command)) {
      arrangeObjects(host, action.command);
      return;
    }
    if (action.command === 'delete-equation-object') {
      host?.requestDeleteSelectedEquation?.();
      return;
    }
    if (action.command === 'delete-drawing-object') {
      host?.requestDeleteSelectedDrawing?.();
      return;
    }
    if (action.command === 'delete-picture-object') {
      host?.requestDeleteSelectedPicture?.();
      return;
    }
    if (action.command === 'delete-chart-object') {
      host?.requestDeleteSelectedChart?.();
      return;
    }
    if (action.command === 'insert-image') {
      void imageInsert.open();
      return;
    }
    if (action.command === 'insert-link') {
      void hyperlink.open();
      return;
    }
    if (action.command === 'insert-chart' || action.command === 'insert-equation') {
      inlineObjectInsert.open(action.command === 'insert-chart' ? 'chart' : 'equation');
      return;
    }
    if (action.command === 'delete-note') {
      await noteDelete.remove();
      return;
    }
    if (action.command === 'insert-footnote' || action.command === 'insert-endnote') {
      await noteInsert.insert(action.command === 'insert-footnote' ? 'foot' : 'end');
      return;
    }
    if (action.command === 'insert-shape') {
      controlInsert.openShapes();
      return;
    }
    if (action.command === 'insert-comment') {
      void controlInsert.insertMemo();
      return;
    }
    if (action.command === 'delete-comment' || action.command === 'delete-page-area') {
      await fieldRemove.remove(action.command === 'delete-comment' ? 'memo' : 'page-area');
      return;
    }
    if (action.command === 'table-cell-picture') {
      controlInsert.openCellPicture();
      return;
    }
    if (action.command === 'page-border') {
      controlInsert.openPageBorder();
      return;
    }
    if (action.command === 'column-settings') {
      controlInsert.openColumns();
      return;
    }
    if (action.command === 'insert-caption') {
      await controlInsert.insertCaption();
      return;
    }
    if (action.command === 'insert-band') {
      await controlInsert.insertBand();
      return;
    }
    if (action.command === 'drop-cap') return dropCap.open();
    if (action.command === 'make-contents') {
      await contents.open();
      return;
    }
    if (action.command === 'cross-reference') {
      await crossReference.open();
      return;
    }
    if (action.command === 'refresh-fields') return refreshFields.run();
    if (action.command === 'follow-link') return navigation.follow();
    if (action.command === 'go-to') return navigation.open();
    if (action.command === 'outline-view') return outline.toggle();
    if (action.command === 'outline-shape') {
      const id = await outlineDefinition(editor).catch(() => null);
      controlInsert.openNumbering(undefined, { id, levels: outlineLevels });
      return;
    }
    if (action.command === 'document-info') {
      await documentProperties.openInfo();
      return;
    }
    if (action.command === 'section-break') {
      await documentProperties.breakSection();
      return;
    }
    if (action.command === 'section-settings') {
      await documentProperties.openSection();
      return;
    }
    if (action.command === 'master-page') {
      await masterPage.open();
      return;
    }
    if (action.command === 'insert-bookmark') {
      await bookmark.open();
      return;
    }
    if (action.command === 'insert-date') {
      controlInsert.openDate();
      return;
    }
    if (action.command === 'insert-dutmal') {
      controlInsert.openDutmal();
      return;
    }
    if (action.command === 'insert-overlap') {
      controlInsert.openOverlap();
      return;
    }
    if (action.command === 'insert-click-field') {
      controlInsert.openClickField();
      return;
    }
    if (action.command === 'insert-new-number') {
      controlInsert.openNewNumber();
      return;
    }
    if (action.command === 'hide-page-parts') {
      controlInsert.openPageHiding();
      return;
    }
    if (action.command === 'insert-page-number') {
      controlInsert.openPageNumber();
      return;
    }
    if (action.command === 'page-area-pages') {
      controlInsert.openPageAreaPages();
      return;
    }
    if (action.command === 'page-area-options') {
      controlInsert.openPageAreaOptions();
      return;
    }
    if (action.command === 'insert-header' || action.command === 'insert-footer') {
      await controlInsert.openPageArea(action.command === 'insert-header' ? 'header' : 'footer');
      return;
    }
    if (action.command === 'edit-chart-data') {
      if (host?.hasSelectedChartPlaceholder?.()) {
        note(chartPlaceholderReason);
        return;
      }
      dialogObject = host?.getSelectedObject?.() ?? undefined;
      const target = dialogObject?.target;
      if (target?.kind === 'hwp5-chart')
        chartData.open({ section: target.section, controlNode: target.controlNode });
      else if (target?.kind === 'chart')
        chartData.open({ section: target.section, wrapper: target.wrapper });
      else if (!fromContext) chartData.open();
      else note('선택한 차트가 바뀌었습니다. 다시 선택하세요.');
      return;
    }
    if (action.command === 'edit-equation') {
      equation.open();
      return;
    }
    if (action.command === 'font-name') {
      fontName.open(action.language);
      return;
    }
    if (action.command === 'format-copy' && (await shapeCopy.action(action.command))) return;
    if (textColor.action(action.command)) return;
    if (action.command === 'insert-page-break' || action.command === 'insert-column-break') {
      if (!paragraphBreakTarget(editor.getEditorState())) return;
      const column = action.command === 'insert-column-break';
      if (await breakPage(column ? INSERT_COLUMN_BREAK_COMMAND : INSERT_PAGE_BREAK_COMMAND)) {
        note(column ? '단을 나눴습니다.' : '쪽을 나눴습니다.');
        host?.focus?.();
      } else note(column ? '단을 나누지 못했습니다.' : '쪽을 나누지 못했습니다.');
      return;
    }
    if (action.command === 'edit-page-restart') {
      void pageRestartTool.open();
      return;
    }
    if (action.command === 'page-settings') {
      void pageSettingsTool.open();
      return;
    }
    if (action.command === 'paragraph-style') {
      void paragraphStyle.open();
      return;
    }
    if (action.command === 'paragraph-number-shape') {
      const block = host?.getCellBlockPlace?.() ?? null;
      controlInsert.openNumbering(() => void numberCells(block));
      return;
    }
    if (action.command === 'restart-paragraph-number') {
      controlInsert.openNumberRestart();
      return;
    }
    if (isParagraphNumberCommand(action.command)) {
      await paragraphNumber.run(action.command);
      return;
    }
    if (action.command === 'move-paragraph-up' || action.command === 'move-paragraph-down') {
      await paragraphMove.run(action.command === 'move-paragraph-up' ? 'up' : 'down');
      return;
    }
    if (action.command === 'paragraph-bullets') {
      paragraphBullet.open();
      return;
    }
    if (action.command === 'narrow-line-spacing' || action.command === 'widen-line-spacing') {
      try {
        const result = await paragraphShape.stepSpacing(
          action.command === 'narrow-line-spacing' ? -1 : 1,
        );
        if (result?.status === 'rejected-unapplied')
          note('현재 문단의 줄 간격을 바꿀 수 없습니다.');
      } catch {
        note('현재 문단의 줄 간격을 바꿀 수 없습니다.');
      }
      return;
    }
    // 다른 명령은 기다리지 않고 바로 다음 단계로 간다.
    if (isMarginCommand(action.command)) {
      try {
        await paragraphShape.stepMargins(action.command);
      } catch {
        note('현재 문단의 여백을 바꿀 수 없습니다.');
      }
      return;
    }
    if (paragraphShape.action(action.command)) return;
    if (formatDialogs.action(action)) return;
    if (characterQuick.handles(action.command)) {
      await characterQuick.action(action.command);
      return;
    }
    if (viewOptions.action(action)) {
      shell.update();
      return;
    }
    if (
      action.command === 'set-zoom' ||
      action.command === 'zoom-in' ||
      action.command === 'zoom-out' ||
      action.command === 'zoom-reset'
    ) {
      const percent =
        action.command === 'set-zoom'
          ? action.percent
          : action.command === 'zoom-reset'
            ? 100
            : stepViewZoom(zoom, action.command === 'zoom-in' ? 'in' : 'out');
      if (!isMenuZoomPercent(percent)) {
        note('지원되는 표시 배율을 선택해주세요.');
        return;
      }
      if (host?.setScale(percent / 100)) {
        zoom = percent;
        shell.update();
        host.focus?.();
      } else note('표시 배율을 적용하지 못했습니다.');
      return;
    }
    if (action.command === 'undo' || action.command === 'redo') {
      if (host?.requestHistory) {
        if (!host.requestHistory(action.command))
          note('실행 취소/다시 실행 명령을 접수하지 못했습니다. 문서 상태를 확인하세요.');
        return;
      }
      const result = await editor[action.command]();
      if (result.error) throw Error(result.error);
      return;
    }
    if (await formatting.action(action)) {
      shell.update();
      return;
    }
    if (action.command === 'insert-symbol') {
      symbols.open();
      return;
    }
    const searched = host?.getSelectedObject?.() ?? undefined;
    if (await textTools.action(action)) {
      dialogObject = searched ?? dialogObject;
      shell.update();
      return;
    }
    if (await clipboard.action(action)) {
      shell.update();
      focusDocument();
      return;
    }
    if (action.command === 'save-as') {
      const { documentId, content } = editor.getEditorState();
      const format =
        (content as { format?: string } | undefined)?.format === 'hwpx' ? 'hwpx' : 'hwp5';
      const choice = await askSaveAs(root, saveAbort.signal, {
        name: filename,
        format,
        // 창이 떠 있는 동안 다른 문서로 바뀌었으면 그 문서를 저장하지 않는다.
        save: (target, hwpxColors) =>
          closed || editor.getEditorState().documentId !== documentId
            ? Promise.resolve(null)
            : saveBytes(target === format ? undefined : target, hwpxColors),
      }).catch((error) => {
        throw saveAsFailure(error);
      });
      if (!choice) note('저장을 취소했습니다.');
      else download(choice.result, choice.name);
      focusDocument();
      return;
    }
    if (action.command !== 'save') throw Error('UnsupportedDemoAction');
    const result = await saveBytes();
    if (!result) note('저장을 취소했습니다.');
    else download(result, documentDownloadName(filename, result.format));
  }
  /** Null when the person keeps the document unsaved. */
  async function saveBytes(format?: 'hwpx' | 'hwp5', hwpxColors?: 'xml-rgb') {
    const saveDocumentId = editor.getEditorState().documentId;
    const options = () => ({
      ...savePolicy.options(),
      ...(format && { format }),
      ...(hwpxColors && { hwpxColors }),
    });
    try {
      return await editor.save(options());
    } catch (error) {
      if (closed || !savePolicy.refusedForLayout(error, saveDocumentId)) throw error;
      note('저장하기 전에 줄 배치 안내를 확인하세요.');
      if (!(await confirmLayoutSave())) return null;
      if (closed || !savePolicy.allowLayout(saveDocumentId)) throw error;
      return editor.save(options());
    }
  }
  function download({ bytes: source, documentId, losses }: SaveResult, name: string) {
    const bytes = new Uint8Array(source.length);
    bytes.set(source);
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
    const link = root.ownerDocument.createElement('a');
    link.href = url;
    link.download = name;
    root.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    if (!losses?.length) settleUnsaved(documentId);
    note('파일을 저장했습니다.');
  }
  const shell = createDemoShell(root, {
    framework,
    routes: {
      headless: '/demo/headless',
      vanilla: '/demo/vanilla',
      react: '/demo/react',
      svelte: '/demo/svelte',
    },
    fixtures,
    getState: presentation,
    onOpenFile: openFile,
    onOpenFixture: openFixture,
    onAction: runAction,
    onError: reportError,
  });
  function reportError(error: unknown) {
    note(error instanceof Error ? error.message : '작업에 실패했습니다.');
  }
  function openFile(file: File) {
    return keepTyping(
      admission.open(file.name, async () => new Uint8Array(await file.arrayBuffer())),
    );
  }
  /** A document that stays open after a cancelled or failed opening takes the typing again. */
  async function keepTyping(opening: Promise<void>) {
    try {
      await opening;
    } catch (error) {
      if (!closed && editor.getEditorState().status === 'ready') focusDocument();
      throw openingError(error);
    }
  }
  async function refreshFixtures() {
    if (closed) return;
    fixtureAbort?.abort();
    const generation = ++fixtureGeneration,
      controller = (fixtureAbort = new AbortController());
    try {
      const next = await fetchAvailableFixtures(fetcher, controller.signal);
      if (closed || generation !== fixtureGeneration || controller.signal.aborted) return;
      fixtures = next;
      shell.setFixtures(next);
    } catch {
      // Keep initial/last successful list. Catalog errors never replace document
      // status or imply Native support; a later refresh can retry.
    } finally {
      if (generation === fixtureGeneration) fixtureAbort = undefined;
    }
  }
  const savePolicy = mountSavePolicy(shell.saveOptionsMount, editor);
  const saveAbort = new AbortController();
  const pageEvents = new AbortController();
  keepTypingFocus(root, {
    signal: pageEvents.signal,
    ready: () => !closed && editor.getEditorState().status === 'ready',
    focus: () => host?.focus?.(),
  });
  acceptDroppedFiles(root, {
    signal: pageEvents.signal,
    ready: () => !closed && editor.getEditorState().status !== 'loading',
    openDocument: (file) => void openFile(file).catch(reportError),
    insertPicture: (file) => imageInsert.openWith(file),
  });
  if (shell.surfaceMount)
    zoomWithFingers(shell.surfaceMount, {
      levels: VIEW_ZOOM_LEVELS,
      current: () => zoom,
      zoom(percent) {
        if (!host?.setScale(percent / 100)) return false;
        zoom = percent;
        shell.update();
        return true;
      },
      signal: pageEvents.signal,
    });
  let handedOver = false;
  askBeforeLeaving(
    window,
    () => !handedOver && (isUnsaved(editor.getEditorState()) || host?.isInputSettling?.() === true),
    pageEvents.signal,
  );
  const handover = createDocumentHandover({
    store: browserHandoverStore(window.indexedDB),
    capture: async () => {
      const state = editor.getEditorState();
      if (state.status !== 'ready' || !state.documentId) return null;
      // A document that was opened with a password does not lie around without it.
      if ((state.content as { passwordProtectionRemoved?: boolean }).passwordProtectionRemoved)
        throw Error('ProtectedDocumentStays');
      const unsaved = isUnsaved(state) || host?.isInputSettling?.() === true;
      await editor.update(() => {});
      const saved = await editor.save({ ...savePolicy.options(), allowStaleLayout: true });
      if (closed || editor.getEditorState().documentId !== state.documentId)
        throw Error('DocumentChanged');
      return {
        name: documentDownloadName(filename, saved.format),
        bytes: new Uint8Array(saved.bytes),
        unsaved,
      };
    },
    leave: (href) => {
      handedOver = true;
      window.location.assign(href);
    },
  });
  shell.frameworkNav.addEventListener('click', (event) => handover.follow(event), {
    signal: pageEvents.signal,
  });
  const confirmLayoutSave = () =>
    askConsent(root, saveAbort.signal, {
      role: 'confirm-layout-save',
      label: 'HWP 저장',
      message:
        '바뀐 문단의 줄 배치 정보는 저장할 때 다시 계산하지 않습니다. 한글에서 열면 줄과 쪽이 나뉘는 위치가 지금 화면과 다를 수 있습니다.',
      accept: '저장',
      acceptRole: 'accept-layout-save',
      cancelRole: 'cancel-layout-save',
      focus: 'accept',
    });
  const strictLayoutSave = mountStrictLayoutSaveTool({
    root: shell.saveOptionsMount,
    editor,
    saver: createMeasuredPlainLayoutSaver(editor),
    filename: () => filename,
    consent: () => savePolicy.options().allowUnprotectedOutput === true,
  });
  // The host arrives later; an open menu follows the same refresh as the rest of the shell.
  const contextMenuListeners = new Set<() => void>();
  const contextMenu = shell.surfaceMount
    ? mountDemoContextMenu({
        root: shell.surfaceMount,
        getState: presentation,
        prepareObjectContextMenu: (event) => host?.prepareObjectContextMenu?.(event),
        captureTextSelection: () => captureFormattingPresentation(editor, () => host).capture,
        getTarget: () => {
          const split = host?.captureSourceTableCellSplit?.();
          const merge = host?.captureSourceTableCellMerge?.();
          const width = host?.captureSourceTableCellWidth?.();
          const height = host?.captureSourceTableCellHeight?.();
          const alignment = host?.captureOriginalCellAlignmentBlock?.();
          const selected: ContextTarget =
            merge || split || width || height || alignment
              ? {
                  kind: 'source-table-cell',
                  key: JSON.stringify([
                    editor.getEditorState().token,
                    editor.getEditorState().stateVersion,
                    'cell-block',
                  ]),
                  current: () =>
                    (!merge || merge.current()) &&
                    (!split || split.current()) &&
                    (!width || width.current()) &&
                    (!height || height.current()) &&
                    (!alignment || alignment.current()),
                  hasAlignmentBlock: alignment ? true : undefined,
                  mergeTarget: merge?.target,
                  splitCapture: split ?? undefined,
                  widthTarget: width?.target,
                  heightTarget: height?.target,
                }
              : (generatedTableGrid.contextTarget() ??
                selectedObjectContext(editor.getEditorState(), host?.getSelectedObject?.(), () =>
                  host?.getSelectedObject?.(),
                ) ??
                contextTarget(editor.getEditorState(), host ? host.getContextPicture?.() : null));
          return withTableDeletion(selected, captureTableDelete());
        },
        execute: (action, target) =>
          runAction(
            action,
            true,
            target.mergeTarget,
            target.splitCapture,
            target.widthTarget,
            target.heightTarget,
            target.tableDeletion,
          ),
        subscribe: (listener) => {
          const detachState = editor.registerStateListener(() => listener());
          contextMenuListeners.add(listener);
          return () => {
            detachState();
            contextMenuListeners.delete(listener);
          };
        },
        onError: (error) =>
          note(error instanceof Error ? error.message : '명령을 실행하지 못했습니다.'),
      })
    : undefined;
  const normalizationNotice = mountNormalizationNotice(shell.saveOptionsMount, editor);
  const observedNotice = mountObservedDocInfoNotice(shell.saveOptionsMount, editor);
  const sourcePolicyNotice = mountSourcePolicyNotice(shell.saveOptionsMount, editor);
  const presentationRefresh = createPresentationRefresh(() => {
    if (closed) return;
    shell.update();
    for (const listener of contextMenuListeners) listener();
  });
  const stopSelectionPresentation = observeSelectionPresentation(
    shell.surfaceMount,
    () => presentationRefresh.request(),
    (error) => note(error instanceof Error ? error.message : String(error)),
  );
  let unsubscribe = () => {};
  let unsubscribePages = () => {};
  let unsubscribeObjects = () => {};
  let unsubscribeObjectSelection = () => {};
  const stopObjectPropertiesControls: (() => void)[] = [];
  let pageRuler: ReturnType<typeof mountPageRuler> | undefined;
  let marginRuler: ReturnType<typeof mountParagraphRuler> | undefined;
  let tabRuler: ReturnType<typeof mountTabRuler> | undefined;
  let headless: ReturnType<typeof mountHeadlessPanel> | undefined;
  let shortcuts: ReturnType<typeof mountShortcutSettings> | undefined;
  void refreshFixtures();
  try {
    if (shell.surfaceMount && mountHost) host = await mountHost(shell.surfaceMount, editor, note);
    host?.setTableExtension?.(async () => {
      if (closed || presentation().actions?.['generated-table-insert-row']?.enabled !== true)
        return false;
      return generatedTableGrid.execute('generated-table-insert-row', true);
    });
    host?.setParagraphIndent?.(async (outdent) =>
      closed
        ? false
        : paragraphShape
            .stepMargins(outdent ? 'narrow-left-margin' : 'widen-left-margin')
            .catch(() => false),
    );
    host?.setParagraphHanging?.(async (offset, firstLine) =>
      closed ? false : paragraphShape.hang(offset, firstLine).catch(() => false),
    );
    unsubscribeObjects = connectObjectActivation(
      host,
      editor,
      {
        picture: objectProperties,
        chart: chartProperties,
        hwp5Chart: hwp5ChartProperties,
        drawing: drawingProperties,
        look: (selection, more, tab) =>
          objectLook.open(host?.holdSelectedObjects?.(selection), more, tab),
      },
      (selection) => {
        dialogObject = selection;
      },
    );
    for (const control of shell.objectPropertiesFocusTargets)
      if (host?.registerObjectPropertiesControl)
        stopObjectPropertiesControls.push(host.registerObjectPropertiesControl(control));
    unsubscribeObjectSelection =
      host?.subscribeObjectSelection?.(() => presentationRefresh.request()) ?? (() => {});
    if (shell.rulerMount && shell.surfaceMount && host?.getPageGeometry) {
      pageRuler = mountPageRuler(shell.rulerMount, shell.surfaceMount, () => host);
      tabRuler = mountTabRuler({
        ruler: shell.rulerMount,
        surface: shell.surfaceMount,
        getHost: () => host,
        apply: setRulerTabs,
        onStatus: note,
      });
      marginRuler = mountParagraphRuler({
        ruler: shell.rulerMount,
        surface: shell.surfaceMount,
        getHost: () => host,
        apply: (margins) => paragraphShape.setMargins(margins),
        onStatus: note,
      });
    }
    if (shell.tableMenu) host?.registerCellBlockMenu?.(shell.tableMenu);
    const shapeCopyHost = host;
    for (const target of shell.shapeCopyFocusTargets)
      shapeCopyHost?.registerCellBlockMenu?.(target, () => !closed && host === shapeCopyHost);
    contextMenu?.registerObjectContextMenu((menu, current) => {
      const dispose = host?.registerObjectContextMenu?.(menu, current);
      if (dispose) stopObjectPropertiesControls.push(dispose);
    });
    contextMenu?.registerCellBlockMenu((menu, ownsInput) =>
      host?.registerCellBlockMenu?.(menu, ownsInput),
    );
    unsubscribePages =
      host?.subscribePageStatus?.(() => {
        presentationRefresh.request();
      }) ?? (() => {});
    // Async hosts may register Surface observers later. Refresh presentation only
    // after all synchronous state observers have seen the current state.
    unsubscribe = editor.registerStateListener((state) => {
      if (closed) return;
      pageRuler?.refresh();
      marginRuler?.refresh();
      tabRuler?.refresh();
      traces.push({
        event: 'state',
        detail: `${state.status} · operation ${state.operationRevision} · view ${state.viewRevision}`,
      });
      if (traces.length > 100) traces.shift();
      shell.setTrace(traces);
      return presentationRefresh.request();
    });
    if (shell.surfaceMount)
      shortcuts = mountShortcutSettings({
        root: shell.saveOptionsMount,
        surface: shell.surfaceMount,
        hasSelectedObject: () => !closed && host?.getSelectedObject?.() != null,
        hasCellBlock: () => !closed && host?.hasCellBlock?.() === true,
        tableRowContext: () => {
          if (closed || busy || host?.hasCellBlock?.()) return 'blocked';
          const table = generatedTableGrid.contextTarget();
          if (table?.current?.() === true) return 'table';
          const state = editor.getEditorState(),
            selected = state.selection;
          // Body fallthrough grants no edit authority; Canvas keeps its own page-break gate.
          return state.status === 'ready' &&
            typeof selected === 'object' &&
            selected !== null &&
            'owner' in selected &&
            'section' in selected &&
            typeof selected.section === 'number' &&
            Number.isSafeInteger(selected.section) &&
            selected.section >= 0 &&
            selected.owner === `section:${selected.section}:body` &&
            host?.getContextPicture?.() === null
            ? 'body'
            : 'blocked';
        },
        available: (command) =>
          !closed &&
          !busy &&
          (command === 'new-document' || editor.getEditorState().status === 'ready') &&
          // While text is being saved the command queues behind it and is checked when it runs.
          ((host?.isInputSettling?.() === true && waitsForInput(command)) ||
            (command === 'table-cell-block' || command === 'table-cell-block-extend'
              ? host?.canRequestCellBlock?.(true) === true
              : (command === 'paste' && host?.canPasteInput?.() === true) ||
                presentation().actions?.[command]?.enabled === true)),
        unavailableReason: (command) => presentation().actions?.[command]?.reason,
        execute: runAction,
        nativePaste: () => host?.focusForPaste?.() ?? false,
        commitComposition: () => host?.commitComposition?.() ?? false,
        onStatus: note,
      });
    if (shell.headlessMount) headless = mountHeadlessPanel(shell.headlessMount, editor, note);
    shell.update();
  } catch (error) {
    closed = true;
    saveAbort.abort();
    pageEvents.abort();
    cellSplit.dispose();
    inlineObjectInsert.dispose();
    hyperlink.dispose();
    imageInsert.dispose();
    noteInsert.dispose();
    controlInsert.dispose();
    bookmark.dispose();
    documentProperties.dispose();
    masterPage.dispose();
    contents.dispose();
    checkBulletClick.dispose();
    dropCap.dispose();
    crossReference.dispose();
    refreshFields.dispose();
    navigation.dispose();
    outline.dispose();
    noteDelete.dispose();
    chartData.dispose();
    equation.dispose();
    documentInsert.dispose();
    cancelFixtureRefresh();
    stopSelectionPresentation();
    presentationRefresh.dispose();
    pageRuler?.dispose();
    marginRuler?.dispose();
    tabRuler?.dispose();
    unsubscribePages();
    unsubscribeObjectSelection();
    for (const stop of stopObjectPropertiesControls.splice(0)) stop();
    unsubscribeObjects();
    unsubscribe();
    shortcuts?.dispose();
    contextMenu?.close();
    textTools.dispose();
    symbols.dispose();
    generatedTableGrid.dispose();
    tableCellProperties.dispose();
    createdCellProperties.dispose();
    tableCellAppearance.dispose();
    tableInsert.dispose();
    objectLook.dispose();
    objectProperties.dispose();
    drawingProperties.dispose();
    hwp5EquationColor.dispose();
    hwpxEquationColor.dispose();
    hwpxDrawingFillColor.dispose();
    hwp5DrawingFillColor.dispose();
    drawingOutlineWidth.dispose();
    drawingOutlineStyle.dispose();
    hwpxDrawingOutlineColor.dispose();
    hwp5DrawingOutlineColor.dispose();
    chartProperties.dispose();
    hwp5ChartProperties.dispose();
    pageSettingsTool.dispose();
    pageRestartTool.dispose();
    paragraphBullet.dispose();
    paragraphStyle.dispose();
    paragraphNumber.dispose();
    paragraphMove.dispose();
    paragraphShape.dispose();
    formatDialogs.dispose();
    characterQuick.dispose();
    shapeCopy.dispose();
    textColor.dispose();
    cellBlockValue.dispose();
    fontName.dispose();
    viewOptions.dispose();
    clipboard.dispose();
    sourcePolicyNotice.dispose();
    observedNotice.dispose();
    normalizationNotice.dispose();
    strictLayoutSave.dispose();
    savePolicy.dispose();
    shell.destroy();
    await editor.dispose();
    throw error;
  }
  // Prepare code after mounting; no document/session/worker exists until open.
  // Failed preparation is evicted by the factory and the real open can retry.
  void runtimeFactory.preload().catch(() => {});
  void handover
    .receive()
    .then(async (found) => {
      if (!found || closed) return;
      await openFile(new File([found.bytes], found.name));
      if (found.unsaved && !closed) carryUnsaved(editor.getEditorState().documentId);
    })
    .catch(reportError);
  return {
    editor,
    openFixture,
    refreshFixtures,
    shortcuts,
    async dispose() {
      if (closed) return;
      closed = true;
      saveAbort.abort();
      pageEvents.abort();
      cellSplit.dispose();
      inlineObjectInsert.dispose();
      hyperlink.dispose();
      imageInsert.dispose();
      noteInsert.dispose();
      controlInsert.dispose();
      bookmark.dispose();
      documentProperties.dispose();
      masterPage.dispose();
      contents.dispose();
      checkBulletClick.dispose();
      dropCap.dispose();
      crossReference.dispose();
      refreshFields.dispose();
      navigation.dispose();
      outline.dispose();
      noteDelete.dispose();
      chartData.dispose();
      equation.dispose();
      documentInsert.dispose();
      formatting.dispose();
      cancelFixtureRefresh();
      const drained = admission.dispose();
      stopSelectionPresentation();
      presentationRefresh.dispose();
      pageRuler?.dispose();
      marginRuler?.dispose();
      tabRuler?.dispose();
      unsubscribePages();
      unsubscribeObjectSelection();
      for (const stop of stopObjectPropertiesControls.splice(0)) stop();
      unsubscribeObjects();
      unsubscribe();
      headless?.dispose();
      shortcuts?.dispose();
      contextMenu?.close();
      textTools.dispose();
      symbols.dispose();
      generatedTableGrid.dispose();
      tableCellProperties.dispose();
      createdCellProperties.dispose();
      tableCellAppearance.dispose();
      tableInsert.dispose();
      objectLook.dispose();
      objectProperties.dispose();
      drawingProperties.dispose();
      hwp5EquationColor.dispose();
      hwpxEquationColor.dispose();
      hwpxDrawingFillColor.dispose();
      hwp5DrawingFillColor.dispose();
      drawingOutlineWidth.dispose();
      drawingOutlineStyle.dispose();
      hwpxDrawingOutlineColor.dispose();
      hwp5DrawingOutlineColor.dispose();
      chartProperties.dispose();
      hwp5ChartProperties.dispose();
      pageSettingsTool.dispose();
      pageRestartTool.dispose();
      paragraphBullet.dispose();
      paragraphStyle.dispose();
      paragraphNumber.dispose();
      paragraphMove.dispose();
      paragraphShape.dispose();
      formatDialogs.dispose();
      characterQuick.dispose();
      shapeCopy.dispose();
      textColor.dispose();
      cellBlockValue.dispose();
      fontName.dispose();
      viewOptions.dispose();
      clipboard.dispose();
      sourcePolicyNotice.dispose();
      observedNotice.dispose();
      normalizationNotice.dispose();
      strictLayoutSave.dispose();
      savePolicy.dispose();
      try {
        await host?.dispose();
        await drained;
      } finally {
        try {
          await editor.dispose();
        } finally {
          shell.destroy();
        }
      }
    },
  };
}
