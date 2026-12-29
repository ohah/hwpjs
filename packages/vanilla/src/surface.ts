// @ts-ignore Current Canvas line metrics for a trailing picture in a source cell.
import { cellEndPictureSpace } from '../../../web/preview/cell-squeeze-flow.mjs';
// @ts-ignore Shared exact direct stroke inventory.
import { createDirectStrokeDrawingQuery } from '../../../web/preview/drawing-stroke-selection.mjs';
// @ts-ignore Shared reads of the pages under the text.
import { masterPageReader } from '../../../web/preview/master-page-underlay.mjs';
// @ts-ignore Shared completed rectangle-outline paint witness.
import { paintedBareRectangleOutline } from '../../../web/preview/object-selection-paint.mjs';
// @ts-ignore Existing completed fill frame and exact brush projection.
import { paintedBareDrawingSolidFill } from '../../../web/preview/drawing-solid-fill.mjs';
import { createChartResizeControls } from './chart-resize-controls.ts';
import { countedPage, type NumberedPage } from './page-count.ts';
import { createDrawingGesture } from './drawing-gesture.ts';
import { createObjectParts } from './object-parts.ts';
import { objectLocked } from '../../../web/preview/object-details.mjs';
import type { CanvasObjectTarget } from './object-activation.ts';
import type {
  DrawingGestureEnd,
  DrawnShape,
  NewDrawingKind,
  PageAreaKind,
  BodyPlace,
  PageAreaPlace,
} from './new-drawing.ts';
import {
  drawingCenter,
  pageAreaPlace,
  pageOpening,
} from '../../../web/preview/new-drawing-placement.mjs';
// @ts-ignore 렌더러와 같은 줄 상자 규칙이다.
import { rowItemBox, rowLeft, rowTop } from '../../../web/preview/row-geometry.mjs';
import { listenToDesk } from './desk-pointer.ts';
// @ts-ignore Canonical current chart owner lookup.
import { currentHwp5ChartTarget } from '../../../web/preview/hwp5-chart-resources.mjs';
import { imageInsertProjectionAllowed } from '../../../js/live-image-insertion.mjs';
import {
  HWP5_CHART_CREATE_PROFILE,
  supportsHwp5ChartCreateProfile,
} from '../../../js/hwp5-chart-create-profiles.mjs';
import { captureCreatedCellClipboard } from './created-cell-clipboard.ts';
import type { PictureSelectionCapture } from '../../../web/preview/picture-selection-capture.mjs';
import { displayDocumentParagraph } from '../../../js/document-text-coordinates.mjs';
import { paragraphRows } from '../../../js/paragraph-rows.mjs';
import { createDocumentTextReadPermit } from './document-text-read-permit.ts';
import {
  createCellBlockEditor,
  type TableResize,
  type CellBlockEdit,
  type CellBlockPlace,
  type CellBlockReach,
} from './cell-block-edit.ts';
import { createCellBlockFormatting } from './cell-block-formatting.ts';
import { prepareDocumentTextReadView } from './document-text-read-view.ts';
import { readNativeReadSourceEvidence } from '@hwpjs/core/_internal/native-read-source';
import { captureDocumentTextCaret } from './document-text-caret.ts';
import { createObjectPropertiesControls } from './object-properties-controls.ts';
import {
  createSurfacePictureResizeControls,
  type SurfaceAnchoredPictureRead,
} from './picture-resize-controls.ts';
// @ts-ignore Uses the existing certified H5 record/HX site selector without guessing.
import {
  anchoredPictureResizeSelector,
  anchoredPictureResizeDisplayTarget,
  isInlineResizePicture,
} from '../../../web/preview/picture-resize-target.mjs';
import { createObjectClipboard, type SelectedObjectClipboard } from './object-clipboard.ts';
import {
  createObjectSelection,
  objectPlace,
  selectedObjectMark,
  inlineObjectPlace,
  type SelectedObjectMark,
  bindObjectSelectionEvents,
  equalTarget,
  type CanvasObjectPropertiesRequest,
  type CanvasSelectedObject,
} from './object-selection.ts';
import { createInlineObjectMove, type TextPlace } from './inline-object-move.ts';
import { createTableBorderDrag } from './table-border-drag.ts';
import { createTextDrag } from './text-drag.ts';
import { createTouchGestures } from './touch-gestures.ts';
import { createReadingText, paragraphsBetween } from './reading-text.ts';
import { paragraphRuler, rulerTabs, type CanvasParagraphRuler } from './paragraph-ruler.ts';
// @ts-ignore Pure rules shared with their tests.
import { floatingObjects, groupAround } from '../../../web/preview/object-arrangement.mjs';
import { rewrittenFrame } from '../../../web/preview/object-frame.mjs';
import {
  createObjectArrangement,
  type HeldObjects,
  type ObjectAlignment,
  type ObjectChange,
} from './object-arrangement.ts';
import { selectDocumentTextObservation } from './document-text-selection.ts';
// @ts-ignore Pure place rules shared with their tests.
import { placeAfterRemoval } from '../../../web/preview/object-drop-place.mjs';
// @ts-ignore Pure HTML of a copied object.
import { markObject } from '../../../web/preview/object-clipboard-html.mjs';
// @ts-ignore Shared direct range namespace/unique generated-owner admission.
import { textRangeTarget } from '../../../web/preview/text-range-target.mjs';
// @ts-ignore Existing client/scroll/scale projection, never a synthetic hit target.
import { canvasDocumentPoint } from '../../../web/preview/canvas-pointer-coordinates.mjs';
import { bindObjectActivation, type CanvasObjectActivation } from './object-activation.ts';
import {
  DELETE_ORIGINAL_TABLE_COMMAND,
  deleteChartObject,
  createHwpxPictureDeletionEditor,
  createHwp5PictureDeletionEditor,
  createHwpxDrawingDeletionEditor,
  createHwpxEquationDeletionEditor,
  createHwp5EquationDeletionEditor,
  createHwp5DrawingDeletionEditor,
  type CommandResult,
  isChartObjectDeletionAvailable,
  planCellAppearanceSelection,
} from '@hwpjs/core';
// @ts-ignore The width plan shared with Core and the Worker is a JavaScript module.
import { sourceTableCellWidthPlan } from '../../../web/preview/source-table-cell-width.mjs';
// @ts-ignore The shared selection geometry is a JavaScript module.
import { sourceTableBlockRectangle } from '../../../web/preview/source-table-cell-band.mjs';
import { openPrintPreview } from '../../../web/preview/print-preview-dialog.mjs';
import { capturePrintPages } from '../../../web/preview/host-print.mjs';
import {
  atomicPatchNeedsCharacter,
  atomicPatchNeedsParagraph,
  atomicRangePatch,
  atomicRangeUnavailable,
  prepareAtomicRangeRequest,
  queryAtomicRange,
} from '../../../web/preview/range-atomic-formatting.mjs';
import {
  captureFormattingRangeBinding,
  formattingRangeBindingMatches,
  formattingRangeSelectors,
} from '../../../web/preview/range-formatting-binding.mjs';
// @ts-ignore 실제 현재 geometry의 기존 판정을 재사용한다.
import { caretGeometry } from '../../../web/preview/text-geometry.mjs';
// @ts-ignore 같은 Native 모델에서 발생한 metadata 관측만 기존 규칙으로 허용한다.
import { sameHistoryModelObservation } from '../../../web/preview/history-model-readiness.mjs';
// @ts-ignore 글꼴 언어 순서는 기존 단일 출처를 재사용한다.
import { FONT_LANGUAGES } from '../../../js/font-face-identity.mjs';
// @ts-ignore 정규화된 현재 범위의 읽기 전용 관측을 공유한다.
import { rangeFormattingObservation } from '../../../web/preview/range-formatting-observation.mjs';
// @ts-ignore 기존 현재 범위와 UTF16·소유자 검증을 재사용한다.
import { paragraphSelectionRanges } from '../../../web/preview/paragraph-selection.mjs';
import {
  HOST_EPOCH_KEYS,
  createHostEpochReaders,
} from '../../../web/preview/host-epoch-readers.mjs';
import {
  readGeometryProjection,
  readNativeGeometryEvidence,
} from '@hwpjs/core/_internal/native-geometry';
// Existing renderer/input remain the single implementation; the package build bundles these sources.
// @ts-ignore existing canonical JavaScript source
import { createSurfaceRenderer } from '../../../web/preview/renderer.mjs';
// @ts-ignore existing canonical JavaScript source
import { createCanvasEditor } from '../../../web/preview/canvas-editor.mjs';
import type { HeadlessEditor } from '@hwpjs/core';
import type { InputSurfaceHooks, InputSurfaceLease } from '@hwpjs/core';
import type { SelectionTarget } from '@hwpjs/core';
import type { ObjectGeometrySelector, ObjectOrderPlace } from '@hwpjs/core';
import type { RuntimeMessage, RuntimeReply } from '@hwpjs/core';
import {
  SPLICE_TEXT_COMMAND,
  RESIZE_PICTURE_ANCHORED_COMMAND,
  getHistoryAvailability,
  getSelectionClipboard,
  createParagraphSelection,
  getSelectionFormatting,
} from '@hwpjs/core';
// Existing form controls use the same leased Native request bridge.
// @ts-ignore canonical JavaScript controls
import { createCheckBoxCanvasControls } from '../../../web/preview/checkbox-canvas-controls.mjs';
// @ts-ignore canonical JavaScript controls
import { createFormTextCanvasControls } from '../../../web/preview/form-text-canvas-controls.mjs';
import { createControlBridge } from './core-bridge.ts';
import { canvasSurfacePageFrame } from './page-frame.ts';
import { projectPageGeometry } from './page-geometry.ts';
import type { CanvasPageGeometry, CanvasPageStatus } from './page-geometry.ts';
import { firstVisiblePage, indexPageVisibility } from './page-visibility.ts';
// @ts-ignore Canonical owner projection shared with headless selection validation.
import { paragraphSelectionOwner } from '../../../web/preview/paragraph-selection.mjs';

export type SurfaceFormattingIntent =
  | {
      readonly kind: 'character-properties';
      readonly properties: {
        readonly size?: number;
        readonly bold?: boolean;
        readonly italic?: boolean;
      };
    }
  | { readonly kind: 'underline'; readonly underlineKind: 'none' | 'bottom' | 'center' | 'top' }
  | { readonly kind: 'strike'; readonly enabled: boolean }
  | { readonly kind: 'text-color'; readonly color: string }
  | {
      readonly kind: 'font-name';
      readonly language: import('@hwpjs/core').CharacterFontLanguage;
      readonly name: string;
    }
  | {
      readonly kind: 'font-id';
      readonly language: import('@hwpjs/core').CharacterFontLanguage;
      readonly fontId: number;
    }
  | { readonly kind: 'shade'; readonly color: string | null }
  | { readonly kind: 'outline'; readonly outlineKind: string }
  | {
      readonly kind: 'effect';
      readonly effect: string;
      readonly enabled: boolean;
      readonly exclusive?: boolean;
    }
  | {
      readonly kind: 'font-names';
      readonly names: Readonly<Record<import('@hwpjs/core').CharacterFontLanguage, string>>;
    }
  | { readonly kind: 'alignment'; readonly alignment: string }
  /** 글자 모양·문단 모양 창에서 모은 변경을 선택한 문단 전체에 한 번에 적용한다. */
  | {
      readonly kind: 'patch';
      readonly patch: import('@hwpjs/core').FormattingPatch;
      /** For chosen cells: undo and redo take this change and the one before it together. */
      readonly undoWithPrevious?: true;
    };
const ATOMIC_RANGE_INTENTS = ['alignment', 'font-names', 'patch'];
/** 이 변경이 글자 범위와 문단 가운데 무엇을 대상으로 하는가. */
const intentScope = (intent: SurfaceFormattingIntent): readonly [boolean, boolean] =>
  intent.kind === 'patch'
    ? [atomicPatchNeedsCharacter(intent.patch), atomicPatchNeedsParagraph(intent.patch)]
    : [intent.kind === 'font-names', intent.kind === 'alignment'];
type HostEditor = HeadlessEditor & {
  acquireInputSurface(hooks: InputSurfaceHooks): InputSurfaceLease;
  readResource(
    message: RuntimeMessage,
    token?: ReturnType<HeadlessEditor['getEditorState']>['token'],
  ): Promise<RuntimeReply>;
};
export interface CanvasDisplayOptions {
  readonly paragraphMarks: boolean;
  /** 공백·검증된 탭·강제 줄바꿈의 화면 전용 표시입니다. */
  readonly formattingMarks?: boolean;
  /** 화면 전용 표 셀 경계 안내선. 저장·인쇄 서식에는 포함하지 않습니다. */
  readonly showTableGrid?: boolean;
  /** 원본에서 선 없음으로 확인된 표 셀 경계를 화면에서 표시합니다. */
  readonly showTransparentTableLines?: boolean;
}
export interface CanvasSurfaceEnvironment extends Record<string, any> {
  /** 측정 함수 내부 의미가 바뀌기 전에 새 frozen 빈 객체를 반환해야 합니다. */
  geometryMeasurementEpoch?: () => Readonly<Record<string, never>>;
  /** Optional host promise: rotate this frozen empty opaque token before resource bytes,
   * reader/decoder policy, or hidden same-function provider state changes.
   * Missing/invalid tokens retain ordinary refresh. This never grants Native authority.
   */
  resourceProviderEpoch?: () => Readonly<Record<string, never>>;
}
export type CanvasParagraphHeadingResult =
  | Readonly<{ state: 'available'; kind: 'none'; text: '' }>
  | Readonly<{
      state: 'available';
      kind: 'bullet';
      text: string;
      provenance: 'hwp5-docinfo' | 'hwpx-header';
    }>
  | Readonly<{
      state: 'available';
      kind: 'number' | 'outline';
      text: string;
      provenance: 'hwp5-numbering' | 'hwpx-numbering';
    }>
  | Readonly<{
      state: 'unavailable';
      reason:
        | 'surface-detached'
        | 'editor-not-ready'
        | 'input-pending'
        | 'scene-not-current'
        | 'no-caret'
        | 'caret-not-observed'
        | 'heading-not-observed'
        | 'numbering-not-computed'
        | 'unsupported-bullet';
    }>;
export type CanvasPageTextKind = 'body' | 'table' | 'textbox' | 'caption';
export type CanvasPageTextFilter = Readonly<{ include: readonly CanvasPageTextKind[] }>;
export type CanvasPageTextIssue = Readonly<{
  code:
    | 'incomplete-source-coverage'
    | 'unknown-text-ownership'
    | 'unplaced-text'
    | 'invalid-text-range'
    | 'unknown-text-geometry'
    | 'clipped-text'
    | 'ambiguous-reading-order';
  kind?: CanvasPageTextKind;
}>;
export type CanvasPageTextResult =
  | Readonly<{
      state: 'available';
      pageIndex: number;
      pageCount: number;
      section: number;
      text: string;
      coverage: 'complete' | 'partial';
      issues: readonly CanvasPageTextIssue[];
    }>
  | Readonly<{
      state: 'unavailable';
      reason:
        | 'surface-detached'
        | 'editor-not-ready'
        | 'input-pending'
        | 'scene-not-current'
        | 'invalid-page-index'
        | 'invalid-filter'
        | 'unknown-scene'
        | 'incomplete-scene'
        | 'unknown-physical-page-identity'
        | 'unknown-text-ownership'
        | 'page-out-of-range'
        | 'scene-budget-exceeded';
    }>;

/** A cell by its row and column, in a table of the file or in one made in this session. */
export type TableCellPlace = Readonly<{
  section: number;
  /** Its order among the tables of the section. */
  table?: number;
  identity?: string;
  row: number;
  column: number;
  rowSpan?: number;
  columnSpan?: number;
}>;
export interface CanvasSurfaceOptions {
  root: HTMLElement;
  editor: HostEditor;
  environment?: CanvasSurfaceEnvironment;
  onStatus?: (message: string) => void;
}
export type CanvasPrintAvailability = Readonly<
  | { available: true }
  | { available: false; reason: 'detached' | 'unsupported' | 'not-ready' | 'busy' }
>;
export interface CanvasPrintPreview {
  /** Settles when the preview is closed, after focus went back to where it was opened. */
  readonly closed: Promise<void>;
  readonly close: () => void;
  readonly ready: Promise<boolean>;
}
export interface CanvasPrintPreviewOptions {
  filename?: string;
}
export interface CanvasPrintRasterOptions {
  signal?: AbortSignal;
  scale?: number;
}
export interface CanvasPrintRasterPage {
  readonly ordinal: number;
  readonly section: number;
  readonly widthCssPx: number;
  readonly heightCssPx: number;
  readonly pixelWidth: number;
  readonly pixelHeight: number;
  readonly png: Blob;
}
export interface CanvasPrintRasterJob {
  readonly kind: 'paginated-canvas-print-pages';
  readonly token: import('@hwpjs/core').StateToken;
  /** The requested scale, or a smaller one when a long document needs it. */
  readonly scale: number;
  readonly encoding: 'png';
  /** The pages come from the screen painter, because no print check covers some object. */
  readonly asShown?: boolean;
  /** Objects that appear as an empty box. Present together with `asShown`. */
  readonly undrawnObjects?: number;
  readonly pages: readonly CanvasPrintRasterPage[];
  readonly statistics: Readonly<{
    totalPixels: number;
    maxPagePixels: number;
    sceneVisits?: number;
  }>;
}

export function createCanvasSurface({
  root,
  editor,
  environment = {},
  onStatus = () => {},
}: CanvasSurfaceOptions) {
  if (!root?.ownerDocument) throw Error('InvalidSurfaceRoot');
  if (typeof editor.acquireInputSurface !== 'function' || typeof editor.readResource !== 'function')
    throw Error('SurfaceCorePortUnavailable');
  const doc = root.ownerDocument,
    realm = doc.defaultView;
  if (!realm) throw Error('SurfaceRealmUnavailable');
  const container = doc.createElement('div'),
    viewport = doc.createElement('div');
  const stage = doc.createElement('div');
  stage.style.cssText = 'position:relative;width:max-content;min-width:100%';
  const canvas = doc.createElement('canvas'),
    spacer = doc.createElement('div'),
    input = doc.createElement('textarea');
  container.dataset.hwpjsSurface = '';
  viewport.style.cssText = 'position:relative;overflow:auto;width:100%;height:100%;min-height:0';
  container.style.cssText = 'height:100%;position:relative';
  canvas.style.cssText =
    'position:sticky;top:0;left:0;display:block;touch-action:pan-x pan-y;' +
    'user-select:none;-webkit-user-select:none;-webkit-touch-callout:none';
  spacer.style.cssText = 'pointer-events:none';
  // Keep the IME target in place without tinting the paper or table borders.
  input.style.cssText =
    'position:absolute;opacity:0.01;background:transparent;width:2px;resize:none;overflow:hidden;padding:0;border:0';
  input.setAttribute('aria-label', '문서 본문 입력');
  input.dataset.hwpjsDocumentInput = '';
  input.spellcheck = false;
  input.maxLength = 4194304;
  input.tabIndex = -1;
  canvas.tabIndex = 0;
  input.style.pointerEvents = 'none';
  stage.append(canvas, spacer, input);
  viewport.append(stage);
  container.append(viewport);
  root.append(container);
  const outputLifetime = new AbortController();
  let closed = false,
    renderer: any,
    direct: any,
    lease: InputSurfaceLease | undefined;
  let frameObserver: ResizeObserver | undefined;
  let unsubscribe: (() => void) | undefined,
    bridge: ReturnType<typeof createControlBridge> | undefined;
  let createdCellCutReceipt:
    | {
        before: ReturnType<HeadlessEditor['getEditorState']>;
        observed?: ReturnType<HeadlessEditor['getEditorState']>;
        invalid: boolean;
        reset(state: ReturnType<HeadlessEditor['getEditorState']>): void;
      }
    | undefined;
  let displayed = '',
    selectionKey = '',
    observedStateVersion = -1;
  let checkBoxControls: any, formTextControls: any;
  let chartResizeControls: ReturnType<typeof createChartResizeControls> | undefined;
  let inlineObjectMove: ReturnType<typeof createInlineObjectMove> | undefined;
  let tableBorderDrag: ReturnType<typeof createTableBorderDrag> | undefined;
  let textDrag: ReturnType<typeof createTextDrag> | undefined;
  let touchGestures: ReturnType<typeof createTouchGestures> | undefined;
  let readingText: ReturnType<typeof createReadingText> | undefined;
  let objectArrangement: ReturnType<typeof createObjectArrangement> | undefined;
  let objectParts: ReturnType<typeof createObjectParts> | undefined;
  let pictureResizeControls: ReturnType<typeof createSurfacePictureResizeControls> | undefined;
  let documentReadPermit: ReturnType<typeof createDocumentTextReadPermit> | undefined;
  let nonTextHistoryAdmissionReady = false;
  let nonTextHistoryPending: object | undefined;
  let extendTable: (() => Promise<boolean>) | undefined;
  let indentParagraphs: ((outdent: boolean) => Promise<boolean>) | undefined;
  let hangParagraph: ((offset: number, firstLine: boolean) => Promise<boolean>) | undefined;
  let nonTextSelectionProjection: ReturnType<HeadlessEditor['getEditorState']> | undefined;
  type ObjectSceneState = ReturnType<HeadlessEditor['getEditorState']>;
  const objectSelectionListeners = new Set<() => void>();
  let objectSelection: ReturnType<typeof createObjectSelection<ObjectSceneState>> | undefined;
  let committingObjectState: ObjectSceneState | undefined;
  let nonTextHistoryTask: Promise<void> = Promise.resolve();
  let activeHistoryAcknowledgement: ReturnType<HeadlessEditor['getEditorState']> | undefined;
  let deferredTypingAcknowledgement: ReturnType<HeadlessEditor['getEditorState']> | undefined;
  let selectionPublication: Promise<unknown> = Promise.resolve();
  const publishedSelections = new Set<string>();
  let historySelectionPublication:
    | { state: ReturnType<HeadlessEditor['getEditorState']>; target: SelectionTarget }
    | undefined;
  let formattingReceipt:
    | { kind: string; result: import('@hwpjs/core').CommandResult | null }
    | undefined;
  const formattingTasks = new Set<Promise<unknown>>();
  const isOutputInputSettled = () =>
    !closed &&
    direct?.settled() === true &&
    bridge?.busy() === false &&
    !nonTextHistoryPending &&
    formattingTasks.size === 0;
  const trackFormattingTask = <T>(task: Promise<T>): Promise<T> => {
    formattingTasks.add(task);
    void task.then(
      () => formattingTasks.delete(task),
      () => formattingTasks.delete(task),
    );
    return task;
  };
  const outsideEdits = new Set<Promise<unknown>>();
  let releaseTyping: (() => void) | undefined, typingHeld: Promise<void> | undefined;
  /**
   * What is typed right behind a command waits for it. A command of several edits places its caret
   * or starts the next edit when one ends, so the typing goes on once a caret is there.
   */
  const holdTyping = (edit: Promise<unknown>) => {
    if (closed) return;
    if (!outsideEdits.size) {
      // Another command may have begun before the last one let the typing go.
      releaseTyping?.();
      typingHeld = new Promise<void>((resolve) => (releaseTyping = resolve));
      direct?.holdInput?.(typingHeld);
    }
    outsideEdits.add(edit);
    const goOn = (turn: number) => {
      if (outsideEdits.size) return;
      const waits = direct?.awaitsCaret?.() === true && !objectSelection?.current();
      if (closed || turn >= 30 || !waits) releaseTyping?.();
      else setTimeout(goOn, 16, turn + 1);
    };
    const ended = () =>
      setTimeout(() => {
        outsideEdits.delete(edit);
        goOn(0);
      }, 0);
    void edit.then(ended, ended);
  };
  let formattingPreparation: object | undefined;
  let atomicProfile:
    | {
        documentId: string | null;
        generation: number;
        format: unknown;
        pending: boolean;
        alignment: string | null;
        fonts: string | null;
        shape: string | null;
      }
    | undefined;
  let atomicProfileTask: Promise<unknown> = Promise.resolve();
  let explicitClearPending: ReturnType<HeadlessEditor['getEditorState']> | undefined;
  const status = (message: string) => {
    if (!closed) onStatus(message);
  };
  const note = {
    set textContent(value: string) {
      status(value);
    },
  };
  const pageStatusListeners = new Set<() => void>();
  let pageStatusPending = false,
    lastPageStatus = '';
  let indexedPages: unknown;
  let pageVisibility: ReturnType<typeof indexPageVisibility>;
  let visiblePageCache:
    | {
        pages: unknown;
        top: number;
        height: number;
        left: number;
        width: number;
        current: number | null;
      }
    | undefined;
  function getPageStatus(): CanvasPageStatus | null {
    if (closed) return null;
    const state = editor.getEditorState();
    const key = `${state.documentId}:${state.generation}:${state.operationRevision}:${state.viewRevision}`;
    if (!lease?.isActive() || state.status !== 'ready' || key !== displayed) return null;
    // Page geometry belongs to the layout, so a scroll-only repaint does not invalidate it.
    const frame = renderer?.pageGeometryFrame();
    if (
      frame?.resourceDocument !== `${state.documentId}:${state.generation}` ||
      frame?.resourceEpoch !== `${state.documentId}:${state.generation}:${state.operationRevision}`
    )
      return null;
    const layout = frame.layout;
    if (layout?.state !== 'paginated' || !Array.isArray(layout.pages) || !layout.pages.length)
      return null;
    const pages = layout.pages;
    if (indexedPages !== pages) {
      indexedPages = pages;
      pageVisibility = indexPageVisibility(pages);
      visiblePageCache = undefined;
    }
    if (!pageVisibility) return null;
    const scale = renderer.viewScale();
    const stageBox = stage.getBoundingClientRect(),
      viewportBox = viewport.getBoundingClientRect();
    // The centered stage may have a different origin than the scroll viewport.
    // Use its actual screen origin rather than assuming logical x = scrollLeft / scale.
    const left = (viewportBox.left + (viewport.clientLeft ?? 0) - stageBox.left) / scale,
      top = viewport.scrollTop / scale,
      width = viewport.clientWidth / scale,
      height = viewport.clientHeight / scale;
    if (
      ![
        left,
        top,
        width,
        height,
        scale,
        left + width,
        top + height,
        stageBox.width,
        viewportBox.width,
        viewportBox.height,
      ].every(Number.isFinite) ||
      top < 0 ||
      width <= 0 ||
      height <= 0 ||
      scale <= 0 ||
      root.clientWidth <= 0 ||
      stageBox.width <= 0 ||
      viewportBox.width <= 0 ||
      viewportBox.height <= 0
    )
      return null;
    // First paper with positive intersection on BOTH viewport axes. Edge contact
    // and a viewport wholly in a gap have no current page.
    const cache = visiblePageCache;
    let current: number | null = cache?.current ?? null;
    if (
      !cache ||
      cache.pages !== pages ||
      cache.top !== top ||
      cache.height !== height ||
      cache.left !== left ||
      cache.width !== width
    ) {
      current = firstVisiblePage(pageVisibility, left, top, left + width, top + height);
      visiblePageCache = { pages, top, height, left, width, current };
    }
    const partial =
      layout.limited === true ||
      frame.content?.limited === true ||
      Boolean(frame.content?.window) ||
      layout.layoutScope === 'paragraph-window-fragment' ||
      layout.documentPageNumbersExact === false;
    return Object.freeze({
      current,
      total: partial ? null : layout.pages.length,
      partial,
      ...(layout.undrawnObjectCount > 0 && { undrawnObjects: layout.undrawnObjectCount }),
    });
  }
  function getPageGeometry(): CanvasPageGeometry | null {
    const status = getPageStatus();
    if (
      !status?.current ||
      root.clientWidth <= 0 ||
      viewport.clientHeight <= 0 ||
      !stage.getBoundingClientRect ||
      !viewport.getBoundingClientRect
    )
      return null;
    const page = renderer.pageGeometryFrame()?.layout?.pages?.[status.current - 1];
    const stageBox = stage.getBoundingClientRect(),
      viewportBox = viewport.getBoundingClientRect();
    if (stageBox.width <= 0 || viewportBox.width <= 0 || viewportBox.height <= 0) return null;
    return projectPageGeometry(
      page,
      status.current,
      status.partial,
      renderer.viewScale(),
      stageBox.left,
      viewportBox.left + viewport.clientLeft,
      viewport.clientWidth,
    );
  }
  function publishPageStatusListeners() {
    for (const listener of Array.from(pageStatusListeners)) {
      if (!pageStatusListeners.has(listener)) continue;
      try {
        listener();
      } catch {
        // Read-only observers must not interrupt lease cleanup or other observers.
      }
    }
  }
  function notifyPageStatus() {
    if (closed || !pageStatusListeners.size || pageStatusPending) return;
    pageStatusPending = true;
    void Promise.resolve().then(() => {
      pageStatusPending = false;
      if (closed) return;
      // Layout repaint completion can restore geometry after a document or layout change.
      const next = JSON.stringify([
        getPageStatus(),
        getPageGeometry(),
        displayed,
        viewport.scrollTop,
        viewport.scrollLeft,
        viewport.clientHeight,
        viewport.clientWidth,
      ]);
      if (next === lastPageStatus) return;
      lastPageStatus = next;
      publishPageStatusListeners();
    });
  }
  const alignFrame = (layout = renderer?.layout()) => {
    if (closed) return;
    const gutter = viewport.offsetWidth - viewport.clientWidth;
    const frame = canvasSurfacePageFrame(
      layout,
      root.clientWidth,
      renderer?.viewScale() ?? 1,
      Number.isFinite(gutter) ? Math.max(0, gutter) : 0,
    );
    // Scrollbars belong to the full host. Move only the document stage;
    // canvas and its absolute IME target continue to share one physical origin.
    const width = frame
      ? `${Math.max(frame.contentWidth, viewport.clientWidth - frame.marginLeft)}px`
      : 'max-content';
    const margin = frame ? `${frame.marginLeft}px` : '0px';
    if (stage.style.width !== width) stage.style.width = width;
    if (stage.style.marginLeft !== margin) stage.style.marginLeft = margin;
    stage.style.minWidth = frame ? '0px' : '100%';
    stage.style.overflow = frame ? 'clip' : 'visible';
  };
  const render = (state: ReturnType<HeadlessEditor['getEditorState']>) => {
    if (createdCellCutReceipt && state !== createdCellCutReceipt.before) {
      if (createdCellCutReceipt.observed && createdCellCutReceipt.observed !== state)
        createdCellCutReceipt.invalid = true;
      else createdCellCutReceipt.observed = state;
    }
    pictureResizeControls?.observeState(state);
    objectSelection?.observeState(state);
    if (closed || !renderer) return;
    // Only new observations may change the projection. Native acknowledgment
    // can repeat a snapshot the listener rendered, or arrive after a newer one.
    if (state.stateVersion <= observedStateVersion) return;
    observedStateVersion = state.stateVersion;
    chartResizeControls?.invalidate();
    // Invalidation may never repaint (loading/error/refresh-required or revoked
    // lease). Subscribers must observe null without waiting for a layout callback.
    notifyPageStatus();
    const key = `${state.documentId}:${state.generation}:${state.operationRevision}:${state.viewRevision}`;
    if (state.status === 'refresh-required') {
      renderer.suspendGeometryEvidence();
      input.readOnly = true;
      return;
    }
    if (state.status !== 'ready') {
      renderer.suspendGeometryEvidence();
      return;
    }
    const geometry = lease ? readGeometryProjection(lease, state) : undefined;
    if (key === displayed) {
      renderer.observeSourceState(state);
      renderer.setGeometryEvidence(geometry?.content, geometry?.evidence);
      // Public selection commands do not change document/view revisions.
      // Observe them without rebuilding the page layout or republishing the
      // selection which originated in this input surface.
      const selected = state.selection as SelectionTarget | null;
      const nextSelectionKey = JSON.stringify(selected ?? null);
      if (
        historySelectionPublication &&
        state.content === historySelectionPublication.state.content &&
        state.nativeHistoryRevision === historySelectionPublication.state.nativeHistoryRevision &&
        nextSelectionKey === JSON.stringify(historySelectionPublication.target)
      ) {
        selectionKey = nextSelectionKey;
        return;
      }
      // An earlier selection of this surface that arrives after a newer one is not a change from outside.
      if (publishedSelections.has(nextSelectionKey) && nextSelectionKey !== selectionKey) return;
      if (!nonTextHistoryPending && !bridge?.busy() && nextSelectionKey !== selectionKey) {
        selectionKey = nextSelectionKey;
        if (selected) {
          direct?.initializeCapabilities({
            ...(state.capabilities as object),
            historyRevision: state.nativeHistoryRevision,
            historyRevisions: state.nativeHistoryRevisions,
          });
          if (!direct?.selectTextRange(selected, { focusInput: false, selectionOrigin: 'core' }))
            status('선택한 텍스트의 화면 위치를 표시할 수 없습니다.');
        } else direct?.external({ kind: 'external-update', origin: 'core' });
      }
      return;
    }
    const changedDocument =
      displayed.split(':').slice(0, -2).join(':') !== key.split(':').slice(0, -2).join(':');
    if (changedDocument) {
      checkBoxControls?.message({ kind: 'load' });
      formTextControls?.message({ kind: 'load' });
      atomicProfile = undefined;
      // Reset the old projection without clearing the new document's Core selection.
      nonTextSelectionProjection = state;
      try {
        direct?.reset({ selectionOrigin: 'core' });
      } finally {
        nonTextSelectionProjection = undefined;
      }
      renderer.clear();
      selectionKey = '';
    }
    const retained = state.selection ? (state.selection as SelectionTarget) : undefined;
    const externalUpdate = Boolean(
      !nonTextHistoryPending && !retained && !changedDocument && displayed && !bridge?.busy(),
    );
    if (externalUpdate) {
      direct?.external({ kind: 'external-update', origin: 'core' });
    }
    displayed = key;
    checkBoxControls?.message({ kind: 'snapshot', content: state.content });
    formTextControls?.message({ kind: 'enable', ...(state.capabilities as object) });
    formTextControls?.message({ kind: 'snapshot', content: state.content });
    renderer.show(geometry?.content ?? state.content, {
      sourceState: state,
      geometryEvidence: geometry?.evidence,
      preserveScroll: !changedDocument,
      resourceEpoch: `${state.documentId}:${state.generation}:${state.operationRevision}`,
      resourceDocument: `${state.documentId}:${state.generation}`,
      // 같은 문서의 splice 대기 중 투영 계산을 유예합니다. snapshot의 ACK 귀속 판정은 아닙니다.
      deferLayout:
        !changedDocument && ['splice', 'undo', 'redo'].includes(bridge?.pendingKind() ?? ''),
    });
    if (!nonTextHistoryPending && retained && lease?.isActive() && !bridge?.busy()) {
      direct?.initializeCapabilities({
        ...(state.capabilities as object),
        historyRevision: state.nativeHistoryRevision,
        historyRevisions: state.nativeHistoryRevisions,
      });
      if (changedDocument) nonTextSelectionProjection = state;
      try {
        if (!direct?.selectTextRange(retained, { focusInput: false, selectionOrigin: 'core' }))
          direct?.external({ kind: 'external-update', origin: 'core' });
      } finally {
        if (changedDocument) nonTextSelectionProjection = undefined;
      }
    }
    // Resetting an external projection must adopt its actual Native revision.
    // Otherwise the next input's pre-edit bookmark is filed under the old revision.
    if (changedDocument || externalUpdate)
      direct?.initializeCapabilities({
        ...(state.capabilities as object),
        historyRevision: state.nativeHistoryRevision,
        historyRevisions: state.nativeHistoryRevisions,
      });
    if (externalUpdate) createdCellCutReceipt?.reset(state);
  };
  // Remember dialog entry/exit even when a caller checks only after it has closed.
  let sourceGridModalEpoch = 0;
  const sourceGridDialogEvent = (event: Event) => {
    if ((event.target as Element | null)?.tagName === 'DIALOG') sourceGridModalEpoch++;
  };
  doc.addEventListener?.('beforetoggle', sourceGridDialogEvent, true);
  const sourceGridDialogRecords = (records: MutationRecord[]) => {
    for (const record of records) {
      const dialog = (node: Node) =>
        node.nodeType === 1 &&
        ((node as Element).tagName === 'DIALOG' || (node as Element).querySelector?.('dialog'));
      if (
        (record.type === 'attributes' && (record.target as Element).tagName === 'DIALOG') ||
        [...record.addedNodes, ...record.removedNodes].some(dialog)
      )
        sourceGridModalEpoch++;
    }
  };
  const sourceGridModalObserver =
    realm.MutationObserver && doc.documentElement
      ? new realm.MutationObserver(sourceGridDialogRecords)
      : undefined;
  sourceGridModalObserver?.observe(doc.documentElement, {
    subtree: true,
    attributes: true,
    attributeFilter: ['open'],
    childList: true,
  });
  const sourceGridModalRevision = () => {
    sourceGridDialogRecords(sourceGridModalObserver?.takeRecords() ?? []);
    return sourceGridModalEpoch;
  };
  const objectActivation = bindObjectActivation({
    prepare: (event) => {
      const point = canvasDocumentPoint(
        event,
        canvas.getBoundingClientRect(),
        viewport.scrollTop,
        renderer?.viewScale() ?? 1,
        viewport.scrollLeft,
      );
      return objectSelection?.prepareDoubleClick({ trusted: event.isTrusted, ...point });
    },
    canvas,
    viewport,
    renderer: {
      viewScale: () => renderer?.viewScale() ?? 1,
      isPaintedFrameCurrent: () => renderer?.isPaintedFrameCurrent() === true,
      objectAtLogicalPoint: (x, y) => renderer?.objectAtLogicalPoint(x, y) ?? null,
    },
    enter: (target, point) => objectParts?.openGroup(target, [point.x, point.y]) === true,
    capture() {
      if (
        closed ||
        nonTextHistoryPending ||
        !lease?.isActive() ||
        bridge?.busy() ||
        !direct?.settled() ||
        modalOpen()
      )
        return undefined;
      const state = editor.getEditorState();
      const frame = renderer?.paintedFrame();
      const key = `${state.documentId}:${state.generation}:${state.operationRevision}:${state.viewRevision}`;
      return state.status === 'ready' &&
        observedStateVersion === state.stateVersion &&
        key === displayed &&
        frame?.resourceDocument === `${state.documentId}:${state.generation}` &&
        frame?.resourceEpoch ===
          `${state.documentId}:${state.generation}:${state.operationRevision}`
        ? state
        : undefined;
    },
    current: (state) =>
      !closed &&
      !nonTextHistoryPending &&
      lease?.isActive() === true &&
      editor.getEditorState() === state &&
      observedStateVersion === state.stateVersion,
    onError: (error) => status(`개체 정보 창을 열지 못했습니다: ${String(error)}`),
  });
  // No generic target is selected until the direct controller
  // commits its UX mode and this host receives its own Core clear + current paint.
  const captureObjectScene = () => {
    if (
      closed ||
      nonTextHistoryPending ||
      !lease?.isActive() ||
      bridge?.busy() ||
      !direct?.settled() ||
      modalOpen() ||
      !renderer?.isPaintedFrameCurrent()
    )
      return null;
    const state = editor.getEditorState(),
      frame = renderer.paintedFrame();
    const key = `${state.documentId}:${state.generation}:${state.operationRevision}:${state.viewRevision}`;
    if (
      state.status !== 'ready' ||
      state.historyRecoveryRequired ||
      state.nativeHistoryStats?.poisoned === true ||
      observedStateVersion !== state.stateVersion ||
      key !== displayed ||
      frame?.resourceDocument !== `${state.documentId}:${state.generation}` ||
      frame?.resourceEpoch !==
        `${state.documentId}:${state.generation}:${state.operationRevision}` ||
      !state.content ||
      typeof state.content !== 'object'
    )
      return null;
    return Object.freeze({
      state,
      lease,
      frame,
      source: state.content,
      modalRevision: sourceGridModalRevision(),
    });
  };
  const objectHostFocused = () =>
    ((canvas.getRootNode() as Document | ShadowRoot).activeElement ?? doc.activeElement) === canvas;
  function captureSelectedDrawingStroke(edit: 'color' | 'width' | 'style') {
    const scene = captureObjectScene();
    const selection = objectSelection?.current();
    const content = scene?.source as
      | {
          format?: string;
          hwpxDrawingOutlineColorAvailable?: boolean;
          hwp5DrawingOutlineColorAvailable?: boolean;
          hwp5DrawingOutlineWidthAvailable?: boolean;
          hwpxDrawingOutlineWidthAvailable?: boolean;
          hwp5DrawingOutlineStyleAvailable?: boolean;
          hwpxDrawingOutlineStyleAvailable?: boolean;
        }
      | undefined;
    if (!scene || !content) return null;
    const format = content.format;
    const supported = {
      width:
        format === 'hwp5'
          ? content.hwp5DrawingOutlineWidthAvailable
          : content.hwpxDrawingOutlineWidthAvailable,
      style:
        format === 'hwp5'
          ? content.hwp5DrawingOutlineStyleAvailable
          : content.hwpxDrawingOutlineStyleAvailable,
      color:
        format === 'hwp5'
          ? content.hwp5DrawingOutlineColorAvailable
          : content.hwpxDrawingOutlineColorAvailable,
    };
    if (
      supported[edit] !== true ||
      (format !== 'hwpx' && format !== 'hwp5') ||
      selection?.target.kind !== 'drawing' ||
      !renderer.isObjectSelectionPainted(selection.target)
    )
      return null;
    const target = selection.target;
    const line = createDirectStrokeDrawingQuery(content).get(target.section, target.drawingNode);
    const paintedDirectLine =
      line?.row.primitive === 'line' &&
      line.row.source.state === 'located' &&
      line.row.source.stroke?.width > 0 &&
      [1, 2, 3, 4, 5].includes(line.row.source.stroke.style);
    if (
      !paintedDirectLine &&
      (edit !== 'color' ||
        !paintedBareRectangleOutline(content, scene.frame?.rectangleOutlinePaints, target))
    )
      return null;
    return {
      format,
      token: selection.token,
      target,
      current: () =>
        !closed &&
        lease === scene.lease &&
        scene.lease.isActive() &&
        canvas.isConnected &&
        editor.getEditorState() === scene.state,
    } as const;
  }
  const objectContextMenus = new Map<HTMLElement, () => boolean>();
  const chartDeletionAvailable = () =>
    !closed && isChartObjectDeletionAvailable(editor.getEditorState());
  const hxPictureDeletion = createHwpxPictureDeletionEditor(editor);
  const h5PictureDeletion = createHwp5PictureDeletionEditor(editor);
  const hxEquationDeletion = createHwpxEquationDeletionEditor(editor);
  const h5EquationDeletion = createHwp5EquationDeletionEditor(editor);
  const hxDrawingDeletion = createHwpxDrawingDeletionEditor(editor);
  const h5DrawingDeletion = createHwp5DrawingDeletionEditor(editor);
  type SelectedDeletionOperation = 'picture-delete' | 'drawing-delete' | 'equation-delete';
  type QualifiedObjectDeletion = {
    current(): boolean;
    apply(): Promise<CommandResult>;
    release(): Promise<unknown>;
  };
  let objectDeleteOffer: {
    selection: CanvasSelectedObject;
    operation: SelectedDeletionOperation;
    current(): boolean;
    qualified?: QualifiedObjectDeletion;
    /** Native does not delete this object by name, so its mark in the text goes instead. */
    mark?: SelectedObjectMark;
  } | null = null;
  // The picture a dragged handle is resizing; its reply arrives through the control bridge.
  let inlineResizeSelection: CanvasSelectedObject | null = null;
  let objectDeletePending: {
    operation: SelectedDeletionOperation;
    current(): boolean;
  } | null = null;
  function releaseObjectDelete(capture: QualifiedObjectDeletion) {
    void capture.release().catch(() => {});
  }
  function clearObjectDeleteOffer() {
    const qualified = objectDeleteOffer?.qualified;
    objectDeleteOffer = null;
    if (qualified) releaseObjectDelete(qualified);
  }
  async function qualifyObjectDelete<Target, Capture>(
    port: {
      capture(
        target: Target,
        token: CanvasSelectedObject['token'],
        current: () => boolean,
      ): Promise<Capture>;
      current(capture: Capture): boolean;
      apply(capture: Capture): Promise<CommandResult>;
      release(capture: Capture): Promise<unknown>;
    },
    target: Target,
    selection: CanvasSelectedObject,
    current: () => boolean,
  ): Promise<QualifiedObjectDeletion> {
    const capture = await port.capture(target, selection.token, current);
    return {
      current: () => port.current(capture),
      apply: () => port.apply(capture),
      release: () => port.release(capture),
    };
  }
  function notifyObjectSelection() {
    for (const listener of Array.from(objectSelectionListeners)) {
      if (!objectSelectionListeners.has(listener)) continue;
      try {
        listener();
      } catch {
        /* Presentation observers cannot interrupt selection cleanup. */
      }
    }
  }
  function offerObjectDelete() {
    const selection = objectSelection?.current();
    if (objectDeleteOffer?.selection === selection) return;
    clearObjectDeleteOffer();
    if (objectDeletePending || !selection) return;
    const scene = captureObjectScene();
    if (!scene) return;
    const format = (scene.source as { format?: unknown }).format;
    const target = selection.target;
    const selectionCurrent = () =>
      !closed &&
      objectSelection?.current() === selection &&
      captureObjectScene()?.state === scene.state &&
      lease === scene.lease;
    if (target.kind === 'equation') {
      const port =
        format === 'hwp5' ? h5EquationDeletion : format === 'hwpx' ? hxEquationDeletion : null;
      const current = () => selectionCurrent() && renderer.isObjectSelectionPainted(target);
      if (current())
        offer(
          selection,
          'equation-delete',
          current,
          port?.available() ? qualifyObjectDelete(port, target, selection, current) : null,
        );
    } else if (target.kind === 'drawing') {
      const port =
        format === 'hwp5' ? h5DrawingDeletion : format === 'hwpx' ? hxDrawingDeletion : null;
      // HWP5 object selection already owns the Native drawing component ID.
      const current = () => selectionCurrent() && renderer.isObjectSelectionPainted(target);
      if (current())
        offer(
          selection,
          'drawing-delete',
          current,
          port?.available() ? qualifyObjectDelete(port, target, selection, current) : null,
        );
    } else if (target.kind === 'picture') {
      const port =
        format === 'hwp5' ? h5PictureDeletion : format === 'hwpx' ? hxPictureDeletion : null;
      const receipt = renderer.capturePictureSelection?.();
      if (!receipt || receipt.section !== target.section) return;
      if (format === 'hwpx' && receipt.pictureNode !== target.pictureNode) return;
      if (format === 'hwp5') {
        // Canvas tracks the shape component; Native owns its actual SHAPE_PICTURE.
        const row = renderer.selectedPicture?.();
        if (
          row?.section !== receipt.section ||
          row.pictureNode !== target.pictureNode ||
          row.recordNode !== receipt.pictureNode ||
          row.source?.component_node !== target.pictureNode ||
          row.source?.picture_node !== receipt.pictureNode
        )
          return;
      }
      const current = () => selectionCurrent() && receipt.current();
      if (!current()) return;
      const physical = {
        kind: 'picture' as const,
        section: receipt.section,
        pictureNode: receipt.pictureNode,
      };
      offer(
        selection,
        'picture-delete',
        current,
        port?.available() ? qualifyObjectDelete(port, physical, selection, current) : null,
      );
    }
    function offer(
      selected: CanvasSelectedObject,
      operation: SelectedDeletionOperation,
      current: () => boolean,
      pending: Promise<QualifiedObjectDeletion> | null,
    ) {
      const slot: NonNullable<typeof objectDeleteOffer> = {
        selection: selected,
        operation,
        current,
      };
      objectDeleteOffer = slot;
      void (pending ?? Promise.reject(Error('ObjectDeletionUnavailable')))
        .then((qualified) => {
          if (objectDeleteOffer !== slot || !current() || !qualified.current()) {
            releaseObjectDelete(qualified);
            return;
          }
          slot.qualified = qualified;
          notifyObjectSelection();
        })
        .catch(() => {
          // Native may refuse unqualified objects. The selection remains usable.
          if (objectDeleteOffer !== slot || !current()) return;
          const mark = selectedObjectMark(scene!.source, selected.target);
          if (!mark) return;
          slot.mark = mark;
          notifyObjectSelection();
        });
    }
  }
  const canDeleteObject = (selection: CanvasSelectedObject) => {
    const offer = objectDeleteOffer;
    return (
      !objectDeletePending &&
      offer?.selection === selection &&
      offer.current() &&
      (offer.qualified ? offer.qualified.current() : offer.mark !== undefined)
    );
  };
  objectSelection = createObjectSelection<ObjectSceneState>({
    capture: captureObjectScene,
    leave: (forward) =>
      direct?.placeCaretBesideObject?.(forward === true) === true &&
      (forward !== 'all' || direct.selectAllText() === true),
    canStartObjectContext: () => objectContextMenus.size > 0,
    // What stands in a group stands for the group.
    hit: (_scene, x, y) =>
      renderer.objectAtLogicalPoint(x, y) ?? renderer.groupAtLogicalPoint(x, y) ?? null,
    pendingHit: (scene, x, y) =>
      (scene.frame as any).objectIntentAtLogicalPoint?.(x, y) ??
      (scene.frame as any).groupIntentAtLogicalPoint?.(x, y) ??
      null,
    groupHit: (_scene, x, y) => renderer.groupAtLogicalPoint(x, y),
    pendingGroupHit: (scene, x, y) =>
      (scene.frame as any).groupIntentAtLogicalPoint?.(x, y) ?? null,
    behindTextHit: (_scene, x, y) => renderer.behindTextObjectAtLogicalPoint?.(x, y) ?? null,
    pendingBehindTextHit: (scene, x, y) =>
      (scene.frame as any).behindTextObjectIntentAtLogicalPoint?.(x, y) ?? null,
    acknowledgeArmedPaint: (previous, next) =>
      renderer.canAcknowledgeObjectSelectionMode(previous.frame, next.frame),
    acknowledgePaint: (previous, next, target) =>
      renderer.canAcknowledgeObjectSelectionPaint(previous.frame, next.frame, target),
    hostFocused: objectHostFocused,
    canDeleteSelectedChart: () => chartDeletionAvailable(),
    deleteSelectedChart({ target, token }) {
      if (target.kind !== 'chart' && target.kind !== 'hwp5-chart') return false;
      if (!chartDeletionAvailable()) return false;
      void deleteChartObject(editor, target, token)
        .then((reply) => {
          if (reply.status === 'committed-with-snapshot') focusSurface();
          else
            status(typeof reply.error === 'string' ? reply.error : '차트를 삭제하지 못했습니다.');
        })
        .catch((error) => status(`차트를 삭제하지 못했습니다: ${String(error)}`));
      return true;
    },
    canDeleteQualifiedObject: (selection) =>
      !objectLocked(editor.getEditorState().content, selection.target) &&
      canDeleteObject(selection),
    deleteQualifiedObject(selection) {
      const offer = objectDeleteOffer;
      const qualified = offer?.qualified;
      if (!offer || !canDeleteObject(selection)) return false;
      if (!qualified) {
        const { section, paragraph, unit } = offer.mark!;
        const range = { section, paragraph, startUnit: unit, endUnit: unit + 1 };
        return direct.selectTextRange(range) && direct.deleteSelection();
      }
      objectDeleteOffer = null;
      objectDeletePending = { operation: offer.operation, current: offer.current };
      const label =
        offer.operation === 'equation-delete'
          ? '수식'
          : offer.operation === 'drawing-delete'
            ? '도형'
            : '그림';
      void qualified
        .apply()
        .then((reply) => {
          if (closed) return;
          if (reply.status === 'committed-with-snapshot') {
            focusSurface();
            status(label + '을 지웠습니다. 실행 취소로 되돌릴 수 있습니다.');
            return;
          }
          if (reply.status === 'rejected-unapplied' || reply.status === 'known-no-op')
            status(
              typeof reply.error === 'string' ? reply.error : label + '을 삭제하지 못했습니다.',
            );
          else status(label + ' 삭제 결과를 확인할 수 없습니다. 문서를 확인하세요.');
        })
        .catch((error) => {
          if (!closed) status(label + '을 삭제하지 못했습니다. ' + String(error));
        })
        .finally(() => {
          objectDeletePending = null;
          releaseObjectDelete(qualified);
          if (!closed) notifyObjectSelection();
        });
      return true;
    },
    selectionFocused: () =>
      objectHostFocused() ||
      [...objectContextMenus.keys()].some(
        (menu) => !menu.hidden && menu.contains(doc.activeElement),
      ),
    onClear: () => renderer?.selectObject(null),
    onChange: () => {
      pictureResizeControls?.cancel();
      queueMicrotask(offerObjectDelete);
      queueMicrotask(() => {
        objectArrangement?.observe();
        objectParts?.observe();
      });
      notifyObjectSelection();
    },
    async commit(request) {
      if (!request.current() || !lease?.isActive()) return null;
      const ownedLease = lease;
      committingObjectState = request.scene.state;
      try {
        if (
          !direct.selectPaintedObject(
            request.target,
            request.x,
            request.y,
            request.current,
            request.behindTextOnly,
            request.groupOnly,
          ) ||
          editor.getEditorState() !== request.scene.state ||
          !ownedLease.isActive() ||
          modalOpen()
        )
          return null;
        // A picture has a selection of its own, so the marks of another object go away here.
        renderer.selectObject(request.target.kind === 'picture' ? null : request.target, request);
        // This is selection publication only, never a Native mutation request.
        selectionKey = JSON.stringify(null);
        const cleared = await ownedLease.publishSelection(null);
        if (
          editor.getEditorState() !== cleared ||
          !ownedLease.isActive() ||
          modalOpen() ||
          direct.historyRoute() !== 'none' ||
          !direct.settled()
        )
          return null;
        const requestFrame = environment.requestFrame ?? realm.requestAnimationFrame?.bind(realm);
        if (typeof requestFrame !== 'function') return null;
        await new Promise<void>((resolve) => requestFrame(() => resolve()));
        if (editor.getEditorState() !== cleared || !ownedLease.isActive() || !objectHostFocused())
          return null;
        if (request.target.kind === 'picture') {
          const selected = renderer.selectedPicture?.();
          if (
            selected?.section !== request.target.section ||
            selected?.pictureNode !== request.target.pictureNode
          )
            return null;
        }
        if (request.target.kind !== 'picture' && !renderer.isObjectSelectionPainted(request.target))
          return null;
        const scene = captureObjectScene();
        return scene?.state === cleared ? request.confirm(scene) : null;
      } finally {
        committingObjectState = undefined;
      }
    },
    onError: (error) => status(`개체 선택을 확인하지 못했습니다: ${String(error)}`),
  });
  /**
   * Editing a selected object leaves it selected: paint it again in the edited document and hand
   * the user's earlier selection on. Any other input in between keeps its own result.
   */
  const resumeObjectSelection = async (selection: CanvasSelectedObject): Promise<boolean> => {
    const state = editor.getEditorState();
    const requestFrame = environment.requestFrame ?? realm.requestAnimationFrame?.bind(realm);
    if (
      closed ||
      !objectSelection ||
      typeof requestFrame !== 'function' ||
      state.status !== 'ready' ||
      state.selection != null ||
      modalOpen() ||
      direct?.historyRoute() !== 'none'
    )
      return false;
    canvas.focus({ preventScroll: true });
    return objectSelection.resume(
      selection,
      async (target) => {
        if (target.kind === 'picture') renderer.selectPicture?.(target);
        else renderer.selectObject(target);
        // The edited size can need more than one frame to lay out and decode.
        for (let frame = 0; frame < 8; frame++) {
          await new Promise<void>((resolve) => requestFrame(() => resolve()));
          if (closed || editor.getEditorState() !== state) return false;
          if (!captureObjectScene()) continue;
          if (
            target.kind === 'picture'
              ? renderer.selectedPicturePaint?.() != null
              : renderer.isObjectSelectionPainted(target)
          )
            return true;
        }
        return false;
      },
      state.content,
    );
  };
  const placeObjectCaret = (at: { section: number; paragraph: number; unit: number }) => {
    focusSurface();
    direct.selectTextRange({
      section: at.section,
      paragraph: at.paragraph,
      startUnit: at.unit,
      endUnit: at.unit,
    });
  };
  /** The painted layout, only while it shows the current state. */
  const paintedLayout = () => (getPageStatus() ? renderer.pageGeometryFrame() : null);
  const drawingGesture = createDrawingGesture({
    document: doc,
    window: realm,
    container,
    viewport,
    canvas,
    scale: () => renderer.viewScale(),
    frame: paintedLayout,
  });
  /** Selects an object that an edit has just made, once it is painted. */
  const adoptObject = async (find: () => CanvasObjectTarget | null): Promise<boolean> => {
    const state = editor.getEditorState();
    const requestFrame = environment.requestFrame ?? realm.requestAnimationFrame?.bind(realm);
    if (typeof requestFrame !== 'function' || state.selection != null || modalOpen()) return false;
    const nextFrame = () => new Promise<void>((resolve) => requestFrame(() => resolve()));
    const live = () => !closed && editor.getEditorState() === state;
    const painted = async () => {
      for (let frame = 0; live() && !captureObjectScene(); frame++) {
        if (frame === 60) return false;
        await nextFrame();
      }
      return live();
    };
    if (!(await painted()) || !objectSelection || !find()) return false;
    // The caret of the text would take the selection back as soon as the canvas has the focus.
    direct.leaveText();
    if (!(await painted())) return false;
    canvas.focus({ preventScroll: true });
    return objectSelection.adopt(find, async (target) => {
      renderer.selectObject(target);
      for (let frame = 0; live() && frame < 8; frame++) {
        await nextFrame();
        if (captureObjectScene() && renderer.isObjectSelectionPainted(target)) return true;
      }
      return false;
    });
  };
  /** A drawing without text is selected, ready to be moved or resized. */
  const selectDrawnShape = async (shape: DrawnShape): Promise<boolean> => {
    const find = () => {
      // A new drawing lies on all others. Its line can be too thin to find it by a place.
      const { target } =
        floatingObjects(editor.getEditorState().content, shape.place.section).findLast(
          ({ behind }: { behind: boolean }) => !behind,
        ) ?? {};
      if (target?.kind === 'drawing' && renderer.objectBox(target)) return target;
      const page = paintedLayout()?.layout?.pages?.[shape.page];
      const center = page && drawingCenter(page, shape.box);
      return center ? renderer.objectAtLogicalPoint(center.x, center.y) : null;
    };
    return adoptObject(find);
  };
  const objectPropertiesControls = createObjectPropertiesControls(
    canvas.ownerDocument,
    () => !closed && objectHostFocused() && objectSelection?.current() != null,
  );
  let unbindObjectSelection = () => {};
  const bindObjectSelection = () =>
    bindObjectSelectionEvents({
      canvas,
      input,
      viewport,
      document: doc,
      selection: objectSelection,
      retainPropertiesControl: objectPropertiesControls.retain,
      retainContextMenu: (event) =>
        event
          .composedPath()
          .some((element) => objectContextMenus.get(element as HTMLElement)?.() === true),
      point: (event) =>
        canvasDocumentPoint(
          event,
          canvas.getBoundingClientRect(),
          viewport.scrollTop,
          renderer?.viewScale() ?? 1,
          viewport.scrollLeft,
        ),
      drag: (press, event) => {
        chartResizeControls?.begin(press, event);
        inlineObjectMove?.begin(press, event);
      },
    });
  const cleanup = () => {
    if (closed) return;
    closed = true;
    unbindObjectSelection();
    chartResizeControls?.close();
    inlineObjectMove?.close();
    tableBorderDrag?.close();
    textDrag?.close();
    touchGestures?.close();
    readingText?.close();
    objectArrangement?.close();
    objectParts?.close();
    drawingGesture.cancel();
    pictureResizeControls?.close();
    objectPropertiesControls.dispose();
    clearObjectDeleteOffer();
    objectSelectionListeners.clear();
    objectSelection?.dispose();
    documentReadPermit?.dispose();
    objectActivation.dispose();
    // Final null observation is synchronous, before listeners are discarded.
    // A retained ruler/relay can hide even when no replacement Surface arrives.
    publishPageStatusListeners();
    outputLifetime.abort(Error('PrintSurfaceDetached'));
    doc.removeEventListener?.('beforetoggle', sourceGridDialogEvent, true);
    sourceGridModalObserver?.disconnect();
    visiblePageCache = undefined;
    pageStatusListeners.clear();
    atomicProfile = undefined;
    nonTextHistoryAdmissionReady = false;
    nonTextHistoryPending = undefined;
    explicitClearPending = undefined;
    historySelectionPublication = undefined;
    frameObserver?.disconnect();
    bridge?.close();
    checkBoxControls?.close();
    formTextControls?.close();
    unsubscribe?.();
    try {
      direct?.close();
    } finally {
      try {
        lease?.release();
      } finally {
        renderer?.close();
        container.remove();
      }
    }
  };
  const rangeWritable = (state: ReturnType<HeadlessEditor['getEditorState']>) =>
    (state.capabilities as { readOnly?: boolean } | undefined)?.readOnly !== true &&
    (state.content as { readOnly?: boolean } | undefined)?.readOnly !== true;
  try {
    const rendererEnvironment = Object.create(environment);
    const hostEpochs = createHostEpochReaders(environment);
    for (const key of HOST_EPOCH_KEYS) {
      Object.defineProperty(rendererEnvironment, key, { value: hostEpochs[key] });
    }
    Object.defineProperty(rendererEnvironment, 'nativeGeometryEvidenceReader', {
      value: readNativeGeometryEvidence,
    });
    renderer = createSurfaceRenderer(
      canvas,
      viewport,
      spacer,
      (layout: any) => {
        alignFrame(layout);
        notifyPageStatus();
      },
      rendererEnvironment,
    );
    if (environment.decodeImage) renderer.pictureDecoder(environment.decodeImage);
    const nativeLease = editor.acquireInputSurface({
      commitComposition: async (operation) => {
        // A qualified object deletion still needs its painted selection after input settlement.
        if (objectDeletePending?.operation !== operation || !objectDeletePending?.current())
          objectSelection?.clear('external-admission');
        if (direct?.compositionActive() && !direct.admitsEdit()) return 'blocked';
        // Start any ready input, then drain the acknowledgements before admission.
        direct?.flushComposition();
        await bridge?.flush();
        return !closed && direct?.admitsEdit() ? 'unchanged' : 'blocked';
      },
      isOutputInputSettled,
      editStarted: holdTyping,
      cancelComposition: () => {
        objectSelection?.clear('cancel-composition');
        try {
          direct?.cancelComposition();
        } finally {
          // Core release/dispose revokes the lease before invoking this hook.
          notifyPageStatus();
        }
      },
    });
    lease = nativeLease;
    bridge = createControlBridge(
      {
        state: () => editor.getEditorState(),
        lease,
        acknowledge(reply, state) {
          const priorAcknowledgement = activeHistoryAcknowledgement;
          deferredTypingAcknowledgement = undefined;
          activeHistoryAcknowledgement = state;
          const finish = (modelPrepared = false) => {
            const deferred = deferredTypingAcknowledgement;
            deferredTypingAcknowledgement = undefined;
            const currentTyping =
              deferred &&
              deferred === state &&
              !closed &&
              editor.getEditorState() === deferred &&
              lease?.isActive() &&
              direct.consumeDeferredTypingProjection?.() === true;
            if (!closed && !modelPrepared && !currentTyping && !direct.historyModelReady())
              renderer.flushProjection();
          };
          try {
            if (state) render(state);
            checkBoxControls?.message(reply);
            formTextControls?.message(reply);
            const prepared = direct.message(reply);
            if (reply.kind === 'picture-resize' && inlineResizeSelection) {
              const resized = inlineResizeSelection;
              inlineResizeSelection = null;
              if (!reply.error) void resumeObjectSelection(resized);
            }
            if (prepared && typeof prepared.then === 'function') {
              void Promise.resolve(prepared).then(
                (value) => finish(value === true),
                (error) => {
                  status(String(error));
                  finish();
                },
              );
            } else finish();
          } catch (error) {
            finish();
            throw error;
          } finally {
            activeHistoryAcknowledgement = priorAcknowledgement;
          }
        },
        error: (error) => status(String(error)),
      },
      (result, message) => {
        if (formattingReceipt?.kind === message.kind) formattingReceipt.result = result;
      },
    );
    const formControlsOptions = {
      canvas,
      viewport,
      renderer,
      note,
      ready: () =>
        !closed &&
        !nonTextHistoryPending &&
        bridge!.ready() &&
        !bridge!.busy() &&
        direct?.settled() === true,
      request: (message: RuntimeMessage) =>
        !closed && !nonTextHistoryPending && bridge!.request(message),
    };
    checkBoxControls = createCheckBoxCanvasControls(formControlsOptions);
    formTextControls = createFormTextCanvasControls(formControlsOptions);
    listenToDesk(viewport, canvas, outputLifetime.signal);
    direct = createCanvasEditor({
      canvas,
      viewport,
      input,
      renderer,
      controls: {
        admitDocumentReadSelection: (token: unknown, range: any) =>
          documentReadPermit?.current(token, range) === true,
        ready: () => nonTextHistoryPending === undefined && bridge!.ready(),
        busy: () => nonTextHistoryPending !== undefined || bridge!.busy(),
        request: (message: RuntimeMessage) =>
          nonTextHistoryPending === undefined && bridge!.request(message),
        extendTable: async () => {
          // Tab can follow the last IME splice before the editor receives its selection.
          const publication = selectionPublication;
          const owner = lease;
          const view = displayed;
          const cell = direct.tableCellPlace();
          await publication;
          if (
            closed ||
            !cell ||
            lease !== owner ||
            !owner?.isActive() ||
            view !== displayed ||
            publication !== selectionPublication
          )
            return false;
          const current = direct.tableCellPlace();
          if (
            !current ||
            current.section !== cell.section ||
            current.table !== cell.table ||
            current.identity !== cell.identity ||
            current.row !== cell.row ||
            current.column !== cell.column
          )
            return false;
          return (await extendTable?.()) === true;
        },
        indentParagraphs: async (outdent: boolean) => (await indentParagraphs?.(outdent)) === true,
        hangParagraph: async (offset: number, firstLine: boolean) =>
          (await hangParagraph?.(offset, firstLine)) === true,
        cellBlock: () => cellBlockEditor.capture(),
        resizeCells: (change: TableResize) => cellBlockEditor.resizeBlock(change),
        resizesCells: () => cellBlockEditor.sizing(),
        pasteCells: (text: string) => cellBlockEditor.paste(text),
        pasteObject: (html: string, otherwise: () => void) =>
          pasteObject(html) || pasteTables(html, otherwise),
        /** A press that the old screen could not take, tried again on the new one. */
        pressObject(
          press: Pick<PointerEvent, 'clientX' | 'clientY' | 'pointerId' | 'pointerType'> & {
            trusted: boolean;
          },
        ) {
          const place = canvasDocumentPoint(
            press,
            canvas.getBoundingClientRect(),
            viewport.scrollTop,
            renderer?.viewScale() ?? 1,
            viewport.scrollLeft,
          );
          const pointer = {
            ...place,
            trusted: press.trusted,
            onCanvas: true,
            primary: true,
            pointerId: press.pointerId,
            pointerType: press.pointerType,
            button: 0,
            defaultPrevented: false,
            clientX: press.clientX,
            clientY: press.clientY,
            ctrlKey: false,
            metaKey: false,
            altKey: false,
            shiftKey: false,
          };
          if (objectSelection?.pointerDown(pointer) !== true) return false;
          void objectSelection.pointerUp(pointer);
          return true;
        },
      },
      deferQueuedTypingProjection(draft: any, controllerCurrent: () => boolean) {
        const current = activeHistoryAcknowledgement;
        if (
          closed ||
          !current ||
          current !== editor.getEditorState() ||
          current.status !== 'ready' ||
          !lease?.isActive() ||
          bridge?.busy()
        )
          return false;
        const held = () => {
          if (
            closed ||
            current !== editor.getEditorState() ||
            !lease?.isActive() ||
            bridge?.pendingKind() !== 'splice' ||
            controllerCurrent() !== true
          )
            return false;
          // controller 검증 중 재진입한 state/lease/pending 변경은 유예를 해제한다.
          return (
            !closed &&
            current === editor.getEditorState() &&
            lease?.isActive() === true &&
            bridge?.pendingKind() === 'splice'
          );
        };
        if (
          renderer.stageQueuedTypingPreview(draft, held) !== true ||
          closed ||
          current !== editor.getEditorState() ||
          !lease?.isActive() ||
          bridge?.busy()
        )
          return false;
        deferredTypingAcknowledgement = current;
        return true;
      },
      historyModelState: () => {
        if (closed || !lease?.isActive() || !bridge?.ready() || bridge.busy()) return null;
        const state = editor.getEditorState();
        return state.status === 'ready' && renderer.historyModelMatches(state) ? state : null;
      },
      prepareHistoryModelSelection({ revision, selection, sourceState }: any) {
        const current = editor.getEditorState();
        if (
          closed ||
          !lease?.isActive() ||
          bridge?.busy() ||
          current !== sourceState ||
          sourceState !== activeHistoryAcknowledgement ||
          current.status !== 'ready' ||
          current.nativeHistoryRevision !== revision ||
          selection?.anchor?.section !== selection?.focus?.section ||
          selection?.anchor?.paragraph !== selection?.focus?.paragraph
        )
          return null;
        let target: SelectionTarget;
        try {
          target = createParagraphSelection(current, {
            section: selection.anchor.section,
            paragraph: selection.anchor.paragraph,
            startUnit: Math.min(selection.anchor.unit, selection.focus.unit),
            endUnit: Math.max(selection.anchor.unit, selection.focus.unit),
            affinity: selection.anchor.unit > selection.focus.unit ? 'backward' : 'forward',
          });
        } catch (error) {
          status(String(error));
          return null;
        }
        const publication = { state: current, target };
        historySelectionPublication = publication;
        return lease
          .publishSelection(target)
          .then((published) => {
            const fresh = editor.getEditorState();
            if (
              closed ||
              !lease?.isActive() ||
              historySelectionPublication !== publication ||
              fresh !== published ||
              fresh.content !== current.content ||
              fresh.documentId !== current.documentId ||
              fresh.generation !== current.generation ||
              fresh.operationRevision !== current.operationRevision ||
              fresh.viewRevision !== current.viewRevision ||
              fresh.nativeHistoryRevision !== revision ||
              !renderer.historyModelMatches(fresh)
            )
              return null;
            return fresh;
          })
          .catch((error) => {
            status(String(error));
            return null;
          })
          .finally(() => {
            if (historySelectionPublication === publication)
              historySelectionPublication = undefined;
          });
      },
      note,
      environment: { ...environment, ownerDocument: doc },
      platform: realm.navigator.platform,
      historyAvailability: () => getHistoryAvailability(editor.getEditorState()),
      transferMultiParagraphSelection(options: {
        cut?: boolean;
        clipboard?: { writeText?: (text: string) => Promise<void> } | null;
        onStatus?: (message: string) => void;
        onResult?: (result: import('@hwpjs/core').CommandResult) => void;
      }) {
        if (!nonTextHistoryAdmissionReady || !direct) return Promise.resolve(false);
        return transferSurfaceSelection(options);
      },
      requestStableNonTextHistory(kind: 'undo' | 'redo') {
        if (!nonTextHistoryAdmissionReady || !direct) return false;
        const state = nonTextHistoryState(kind);
        return state ? requestNonTextHistory(kind, state) : false;
      },
      queryEditRange: (m: RuntimeMessage) =>
        rangeWritable(editor.getEditorState()) && bridge!.request(m),
      querySplitRange: (m: RuntimeMessage) =>
        rangeWritable(editor.getEditorState()) && bridge!.request(m),
      onCommittedSelection(value: any, observation?: { origin?: string }) {
        if (closed || !lease?.isActive()) return;
        if (value) {
          objectSelection?.clear('text-selection');
          // The painted picture mark outlives other clears, such as focus in a size dialog.
          renderer.selectPicture?.(null);
        }
        // One explicit leased clear below owns object-mode publication.
        if (!value && committingObjectState) return;
        const state = editor.getEditorState();
        if (state.status !== 'ready') return;
        const singleOwnerRange =
          value &&
          !value.anchor.createdCell &&
          !value.focus.createdCell &&
          value.anchor.section === value.focus.section &&
          value.anchor.paragraph === value.focus.paragraph;
        const point = singleOwnerRange ? value.anchor : null,
          row = point && renderer.paragraph(point);
        const owner = paragraphSelectionOwner(row);
        const target: SelectionTarget | null =
          point && owner
            ? {
                ...state.token,
                coordinateSpace: 'display',
                format: (state.content as any).format,
                owner,
                section: point.section,
                paragraph: point.paragraph,
                startUnit: Math.min(value.anchor.unit, value.focus.unit),
                endUnit: Math.max(value.anchor.unit, value.focus.unit),
                affinity: value.anchor.unit > value.focus.unit ? 'backward' : 'forward',
              }
            : null;
        const key = JSON.stringify(target);
        if (observation?.origin === 'core' && nonTextSelectionProjection === state) {
          selectionKey = key;
          return;
        }
        const projectedClear =
          observation?.origin === 'core' && target === null && state.selection == null;
        const explicitClear =
          observation?.origin === 'canvas' && target === null && state.selection === undefined;
        if (key === selectionKey && (!explicitClear || explicitClearPending === state)) return;
        selectionKey = key;
        if (projectedClear) return;
        const clearingState = explicitClear ? state : undefined;
        if (clearingState) explicitClearPending = clearingState;
        publishedSelections.add(key);
        selectionPublication = lease
          .publishSelection(target)
          .catch((error) => {
            // The document went on meanwhile, and its newer caret follows.
            const outrun = error instanceof Error && error.message === 'StaleTarget';
            if (!closed && !outrun) status(String(error));
          })
          .finally(() => {
            publishedSelections.delete(key);
            if (clearingState && explicitClearPending === clearingState)
              explicitClearPending = undefined;
          });
      },
    });
    // Resize handles must capture a certified picture before the generic object
    // selector consumes the same pointerdown. Direct text handlers stay unchanged.
    pictureResizeControls = createSurfacePictureResizeControls({
      canvas,
      viewport,
      renderer,
      window: realm,
      note,
      capture() {
        const scene = captureObjectScene();
        if (!scene) return null;
        const selected = objectSelection?.current();
        if (
          !selected ||
          selected.target.kind !== 'picture' ||
          !objectHostFocused() ||
          !rangeWritable(scene.state)
        )
          return null;
        // The handles of a turned picture lie on its own sides.
        if (rewrittenFrame(scene.state.content, selected.target)) return null;
        const content = scene.state.content as { format?: unknown; limited?: unknown };
        if (!['hwp5', 'hwpx'].includes(String(content.format)) || content.limited === true)
          return null;
        const legacy = direct.selectedPicture();
        const witness: PictureSelectionCapture | null = legacy
          ? null
          : (renderer.capturePictureSelection?.() ?? null);
        const target =
          legacy ??
          anchoredPictureResizeDisplayTarget(renderer.selectedPicture?.(), content.format, witness);
        const after = captureObjectScene();
        if (
          !target ||
          !after ||
          after.state !== scene.state ||
          after.lease !== scene.lease ||
          after.source !== scene.source ||
          after.modalRevision !== scene.modalRevision ||
          objectSelection?.current() !== selected ||
          !objectHostFocused() ||
          target.section !== selected.target.section ||
          target.pictureNode !== selected.target.pictureNode
        )
          return null;
        return Object.freeze({
          state: scene.state,
          selection: selected,
          lease: scene.lease,
          source: scene.source,
          modalRevision: scene.modalRevision,
          legacyAvailable: legacy != null,
          ...(witness ? { anchoredCurrent: () => witness.current() } : {}),
          target: Object.freeze({ ...target }),
        });
      },
      request(width, height) {
        const selection = objectSelection?.current() ?? null;
        if (closed || !direct.resizePicture(width, height)) return false;
        inlineResizeSelection = selection;
        return true;
      },
      async queryAnchored(scope) {
        const format = ((scope.state as ObjectSceneState).content as { format?: unknown } | null)
          ?.format;
        const selector = anchoredPictureResizeSelector(scope.target, format);
        const api = editor as HeadlessEditor & {
          getAnchoredPictureResize?: (
            selector: { section: number; pictureNode: number },
            options: { token: ObjectSceneState['token'] },
          ) => Promise<SurfaceAnchoredPictureRead>;
        };
        if (
          !selector ||
          isInlineResizePicture(renderer.selectedPicture?.(), scope.target) ||
          typeof api.getAnchoredPictureResize !== 'function'
        )
          return { state: 'unavailable', reason: 'AnchoredPictureResizeUnavailable' };
        return api.getAnchoredPictureResize(selector, {
          token: (scope.state as ObjectSceneState).token,
        });
      },
      requestAnchored(target, width, height, anchor, scope) {
        const scene = captureObjectScene();
        if (
          !scene ||
          scene.state !== scope.state ||
          scene.lease !== scope.lease ||
          scene.source !== scope.source ||
          scene.modalRevision !== scope.modalRevision ||
          objectSelection?.current() !== scope.selection ||
          !objectHostFocused() ||
          !rangeWritable(scene.state)
        )
          return false;
        // Core retains the Native witness; no raw request or separate position write.
        const task = editor.dispatchCommand(RESIZE_PICTURE_ANCHORED_COMMAND, {
          target: target as import('@hwpjs/core').PictureAnchoredResizeTarget,
          width,
          height,
          anchor,
        });
        return trackFormattingTask(
          task.then((result) => {
            if (!closed && result.status === 'rejected-unapplied')
              status('그림 반대점 고정 크기 변경을 적용할 수 없습니다.');
            else void resumeObjectSelection(scope.selection as CanvasSelectedObject);
            return result;
          }),
        );
      },
    });
    const objectSelector = (target: CanvasObjectTarget): ObjectGeometrySelector | null => {
      // Native has no single frame for a group.
      if (
        target.kind === 'drawing' &&
        groupAround(editor.getEditorState().content, target.section, target.drawingNode)
      )
        return null;
      const { section } = target;
      if (target.kind === 'picture') return { kind: 'picture', section, node: target.pictureNode };
      if (target.kind === 'drawing') return { kind: 'drawing', section, node: target.drawingNode };
      if (target.kind === 'equation') return null;
      const node =
        target.kind === 'chart'
          ? target.wrapper
          : currentHwp5ChartTarget(editor.getEditorState().content, target)?.componentNode;
      return typeof node === 'number' ? { kind: 'chart', section, node } : null;
    };
    // Ahead of all other controls: its presses and keys are for a part of the selected object.
    objectParts = createObjectParts({
      canvas,
      viewport,
      container,
      window: realm,
      content: () => editor.getEditorState().content,
      scale: () => renderer.viewScale(),
      writable: () => !modalOpen() && rangeWritable(editor.getEditorState()),
      focused: objectHostFocused,
      held: () => (closed ? null : (objectSelection?.current() ?? null)),
      box: (target) => renderer.objectBox(target),
      hold: (selection) => objectArrangement?.hold(selection) ?? null,
      apply: async (edits, done) => (await objectArrangement?.apply(edits, done)) ?? false,
      properties: () => void objectSelection?.requestProperties(),
      placeCaret: (place) => placeObjectCaret(place),
      status,
    });
    // Ahead of the other controls, as a press can add an object to the selected one.
    objectArrangement = createObjectArrangement({
      canvas,
      viewport,
      container,
      window: realm,
      editor,
      scale: () => renderer.viewScale(),
      writable: () => !modalOpen() && rangeWritable(editor.getEditorState()),
      held: () => (closed ? null : (objectSelection?.current() ?? null)),
      focused: objectHostFocused,
      hit: (x, y) => renderer.objectAtLogicalPoint(x, y),
      box: (target) => renderer.objectBox(target),
      placement: (target) => renderer.objectPlacement(target),
      selector: objectSelector,
      geometry: () => chartResizeControls?.geometry() ?? null,
      onHandle: (event) => chartResizeControls?.onHandle(event) ?? false,
      track: trackFormattingTask,
      resume: resumeObjectSelection,
      adopt(target) {
        objectSelection?.clear('step');
        return adoptObject(() => target);
      },
      placeCaret: (place) => placeObjectCaret(place),
      changed: () => notifyObjectSelection(),
      status,
    });
    // Ahead of the controls that move an object over the page and keep its events.
    inlineObjectMove = createInlineObjectMove({
      canvas,
      viewport,
      container,
      window: realm,
      scale: () => renderer.viewScale(),
      selected() {
        const state = editor.getEditorState();
        const selection = objectSelection?.current();
        return selection && objectHostFocused() && rangeWritable(state)
          ? inlineObjectPlace(state.content, selection.target)
          : null;
      },
      selectedBox: () => renderer.selectedObjectBox?.() ?? null,
      dropPlace: (event) => direct.dropPlaceAt(event),
      take: () => chartResizeControls?.leave(),
      move: (from, to) => void moveInlineObject(from, to),
    });
    chartResizeControls = createChartResizeControls({
      canvas,
      viewport,
      window: realm,
      editor,
      scale: () => renderer.viewScale(),
      repaint: (dragging) => renderer.repaintChartResize(dragging),
      track(task, selection) {
        const together = objectArrangement?.follow(selection as CanvasSelectedObject, task);
        void trackFormattingTask(together?.result ?? task)
          .then(async (result) => {
            if (!closed && result.status === 'rejected-unapplied')
              status('개체 크기 또는 위치 변경을 적용할 수 없습니다.');
            else if (await resumeObjectSelection(selection as CanvasSelectedObject))
              together?.keep();
          })
          .catch((error) => {
            if (!closed) status(String(error));
          });
      },
      scope() {
        const scene = captureObjectScene();
        if (!scene || !objectHostFocused() || !rangeWritable(scene.state)) return null;
        const selection = objectSelection?.current();
        if (!selection) return null;
        const target = selection.target;
        if (objectLocked(scene.state.content, target)) return null;
        const own = rewrittenFrame(scene.state.content, target);
        const scope = { state: scene.state, selection, own };
        const selector = own ? null : objectSelector(target);
        if (!own && !selector) return null;
        if (target.kind === 'picture' || target.kind === 'drawing' || target.kind === 'equation')
          return {
            ...scope,
            selector,
            // The same places that select an object take hold of it.
            hit: (x, y) =>
              [
                renderer.objectAtLogicalPoint(x, y),
                renderer.groupAtLogicalPoint(x, y),
                renderer.behindTextObjectAtLogicalPoint(x, y),
              ].some((found) => equalTarget(found, target)),
          };
        return { ...scope, selector };
      },
    });
    // Behind the handles of a selected object.
    tableBorderDrag = createTableBorderDrag({
      canvas,
      viewport,
      container,
      window: realm,
      scale: () => renderer.viewScale(),
      layout: () => renderer.layout(),
      tables() {
        const state = editor.getEditorState(),
          content = renderer.viewContent?.();
        return !closed &&
          state.status === 'ready' &&
          content?.sourceTableCellWidthAvailable === true &&
          rangeWritable(state) &&
          bridge?.busy() === false &&
          !cellBlockEditor.sizing() &&
          !modalOpen()
          ? content.tables
          : null;
      },
      plan: (table, request) => cellBlockEditor.planResize(table as never, request as never),
      resize: (table, request) =>
        void cellBlockEditor.resizeTable(table as never, request as never),
      press(event) {
        const place = direct.dropPlaceAt(event);
        if (!place || bridge?.busy()) return;
        const { section, paragraph, unit } = place;
        direct.selectTextRange({ section, paragraph, startUnit: unit, endUnit: unit });
      },
      status,
    });
    // Behind the lines of a table, which cross the selected text of its cells.
    textDrag = createTextDrag({
      canvas,
      viewport,
      container,
      window: realm,
      scale: () => renderer.viewScale(),
      over: (event) => textDragAvailable() && direct.overSelectedText(event),
      hold: (event) => textDragAvailable() && direct.holdSelectedText(event),
      text: () => direct.selectedText(),
      dropPlace: (event) => direct.dropPlaceAt(event),
      lands: (place, copy) => direct.planTextMove(place, copy) !== null,
      release: (event) => direct.placeCaretAt(event),
      drop: (place, copy) => void moveSelectedText(place, copy),
      status,
    });
    const touched = (event: PointerEvent) =>
      canvasDocumentPoint(
        event,
        canvas.getBoundingClientRect(),
        viewport.scrollTop,
        renderer.viewScale(),
        viewport.scrollLeft,
      );
    touchGestures = createTouchGestures({
      canvas,
      viewport,
      container,
      window: realm,
      scale: () => renderer.viewScale(),
      holds(event) {
        if (chartResizeControls?.holds(event)) return true;
        const box = objectSelection?.current() && renderer.selectedObjectBox?.();
        if (!box) return false;
        const { x, y } = touched(event),
          edge = 8 / renderer.viewScale();
        return (
          x > box.x - edge &&
          y > box.y - edge &&
          x < box.x + box.width + edge &&
          y < box.y + box.height + edge
        );
      },
      overObject(event) {
        const { x, y } = touched(event);
        return Boolean(renderer.objectCursorAtLogicalPoint(x, y));
      },
      overSelection: (event) => direct.overSelectedText(event),
      settled: (object) =>
        renderer.isPaintedFrameCurrent() && (!object || objectSelection?.current() != null),
      selectionEnds: () => direct.selectionEnds(),
      takeEnd: (last) => direct.takeSelectionEnd(last),
      extend: (event) => direct.extendSelectionTo(event),
    });
    readingText = createReadingText({
      canvas,
      label: '화면에 보이는 문서',
      lines() {
        if (closed || !renderer.isPaintedFrameCurrent()) return [];
        const scale = renderer.viewScale(),
          top = viewport.scrollTop / scale;
        return paragraphsBetween(
          renderer.layout()?.rows ?? [],
          top,
          top + viewport.clientHeight / scale,
          (row) => renderer.paragraph(row as never)?.text,
        );
      },
    });
    const paintObjectFrame = chartResizeControls.paint;
    renderer.chartResizeSelection((...frame: Parameters<typeof paintObjectFrame>) => {
      touchGestures?.paint();
      readingText?.refresh();
      objectArrangement?.paint();
      objectParts?.paint();
      return paintObjectFrame(...frame);
    });
    unbindObjectSelection = bindObjectSelection();
    const resource = async (kind: string, payload: Record<string, unknown>, field: string) => {
      const token = editor.getEditorState().token;
      const answer = await editor
        .readResource({ kind, ...payload }, token)
        .catch((error: Error) => ({ error: error.message }) as Record<string, unknown>);
      const now = editor.getEditorState().token;
      if (
        closed ||
        !lease!.isActive() ||
        token.documentId !== now.documentId ||
        token.generation !== now.generation ||
        token.operationRevision !== now.operationRevision
      )
        throw Error('StaleSurfaceResource');
      // The document says so itself, unlike an answer that comes too late.
      if (answer.error) throw Object.assign(Error(String(answer.error)), { answered: true });
      return answer[field];
    };
    renderer.pictureReader((section: number, pictureNode: number) =>
      resource('picture-bytes', { section, pictureNode }, 'bytes'),
    );
    renderer.tableBackgroundReader((section: number, listNode: number) =>
      resource('table-background-bytes', { section, listNode }, 'bytes'),
    );
    renderer.olePreviewReader((section: number, oleNode: number) =>
      resource('ole-preview', { section, oleNode }, 'bytes'),
    );
    renderer.masterPageReader(
      masterPageReader(({ kind, ...payload }: { kind: string }, field: string) =>
        resource(kind, payload, field),
      ),
    );
    renderer.chartReader((section: number, wrapper: number) =>
      resource('chart-display', { section, wrapper }, 'chart'),
    );
    renderer.hwp5ChartReader((section: number, controlNode: number) =>
      resource('hwp5-chart-display', { section, controlNode }, 'chart'),
    );
    render(editor.getEditorState());
    direct.initializeCapabilities({
      ...(editor.getEditorState().capabilities as object),
      historyRevision: editor.getEditorState().nativeHistoryRevision,
      historyRevisions: editor.getEditorState().nativeHistoryRevisions,
    });
    unsubscribe = editor.registerStateListener(render);
    const Observe = environment.ResizeObserver ?? realm.ResizeObserver;
    frameObserver = new Observe(() => alignFrame());
    frameObserver!.observe(root);
    alignFrame();
  } catch (error) {
    cleanup();
    throw error;
  }
  const historyKind = (kind: unknown): kind is 'undo' | 'redo' =>
    kind === 'undo' || kind === 'redo';
  /** Returns the keyboard to the caret, or to the canvas when no text is selected. */
  const focusSurface = (): boolean => {
    if (closed || nonTextHistoryPending || !lease?.isActive() || modalOpen()) return false;
    const state = editor.getEditorState();
    const key = `${state.documentId}:${state.generation}:${state.operationRevision}:${state.viewRevision}`;
    if (
      state.status !== 'ready' ||
      state.stateVersion !== observedStateVersion ||
      key !== displayed
    )
      return false;
    const route = direct.historyRoute();
    if (route === 'blocked') return false;
    if (route === 'text')
      return (
        direct.focusInput() &&
        !closed &&
        !nonTextHistoryPending &&
        lease?.isActive() === true &&
        !modalOpen() &&
        editor.getEditorState() === state
      );
    if (!direct.settled()) return false;
    const current = noneViewState();
    if (
      typeof doc.querySelector !== 'function' ||
      !current ||
      current !== state ||
      modalOpen() ||
      noneViewState() !== current
    )
      return false;
    // disabled 입력을 활성화하거나 가짜 caret을 만들지 않고 명시적 host.focus만 복귀한다.
    canvas.focus({ preventScroll: true });
    return (
      ((canvas.getRootNode() as Document | ShadowRoot).activeElement ?? doc.activeElement) ===
        canvas &&
      !modalOpen() &&
      noneViewState() === current
    );
  };
  // 텍스트 상태의 판정은 Canvas 내부에 남긴다. Core의 null 선택만으로 우회하지 않는다.
  const noneViewState = () => {
    if (closed || nonTextHistoryPending || !lease?.isActive() || bridge?.busy()) return undefined;
    const state = editor.getEditorState();
    const key = `${state.documentId}:${state.generation}:${state.operationRevision}:${state.viewRevision}`;
    if (
      state.status !== 'ready' ||
      state.selection != null ||
      state.stateVersion !== observedStateVersion ||
      key !== displayed ||
      direct?.historyRoute?.() !== 'none'
    )
      return undefined;
    // 표시·권한 조회 중 동기 재진입으로 입력이나 문서가 바뀌면 접수하지 않는다.
    if (
      closed ||
      nonTextHistoryPending ||
      !lease?.isActive() ||
      bridge?.busy() ||
      editor.getEditorState() !== state ||
      direct?.historyRoute?.() !== 'none' ||
      editor.getEditorState() !== state
    )
      return undefined;
    return state;
  };
  const nonTextHistoryState = (kind: 'undo' | 'redo') => {
    if (!historyKind(kind)) return undefined;
    const state = noneViewState();
    if (!state || (state.capabilities as { historyAvailable?: boolean })?.historyAvailable !== true)
      return undefined;
    const availability = getHistoryAvailability(state);
    if (!availability.available || !availability[kind === 'undo' ? 'canUndo' : 'canRedo'])
      return undefined;
    return noneViewState() === state ? state : undefined;
  };
  const modalOpen = () => {
    try {
      return typeof doc.querySelector === 'function' && doc.querySelector('dialog:modal') !== null;
    } catch {
      return true;
    }
  };
  const requestNonTextHistory = (
    kind: 'undo' | 'redo',
    state: ReturnType<HeadlessEditor['getEditorState']>,
  ) => {
    const request = {},
      held = objectSelection?.current(),
      heldBox = held && renderer.selectedObjectBox?.();
    nonTextHistoryPending = request;
    let resolveTask!: () => void;
    nonTextHistoryTask = new Promise<void>((resolve) => {
      resolveTask = resolve;
    });
    const sameOwner = () => {
      if (closed || nonTextHistoryPending !== request || !lease?.isActive()) return false;
      const current = editor.getEditorState();
      return current.documentId === state.documentId && current.generation === state.generation;
    };
    const settle = (result?: Awaited<ReturnType<HeadlessEditor['undo']>>, error?: unknown) => {
      let current: ReturnType<HeadlessEditor['getEditorState']> | undefined;
      const stillCurrent = () =>
        !closed &&
        !nonTextHistoryPending &&
        lease?.isActive() &&
        current !== undefined &&
        editor.getEditorState() === current &&
        current.documentId === state.documentId &&
        current.generation === state.generation;
      try {
        if (!sameOwner()) return;
        const observed = editor.getEditorState();
        if (observed.status === 'ready') render(observed);
        if (!sameOwner()) return;
        if (nonTextHistoryPending === request) nonTextHistoryPending = undefined;
        // 대기 중 선택 투영을 생략했을 수 있다. 옛 reply가 아닌 최신 Core 관측만 사용한다.
        current = editor.getEditorState();
        if (!stillCurrent()) return;
        if (current.status !== 'ready') {
          status('실행 취소/다시 실행 대기가 끝났습니다. 현재 문서 상태를 확인하세요.');
          return;
        }
        const key = `${current.documentId}:${current.generation}:${current.operationRevision}:${current.viewRevision}`;
        if (current.stateVersion !== observedStateVersion || key !== displayed) {
          status('실행 취소/다시 실행 대기가 끝났습니다. 현재 문서 표시를 확인하세요.');
          return;
        }
        // changed의 null은 미관측값이다. applied는 선택적 boolean이므로 부재/false만 허용한다.
        const noAffirmativeChange = (value: unknown) =>
          value === undefined || value === null || value === false;
        const reply = result?.reply;
        if (
          result?.status === 'rejected-unapplied' &&
          result.state === state &&
          current === state &&
          noAffirmativeChange(result.changed) &&
          (reply?.applied === undefined || reply.applied === false) &&
          noAffirmativeChange(reply?.changed) &&
          noAffirmativeChange(reply?.meta?.changed) &&
          (reply?.meta?.application === undefined || reply.meta.application === 'unapplied') &&
          noneViewState() === state
        ) {
          // 옛 그림/선택을 다시 발행하지 않고 현재 보기를 건드리지 않은 채 실패만 알린다.
          status(`실행 취소/다시 실행 실패: ${result.error ?? '요청이 적용되지 않았습니다.'}`);
          return;
        }
        direct.initializeCapabilities({
          ...(current.capabilities as object),
          historyRevision: current.nativeHistoryRevision,
          historyRevisions: current.nativeHistoryRevisions,
        });
        if (!stillCurrent()) return;
        selectionKey = JSON.stringify(current.selection ?? null);
        if (current.selection) {
          let selected: boolean;
          nonTextSelectionProjection = current;
          try {
            selected = direct.selectTextRange(current.selection, {
              // The canvas takes no text. A button keeps the keyboard it has.
              focusInput:
                ((canvas.getRootNode() as Document | ShadowRoot).activeElement ??
                  doc.activeElement) === canvas,
              selectionOrigin: 'core',
            });
          } finally {
            nonTextSelectionProjection = undefined;
          }
          if (!stillCurrent()) return;
          if (!selected) {
            status('이력은 적용됐지만 복원된 텍스트 선택의 화면 위치를 확인할 수 없습니다.');
            return;
          }
        } else {
          direct.external({ kind: 'external-update', origin: 'core' });
          if (!stillCurrent()) return;
        }
        const failure = error ?? result?.error;
        status(
          failure
            ? `실행 취소/다시 실행 실패: ${String(failure)}`
            : result?.state !== current
              ? '이력 응답 뒤 변경된 현재 문서 상태를 표시했습니다.'
              : current.selection
                ? '실행 취소/다시 실행 적용 · 복원 선택 표시 완료'
                : '실행 취소/다시 실행 적용 · 텍스트 복원 위치 없음',
        );
        // Undoing the edit of an object leaves that object selected, or the text where it was.
        if (held && !failure && !current.selection)
          void resumeObjectSelection(held).then((resumed) => {
            if (!resumed && !closed && editor.getEditorState() === current && objectHostFocused())
              direct?.placeCaretBesideObject?.(false, heldBox);
          });
      } catch (failure) {
        // 표시 오류를 Native 미적용 응답으로 바꾸지 않는다. 새 문서의 알림도 덮지 않는다.
        try {
          if (stillCurrent()) status(`이력 응답 후 화면 반영 실패: ${String(failure)}`);
        } catch {}
      } finally {
        if (nonTextHistoryPending === request) nonTextHistoryPending = undefined;
        resolveTask();
      }
    };
    try {
      // 기존 Core FIFO/토큰 검사를 사용한다. 별도 이력 모델·텍스트 ACK를 만들지 않는다.
      const task = editor[kind](state.token);
      void Promise.resolve(task).then(
        (result) => settle(result),
        (error) => settle(undefined, error),
      );
      return true;
    } catch (error) {
      settle(undefined, error);
      return false;
    }
  };
  // 서식 캡처가 소유한 단일 실제 모달만 허용한다. 캡처마다 동일한 소유권 규칙을 사용한다.
  const formattingModalOwner = () => {
    let dialog: HTMLDialogElement | undefined,
      bound = false,
      invalid = false;
    const current = () => {
      if (invalid) return false;
      if (!bound) return !modalOpen();
      try {
        const active = doc.querySelectorAll('dialog:modal');
        return (
          dialog?.ownerDocument === doc &&
          dialog.isConnected === true &&
          dialog.open === true &&
          active.length === 1 &&
          active[0] === dialog
        );
      } catch {
        return false;
      }
    };
    return {
      current,
      isOwned: () => bound && current(),
      bind(element: HTMLDialogElement, verify: () => boolean) {
        if (bound) return false;
        bound = true;
        dialog = element;
        const valid = verify();
        if (!valid) invalid = true;
        return valid;
      },
    };
  };
  const rangeViewState = (
    modalCurrent: () => boolean = () => !modalOpen(),
    hasSelection: () => boolean = () => direct.hasMultiParagraphSelection() === true,
    expectedSelection: SelectionTarget | null = null,
  ) => {
    if (closed || nonTextHistoryPending || !lease?.isActive() || bridge?.busy() || !modalCurrent())
      return undefined;
    const state = editor.getEditorState();
    const key = `${state.documentId}:${state.generation}:${state.operationRevision}:${state.viewRevision}`;
    if (
      state.status !== 'ready' ||
      (state.selection ?? null) !== expectedSelection ||
      state.stateVersion !== observedStateVersion ||
      key !== displayed ||
      !hasSelection() ||
      !direct.settled()
    )
      return undefined;
    return !closed && lease?.isActive() && !bridge?.busy() && editor.getEditorState() === state
      ? state
      : undefined;
  };
  const createdCellRange = () =>
    rangeViewState(undefined, () => Boolean(direct.captureCreatedCellClipboardSelection()));
  const captureSurfacePaste = (
    captured: {
      current(): boolean;
      replace(text: string, guard: () => boolean): boolean;
    } | null,
    expectedSelection: SelectionTarget | null = null,
  ) => {
    if (!captured) return null;
    const state = rangeViewState(undefined, captured.current, expectedSelection);
    if (!state) return null;
    const epoch = sourceGridModalRevision();
    const active = () =>
      (input.getRootNode() as Document | ShadowRoot).activeElement ?? doc.activeElement;
    const focus = active();
    const ownedLease = lease;
    const current = () =>
      rangeViewState(undefined, captured.current, expectedSelection) === state &&
      lease === ownedLease &&
      sourceGridModalRevision() === epoch &&
      active() === focus &&
      renderer.historyModelMatches?.(state) === true &&
      rangeWritable(state) &&
      (state.capabilities as { historyAvailable?: boolean })?.historyAvailable === true &&
      getHistoryAvailability(state).available &&
      editor.getEditorState() === state;
    if (!current()) return null;
    let used = false;
    return Object.freeze({
      current: () => !used && current(),
      paste(text: string): boolean {
        if (used) return false;
        used = true;
        // Admission to the existing Canvas input queue, not an acknowledgement from Native.
        return current() && captured.replace(text, current) === true;
      },
    });
  };
  const cellBlockEditor = createCellBlockEditor({
    editor,
    direct: () => direct,
    live: () =>
      !closed &&
      !nonTextHistoryPending &&
      lease?.isActive() === true &&
      !bridge?.busy() &&
      !modalOpen(),
    writable: rangeWritable,
    cellHeights: (table, rectangle) =>
      renderer.captureSourceTableCellHeightMinimums(table, rectangle).minimums,
    ClipboardItem: realm.ClipboardItem,
    keepTable(table, html, text) {
      const { section, hostParagraph, anchorUnit } = table as unknown as Record<string, number>;
      if (!Number.isInteger(hostParagraph) || !Number.isInteger(anchorUnit)) return html;
      const place = { section, paragraph: hostParagraph, unit: anchorUnit };
      const kept = objectClipboard.keep(place, editor.getEditorState().token, true);
      if (!kept) return html;
      void objectClipboard.carry(kept, surfaceClipboard(), text, html);
      return markObject({ id: kept.id }, html);
    },
    async removeKeptTable({ section, cells }) {
      const state = editor.getEditorState();
      if (!(await objectClipboard.saved())) return null;
      const row = (state.content as any)?.paragraphs?.find(
        (item: any) =>
          item.section === section &&
          item.tableCell?.listNode === cells[0].listNode &&
          !item.createdCell,
      );
      const current = () => !closed && editor.getEditorState() === state;
      if (!row || !current()) return null;
      const selection = lease?.captureOriginalCellProperties?.(
        {
          section,
          paragraph: row.paragraph,
          tableNode: row.tableCell.tableNode,
          listNode: row.tableCell.listNode,
        },
        current,
      );
      return selection
        ? editor.dispatchCommand(DELETE_ORIGINAL_TABLE_COMMAND, { selection })
        : null;
    },
    status,
  });
  const cellBlockFormatting = createCellBlockFormatting({
    editor,
    read: (message, token) => editor.readResource(message, token),
    direct: () => direct,
    live: () => !closed && !nonTextHistoryPending && lease?.isActive() === true && !bridge?.busy(),
    writable: rangeWritable,
    unavailable: (state) =>
      atomicProfile?.documentId !== state.documentId ||
      atomicProfile.generation !== state.generation ||
      atomicProfile.pending
        ? 'AtomicCapabilitiesPending'
        : atomicProfile.shape,
    prepare: (state) => prepareAtomicProfile(state),
    status,
  });
  const objectClipboard = createObjectClipboard({
    view: realm,
    editor,
    live: () => !closed && lease?.isActive() === true && !modalOpen(),
    placeCaret() {
      const selected = editor.getEditorState().selection as SelectionTarget | null | undefined;
      if (!selected) return direct.placeCaretBesideObject(true) === true;
      const { section, paragraph, endUnit } = selected;
      return direct.selectTextRange({ section, paragraph, startUnit: endUnit, endUnit }) === true;
    },
    focus: () => void focusSurface(),
    settled(run) {
      if (!direct.whenInputSettled(run, true)) void run();
    },
    tablePlace: (target) => direct.tablePlace(target),
    shift: async (places, shifts) => objectArrangement?.shift(places, shifts),
    DOMParser: realm.DOMParser,
    status,
  });
  /** Cells take the rows of a table one by one. */
  const pasteTables = (html: string, otherwise: () => void) =>
    !direct.hasCellBlock() &&
    direct.tableCellPlace() === null &&
    objectClipboard.pasteTables(html, otherwise);
  /** Several selected objects go together, whichever of them the command names. */
  const severalObjects = () => (objectArrangement?.count() ?? 0) > 1;
  const removeSelectedSet = () => severalObjects() && objectArrangement!.remove();
  const selectedObjectRemoval = (selection: CanvasSelectedObject) => {
    const [can, remove] = {
      picture: ['canRequestPictureDeletion', 'requestPictureDeletion'] as const,
      drawing: ['canRequestDrawingDeletion', 'requestDrawingDeletion'] as const,
      equation: ['canRequestEquationDeletion', 'requestEquationDeletion'] as const,
      chart: ['canRequestChartDeletion', 'requestChartDeletion'] as const,
      'hwp5-chart': ['canRequestChartDeletion', 'requestChartDeletion'] as const,
    }[selection.target.kind];
    const canRemove = () =>
      objectSelection?.current() === selection && objectSelection[can]() === true;
    return { canRemove, remove: () => canRemove() && objectSelection![remove]() };
  };
  /** Runs until it gives something, or for a while. */
  const waitFor = async <T>(read: () => T | null | undefined | false, time: number) => {
    for (const end = Date.now() + time; !closed && Date.now() < end;) {
      const value = read();
      if (value) return value;
      await new Promise((resolve) => setTimeout(resolve, 16));
    }
    return null;
  };
  /** The caret, once the page has put it at a place. */
  const caretAt = ({ section, paragraph, unit }: TextPlace) =>
    waitFor(() => {
      const at = editor.getEditorState().selection as SelectionTarget | null | undefined;
      if (
        at &&
        at.section === section &&
        at.paragraph === paragraph &&
        at.startUnit === unit &&
        at.endUnit === unit
      )
        return at;
      direct.selectTextRange({ section, paragraph, startUnit: unit, endUnit: unit });
      return null;
    }, 5000);
  let movingObject = false;
  /** An object of a line goes to another place in the text. One undo takes it back. */
  const moveInlineObject = async (from: TextPlace, to: TextPlace) => {
    const before = editor.getEditorState();
    const selection = objectSelection?.current();
    const copy = selection && objectClipboard.read(from, before.token);
    if (movingObject || !selection || !copy) return;
    const rows = (state: typeof before): any[] => (state.content as any)?.paragraphs ?? [];
    const { target } = selection;
    const inner = (row: any) =>
      target.kind === 'drawing' &&
      row.section === target.section &&
      row.drawingText?.drawingNode === target.drawingNode;
    const landing = rows(before).find(
      (row) => row.section === to.section && row.paragraph === to.paragraph,
    );
    if (!landing || inner(landing)) return status('개체를 자기 안으로는 옮길 수 없습니다.');
    movingObject = true;
    let removed = false;
    try {
      const copied = await copy.ready;
      const removal = selectedObjectRemoval(selection);
      const ready = await waitFor(removal.canRemove, 3000);
      if (!ready || editor.getEditorState() !== before || !removal.remove())
        return status('이 개체는 옮길 수 없습니다.');
      const after = await waitFor(() => {
        const state = editor.getEditorState();
        return (
          state.status === 'ready' &&
          state.nativeHistoryRevision !== before.nativeHistoryRevision &&
          state
        );
      }, 30_000);
      if (!after) return;
      removed = true;
      const place = placeAfterRemoval({
        before: rows(before),
        after: rows(after),
        from,
        to,
        inner,
      });
      if (!place) throw Error('ObjectDropPlaceUnavailable');
      const caret = await caretAt(place);
      if (!caret) throw Error('ObjectDropPlaceUnavailable');
      const result = await objectClipboard.insertAt(caret, copied, true);
      if (!result.status.startsWith('committed')) throw Error(result.error ?? result.status);
      focusSurface();
      status('개체를 옮겼습니다.');
    } catch (error) {
      if (closed) return;
      if (removed) await editor.undo();
      status(`개체를 옮기지 못했습니다. (${error instanceof Error ? error.message : error})`);
    } finally {
      movingObject = false;
    }
  };
  const rulerAt = (at: SelectionTarget | null | undefined): CanvasParagraphRuler | null => {
    const ruler = paragraphRuler(renderer.layout()?.rows, at);
    return ruler && { ...ruler, tabs: rulerTabs(renderer.paragraph(at as never)) };
  };
  const textDragAvailable = () =>
    !closed &&
    !movingObject &&
    bridge?.busy() === false &&
    !modalOpen() &&
    objectSelection?.current() == null &&
    rangeWritable(editor.getEditorState());
  type MovedText = Readonly<{
    start: TextPlace;
    end: TextPlace | null;
    objects: readonly (TextPlace | null)[];
  }>;
  /** Most text has few objects, and each of them comes in with an edit of its own. */
  const MOVED_OBJECTS = 20;
  /** The selected text goes to another place, or a copy of it. One undo takes it back. */
  const moveSelectedText = async (to: TextPlace, copy: boolean) => {
    const plan = direct.planTextMove(to, copy);
    if (movingObject || !plan) return;
    if (plan.refused)
      return status(
        plan.refused === 'field'
          ? '누름틀이나 링크가 든 글은 끌어 옮길 수 없습니다.'
          : '이 글은 끌어 옮길 수 없습니다.',
      );
    if (plan.objects.length > MOVED_OBJECTS)
      return status(`개체가 ${MOVED_OBJECTS}개를 넘는 글은 끌어 옮길 수 없습니다.`);
    const { token } = editor.getEditorState();
    movingObject = true;
    let applied = false;
    try {
      const copies = await Promise.all(
        plan.objects.map(({ place }: { place: TextPlace }) => {
          const own = objectClipboard.read(place, token);
          if (!own) throw Error('ObjectCopyUnavailable');
          return own.ready;
        }),
      );
      const moved = await new Promise<MovedText | null>((resolve) => {
        if (closed || !direct.moveSelectedText(plan, copy, resolve)) resolve(null);
      });
      if (!moved || !copies.length) return;
      applied = plan.request !== null;
      const rest = [...copies.keys()].reverse();
      for (const index of rest) {
        const place = moved.objects[index];
        const caret = place && (await caretAt(place));
        if (!caret) throw Error('ObjectDropPlaceUnavailable');
        const result = await objectClipboard.insertAt(caret, copies[index], applied);
        if (!result.status.startsWith('committed')) throw Error(result.error ?? result.status);
        applied = true;
      }
      const { start, end } = moved;
      if (end && end.section === start.section && end.paragraph === start.paragraph)
        direct.selectTextRange({
          section: start.section,
          paragraph: start.paragraph,
          startUnit: start.unit,
          endUnit: end.unit + copies.length,
        });
      focusSurface();
      status(copy ? '글을 복사했습니다.' : '글을 옮겼습니다.');
    } catch (error) {
      if (closed) return;
      if (applied) await editor.undo();
      status(`글을 옮기지 못했습니다. (${error instanceof Error ? error.message : error})`);
    } finally {
      movingObject = false;
    }
  };
  let offered: { text: string; html: string } | null = null;
  const pasteObject = (html: string | null) =>
    objectClipboard.paste(html, direct.hasCellBlock() || direct.tableCellPlace() !== null);
  const surfaceClipboard = () =>
    environment.clipboard === undefined ? realm.navigator?.clipboard : environment.clipboard;
  const captureCreatedCellTransfer = (
    options: {
      cut?: boolean;
      clipboard?: { writeText?: (text: string) => Promise<void> } | null;
      onStatus?: (message: string) => void;
      onResult?: (result: import('@hwpjs/core').CommandResult) => void;
    } = {},
  ) => {
    const state = createdCellRange();
    const clipboard = options.clipboard === undefined ? surfaceClipboard() : options.clipboard;
    if (!state || !renderer.historyModelMatches(state)) return null;
    const captured = direct.captureCreatedCellClipboardSelection();
    if (!captured) return null;
    const active = () =>
      (input.getRootNode() as Document | ShadowRoot).activeElement ?? doc.activeElement;
    const focus = active();
    const writableCurrent = () =>
      rangeWritable(state) &&
      (state.capabilities as { historyAvailable?: boolean })?.historyAvailable === true &&
      getHistoryAvailability(state).available &&
      direct.canCutCreatedCellClipboardSelection() === true;
    const current = () =>
      createdCellRange() === state &&
      renderer.historyModelMatches(state) &&
      active() === focus &&
      (options.cut !== true || writableCurrent()) &&
      createdCellRange() === state;
    return captureCreatedCellClipboard({
      editor,
      selection: captured,
      spliceCommand: SPLICE_TEXT_COMMAND,
      token: { token: state.token },
      clipboard,
      cut: options.cut === true,
      writable: options.cut === true ? writableCurrent() : false,
      current,
      report: options.onStatus ?? status,
      onResult: options.onResult,
      prepareCut() {
        if (!current() || createdCellCutReceipt) return null;
        const recovery = direct.captureCreatedCellClipboardCutContinuation();
        if (!recovery || !current()) {
          recovery?.cancel();
          return null;
        }
        const modalRevision = sourceGridModalRevision();
        const ownedLease = lease;
        const receipt = {
          before: state,
          observed: undefined as typeof state | undefined,
          invalid: false,
          reset: (next: typeof state) => recovery.reset(next),
        };
        createdCellCutReceipt = receipt;
        return {
          async complete(result) {
            const next = result.state;
            const valid = () =>
              !closed &&
              createdCellCutReceipt === receipt &&
              !receipt.invalid &&
              receipt.observed === next &&
              editor.getEditorState() === next &&
              lease === ownedLease &&
              ownedLease?.isActive() === true &&
              !bridge?.busy() &&
              !nonTextHistoryPending &&
              next.status === 'ready' &&
              next.documentId === state.documentId &&
              next.generation === state.generation &&
              next.operationRevision === state.operationRevision + 1 &&
              next.selection == null &&
              sourceGridModalRevision() === modalRevision &&
              !modalOpen() &&
              renderer.historyModelMatches(next) &&
              rangeWritable(next) &&
              (next.capabilities as { historyAvailable?: boolean })?.historyAvailable === true &&
              getHistoryAvailability(next).available;
            if (result.status !== 'committed-with-snapshot' || result.error || !valid())
              return false;
            renderer.flushProjection();
            if (!valid()) return false;
            const painted = await new Promise<boolean>((resolve) => {
              let done = false;
              const finish = (value: boolean) => {
                if (done) return;
                done = true;
                realm.clearTimeout(timeout);
                resolve(value);
              };
              const timeout = realm.setTimeout(() => finish(false), 1000);
              realm.requestAnimationFrame(() =>
                finish(valid() && renderer.isPaintedFrameCurrent() === true),
              );
            });
            const presentationCurrent = () =>
              valid() && renderer.isPaintedFrameCurrent() === true && valid();
            return (
              painted &&
              presentationCurrent() &&
              recovery.complete(next, next.nativeHistoryRevision, presentationCurrent)
            );
          },
          cancel() {
            if (createdCellCutReceipt === receipt) createdCellCutReceipt = undefined;
            recovery.cancel();
          },
        };
      },
    });
  };
  const captureSurfaceSelection = (
    options: {
      cut?: boolean;
      clipboard?: { writeText?: (text: string) => Promise<void> } | null;
      onStatus?: (message: string) => void;
      onResult?: (result: import('@hwpjs/core').CommandResult) => void;
    } = {},
  ) => {
    const created = captureCreatedCellTransfer(options);
    if (created) return created;
    const state = rangeViewState();
    const clipboard = options.clipboard === undefined ? surfaceClipboard() : options.clipboard;
    if (
      !state ||
      (options.cut === true && !rangeWritable(state)) ||
      !direct.canTransferSelection(options.cut === true, true, clipboard)
    )
      return null;
    const active = () =>
      (input.getRootNode() as Document | ShadowRoot).activeElement ?? doc.activeElement;
    const focus = active();
    return direct.captureTransferSelection({
      cut: options.cut === true,
      clipboard,
      multiOnly: true,
      onStatus: options.onStatus,
      isCurrent: () =>
        rangeViewState() === state &&
        (options.cut !== true || rangeWritable(state)) &&
        active() === focus &&
        rangeViewState() === state,
    }) as (() => Promise<boolean>) | null;
  };
  const transferSurfaceSelection = (
    options: {
      cut?: boolean;
      clipboard?: { writeText?: (text: string) => Promise<void> } | null;
      onStatus?: (message: string) => void;
      onResult?: (result: import('@hwpjs/core').CommandResult) => void;
    } = {},
  ) => captureSurfaceSelection(options)?.() ?? Promise.resolve(false);
  const prepareAtomicProfile = (state: ReturnType<HeadlessEditor['getEditorState']>) => {
    if (closed || !lease?.isActive() || state.status !== 'ready') return Promise.resolve(false);
    if (
      atomicProfile?.documentId === state.documentId &&
      atomicProfile.generation === state.generation &&
      atomicProfile.format === (state.content as any)?.format
    )
      return atomicProfile.pending ? atomicProfileTask.then(() => !closed) : Promise.resolve(true);
    const profile = {
      documentId: state.documentId,
      generation: state.generation,
      format: (state.content as any)?.format,
      pending: true,
      alignment: 'AtomicCapabilitiesPending' as string | null,
      fonts: 'AtomicCapabilitiesPending' as string | null,
      shape: 'AtomicCapabilitiesPending' as string | null,
    };
    atomicProfile = profile;
    atomicProfileTask = trackFormattingTask(
      Promise.resolve()
        .then(() => editor.readResource({ kind: 'formatting-capabilities' }, state.token))
        .then((answer) => {
          if (
            closed ||
            atomicProfile !== profile ||
            editor.getEditorState().documentId !== profile.documentId ||
            editor.getEditorState().generation !== profile.generation
          )
            return;
          const cap = (answer as any).formattingCapabilities;
          const transport =
            (answer as any).formattingBatchQueryAvailable === true
              ? null
              : 'AtomicBatchQueryUnavailable';
          profile.alignment = transport ?? atomicRangeUnavailable(cap, 'alignment', profile.format);
          profile.fonts = transport ?? atomicRangeUnavailable(cap, 'font-names', profile.format);
          profile.shape = transport ?? atomicRangeUnavailable(cap, 'patch', profile.format);
          profile.pending = false;
          try {
            status('서식 지원 정보를 확인했습니다.');
          } catch {
            /* 표시 실패로 실제 Native 관측을 바꾸지 않는다. */
          }
        })
        .catch((error) => {
          if (closed || atomicProfile !== profile) return;
          const reason = error instanceof Error ? error.message : String(error);
          profile.pending = false;
          profile.alignment = profile.fonts = profile.shape = reason;
          if (['StaleTarget', 'StaleReply'].includes(reason)) atomicProfile = undefined;
        }),
    );
    return atomicProfileTask.then(() => !closed);
  };
  nonTextHistoryAdmissionReady = true;
  let disposal: Promise<void> | undefined;
  const getPrintAvailability = (): CanvasPrintAvailability => {
    if (closed || !lease?.isActive()) return { available: false, reason: 'detached' };
    if (
      typeof editor.captureDocumentOutput !== 'function' ||
      typeof realm.OffscreenCanvas !== 'function' ||
      typeof realm.HTMLDialogElement?.prototype.showModal !== 'function' ||
      !doc.fonts
    )
      return { available: false, reason: 'unsupported' };
    const state = editor.getEditorState();
    if (
      state.status !== 'ready' ||
      state.historyRecoveryRequired ||
      state.nativeHistoryStats?.poisoned === true
    )
      return { available: false, reason: 'not-ready' };
    return isOutputInputSettled() && !modalOpen()
      ? { available: true }
      : { available: false, reason: 'busy' };
  };
  const captureCellWidth = () => {
    const state = editor.getEditorState();
    const current = () =>
      !closed &&
      !nonTextHistoryPending &&
      lease?.isActive() === true &&
      !bridge?.busy() &&
      !modalOpen() &&
      editor.getEditorState() === state &&
      state.status === 'ready' &&
      state.stateVersion === observedStateVersion &&
      displayed ===
        `${state.documentId}:${state.generation}:${state.operationRevision}:${state.viewRevision}` &&
      renderer.historyModelMatches(state) &&
      direct.settled();
    if (!current()) return { capture: null, reason: 'SourceTableCellWidthInputPending' };
    const captured = direct.captureSourceTableCellBlock('width');
    if (!captured || !captured.current() || !current())
      return { capture: null, reason: 'MissingSourceTableCellWidthSelection' };
    try {
      const w: Parameters<NonNullable<InputSurfaceLease['captureSourceTableCellWidth']>>[0] =
        captured.witness;
      sourceTableCellWidthPlan(captured.table, sourceTableBlockRectangle(captured.table, w));
    } catch (error) {
      return {
        capture: null,
        reason: error instanceof Error ? error.message : 'SourceTableCellWidthUnavailable',
      };
    }
    const live = () => current() && captured.current() && current();
    const target = lease?.captureSourceTableCellWidth?.(captured.witness, live);
    return target
      ? { capture: Object.freeze({ state, target, current: live }), reason: undefined }
      : { capture: null, reason: 'SourceTableCellWidthUnavailable' };
  };
  const captureCellHeight = () => {
    const state = editor.getEditorState();
    const current = () =>
      !closed &&
      !nonTextHistoryPending &&
      lease?.isActive() === true &&
      !bridge?.busy() &&
      !modalOpen() &&
      editor.getEditorState() === state &&
      state.status === 'ready' &&
      state.stateVersion === observedStateVersion &&
      displayed ===
        `${state.documentId}:${state.generation}:${state.operationRevision}:${state.viewRevision}` &&
      renderer.historyModelMatches(state) &&
      direct.settled();
    try {
      if (!current()) throw Error('SourceTableCellHeightBusy');
      const captured = direct.captureSourceTableCellHeight();
      const live = () => current() && captured.current() && current();
      if (!live()) throw Error('StaleSourceTableCellHeightMeasurement');
      const target = lease?.captureSourceTableCellHeight?.(
        captured.witness,
        captured.minimums,
        live,
      );
      if (!target) throw Error('SourceTableCellHeightUnavailable');
      return { capture: Object.freeze({ state, target, current: live }), reason: null };
    } catch (error) {
      return { capture: null, reason: error instanceof Error ? error.message : String(error) };
    }
  };
  const searchSceneReady = (state: ReturnType<HeadlessEditor['getEditorState']>) =>
    !closed &&
    !nonTextHistoryPending &&
    lease?.isActive() === true &&
    !bridge?.busy() &&
    !modalOpen() &&
    state.status === 'ready' &&
    state === editor.getEditorState() &&
    state.stateVersion === observedStateVersion &&
    displayed ===
      `${state.documentId}:${state.generation}:${state.operationRevision}:${state.viewRevision}` &&
    direct.settled() &&
    renderer.historyModelMatches(state) &&
    ((state.capabilities as any)?.readOnly !== true ||
      readNativeReadSourceEvidence(state) !== undefined);
  const waitSearchScene = (current: () => boolean) =>
    new Promise<boolean>((resolve) => {
      let frames = 0,
        done = false,
        frame: number | undefined;
      const finish = (value: boolean) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        if (frame !== undefined) doc.defaultView?.cancelAnimationFrame?.(frame);
        resolve(value);
      };
      // Timeout only rejects; elapsed time never stands in for a painted owner.
      const timer = setTimeout(() => finish(false), 2000);
      const check = () => {
        if (!current()) {
          finish(false);
          return;
        }
        if (searchSceneReady(editor.getEditorState())) {
          finish(true);
          return;
        }
        if (++frames >= 120 || typeof doc.defaultView?.requestAnimationFrame !== 'function') {
          finish(false);
          return;
        }
        frame = doc.defaultView.requestAnimationFrame(check);
      };
      check();
    });
  documentReadPermit = createDocumentTextReadPermit({
    state: () => editor.getEditorState(),
    active: () => !closed && lease?.isActive() === true && !modalOpen(),
    ready: searchSceneReady,
    row: (range) =>
      renderer.paragraph(
        range.createdCell
          ? { section: range.section, createdCell: range.createdCell }
          : { section: range.section, paragraph: range.paragraph },
      ),
    geometry: (range) => {
      const layout = renderer.layout(),
        point = range.createdCell
          ? { section: range.section, createdCell: range.createdCell }
          : { section: range.section, paragraph: range.paragraph };
      const target = textRangeTarget(range, layout),
        row = renderer.paragraph(point);
      return Boolean(
        target &&
        row &&
        (!target.paragraph || target.paragraph === row) &&
        caretGeometry(layout, { ...point, unit: range.startUnit }) &&
        caretGeometry(layout, { ...point, unit: range.endUnit }),
      );
    },
  });
  function captureCurrentGeneratedCell(kind: 'grid' | 'delete') {
    const state = editor.getEditorState();
    const current = () =>
      !closed &&
      !nonTextHistoryPending &&
      lease?.isActive() === true &&
      !bridge?.busy() &&
      !modalOpen() &&
      editor.getEditorState() === state &&
      state.status === 'ready' &&
      state.stateVersion === observedStateVersion &&
      displayed ===
        `${state.documentId}:${state.generation}:${state.operationRevision}:${state.viewRevision}` &&
      (kind === 'grid'
        ? (state.capabilities as any)?.createdTableGridAvailable === true
        : (state.content as { createdTableDeletionAvailable?: boolean } | undefined)
            ?.createdTableDeletionAvailable === true) &&
      (state.capabilities as any)?.readOnly !== true &&
      (state.content as any)?.readOnly !== true &&
      direct.settled() &&
      renderer.historyModelMatches(state);
    if (!current()) return null;
    const captured = direct.captureGeneratedTableGridSelection();
    if (!captured || !current() || !captured.current()) return null;
    let invalid = false;
    return Object.freeze({
      state,
      section: captured.section,
      createdCell: captured.createdCell,
      current() {
        if (invalid) return false;
        if (current() && captured.current() && current()) return true;
        invalid = true;
        return false;
      },
    });
  }
  return {
    async prepareDocumentTextReadView(current: () => boolean = () => true) {
      const capturedLease = lease;
      const active = () =>
        !closed &&
        current() &&
        lease === capturedLease &&
        capturedLease?.isActive() === true &&
        !nonTextHistoryPending &&
        !bridge?.busy() &&
        !modalOpen();
      const request = async (kind: 'document-text-read-binding' | 'refresh-document-text-view') => {
        if (!active()) throw Error('StaleSearchSelection');
        const reply = await capturedLease!.request(
          { kind },
          { coordinates: 'legacy-native', token: editor.getEditorState().token },
        );
        if (reply.error) throw Error(String(reply.error));
        return reply;
      };
      return prepareDocumentTextReadView({
        state: () => editor.getEditorState(),
        current: active,
        hasEvidence: (state) => readNativeReadSourceEvidence(state) !== undefined,
        bindingAvailable: async () =>
          ((await request('document-text-read-binding')) as { available?: unknown }).available ===
          true,
        refresh: async () => {
          await request('refresh-document-text-view');
        },
        wait: waitSearchScene,
      });
    },
    captureDocumentTextCaret() {
      return captureDocumentTextCaret({
        state: () => editor.getEditorState(),
        ready: searchSceneReady,
        selection: () => direct.currentFormattingSelection(),
        selectionFence: () => direct.captureDocumentTextSelectionFence(),
        paragraph: (point) => renderer.paragraph(point),
        geometry: (anchor, focus) => {
          const layout = renderer.layout();
          return Boolean(caretGeometry(layout, anchor) && caretGeometry(layout, focus));
        },
      });
    },
    async selectDocumentText(
      observation: import('@hwpjs/core').DocumentTextSelectionObservation,
      current: () => boolean = () => true,
      match?: import('@hwpjs/core').DocumentTextMatch,
    ) {
      const nativeFrame = observation.native.readBinding;
      const publishedFrame = readNativeReadSourceEvidence(editor.getEditorState());
      if (
        nativeFrame &&
        (!publishedFrame ||
          publishedFrame.session !== observation.native.binding.session ||
          publishedFrame.epoch !== nativeFrame.epoch ||
          publishedFrame.serial !== nativeFrame.serial)
      )
        return null;
      const before = editor.getEditorState();
      if (!current() || !searchSceneReady(before)) return null;
      if (match) {
        const value = observation.native,
          target = value.target;
        const sameToken = (
          a: import('@hwpjs/core').StateToken,
          b: import('@hwpjs/core').StateToken,
        ) =>
          ['editorId', 'documentId', 'generation', 'operationRevision', 'viewRevision'].every(
            (key) => (a as any)?.[key] === (b as any)?.[key],
          );
        if (
          observation.stateVersion !== before.stateVersion ||
          !sameToken(observation.token, before.token) ||
          !sameToken(match.token, before.token) ||
          match.stateVersion !== before.stateVersion ||
          match.executionAuthority !== false ||
          value.executionAuthority !== false ||
          match.ref !== value.ref ||
          match.expectedOriginal !== value.expectedOriginal ||
          match.binding.session !== value.binding.session ||
          match.binding.revision !== value.binding.revision ||
          value.binding.revision !== (before.nativeHistoryRevision ?? null)
        )
          return null;
        const paragraph =
          target.kind === 'paragraph'
            ? displayDocumentParagraph(value.format, target.paragraph)
            : undefined;
        if (target.kind === 'paragraph' && paragraph === undefined) return null;
        const point =
          target.kind === 'paragraph'
            ? { section: target.section, paragraph }
            : {
                section: target.section,
                createdCell: { identity: target.identity, row: target.row, column: target.column },
              };
        const row = renderer.paragraph(point);
        if (!row || row.clipped || (!row.editable && row.selectable !== true)) {
          const capturedLease = lease;
          const alive = () => {
            const now = editor.getEditorState();
            return (
              current() &&
              !closed &&
              lease === capturedLease &&
              capturedLease?.isActive() === true &&
              now.status === 'ready' &&
              now.documentId === before.documentId &&
              now.generation === before.generation &&
              now.operationRevision === before.operationRevision &&
              now.nativeHistoryRevision === before.nativeHistoryRevision
            );
          };
          if (!alive()) return null;
          await capturedLease!.request(
            {
              kind: 'reveal-document-text',
              request: {
                schemaVersion: 1,
                scope: 'native-document-text-selection',
                binding: match.binding,
                ...(observation.native.readBinding
                  ? { readBinding: observation.native.readBinding }
                  : {}),
                ref: match.ref,
                startUnit: match.startUnit,
                endUnit: match.endUnit,
                expectedOriginal: match.expectedOriginal,
              },
            },
            { coordinates: 'legacy-native', token: before.token },
          );
          if (!alive() || !(await waitSearchScene(alive))) return null;
          return Object.freeze({ state: editor.getEditorState(), status: 'revealed' as const });
        }
      }
      const readToken = documentReadPermit?.issue(observation, current);
      return selectDocumentTextObservation(observation, current, {
        state: () => editor.getEditorState(),
        ready: searchSceneReady,
        admit(range, state) {
          try {
            const point = range.createdCell
              ? { section: range.section, createdCell: range.createdCell }
              : { section: range.section, paragraph: range.paragraph };
            // paragraph() can flush deferred typed-cell projection. Read layout
            // afterwards so text ownership and caret geometry are from one frame.
            const row = renderer.paragraph(point),
              layout = renderer.layout();
            if (!row || row.clipped || row.text !== range.expectedText) return false;
            const admitted = textRangeTarget(range, layout);
            if (!admitted || (admitted.paragraph && admitted.paragraph !== row)) return false;
            const start = { ...point, unit: range.startUnit },
              end = { ...point, unit: range.endUnit };
            if (!range.createdCell)
              createParagraphSelection(state, {
                section: range.section,
                paragraph: range.paragraph!,
                startUnit: range.startUnit,
                endUnit: range.endUnit,
              });
            return Boolean(caretGeometry(layout, start) && caretGeometry(layout, end));
          } catch {
            return false;
          }
        },
        select: (range) => {
          const point = range.createdCell
            ? { section: range.section, createdCell: range.createdCell }
            : { section: range.section, paragraph: range.paragraph };
          const row = renderer.paragraph(point);
          const editing =
            (editor.getEditorState().capabilities as any)?.readOnly !== true &&
            row?.editable === true;
          return editing
            ? direct.selectTextRange(range, {
                focusInput: false,
                selectionOrigin: 'canvas',
                show: true,
              })
            : Boolean(readToken && direct.selectDocumentReadRange(range, readToken));
        },
        published(range, state) {
          if (range.createdCell) return state.selection === null;
          try {
            const expected = createParagraphSelection(state, {
              section: range.section,
              paragraph: range.paragraph!,
              startUnit: range.startUnit,
              endUnit: range.endUnit,
            });
            const selected = state.selection as SelectionTarget | null;
            return Boolean(
              selected &&
              Object.keys(expected).every(
                (key) =>
                  selected[key as keyof SelectionTarget] === expected[key as keyof SelectionTarget],
              ),
            );
          } catch {
            return false;
          }
        },
        selection: () => direct.currentFormattingSelection(),
        async flush() {
          await editor.update(() => {});
        },
      });
    },
    /** The next press and drag on a page draws a shape. False when pages are not shown. */
    startDrawing(kind: NewDrawingKind, done: (end: DrawingGestureEnd) => void): boolean {
      return !closed && !modalOpen() && drawingGesture.start(kind, done);
    },
    cancelDrawing: () => drawingGesture.cancel(),
    selectDrawnShape,
    /** Header or footer of the page with the caret, else of the visible page. */
    getPageArea(kind: PageAreaKind): PageAreaPlace | null {
      const frame = paintedLayout(),
        caret = editor.getEditorState().selection as
          | { section: number; paragraph: number; startUnit: number }
          | null
          | undefined;
      return frame
        ? pageAreaPlace(
            frame.content,
            frame.layout,
            caret,
            (getPageStatus()?.current ?? 1) - 1,
            kind,
          )
        : null;
    },
    /** Where the text holds the selected object, or else the table around the caret. */
    getObjectPlace(): BodyPlace | null {
      const { content, selection } = editor.getEditorState() as {
        content?: any;
        selection?: { section: number; paragraph: number } | null;
      };
      const selected = objectSelection?.current();
      if (selected) return objectPlace(content, selected.target);
      const at = (row: { section: number }) => row.section === selection?.section;
      const node = content?.paragraphs?.find(
        (row: any) => at(row) && row.paragraph === selection?.paragraph,
      )?.tableCell?.tableNode;
      const table = content?.tables?.find((row: any) => at(row) && row.tableNode === node);
      return node !== undefined && Number.isInteger(table?.anchorUnit)
        ? { section: table.section, paragraph: table.hostParagraph, unit: table.anchorUnit }
        : null;
    },
    /** The room that the line with the caret has for text, in HWPUNIT. */
    getCaretLineWidth(): number | null {
      const caret = editor.getEditorState().selection as
        | { section: number; paragraph: number; startUnit: number }
        | null
        | undefined;
      const row = (paintedLayout()?.layout as { rows?: any[] } | undefined)?.rows?.find(
        (line) =>
          line.kind === 'text' &&
          line.section === caret?.section &&
          line.paragraph === caret?.paragraph &&
          line.startUnit <= caret!.startUnit &&
          line.endUnit >= caret!.startUnit,
      );
      return row?.width > 0 ? Math.round(row.width * 75) : null;
    },
    /** A place in a body paragraph that begins on that page, for a control about the page. */
    getPageOpening(): BodyPlace | null {
      const frame = paintedLayout();
      const caret = editor.getEditorState().selection as
        | { section: number; paragraph: number; startUnit: number }
        | null
        | undefined;
      return frame
        ? pageOpening(frame.content, frame.layout, caret, (getPageStatus()?.current ?? 1) - 1)
        : null;
    },
    /** The number of the page that shows a place in the text, as its page number prints it. */
    getPlacePage({ section, paragraph, unit }: BodyPlace): number | null {
      const frame = paintedLayout();
      const layout = frame?.layout as
        | {
            rows?: {
              section: number;
              paragraph: number;
              startUnit?: number;
              pageOrdinal?: number;
            }[];
            pages?: NumberedPage[];
          }
        | undefined;
      const lines = layout?.rows?.filter(
        (row) =>
          row.section === section &&
          row.paragraph === paragraph &&
          Number.isInteger(row.pageOrdinal),
      );
      const line = lines?.findLast((row) => (row.startUnit ?? 0) <= unit) ?? lines?.[0];
      const page = layout?.pages?.find((row) => row.ordinal === line?.pageOrdinal);
      return page ? (page.number ?? countedPage(frame!.content, layout!.pages!, page)) : null;
    },
    /** The paragraph whose bullet is under the pointer, and the letter of the bullet. */
    getBulletAt(event: MouseEvent): { place: BodyPlace; text: string } | null {
      if (closed) return null;
      const at = canvasDocumentPoint(
        event,
        canvas.getBoundingClientRect(),
        viewport.scrollTop,
        renderer.viewScale(),
        viewport.scrollLeft,
      );
      const { rows = [] } = (renderer.layout() ?? {}) as { rows?: any[] };
      const row = rows.find((one, index) => {
        const prefix = one.numberPrefix;
        if (prefix?.kind !== 'paragraph-marker' || !Number.isInteger(one.paragraph)) return false;
        const x = at.x - rowLeft(one) - prefix.offset,
          y = at.y - rowTop(one, index) - rowItemBox(one, 'prefix').top;
        return x >= -2 && x <= prefix.glyphWidth + 2 && y >= 0 && y <= prefix.height;
      });
      return row
        ? {
            place: { section: row.section, paragraph: row.paragraph, unit: 0 },
            text: row.numberPrefix.text,
          }
        : null;
    },
    /** Both ends of the selection, which can stand in different paragraphs. */
    getTextSelection(): { anchor: BodyPlace; focus: BodyPlace } | null {
      const points = closed ? null : direct.currentFormattingSelection();
      if (!points || points.anchor.createdCell || points.focus.createdCell) return null;
      const place = ({ section, paragraph, unit }: BodyPlace) => ({ section, paragraph, unit });
      return { anchor: place(points.anchor), focus: place(points.focus) };
    },
    /** Closes the selected text and leaves the caret at its later end. */
    closeTextSelection(atStart = false): boolean {
      return !closed && lease?.isActive() === true && direct.closeTextSelection(atStart) === true;
    },
    /** Selects between two places of one text as soon as the current text is on screen. */
    async selectText(anchor: BodyPlace, focus: BodyPlace): Promise<boolean> {
      const state = editor.getEditorState();
      const requestFrame = environment.requestFrame ?? realm.requestAnimationFrame?.bind(realm);
      if (typeof requestFrame !== 'function') return false;
      for (let frame = 0; frame < 60; frame++) {
        if (closed || editor.getEditorState().operationRevision !== state.operationRevision)
          return false;
        if (paintedLayout() && direct.selectAcross(anchor, focus) === true) return true;
        await new Promise<void>((resolve) => requestFrame(() => resolve()));
      }
      return false;
    },
    /** Measured visible page only; never a source page number or caret page. */
    getPageStatus,
    getPageGeometry,
    /** The room and the margins of the paragraph at the caret. */
    getParagraphRuler: (): CanvasParagraphRuler | null =>
      closed || cellBlockEditor.capture()
        ? null
        : rulerAt(editor.getEditorState().selection as SelectionTarget | null | undefined),
    subscribePageStatus(listener: () => void): () => void {
      if (closed) return () => {};
      pageStatusListeners.add(listener);
      return () => {
        pageStatusListeners.delete(listener);
      };
    },
    canEditCellProperties(section: number, listNode: number): boolean {
      const state = editor.getEditorState();
      const key = `${state.documentId}:${state.generation}:${state.operationRevision}:${state.viewRevision}`;
      return (
        !closed &&
        lease?.isActive() === true &&
        state.status === 'ready' &&
        state.stateVersion === observedStateVersion &&
        key === displayed &&
        [section, listNode].every(
          (n) => Number.isSafeInteger(n) && n >= 0 && n <= 0xffffffff && !Object.is(n, -0),
        )
      );
    },
    /** Ends an active composition with the text it shows. True when none is left. */
    commitComposition: (): boolean => !closed && direct.commitComposition() === true,
    /** Typed text has not reached the document yet; what a toolbar shows can stay as it was. */
    isInputSettling: (): boolean => !closed && direct.inputSettling() === true,
    /**
     * Runs a command in its place among the typing: after the text that is still being saved and
     * before what is typed next. False when nothing is pending; the caller then runs it at once.
     * With `hold` a command that can run now holds back what is typed until it has finished.
     */
    whenInputSettled: (run: () => void | Promise<void>, hold = false): boolean =>
      !closed &&
      direct.whenInputSettled(async () => {
        // The saved text is shown before the editor state says where its caret is.
        await selectionPublication;
        if (!closed) await run();
        if (outsideEdits.size) await typingHeld;
      }, hold) === true,
    canRequestHistory(kind: 'undo' | 'redo'): boolean {
      if (!historyKind(kind) || closed || nonTextHistoryPending) return false;
      const route = direct.historyRoute();
      if (route === 'none') return Boolean(nonTextHistoryState(kind));
      return route === 'text' && !closed && direct.canRequestHistory(kind);
    },
    requestHistory(kind: 'undo' | 'redo'): boolean {
      if (!historyKind(kind) || closed || nonTextHistoryPending) return false;
      const route = direct.historyRoute();
      if (route === 'none') {
        const state = nonTextHistoryState(kind);
        return state ? requestNonTextHistory(kind, state) : false;
      }
      return route === 'text' && !closed && direct.requestHistory(kind);
    },
    focus: focusSurface,
    /** The selected text has a table, a picture or a note in it, which a clipboard cannot hold. */
    selectionHoldsObject: (): boolean => !closed && direct.selectionHoldsObject(),
    canTransferSelection(
      cut = false,
      clipboard:
        | { writeText?: (text: string) => Promise<void> }
        | null
        | undefined = surfaceClipboard(),
    ): boolean {
      if (captureCreatedCellTransfer({ cut, clipboard })) return true;
      const state = rangeViewState();
      return Boolean(
        state &&
        (!cut || rangeWritable(state)) &&
        direct.canTransferSelection(cut, true, clipboard) &&
        rangeViewState() === state,
      );
    },
    captureTransferSelection(
      options: {
        cut?: boolean;
        clipboard?: { writeText?: (text: string) => Promise<void> } | null;
        onStatus?: (message: string) => void;
        onResult?: (result: import('@hwpjs/core').CommandResult) => void;
      } = {},
    ): (() => Promise<boolean>) | null {
      return captureSurfaceSelection(options);
    },
    transferSelection(
      options: {
        cut?: boolean;
        clipboard?: { writeText?: (text: string) => Promise<void> } | null;
        onStatus?: (message: string) => void;
        onResult?: (result: import('@hwpjs/core').CommandResult) => void;
      } = {},
    ): Promise<boolean> {
      return transferSurfaceSelection(options);
    },
    /** SOURCE selection lease only; Native grid command support is checked by its future caller. */
    captureSourceTableGridSelection() {
      const state = editor.getEditorState();
      const selection = state.selection;
      const content = state.content;
      const modalEpoch = sourceGridModalRevision();
      const viewOptions = renderer.getDisplayOptions();
      const tokenKeys = [
        'editorId',
        'documentId',
        'generation',
        'operationRevision',
        'viewRevision',
      ] as const;
      const token = tokenKeys.map((key) => state.token[key]);
      const selected = getSelectionFormatting(state).target;
      if (!selected) return null;
      const selectionKeys = [
        ...tokenKeys,
        'coordinateSpace',
        'format',
        'owner',
        'section',
        'paragraph',
        'startUnit',
        'endUnit',
        'affinity',
      ] as const;
      const values = selectionKeys.map((key) => selected[key]);
      const current = () => {
        if (
          closed ||
          nonTextHistoryPending ||
          lease?.isActive() !== true ||
          bridge?.busy() ||
          sourceGridModalRevision() !== modalEpoch ||
          modalOpen() ||
          renderer.getDisplayOptions() !== viewOptions ||
          editor.getEditorState() !== state ||
          state.status !== 'ready' ||
          state.selection !== selection ||
          state.content !== content ||
          state.stateVersion !== observedStateVersion ||
          displayed !==
            `${state.documentId}:${state.generation}:${state.operationRevision}:${state.viewRevision}` ||
          tokenKeys.some((key, i) => state.token[key] !== token[i] || state[key] !== token[i]) ||
          (state.capabilities as any)?.readOnly === true ||
          (content as any)?.readOnly === true ||
          !direct.settled() ||
          !renderer.historyModelMatches(state)
        )
          return false;
        const target = getSelectionFormatting(state).target;
        if (!target || selectionKeys.some((key, i) => target[key] !== values[i])) return false;
        const points = direct.currentFormattingSelection();
        return Boolean(
          points &&
          points.anchor.section === selected.section &&
          points.focus.section === selected.section &&
          points.anchor.paragraph === selected.paragraph &&
          points.focus.paragraph === selected.paragraph &&
          Math.min(points.anchor.unit, points.focus.unit) === selected.startUnit &&
          Math.max(points.anchor.unit, points.focus.unit) === selected.endUnit &&
          editor.getEditorState() === state,
        );
      };
      if (!current()) return null;
      const captured = direct.captureSourceTableGridSelection(content);
      if (!captured || !captured.current() || !current()) return null;
      let invalid = false,
        historyRecorded = false;
      return Object.freeze({
        ...captured,
        state,
        recordHistory(
          result: import('@hwpjs/core').CommandResult,
          request: Readonly<import('@hwpjs/core').EditSourceTableGridPayload>,
        ): boolean {
          if (historyRecorded) return false;
          historyRecorded = true;
          const after = result.state;
          if (
            closed ||
            nonTextHistoryPending ||
            lease?.isActive() !== true ||
            bridge?.busy() ||
            result.status !== 'committed-with-snapshot' ||
            result.error ||
            result.changed !== true ||
            result.reply?.historyRevision !== after.nativeHistoryRevision ||
            editor.getEditorState() !== after ||
            after.status !== 'ready' ||
            after.stateVersion !== observedStateVersion ||
            displayed !==
              `${after.documentId}:${after.generation}:${after.operationRevision}:${after.viewRevision}` ||
            !renderer.historyModelMatches(after) ||
            !direct.settled() ||
            tokenKeys.some((key, i) => state.token[key] !== token[i] || state[key] !== token[i]) ||
            state.selection !== selection ||
            selectionKeys.some((key, i) => (state.selection as any)?.[key] !== values[i]) ||
            request.section !== captured.section ||
            request.tableNode !== captured.tableNode ||
            request.expectedRows !== captured.rows ||
            request.expectedColumns !== captured.columns
          )
            return false;
          return direct.observeSourceTableGridHistory({ before: state, after, request });
        },
        current() {
          if (invalid) return false;
          try {
            if (current() && captured.current() && current()) return true;
          } catch {
            /* A lost source/model/token cannot revive the lease. */
          }
          invalid = true;
          return false;
        },
      });
    },
    captureInlineObjectInsertCaret(purpose?: 'image') {
      const state = editor.getEditorState();
      const content = state.content as Record<string, unknown> | undefined;
      if (modalOpen()) return null;
      const current = () =>
        !closed &&
        !nonTextHistoryPending &&
        lease?.isActive() === true &&
        !bridge?.busy() &&
        editor.getEditorState() === state &&
        state.status === 'ready' &&
        state.stateVersion === observedStateVersion &&
        displayed ===
          `${state.documentId}:${state.generation}:${state.operationRevision}:${state.viewRevision}` &&
        (content?.inlineObjectPlacementVersion === 1 ||
          // HWP5 creation owns a scoped current-reference path, not the HWPX
          // placement ABI. This observes UX caret only; Core still admits it.
          (content?.format === 'hwp5' &&
            ((content?.chartCreationAvailable === true &&
              supportsHwp5ChartCreateProfile(
                content?.hwp5ChartCreateProfileVersion,
                HWP5_CHART_CREATE_PROFILE,
              )) ||
              content?.createdCellEquationInsertionAvailable === true ||
              content?.imageInsertionAvailable === true ||
              content?.noteCreationAvailable === true ||
              content?.controlInsertionAvailable === true ||
              content?.noteDeletionAvailable === true) &&
            state.nativeHistoryStats?.protocolVersion === 2)) &&
        content?.readOnly !== true &&
        (state.capabilities as any)?.readOnly !== true &&
        (purpose === 'image'
          ? imageInsertProjectionAllowed(content) && content?.imageInsertionAvailable === true
          : content?.limited !== true && !content?.window) &&
        direct.settled() &&
        renderer.historyModelMatches(state);
      if (!current()) return null;
      const captured = direct.captureInlineObjectInsertCaret();
      if (!captured || !current() || !captured.current()) return null;
      const cellLine =
        purpose === 'image' && content?.format === 'hwpx'
          ? cellEndPictureSpace(renderer.layout(), captured)
          : undefined;
      let invalid = false;
      return Object.freeze({
        state,
        selector: captured.selector,
        unit: captured.unit,
        affinity: captured.affinity,
        expected_text: captured.expected_text,
        ...(cellLine ? { cellLine } : {}),
        current() {
          if (!invalid && current() && captured.current() && current()) return true;
          invalid = true;
          return false;
        },
      });
    },
    /** Separate modal owner for generated properties; the existing grid capture is unchanged. */
    captureOriginalCellPropertiesSelection() {
      const state = editor.getEditorState();
      const selected = getSelectionFormatting(state).target;
      if (!selected || selected.startUnit !== selected.endUnit || modalOpen()) return null;
      const rows = paragraphRows(
        (state.content as any)?.paragraphs,
        selected.section,
        selected.paragraph,
      );
      if (rows?.length !== 1 || !rows[0].tableCell || rows[0].createdCell) return null;
      const selector = Object.freeze({
        section: selected.section,
        paragraph: selected.paragraph,
        tableNode: rows[0].tableCell.tableNode,
        listNode: rows[0].tableCell.listNode,
      });
      const points = direct.currentFormattingSelection();
      if (!points || points.anchor.createdCell || points.focus.createdCell) return null;
      const modal = formattingModalOwner();
      let invalid = false;
      const current = () => {
        if (invalid) return false;
        const now = direct.currentFormattingSelection();
        if (
          !closed &&
          !nonTextHistoryPending &&
          lease?.isActive() === true &&
          !bridge?.busy() &&
          editor.getEditorState() === state &&
          state.status === 'ready' &&
          state.stateVersion === observedStateVersion &&
          displayed ===
            `${state.documentId}:${state.generation}:${state.operationRevision}:${state.viewRevision}` &&
          direct.settled() &&
          renderer.historyModelMatches(state) &&
          modal.current() &&
          now &&
          !now.anchor.createdCell &&
          !now.focus.createdCell &&
          now.anchor.section === points.anchor.section &&
          now.anchor.paragraph === points.anchor.paragraph &&
          now.anchor.unit === points.anchor.unit &&
          now.focus.section === points.focus.section &&
          now.focus.paragraph === points.focus.paragraph &&
          now.focus.unit === points.focus.unit
        )
          return true;
        invalid = true;
        return false;
      };
      if (!current()) return null;
      const target = lease?.captureOriginalCellProperties?.(selector, current);
      if (!target || !current()) return null;
      const content = state.content as any;
      const tables = content?.tables?.filter(
        (table: any) =>
          table.section === selector.section && table.tableNode === selector.tableNode,
      );
      const table = tables?.length === 1 ? tables[0] : undefined;
      const format: unknown = content?.format;
      const side = table?.sourceCaption?.side;
      const captionAxis =
        side === 2 || side === 3 ? 'vertical' : side === 0 || side === 1 ? 'lateral' : undefined;
      const captionSideFormat =
        (format === 'hwpx' || format === 'hwp5') &&
        captionAxis &&
        content[
          format +
            (captionAxis === 'vertical'
              ? 'TableCaptionSideAvailable'
              : 'TableCaptionLateralAvailable')
        ] === true
          ? format
          : undefined;
      const tableDefaultInsets = table
        ? lease?.captureOriginalTableDefaultInsets?.(
            {
              section: selector.section,
              paragraph: selector.paragraph,
              tableNode: selector.tableNode,
              rows: table.rows,
              columns: table.columns,
            },
            current,
          )
        : undefined;
      if (!current()) return null;
      return Object.freeze({
        state,
        selector,
        target,
        tableDefaultInsets,
        captionSide:
          captionSideFormat && captionAxis
            ? Object.freeze({
                format: captionSideFormat,
                axis: captionAxis,
                target: Object.freeze({
                  kind: 'table' as const,
                  section: selector.section,
                  tableNode: selector.tableNode,
                }),
              })
            : undefined,
        current,
        bindDialog(element: HTMLDialogElement) {
          return modal.bind(element, current);
        },
      });
    },
    captureCreatedCellPropertiesSelection() {
      const state = editor.getEditorState();
      const canonical = () =>
        !closed &&
        !nonTextHistoryPending &&
        lease?.isActive() === true &&
        !bridge?.busy() &&
        editor.getEditorState() === state &&
        state.status === 'ready' &&
        state.stateVersion === observedStateVersion &&
        displayed ===
          `${state.documentId}:${state.generation}:${state.operationRevision}:${state.viewRevision}` &&
        (state.capabilities as any)?.createdTableGridAvailable === true &&
        (state.capabilities as any)?.readOnly !== true &&
        (state.content as any)?.readOnly !== true &&
        direct.settled() &&
        renderer.historyModelMatches(state);
      if (modalOpen() || !canonical()) return null;
      const captured = direct.captureGeneratedTableGridSelection();
      if (!captured || !canonical() || !captured.current()) return null;
      const modal = formattingModalOwner();
      let invalid = false;
      const current = () => {
        if (invalid) return false;
        if (canonical() && modal.current() && captured.current() && canonical()) return true;
        invalid = true;
        return false;
      };
      function uniqueGeneratedTableDefaultsSelection() {
        const tables = (state.content as any)?.createdTables?.filter(
          (table: any) =>
            table.section === captured.section && table.identity === captured.createdCell.identity,
        );
        if (tables?.length !== 1 || tables[0].partial) return null;
        return (
          lease?.captureCreatedTableDefaultInsets?.(
            {
              section: captured.section,
              ...captured.createdCell,
              rows: tables[0].rows,
              columns: tables[0].columns,
            },
            current,
          ) ?? null
        );
      }
      const tableDefaultInsets =
        (state.capabilities as any)?.createdTableDefaultInsetsAvailable === true
          ? uniqueGeneratedTableDefaultsSelection()
          : null;
      if (!current()) return null;
      return Object.freeze({
        state,
        section: captured.section,
        createdCell: captured.createdCell,
        tableDefaultInsets,
        current,
        bindDialog(element: HTMLDialogElement) {
          return modal.bind(element, current);
        },
      });
    },
    captureGeneratedTableGridSelection() {
      return captureCurrentGeneratedCell('grid');
    },
    captureCreatedTableDeletionSelection() {
      const selected = captureCurrentGeneratedCell('delete');
      if (!selected) return null;
      const tables = (selected.state.content as any)?.createdTables?.filter(
        (table: any) =>
          table.section === selected.section && table.identity === selected.createdCell.identity,
      );
      if (tables?.length !== 1 || tables[0].partial) return null;
      const target = lease?.captureCreatedTableDeletion?.(
        {
          section: selected.section,
          ...selected.createdCell,
          rows: tables[0].rows,
          columns: tables[0].columns,
        },
        selected.current,
      );
      if (!target || !selected.current()) return null;
      return Object.freeze({ state: selected.state, target, current: selected.current });
    },
    captureCaretFormatting() {
      const state = editor.getEditorState();
      if (
        closed ||
        nonTextHistoryPending ||
        !lease?.isActive() ||
        bridge?.busy() ||
        modalOpen() ||
        state.status !== 'ready'
      )
        return null;
      const pointsAtCapture = direct.currentFormattingSelection();
      const createdUnit = pointsAtCapture?.anchor?.unit;
      const created = pointsAtCapture?.anchor?.createdCell
        ? renderer.createdCellTypingObservation?.(pointsAtCapture.anchor)
        : null;
      let source = getSelectionFormatting(state);
      if (created) {
        const observed = created.observation;
        source = {
          ...source,
          ...observed,
          // A generated input lease does not fabricate a source SelectionTarget.
          target: null,
          characterAvailableReason: null,
          paragraphAvailableReason: 'CreatedCellRequiresSurfacePort',
          underlineAvailableReason:
            typeof observed.underline === 'boolean' ? null : 'UnknownCharacterUnderline',
          strikeAvailableReason:
            typeof observed.strike === 'boolean' ? null : 'UnknownCharacterStrike',
          textColorAvailableReason: observed.colorBindingValid ? null : 'UnknownCharacterTextColor',
          fontNameAvailableReasons: Object.freeze(
            Object.fromEntries(
              FONT_LANGUAGES.map((language: import('@hwpjs/core').CharacterFontLanguage) => [
                language,
                observed.fontBindings[language] ? null : 'UnknownCharacterFontName',
              ]),
            ),
          ) as import('@hwpjs/core').SelectionFormatting['fontNameAvailableReasons'],
        };
      }
      const selected = source.target;
      if (
        (!selected && !created) ||
        source.characterAvailableReason === 'CreatedCellRequiresSurfacePort'
      )
        return null;
      const canonical = () => {
        if (
          closed ||
          nonTextHistoryPending ||
          !lease?.isActive() ||
          bridge?.busy() ||
          state !== editor.getEditorState() ||
          state.status !== 'ready' ||
          observedStateVersion !== state.stateVersion ||
          displayed !==
            `${state.documentId}:${state.generation}:${state.operationRevision}:${state.viewRevision}` ||
          !direct.settled() ||
          !renderer.historyModelMatches(state) ||
          (!created && (!selected || selected.startUnit !== selected.endUnit))
        )
          return false;
        const points = direct.currentFormattingSelection();
        if (created) {
          if (!points || points.anchor.unit !== createdUnit || points.focus.unit !== createdUnit)
            return false;
          const first = renderer.createdCellTypingObservation?.(points.anchor);
          const last = renderer.createdCellTypingObservation?.(points.focus);
          return (
            first?.owner === created.owner &&
            last?.owner === created.owner &&
            first.scope === created.scope &&
            last.scope === created.scope &&
            first.resourceId === created.resourceId &&
            last.resourceId === created.resourceId &&
            Boolean(caretGeometry(renderer.layout(), points.anchor)) &&
            Boolean(caretGeometry(renderer.layout(), points.focus)) &&
            editor.getEditorState() === state
          );
        }
        return (
          points &&
          selected &&
          points.anchor.section === selected.section &&
          points.focus.section === selected.section &&
          points.anchor.paragraph === selected.paragraph &&
          points.focus.paragraph === selected.paragraph &&
          points.anchor.unit === selected.startUnit &&
          points.focus.unit === selected.endUnit &&
          Boolean(caretGeometry(renderer.layout(), points.anchor)) &&
          editor.getEditorState() === state
        );
      };
      if (modalOpen() || !canonical()) return null;
      const modal = formattingModalOwner();
      const current = () => canonical() && modal.current();
      const postCurrent = () => canonical() && (!modalOpen() || modal.isOwned());
      const captured = direct.captureCaretFormatting(current, postCurrent, modal.isOwned);
      if (!captured || !current()) return null;
      const writable = rangeWritable(state);
      const properties =
        writable && captured.supported('character-properties')
          ? null
          : 'CaretTypingPropertiesUnavailable';
      const font =
        writable && captured.supported('font-name') ? null : 'CaretTypingFontUnavailable';
      const readonlyReason = writable ? null : 'ReadOnlyDocument';
      const pending = captured.typing;
      const character = pending.character;
      const fontNames = { ...source.fontNames };
      const fontNameAvailableReasons = { ...source.fontNameAvailableReasons };
      FONT_LANGUAGES.forEach((language: import('@hwpjs/core').CharacterFontLanguage) => {
        fontNameAvailableReasons[language] = readonlyReason ?? font;
        const name = character?.fonts?.[language]?.name;
        if (typeof name === 'string')
          fontNames[language] = Object.freeze({ kind: 'single' as const, name });
      });
      if (pending.font)
        fontNames[pending.font.language as import('@hwpjs/core').CharacterFontLanguage] =
          Object.freeze({ kind: 'single' as const, name: pending.font.name });
      return Object.freeze({
        mode: 'typing' as const,
        state,
        observation: Object.freeze({
          ...source,
          ...pending.properties,
          ...(character?.size === undefined ? {} : { size: character.size }),
          ...(character?.bold === undefined ? {} : { bold: character.bold }),
          ...(character?.italic === undefined ? {} : { italic: character.italic }),
          underline: pending.underline ?? source.underline,
          strike: pending.strike ?? source.strike,
          textColor:
            character?.textColor === undefined
              ? source.textColor
              : `#${character.textColor.toString(16).padStart(6, '0')}`,
          fontNames: Object.freeze(fontNames),
        }),
        reasons: Object.freeze({
          characterAvailableReason: readonlyReason ?? properties,
          paragraphAvailableReason: source.paragraphAvailableReason,
          fontNameAvailableReasons: Object.freeze(fontNameAvailableReasons),
          fontNamesAvailableReason:
            readonlyReason ??
            (captured.supported('font-names') ? null : 'CaretRepresentativeFontUnavailable'),
          textColorAvailableReason:
            readonlyReason ??
            (captured.supported('text-color') ? null : 'CaretTypingColorUnavailable'),
          underlineAvailableReason:
            readonlyReason ??
            (captured.supported('underline') ? null : 'CaretTypingUnderlineUnavailable'),
          strikeAvailableReason:
            readonlyReason ??
            (captured.supported('strike') ? null : 'CaretTypingStrikeUnavailable'),
        }),
        current: () => current() && captured.current(),
        bindDialog(element: HTMLDialogElement) {
          return modal.bind(element, () => current() && captured.current());
        },
        request(intent: SurfaceFormattingIntent) {
          return writable && current() && captured.current() && captured.request(intent) === true;
        },
        appliedCurrent: () => postCurrent() && captured.appliedCurrent(),
      });
    },
    captureSelectionFormatting() {
      if (direct.hasCellBlock()) return cellBlockFormatting.capture();
      const state = rangeViewState();
      if (!state) return null;
      const modal = formattingModalOwner();
      const dialogCurrent = modal.current;
      const current = () => rangeViewState(dialogCurrent) === state;
      let binding: ReturnType<typeof captureFormattingRangeBinding> = null;
      const captured = direct.captureSelectionFormatting(
        current,
        (anchor: unknown, focus: unknown) => {
          binding = captureFormattingRangeBinding(state, { anchor, focus });
          const ranges = paragraphSelectionRanges(
            (state.content as any)?.paragraphs,
            anchor,
            focus,
            undefined,
            { sourcePositions: false, nested: false },
          );
          return rangeFormattingObservation(state.content, ranges);
        },
        modal.isOwned,
      );
      if (!captured || !current()) return null;
      if (rangeWritable(state)) void prepareAtomicProfile(state);
      const atomicReason = (kind: string): string | null => {
        if (!rangeWritable(state)) return 'ReadOnlyDocument';
        if (!binding) return 'UnsupportedFormattingSelection';
        const profile = atomicProfile;
        if (
          !profile ||
          profile.documentId !== state.documentId ||
          profile.generation !== state.generation ||
          profile.pending
        )
          return 'AtomicCapabilitiesPending';
        return kind === 'alignment'
          ? profile.alignment
          : kind === 'patch'
            ? profile.shape
            : profile.fonts;
      };
      const reason = (kind: string): string | null =>
        !rangeWritable(state)
          ? 'ReadOnlyDocument'
          : captured.supported(kind)
            ? null
            : 'RangeFormattingUnsupported';
      const reasons = () =>
        Object.freeze({
          characterAvailableReason: reason('character-properties'),
          underlineAvailableReason: reason('underline'),
          strikeAvailableReason: reason('strike'),
          textColorAvailableReason:
            reason('text-color') ??
            (captured.observation.colorBindingValid ? null : 'UnknownCharacterTextColor'),
          fontNameAvailableReasons: Object.freeze(
            Object.fromEntries(
              FONT_LANGUAGES.map((language: import('@hwpjs/core').CharacterFontLanguage) => [
                language,
                reason('font-name') ??
                  (captured.observation.fontBindings[language] ? null : 'UnknownCharacterFontName'),
              ]),
            ),
          ) as Readonly<Record<import('@hwpjs/core').CharacterFontLanguage, string | null>>,
          fontNamesAvailableReason: atomicReason('font-names'),
          paragraphAvailableReason: atomicReason('alignment'),
          shapeAvailableReason: atomicReason('patch'),
        });
      let used = false,
        prepared: Awaited<ReturnType<typeof prepareAtomicRangeRequest>> | undefined,
        completion:
          | Promise<{ result: import('@hwpjs/core').CommandResult | null; current: boolean }>
          | undefined;
      let settledResult: import('@hwpjs/core').CommandResult | null | undefined;
      const viewCurrent = () => {
        const fresh = editor.getEditorState();
        const selection = direct.currentFormattingSelection();
        return (
          !closed &&
          lease?.isActive() === true &&
          fresh.status === 'ready' &&
          renderer.historyModelMatches(fresh) === true &&
          formattingRangeBindingMatches(binding, fresh, selection) &&
          Boolean(
            caretGeometry(renderer.layout(), selection.anchor) &&
            caretGeometry(renderer.layout(), selection.focus),
          ) &&
          !closed &&
          lease?.isActive() === true &&
          editor.getEditorState() === fresh &&
          renderer.historyModelMatches(fresh) === true
        );
      };
      const resultCurrent = (
        result: import('@hwpjs/core').CommandResult | null | undefined,
      ): boolean => {
        if (!result) return false;
        try {
          const fresh = editor.getEditorState();
          return Boolean(
            (result.state === fresh || sameHistoryModelObservation(result.state, fresh)) &&
            viewCurrent(),
          );
        } catch {
          // 완료 뒤 화면 관측 실패도 원 Core 결과를 바꾸지 않는다.
          return false;
        }
      };
      return Object.freeze({
        state,
        observation: captured.observation,
        get reasons() {
          return reasons();
        },
        current: () => current() && captured.current(),
        bindDialog(element: HTMLDialogElement): boolean {
          return modal.bind(element, () => current() && captured.current());
        },
        /** 창에 보일 값을 읽는다. 글자 항목은 글이 있는 문단만, 문단 항목은 모든 문단을 읽는다. */
        async queryFormatting(fields: readonly string[], character: boolean) {
          if (used || !binding || !current() || !captured.current())
            throw Error('UnsupportedFormattingSelection');
          return queryAtomicRange({
            read: (message, token) => editor.readResource(message, token),
            selectors: formattingRangeSelectors(binding, character, !character),
            fields,
            token: state.token,
            revision: state.nativeHistoryRevision,
            format: (state.content as any).format,
            current: () => current() && captured.current(),
          });
        },
        async prepare(intent?: SurfaceFormattingIntent): Promise<boolean> {
          if (used || !current() || !captured.current()) return false;
          if (!intent) {
            await prepareAtomicProfile(state);
            return current() && captured.current();
          }
          if (!ATOMIC_RANGE_INTENTS.includes(intent.kind))
            return current() && captured.current() && rangeWritable(state);
          if (!binding || !rangeWritable(state) || formattingPreparation) return false;
          const record = {};
          formattingPreparation = record;
          const task = prepareAtomicRangeRequest({
            read: (message, token) => editor.readResource(message, token),
            selectors: formattingRangeSelectors(binding, ...intentScope(intent)),
            intent,
            token: state.token,
            revision: state.nativeHistoryRevision,
            format: (state.content as any).format,
            current: () => current() && captured.current() && rangeWritable(state),
          })
            .then((request) => {
              prepared = request;
              return current() && captured.current();
            })
            .finally(() => {
              if (formattingPreparation === record) formattingPreparation = undefined;
            });
          trackFormattingTask(task);
          return task;
        },
        request(intent: SurfaceFormattingIntent): boolean {
          if (used) return false;
          used = true;
          if (!current() || !rangeWritable(state)) return false;
          if (intent.kind === 'text-color' && reasons().textColorAvailableReason !== null)
            return false;
          if (
            intent.kind === 'font-name' &&
            reasons().fontNameAvailableReasons[intent.language] !== null
          )
            return false;
          const atomic = ATOMIC_RANGE_INTENTS.includes(intent.kind);
          if (atomic) {
            if (!prepared || atomicReason(intent.kind) !== null) return false;
            const patch = atomicRangePatch(intent);
            if (JSON.stringify(patch) !== JSON.stringify(prepared.patch)) return false;
          }
          const receipt = {
            kind: atomic
              ? 'formatting-patch'
              : (
                  {
                    'character-properties': 'character-properties-ranges',
                    underline: 'character-underline-ranges',
                    strike: 'character-strike-ranges',
                    'text-color': 'character-text-color-ranges',
                    'font-name': 'character-font-name-ranges',
                    'font-id': 'character-font-ranges',
                    shade: 'character-shade-ranges',
                    outline: 'character-outline-ranges',
                    effect: 'character-effect-ranges',
                  } as Record<string, string>
                )[intent.kind],
            result: null as import('@hwpjs/core').CommandResult | null,
          };
          formattingReceipt = receipt;
          const accepted = atomic
            ? direct.requestAtomicFormatting(prepared, () => current() && captured.current())
            : captured.request(intent) === true;
          if (!accepted) {
            if (formattingReceipt === receipt) formattingReceipt = undefined;
            return false;
          }
          void direct.startFormattingPaint(
            () => activeHistoryAcknowledgement === editor.getEditorState() && viewCurrent(),
            () =>
              atomic &&
              receipt.result?.status === 'rejected-unapplied' &&
              receipt.result.state === state &&
              editor.getEditorState() === state &&
              rangeWritable(state) &&
              viewCurrent(),
          );
          completion = bridge!
            .flush()
            .then(async () => {
              await Promise.resolve();
              const result = receipt.result;
              const currentView = resultCurrent(result);
              settledResult = result;
              return Object.freeze({ result, current: currentView });
            })
            .finally(() => {
              if (formattingReceipt === receipt) formattingReceipt = undefined;
            });
          return true;
        },
        settledCurrent(): boolean {
          try {
            if (modalOpen() && !dialogCurrent()) return false;
            return resultCurrent(settledResult);
          } catch {
            return false;
          }
        },
        settle() {
          return completion ?? Promise.resolve(Object.freeze({ result: null, current: false }));
        },
      });
    },
    captureRangeFormatting(property: 'underline' | 'strike') {
      const state = rangeViewState();
      if (!state) return null;
      if (!rangeWritable(state))
        return Object.freeze({
          state,
          value: null,
          reason: 'ReadOnlyDocument',
          request: () => false,
        });
      const captured = direct.captureRangeFormatting(
        property,
        () => rangeViewState() === state && rangeWritable(state),
      );
      if (!captured || rangeViewState() !== state) return null;
      let used = false;
      return Object.freeze({
        state,
        value: captured.value as boolean | 'mixed' | null,
        reason: captured.reason as string | null,
        request(): boolean {
          if (used) return false;
          used = true;
          return rangeViewState() === state && rangeWritable(state) && captured.request() === true;
        },
      });
    },
    captureCreatedCellPaste: () => captureSurfacePaste(direct.captureCreatedCellPaste()),
    captureParagraphRangePaste: () => captureSurfacePaste(direct.captureParagraphRangePaste()),
    captureBodyMultilinePaste() {
      const state = editor.getEditorState();
      const selected = getSelectionClipboard(state);
      if (!selected.target || selected.replaceReason || !state.selection) return null;
      const capture = direct.captureBodyMultilinePaste(selected.target);
      return editor.getEditorState() === state
        ? captureSurfacePaste(capture, state.selection as SelectionTarget)
        : null;
    },
    /** The look of the selected text, kept for a paste. Its text and HTML go to a clipboard. */
    keepSelection: (): { text: string; html: string } | null =>
      closed ? null : direct.keepSelection(),
    /** HTML that a clipboard gives with a text. Pasting that text takes its look along. */
    offerPaste(text: string, html: string): boolean {
      if (closed) return false;
      offered = { text, html };
      return direct.offerPaste(text, html);
    },
    /** A paste of text copied here or offered with HTML. Other text is not taken. */
    captureStyledPaste() {
      const state = editor.getEditorState();
      const capture = direct.captureStyledPaste();
      if (editor.getEditorState() !== state) return null;
      const captured = captureSurfacePaste(
        capture,
        (state.selection as SelectionTarget | undefined) ?? null,
      );
      offered = null;
      return (
        captured && {
          ...captured,
          paste: (text: string) =>
            (offered?.text === text &&
              pasteTables(offered.html, () => void captured.paste(text))) ||
            captured.paste(text),
        }
      );
    },
    canPasteInput(): boolean {
      return !closed && (direct.canPasteInput() || cellBlockEditor.capture()?.writable === true);
    },
    /** The text of the selected block of table cells, for copy, cut and paste. */
    captureCellBlockEdit: (): CellBlockEdit | null => cellBlockEditor.capture(),
    /** The table around the caret, to divide it or to join the next one. */
    captureTableEdit: (): CellBlockEdit | null => cellBlockEditor.captureTable(),
    canRequestBlockSelection(): boolean {
      return (
        !closed && lease?.isActive() === true && !modalOpen() && direct.canRequestBlockSelection()
      );
    },
    requestBlockSelection(): boolean {
      return (
        !closed && lease?.isActive() === true && !modalOpen() && direct.requestBlockSelection()
      );
    },
    canRequestCellBlock(requireFocus = false): boolean {
      return (
        !closed &&
        lease?.isActive() === true &&
        !modalOpen() &&
        direct.canRequestCellBlock(requireFocus)
      );
    },
    /** Adds a row when Tab leaves the last cell. It resolves to whether the caret is in that row. */
    setTableExtension(run: (() => Promise<boolean>) | undefined): void {
      extendTable = run;
    },
    /** Adjusts the left margin of selected paragraphs for Tab and Shift+Tab. */
    setParagraphIndent(run: ((outdent: boolean) => Promise<boolean>) | undefined) {
      indentParagraphs = run;
    },
    /** Indents the lines after the first for Shift+Tab. The offset runs from the start of the first
     * line to the caret, in HWPUNIT; `firstLine` tells whether the caret is on that line. */
    setParagraphHanging(
      run: ((offset: number, firstLine: boolean) => Promise<boolean>) | undefined,
    ): void {
      hangParagraph = run;
    },
    /** The place of the caret's cell in its table, for a command that changes rows or columns. */
    captureTableCell: (): TableCellPlace | null =>
      closed || lease?.isActive() !== true ? null : direct.tableCellPlace(),
    placeCaretInTableCell: (place: TableCellPlace): boolean =>
      !closed && lease?.isActive() === true && !modalOpen() && direct.placeCaretInCell(place),
    requestCellBlock(extend = false, fromContext = false): boolean {
      return (
        !closed &&
        lease?.isActive() === true &&
        !modalOpen() &&
        direct.requestCellBlock(extend, fromContext)
      );
    },
    registerCellBlockMenu(menu: HTMLElement, ownsInput?: (input: HTMLElement) => boolean): void {
      if (!closed && lease?.isActive() === true) direct.registerCellBlockMenu(menu, ownsInput);
    },
    /** F5 supplies a witness; Core validates canonical owners/capabilities, never pixels. */
    captureCellAppearanceSelection() {
      const state = editor.getEditorState();
      const current = () =>
        !closed &&
        !nonTextHistoryPending &&
        lease?.isActive() === true &&
        !bridge?.busy() &&
        !modalOpen() &&
        editor.getEditorState() === state &&
        state.status === 'ready' &&
        state.stateVersion === observedStateVersion &&
        displayed ===
          `${state.documentId}:${state.generation}:${state.operationRevision}:${state.viewRevision}` &&
        renderer.historyModelMatches(state) &&
        direct.settled();
      if (!current() || !direct.hasCellBlock()) return null;
      const captured = direct.captureSourceTableCellBlock('appearance');
      if (!captured || !captured.current() || !current()) return null;
      const witness = Object.freeze({
        ...captured.witness,
        cells: Object.freeze(
          captured.witness.cells.map((c: any) =>
            Object.freeze({ ...c, paragraphs: Object.freeze([...c.paragraphs]) }),
          ),
        ),
      });
      try {
        planCellAppearanceSelection(state, witness);
      } catch {
        return null;
      }
      let invalid = false;
      return Object.freeze({
        state,
        witness,
        current() {
          if (invalid) return false;
          try {
            if (current() && captured.current() && current()) return true;
          } catch {
            /* lost owner */
          }
          invalid = true;
          return false;
        },
      });
    },
    captureOriginalCellAlignmentBlock() {
      const state = editor.getEditorState();
      const modal = formattingModalOwner();
      const canonical = () =>
        !closed &&
        !nonTextHistoryPending &&
        lease?.isActive() === true &&
        !bridge?.busy() &&
        editor.getEditorState() === state &&
        state.status === 'ready' &&
        state.stateVersion === observedStateVersion &&
        displayed ===
          `${state.documentId}:${state.generation}:${state.operationRevision}:${state.viewRevision}` &&
        direct.settled() &&
        renderer.historyModelMatches(state);
      if (!canonical() || !modal.current()) return null;
      const captured = direct.captureSourceTableCellBlock('vertical-alignment');
      if (!captured?.current() || !canonical()) return null;
      const raw: Parameters<
        NonNullable<InputSurfaceLease['captureOriginalCellAlignmentBlock']>
      >[0] = captured.witness;
      const witness = Object.freeze({
        ...raw,
        cells: Object.freeze(
          raw.cells.map((cell) =>
            Object.freeze({ ...cell, paragraphs: Object.freeze([...cell.paragraphs]) }),
          ),
        ),
      });
      let invalid = false;
      let preparedDialog: HTMLDialogElement | undefined;
      const current = () => {
        if (invalid) return false;
        if (canonical() && modal.current() && captured.current() && canonical()) return true;
        invalid = true;
        return false;
      };
      const target = lease?.captureOriginalCellAlignmentBlock?.(witness, current);
      if (!target || !current()) return null;
      return Object.freeze({
        state,
        target,
        current,
        prepareDialog(element: HTMLDialogElement) {
          if (
            preparedDialog ||
            !current() ||
            element.open ||
            !element.isConnected ||
            element.ownerDocument !== doc
          )
            return false;
          preparedDialog = element;
          direct.registerCellBlockMenu(element, () => {
            if (invalid || !canonical() || !captured.current() || !element.open) return false;
            const active = doc.querySelectorAll('dialog:modal');
            return active.length === 1 && active[0] === element;
          });
          return true;
        },
        bindDialog(element: HTMLDialogElement) {
          return element === preparedDialog && modal.bind(element, current);
        },
      });
    },
    captureSourceTableCellMerge() {
      const state = editor.getEditorState();
      const current = () =>
        !closed &&
        !nonTextHistoryPending &&
        lease?.isActive() === true &&
        !bridge?.busy() &&
        !modalOpen() &&
        editor.getEditorState() === state &&
        state.status === 'ready' &&
        state.stateVersion === observedStateVersion &&
        displayed ===
          `${state.documentId}:${state.generation}:${state.operationRevision}:${state.viewRevision}` &&
        renderer.historyModelMatches(state) &&
        direct.settled();
      if (!current()) return null;
      const captured = direct.captureSourceTableCellBlock();
      if (!captured || !captured.current() || !current()) return null;
      const live = () => current() && captured.current() && current();
      const target = lease?.captureSourceTableCellMerge?.(captured.witness, live);
      return target ? Object.freeze({ state, target, current: live }) : null;
    },
    captureSourceTableCellSplit() {
      const state = editor.getEditorState();
      let dialog: HTMLDialogElement | undefined;
      let opened = false;
      const modalCurrent = () => {
        if (!dialog) return !modalOpen();
        if (!dialog.isConnected || dialog.ownerDocument !== doc) return false;
        if (!dialog.open) return !opened && !modalOpen();
        opened = true;
        const active = doc.querySelectorAll('dialog:modal');
        return active.length === 1 && active[0] === dialog;
      };
      const current = () =>
        !closed &&
        !nonTextHistoryPending &&
        lease?.isActive() === true &&
        !bridge?.busy() &&
        modalCurrent() &&
        editor.getEditorState() === state &&
        state.status === 'ready' &&
        state.stateVersion === observedStateVersion &&
        displayed ===
          `${state.documentId}:${state.generation}:${state.operationRevision}:${state.viewRevision}` &&
        renderer.historyModelMatches(state) &&
        direct.settled();
      if (!current()) return null;
      const captured = direct.captureSourceTableCellSplit();
      if (!captured || !captured.current() || !current()) return null;
      const live = () => current() && captured.current() && current();
      const issued = lease?.captureSourceTableCellSplit?.(captured.witness, live);
      return issued
        ? Object.freeze({
            state,
            ...issued,
            current: live,
            bindDialog(element: HTMLDialogElement) {
              if (
                dialog ||
                !live() ||
                element.ownerDocument !== doc ||
                !element.isConnected ||
                element.open
              )
                return false;
              dialog = element;
              return live();
            },
          })
        : null;
    },
    captureSourceTableCellWidth() {
      return captureCellWidth().capture;
    },
    getSourceTableCellWidthAvailability() {
      const { capture, reason } = captureCellWidth();
      return { available: capture !== null, reason };
    },
    captureSourceTableCellHeight() {
      return captureCellHeight().capture;
    },
    getSourceTableCellHeightAvailability() {
      const { capture, reason } = captureCellHeight();
      return { available: capture !== null, reason };
    },
    hasCellBlock(): boolean {
      return !closed && lease?.isActive() === true && direct.hasCellBlock();
    },
    /** The rows and columns that chosen cells cover, and where the text of the last one ends. */
    getCellBlockReach: (): CellBlockReach | null =>
      closed || lease?.isActive() !== true ? null : (direct.cellBlockReach() ?? null),
    /** Where the chosen cells are, to choose them again after a change of the document. */
    getCellBlockPlace: (): CellBlockPlace | null =>
      closed || lease?.isActive() !== true ? null : (direct.cellBlockPlace() ?? null),
    selectCellBlock: (block: CellBlockPlace): boolean =>
      !closed && lease?.isActive() === true && direct.selectCellBlock(block) === true,
    focusForPaste(): boolean {
      if (!closed && direct.hasCellBlock()) return direct.focusInput();
      if (closed || !direct.canPasteInput()) return false;
      return direct.focusInput() && !closed && direct.canPasteInput();
    },
    setScale(value: number): boolean {
      return !closed && renderer.setViewScale(value);
    },
    setDisplayOptions(options: CanvasDisplayOptions): boolean {
      return !closed && renderer.setDisplayOptions(options);
    },
    getDisplayOptions(): Readonly<CanvasDisplayOptions> | undefined {
      return closed ? undefined : renderer.getDisplayOptions();
    },
    /** 표시용 선택 identity만 반환하며 크기 편집 권한을 만들지 않습니다. */
    registerObjectActivation(listener: (event: CanvasObjectActivation) => void) {
      return objectActivation.register(listener);
    },
    /** Object mode identity only. Existing property ports retain all mutation admission. */
    getSelectedObject() {
      return objectSelection?.current() ?? null;
    },
    captureSelectedDrawingFillColor() {
      const scene = captureObjectScene();
      const selection = objectSelection?.current();
      const content = scene?.source as
        | {
            format?: string;
            hwpxDrawingFillColorAvailable?: boolean;
            hwp5DrawingFillColorAvailable?: boolean;
          }
        | undefined;
      if (!scene || !content) return null;
      const format = content.format;
      const supported =
        format === 'hwp5'
          ? content.hwp5DrawingFillColorAvailable === true
          : format === 'hwpx' && content.hwpxDrawingFillColorAvailable === true;
      if (
        !supported ||
        (format !== 'hwp5' && format !== 'hwpx') ||
        selection?.target.kind !== 'drawing' ||
        !renderer.isObjectSelectionPainted(selection.target) ||
        !paintedBareDrawingSolidFill(content, scene.frame?.filledRectangles, selection.target)
      )
        return null;
      return {
        format,
        token: selection.token,
        target: selection.target,
        current: () =>
          !closed &&
          lease === scene.lease &&
          scene.lease.isActive() &&
          canvas.isConnected &&
          editor.getEditorState() === scene.state,
      } as const;
    },
    captureSelectedDrawingOutlineColor() {
      return captureSelectedDrawingStroke('color');
    },
    captureSelectedDrawingOutlineWidth() {
      return captureSelectedDrawingStroke('width');
    },
    captureSelectedDrawingOutlineStyle() {
      return captureSelectedDrawingStroke('style');
    },
    captureSelectedEquationColor() {
      const scene = captureObjectScene();
      const selection = objectSelection?.current();
      const content = scene?.source as
        | {
            format?: string;
            hwp5EquationColorAvailable?: boolean;
            hwpxEquationColorAvailable?: boolean;
          }
        | undefined;
      const supported =
        content?.format === 'hwp5'
          ? content.hwp5EquationColorAvailable === true
          : content?.format === 'hwpx' && content.hwpxEquationColorAvailable === true;
      if (
        !scene ||
        !supported ||
        (content?.format !== 'hwp5' && content?.format !== 'hwpx') ||
        selection?.target.kind !== 'equation' ||
        !renderer.isObjectSelectionPainted(selection.target)
      )
        return null;
      return {
        format: content.format,
        token: selection.token,
        target: selection.target,
        current: () =>
          !closed &&
          lease === scene.lease &&
          scene.lease.isActive() &&
          canvas.isConnected &&
          editor.getEditorState() === scene.state,
      } as const;
    },
    canDeleteSelectedEquation() {
      return objectSelection?.canRequestEquationDeletion() ?? false;
    },
    requestDeleteSelectedEquation() {
      return objectSelection?.requestEquationDeletion() ?? false;
    },
    canDeleteSelectedDrawing() {
      return objectSelection?.canRequestDrawingDeletion() ?? false;
    },
    requestDeleteSelectedDrawing() {
      return removeSelectedSet() || (objectSelection?.requestDrawingDeletion() ?? false);
    },
    /** The selected picture, for the clipboard. */
    captureSelectedPicture() {
      const selection = objectSelection?.current();
      const picture = renderer.selectedPicture?.();
      if (closed || selection?.target.kind !== 'picture' || !picture || severalObjects())
        return null;
      const { section, pictureNode } = selection.target;
      const { width, height } = picture.geometry ?? picture.resizeGeometry ?? {};
      const removable = () =>
        objectSelection?.current() === selection && objectSelection.canRequestPictureDeletion();
      return Object.freeze({
        width,
        height,
        /** Puts the picture into the clipboard as an object, with an image of it. */
        write: (
          clipboard: { write?(items: ClipboardItem[]): Promise<void> },
          image: Promise<Blob>,
        ): Promise<void> =>
          objectClipboard.copyPicture(
            objectPlace(editor.getEditorState().content, selection.target),
            selection.token,
            clipboard,
            image,
            { width, height },
          ),
        async read(): Promise<Uint8Array> {
          const request = { kind: 'picture-bytes', section, pictureNode };
          const answer = await editor.readResource(request, selection.token);
          if (answer.error || !(answer.bytes instanceof Uint8Array))
            throw Error(answer.error ?? 'PictureBytesUnavailable');
          return answer.bytes;
        },
        canRemove: removable,
        remove: () => removable() && objectSelection!.requestPictureDeletion(),
      });
    },
    /** The selected shape, chart or equation, for the clipboard. */
    captureSelectedObject(): SelectedObjectClipboard | null {
      const selection = objectSelection?.current();
      const state = editor.getEditorState();
      if (closed || !selection) return null;
      if (severalObjects()) {
        const copies = objectArrangement!.copies();
        return (
          copies &&
          Object.freeze({
            canRemove: () => severalObjects() && objectArrangement!.canRemove(),
            remove: removeSelectedSet,
            copy: (clipboard: { write?(items: ClipboardItem[]): Promise<void> }) =>
              objectClipboard.copy(copies, selection.token, clipboard),
          })
        );
      }
      if (selection.target.kind === 'picture') return null;
      const place = objectPlace(state.content, selection.target);
      if (!place) return null;
      return Object.freeze({
        ...selectedObjectRemoval(selection),
        copy: (clipboard: { write?(items: ClipboardItem[]): Promise<void> }) =>
          objectClipboard.copy(place, selection.token, clipboard),
      });
    },
    /** A copied object can go beside a selected one, or to the caret. */
    canPasteObject: (): boolean =>
      !closed &&
      objectClipboard.held() &&
      (!!objectSelection?.current() || !!editor.getEditorState().selection),
    /** False when somebody has to read the clipboard to know what is in it. */
    copiedObjectIsCertain: (): boolean => objectClipboard.certain(),
    /** The HTML of the clipboard, or null for an object that is there for certain. */
    pasteObject: (html: string | null): boolean => !closed && pasteObject(html),
    forgetCopiedObject: (): void => objectClipboard.forget(),
    /** How many objects are selected together. */
    selectedObjectCount: (): number => objectArrangement?.count() ?? 0,
    holdSelectedObjects: (selection?: CanvasSelectedObject): HeldObjects | null =>
      objectParts?.hold(selection) ?? null,
    canOrderSelectedObject: (): boolean => objectArrangement?.canOrder() ?? false,
    /** Changes which objects the selected one covers. */
    orderSelectedObject: (place: ObjectOrderPlace): boolean =>
      objectArrangement?.order(place) ?? false,
    canChangeSelectedObjects: (change: ObjectChange): boolean =>
      (change === 'edit-points'
        ? objectParts?.canEditPoints()
        : objectArrangement?.canChange(change)) ?? false,
    /** Turns, mirrors, groups or ungroups the selected objects. */
    changeSelectedObjects: (change: ObjectChange, value?: number): boolean =>
      (change === 'edit-points'
        ? objectParts?.editPoints()
        : objectArrangement?.change(change, value)) ?? false,
    canAlignSelectedObjects: (): boolean => objectArrangement?.canAlign() ?? false,
    alignSelectedObjects: (alignment: ObjectAlignment): boolean =>
      objectArrangement?.align(alignment) ?? false,
    canDeleteSelectedPicture() {
      return objectSelection?.canRequestPictureDeletion() ?? false;
    },
    requestDeleteSelectedPicture() {
      return removeSelectedSet() || (objectSelection?.requestPictureDeletion() ?? false);
    },
    canDeleteSelectedChart() {
      return objectSelection?.canRequestChartDeletion() ?? false;
    },
    requestDeleteSelectedChart() {
      return removeSelectedSet() || (objectSelection?.requestChartDeletion() ?? false);
    },
    /** Pairs a native contextmenu event with this Canvas's own right-button chart gesture. */
    prepareObjectContextMenu(event: MouseEvent) {
      if (
        !event.isTrusted ||
        event.defaultPrevented ||
        event.button !== 2 ||
        event.composedPath()[0] !== canvas ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.shiftKey
      )
        return undefined;
      const pointerId = (event as PointerEvent).pointerId;
      return objectSelection?.prepareObjectContext({
        clientX: event.clientX,
        clientY: event.clientY,
        ...(pointerId > 0 ? { pointerId } : {}),
      });
    },
    /** Current Canvas presentation only. Data commands still require their own capture. */
    hasSelectedChartPlaceholder(): boolean {
      if (closed || !renderer.isPaintedFrameCurrent()) return false;
      return renderer.paintedFrame()?.objectSelection?.rectangle?.placeholder === true;
    },
    /** Explicit UI command, with the same current selection and callback owner as focused P. */
    requestBehindTextObjectSelection() {
      const scene = captureObjectScene();
      if (
        !scene ||
        !rangeWritable(scene.state) ||
        !((scene.source as any).format === 'hwpx'
          ? (scene.frame as any).layout?.placedDrawings?.some(
              (p: any) => p.behindTextbox === true,
            ) ||
            (scene.frame as any).strokeFrames?.some((frame: any) => frame.polygonBehind === true)
          : (scene.source as any).format === 'hwp5' &&
            (scene.frame as any).strokeFrames?.some(
              (frame: any) => frame.polygonBehind === true && frame.source?.hwp5Polygon === true,
            ))
      )
        return false;
      canvas.focus({ preventScroll: true });
      const armed = objectSelection?.armBehindTextSelection() === true;
      if (armed) status('글 뒤 개체의 테두리를 한 번 클릭하세요. Esc로 취소합니다.');
      return armed;
    },
    requestGroupSelection() {
      const scene = captureObjectScene();
      if (!scene || !rangeWritable(scene.state) || !(scene.frame as any).hasPaintedGroups)
        return false;
      canvas.focus({ preventScroll: true });
      const armed = objectSelection?.armGroupSelection() === true;
      if (armed) status('그룹 안의 그림이나 도형을 클릭하세요. Esc로 취소합니다.');
      return armed;
    },
    requestSelectedObjectProperties() {
      return objectSelection?.requestProperties() ?? false;
    },
    /** Selects the object of an earlier selection or properties request again, e.g. after its dialog. */
    resumeObjectSelection,
    registerObjectContextMenu(element: HTMLElement, current: () => boolean) {
      if (closed || element.ownerDocument !== doc || element.getAttribute('role') !== 'menu')
        return () => {};
      objectContextMenus.set(element, current);
      return () => {
        if (objectContextMenus.get(element) === current) objectContextMenus.delete(element);
      };
    },
    registerObjectPropertiesControl(element: HTMLElement) {
      return objectPropertiesControls.register(element);
    },
    subscribeObjectSelection(listener: () => void) {
      if (closed) return () => {};
      objectSelectionListeners.add(listener);
      return () => {
        objectSelectionListeners.delete(listener);
      };
    },
    registerObjectPropertiesRequest(
      listener: (event: CanvasObjectPropertiesRequest) => void | Promise<void>,
    ) {
      return objectSelection!.registerPropertiesRequest(listener);
    },
    /** Current host selection only. Core/Native separately issue replacement authority. */
    capturePictureReplacementSelection() {
      const state = editor.getEditorState();
      const ownedLease = lease;
      const captured: PictureSelectionCapture | null = renderer.capturePictureSelection?.() ?? null;
      const current = () => {
        const latest = editor.getEditorState();
        const key = `${latest.documentId}:${latest.generation}:${latest.operationRevision}:${latest.viewRevision}`;
        return (
          !closed &&
          lease === ownedLease &&
          ownedLease?.isActive() === true &&
          nonTextHistoryPending === undefined &&
          !bridge?.busy() &&
          direct?.settled?.() === true &&
          latest === state &&
          state.status === 'ready' &&
          !state.historyRecoveryRequired &&
          observedStateVersion === state.stateVersion &&
          key === displayed &&
          captured?.current() === true
        );
      };
      if (!captured || !renderer.isPaintedFrameCurrent() || !current()) return null;
      return Object.freeze({
        section: captured.section,
        pictureNode: captured.pictureNode,
        current,
      });
    },
    getContextPicture() {
      const state = editor.getEditorState();
      const key = `${state.documentId}:${state.generation}:${state.operationRevision}:${state.viewRevision}`;
      if (
        closed ||
        nonTextHistoryPending !== undefined ||
        !lease?.isActive() ||
        state.status !== 'ready' ||
        observedStateVersion !== state.stateVersion ||
        key !== displayed ||
        bridge?.busy() ||
        !direct?.settled?.()
      )
        return undefined;
      const picture = renderer.selectedPicture?.();
      if (!picture) return null;
      if (
        ![picture.section, picture.pictureNode].every(
          (value) => Number.isSafeInteger(value) && value >= 0 && value <= 0xffffffff,
        )
      )
        return undefined;
      return Object.freeze({
        ...state.token,
        section: picture.section,
        pictureNode: picture.pictureNode,
      });
    },
    getSelection() {
      return editor.getEditorState().selection ?? null;
    },
    /** Query the current collapsed caret's paragraph marker without changing input state. */
    getHeadingString(): CanvasParagraphHeadingResult {
      const unavailable = (
        reason: Extract<CanvasParagraphHeadingResult, { state: 'unavailable' }>['reason'],
      ) => Object.freeze({ state: 'unavailable' as const, reason });
      if (closed || !lease?.isActive()) return unavailable('surface-detached');
      const state = editor.getEditorState();
      if (state.status !== 'ready') return unavailable('editor-not-ready');
      if (!isOutputInputSettled() || modalOpen()) return unavailable('input-pending');
      const key = `${state.documentId}:${state.generation}:${state.operationRevision}:${state.viewRevision}`;
      if (key !== displayed || state.stateVersion !== observedStateVersion)
        return unavailable('scene-not-current');
      const target = state.selection as SelectionTarget | null | undefined;
      if (!target || target.startUnit !== target.endUnit) return unavailable('no-caret');
      if (
        target.coordinateSpace !== 'display' ||
        target.editorId !== state.editorId ||
        target.documentId !== state.documentId ||
        target.generation !== state.generation ||
        target.operationRevision !== state.operationRevision ||
        target.viewRevision !== state.viewRevision
      )
        return unavailable('caret-not-observed');
      const points = direct.currentFormattingSelection();
      const matches = (point: { section: number; paragraph: number; unit: number }) =>
        point.section === target.section &&
        point.paragraph === target.paragraph &&
        point.unit === target.startUnit;
      if (!points || !matches(points.anchor) || !matches(points.focus))
        return unavailable('caret-not-observed');
      return renderer.getHeadingString(state, target, points.anchor);
    },
    /** Read from the current physical page scene without committing input or changing selection. */
    getPageText(pageIndex: number, filter?: CanvasPageTextFilter): CanvasPageTextResult {
      if (closed || !lease?.isActive())
        return Object.freeze({ state: 'unavailable', reason: 'surface-detached' });
      const state = editor.getEditorState();
      if (state.status !== 'ready')
        return Object.freeze({ state: 'unavailable', reason: 'editor-not-ready' });
      if (!isOutputInputSettled())
        return Object.freeze({ state: 'unavailable', reason: 'input-pending' });
      const key = `${state.documentId}:${state.generation}:${state.operationRevision}:${state.viewRevision}`;
      if (key !== displayed || state.stateVersion !== observedStateVersion)
        return Object.freeze({ state: 'unavailable', reason: 'scene-not-current' });
      return renderer.getPageText(state, pageIndex, filter);
    },
    getPrintAvailability,
    capturePrintPages(options: CanvasPrintRasterOptions = {}): Promise<CanvasPrintRasterJob> {
      const signal = options.signal
        ? AbortSignal.any([outputLifetime.signal, options.signal])
        : outputLifetime.signal;
      return capturePrintPages(editor, doc, { ...options, signal }, environment, canvas);
    },
    openPrintPreview(options: CanvasPrintPreviewOptions = {}): CanvasPrintPreview {
      const availability = getPrintAvailability();
      if (!availability.available) throw Error(`PrintPreviewUnavailable:${availability.reason}`);
      return openPrintPreview(
        doc,
        (captureOptions) => capturePrintPages(editor, doc, captureOptions, environment, canvas),
        {
          ...options,
          signal: outputLifetime.signal,
          isCurrent(token) {
            const state = editor.getEditorState();
            return (
              !closed &&
              state.status === 'ready' &&
              token.documentId === state.documentId &&
              token.generation === state.generation &&
              token.operationRevision === state.operationRevision &&
              token.viewRevision === state.viewRevision
            );
          },
        },
      );
    },
    async flushComposition() {
      if (closed) return 'blocked' as const;
      const answer = direct.flushComposition();
      if (answer !== 'blocked') await bridge!.flush();
      return answer;
    },
    dispose(): Promise<void> {
      if (!disposal) {
        let resolveDisposal!: () => void, rejectDisposal!: (reason: unknown) => void;
        // Publish the shared Promise before the final observer notification:
        // an observer may call dispose again while teardown is in progress.
        disposal = new Promise<void>((resolve, reject) => {
          resolveDisposal = resolve;
          rejectDisposal = reject;
        });
        try {
          cleanup();
          void Promise.allSettled([bridge!.flush(), nonTextHistoryTask, ...formattingTasks])
            .then((results) => {
              // 기존 Native 처리 오류는 유지하되 새 readonly 작업도 먼저 모두 정리한다.
              for (const result of results.slice(0, 2))
                if (result.status === 'rejected') throw result.reason;
            })
            .then(resolveDisposal, rejectDisposal);
        } catch (error) {
          rejectDisposal(error);
        }
      }
      return disposal;
    },
  };
}
