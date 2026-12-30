import { allowsCellBlockMenuFocus, bindCellBlockMenuFocus } from './cell-block-menu-focus.mjs';
import { textRangeTarget } from './text-range-target.mjs';
import {
  adjacentBlockCell,
  edgeBlockCell,
  tableCellAtPoint,
  tableCellBlockContext,
  tableCellBlockPaint,
  tableCellBlockContainsBox,
} from './table-cell-block.mjs';
import {
  caretRichCharacter,
  mergeCaretRichCharacter,
  ownCaretTypingIntent,
} from './caret-formatting-intent.mjs';
import { captureGeneratedTableSelection } from './generated-table-selection.mjs';
import { captureSourceTableGridSelection } from './source-table-grid-selection.mjs';
import { hwp5StructuralEditableStart } from '../../js/hwp5-structural-edit-boundary.mjs';
import { characterPropertyArgs } from '../../js/character-property-args.mjs';
import { characterColorArg } from '../../js/character-color-args.mjs';
import { FONT_LANGUAGES } from '../../js/font-face-identity.mjs';
import {
  historyModelPoints,
  isHistoryModelPlace,
  matchHistoryModelSelection,
  sameHistoryModelObservation,
} from './history-model-readiness.mjs';
import {
  createHistoryPaintBarrier,
  historySelectionStamp,
  sameHistoryPaintStamp,
} from './history-paint-authority.mjs';
import { LINE_HEIGHT } from './layout.mjs';
import {
  canvasDocumentPoint,
  canvasDocumentBounds,
  canvasCaretScrollLeft,
} from './canvas-pointer-coordinates.mjs';
import { hwpUnitPixels } from './hwp-units.mjs';
import { structureErrorMessage } from './structure-error-message.mjs';
import { replacementRefusal } from './object-range-edit.mjs';
import { keepLines, keptLines } from './styled-clipboard.mjs';
import {
  hitText,
  caretGeometry,
  nearestText,
  nearestPage,
  pageAreaPoint,
  sameParagraph,
  selectableText,
  paragraphTarget,
  rowSelectionRects,
} from './text-geometry.mjs';
import {
  joinedSyllableStart,
  snapUnit,
  textChange,
  wordAround,
  wordBoundary,
} from './text-input.mjs';
import { navigateText, adjacentParagraphBoundary } from './text-navigation.mjs';
import { sourceTextChange } from './text-offsets.mjs';
import { normalizeParagraphReplacement } from '../../js/paragraph-replacement.mjs';
import {
  documentBlockRange,
  ownerBlockRange,
  paragraphSelectionEdge,
  paragraphSelectionOwner,
  paragraphSelectionRanges,
} from './paragraph-selection.mjs';
import { paragraphCompositionProjection } from './paragraph-composition.mjs';
import { deletionUnit, navigationIntent } from './navigation-intent.mjs';
import { TABLE_RESIZE_STEP, tableResizeScope } from './source-table-resize.mjs';
import { characterFontNameArgs } from '../../js/character-font-name-args.mjs';
import { characterShadeArgs } from '../../js/character-shade-args.mjs';
import { characterEffectArgs, characterEffectMode } from '../../js/character-effect-args.mjs';
import { hwp5CharacterOutlineArg } from '../../js/character-outline-args.mjs';
import { encodeCharacterRanges } from '../../js/character-range-batch.mjs';
import {
  characterTypingState,
  characterTypingSize,
  mergeTypingProperties,
  typingSourceSpan,
} from './character-typing-properties.mjs';
import { projectTypingDraftRanges } from './typing-format-draft.mjs';
import { createHistorySelectionStore } from './history-selection.mjs';
import { sourceTableGridHistory } from './source-table-grid-history.mjs';
import { sourceTableBlockRectangle } from './source-table-cell-band.mjs';
import { hitDrawingBoundary } from './drawing-boundary-hit.mjs';
import { hitTableBoundary, withTableHostRows } from './table-boundary-geometry.mjs';
import { appendQueuedText } from './queued-input.mjs';
import { createInputIntentQueue } from './input-intent-queue.mjs';
import { paragraphBreakShortcut } from './paragraph-break-shortcut.mjs';
import { paragraphBreakIntent } from './paragraph-split-command.mjs';
import { createSelectionEditPermission } from './selection-edit-permission.mjs';
import { pictureResizeTarget } from './picture-resize-target.mjs';
import { transferSelectedText, pasteClipboardText } from './clipboard-transfer.mjs';
import { installCanvasPointerFrameGate } from './canvas-pointer-frame-gate.mjs';
import { createLatePress } from './late-press.mjs';
import { createHistoryInputIntentQueue } from './history-input-intent-queue.mjs';
import { matchesCreatedCellAck } from './created-cell-ack.mjs';
import { evenFieldMarks, pastFieldMarks } from './field-marks.mjs';
import { memoCardRows } from './memo-pane-layout.mjs';

const OBJECT_RANGE_NOTE = '표나 그림이 들어 있는 범위는 한 번에 지우거나 바꿀 수 없습니다.';
const OBJECT_CUT_NOTE = '표나 그림은 클립보드에 담을 수 없습니다. 지우려면 Delete 키를 누르세요.';
const withoutObjects = (text) => text.replaceAll('\ufffc', '');
const RANGE_FORMATTING_KINDS = Object.freeze([
  'formatting-patch',
  'character-properties-ranges',
  'character-outline-ranges',
  'character-effect-ranges',
  'character-strike-ranges',
  'character-underline-ranges',
  'character-text-color-ranges',
  'character-shade-ranges',
  'character-font-ranges',
  'character-font-name-ranges',
]);
/** DOM draft and interaction only. Native acknowledgements own committed text. */
export function createCanvasEditor({
  canvas,
  viewport,
  input,
  renderer,
  controls,
  note,
  queryEditRange = null,
  querySplitRange = null,
  platform = null,
  environment = {},
  historyAvailability = null,
  transferMultiParagraphSelection = null,
  requestStableNonTextHistory = null,
  historyModelState = null,
  prepareHistoryModelSelection = null,
  deferQueuedTypingProjection = null,
  onCommittedSelection = () => {},
  onComposition = () => {},
}) {
  const ownerDocument = environment.ownerDocument ?? input.ownerDocument ?? globalThis.document;
  const realm = ownerDocument?.defaultView ?? globalThis;
  const AbortController = environment.AbortController ?? realm.AbortController;
  platform ??= realm.navigator?.userAgentData?.platform ?? realm.navigator?.platform ?? '';
  // Going forward by word, macOS stops after the word and other systems before the next one.
  const wordEnd = /mac/i.test(platform);
  const clipboard = environment.clipboard ?? realm.navigator?.clipboard;
  const activeElement =
    environment.activeElement ??
    (() => input.getRootNode?.().activeElement ?? ownerDocument?.activeElement);
  let guardReadSelectionEvent = null;
  const events = new AbortController(),
    listen = (node, type, fn) =>
      node.addEventListener(
        type,
        (event) => {
          if (guardReadSelectionEvent?.(node, type, event) === false) return;
          fn(event);
        },
        { signal: events.signal },
      );
  let generatedGridSelectionEpoch = 0;
  // Interaction identity must survive neither A→B→A nor a cancelled composition.
  for (const type of ['select', 'beforeinput', 'compositionstart', 'compositionend'])
    listen(input, type, () => generatedGridSelectionEpoch++);
  listen(input, 'keydown', (event) => {
    // Context capture precedes this handler. Opening that same menu leaves the caret intact.
    if (
      !event.ctrlKey &&
      !event.altKey &&
      !event.metaKey &&
      ((event.key === 'ContextMenu' && !event.shiftKey) || (event.key === 'F10' && event.shiftKey))
    )
      return;
    generatedGridSelectionEpoch++;
  });
  listen(canvas, 'pointerdown', () => generatedGridSelectionEpoch++);
  let historyPaintBarrier;
  let documentReadSelection = null;
  const hostControls = controls;
  controls = {
    admitDocumentReadSelection: (token, range) =>
      hostControls.admitDocumentReadSelection?.(token, range) === true,
    ready: () => !events.signal.aborted && hostControls.ready(),
    busy: () =>
      events.signal.aborted || hostControls.busy() || historyPaintBarrier?.pending === true,
    request: (message) =>
      !events.signal.aborted &&
      (!documentReadSelection ||
        ['undo', 'redo', 'query-edit-range', 'query-split-range'].includes(message.kind)) &&
      hostControls.request(message),
    extendTable: hostControls.extendTable,
    hangParagraph: hostControls.hangParagraph,
    indentParagraphs: hostControls.indentParagraphs,
    cellBlock: hostControls.cellBlock,
    pasteCells: hostControls.pasteCells,
    resizeCells: hostControls.resizeCells,
    resizesCells: hostControls.resizesCells,
    pasteObject: hostControls.pasteObject,
    pressObject: hostControls.pressObject,
  };
  const readPointMatches = (range, point) =>
    point?.section === range.section &&
    (range.createdCell
      ? point.paragraph === undefined &&
        point.createdCell?.identity === range.createdCell.identity &&
        point.createdCell.row === range.createdCell.row &&
        point.createdCell.column === range.createdCell.column
      : !point.createdCell && point.paragraph === range.paragraph);
  const documentReadSelectionCurrent = (a, f) => {
    const read = documentReadSelection;
    if (
      !read ||
      !readPointMatches(read.range, a) ||
      !readPointMatches(read.range, f) ||
      !(
        (a.unit === read.range.startUnit && f.unit === read.range.endUnit) ||
        (f.unit === read.range.startUnit && a.unit === read.range.endUnit)
      )
    )
      return false;
    return controls.admitDocumentReadSelection(read.token, read.range);
  };
  let target = null,
    committed = '',
    anchor = null,
    focus = null,
    pending = null,
    composing = false,
    drag = null,
    dragOrigin = null,
    dragUnit = null,
    dragScroll = null,
    press = null;
  let blockSelection = null,
    cellBlock = null,
    leavesOnTab = false;
  let preferredX = null,
    dragScale = 1;
  let selectionOrigin = 'canvas';
  const viewScale = () => renderer.viewScale?.() ?? 1;
  let pictureResizeAvailable = false;
  // 다음 입력 의도의 private 수명이다. Native 토큰이나 문서 권위를 발급하지 않는다.
  let typingIntentRevision = 0;
  let plainPaste = false; // the next paste leaves the look of its text behind
  let pastedDraft = false; // the input holds text that was pasted, dropped or corrected
  const changedTypingIntent = () => {
    typingIntentRevision =
      Number.isSafeInteger(typingIntentRevision) && typingIntentRevision < Number.MAX_SAFE_INTEGER
        ? typingIntentRevision + 1
        : NaN;
  };
  let richTyping = null;
  let typingFont = null;
  let typingProperties = null;
  let multiComposition = null;
  let draftSelection = null;
  const inputIntents = createInputIntentQueue();
  let queuedInputCapture = null;
  let compositionInputCapture = null;
  let compositionInvalidated = false;
  const clearInputIntents = ({ preserveHistoryIntents = false } = {}) => {
    if (composing) compositionInvalidated = true;
    inputIntents.clear();
    // Ordered operations descend from this draft and cannot survive its rejection.
    if (!preserveHistoryIntents) clearHistoryIntents();
    queuedInputCapture = compositionInputCapture = null;
  };
  const textPending = () =>
    [
      'splice',
      'splice-font-name',
      'splice-character-properties',
      'splice-rich-character',
      'created-cell-text',
      'created-cell-splice',
    ].includes(pending?.kind);
  // Buffer only a draft descended from an active text edit. Native submission
  // still uses textEditable(), including a fresh selection-scoped permission.
  const pendingDraftEditable = () =>
    Boolean(target) &&
    controls.ready() &&
    !historyPending &&
    !multipleParagraphs() &&
    (textPending() || inputIntents.size > 0) &&
    Boolean(renderer.paragraph(target)?.selectable || renderer.paragraph(target)?.editable);
  const textAwaitingCommit = () =>
    pendingDraftEditable() || Boolean(target && input.value !== committed);
  const historySelections = createHistorySelectionStore();
  let historyRevision = null;
  let historyAvailable = false,
    historyPending = false,
    structureAvailable = false,
    mergeAvailable = false,
    structureTarget = null;
  let deferredComposition = null,
    deferredReplies = [];
  // A command of the ordered queue changes the document while the user may already type what
  // comes after it. The input stays open until that command has placed the caret.
  let heldUpdate = null,
    heldRange = null;
  const applyHeldUpdate = () => {
    if (!heldUpdate) return;
    const { origin } = heldUpdate;
    heldUpdate = null;
    resetExternalSelection(controller, origin, {
      rememberSelection: false,
      preserveHistoryIntents: true,
    });
  };
  let ackProjectionSequence = 0,
    deferredTypingCheck = null;
  let historyModelWitness = null;
  let historyModelPreparation = null;
  let historyPresentationReport = null;
  let formattingPaint = null;
  const historyModelReady = () => {
    if (
      !historyModelWitness ||
      events.signal.aborted ||
      ownerDocument?.visibilityState === 'hidden' ||
      typeof historyModelState !== 'function'
    )
      return false;
    const state = historyModelState();
    return (
      sameHistoryModelObservation(historyModelWitness, state) &&
      matchHistoryModelSelection(
        state,
        historyRevision,
        { anchor, focus },
        renderer.paragraph(focus),
      )
    );
  };
  const nativeHistoryReady = () =>
    !events.signal.aborted &&
    !deferredComposition &&
    !composing &&
    !pending &&
    !historyPending &&
    !inputIntents.size &&
    (!target || input.value === committed) &&
    hostControls.ready() &&
    !hostControls.busy() &&
    (!historyPaintBarrier?.pending || historyModelReady());
  const historyIntents = createHistoryInputIntentQueue({
    ...(typeof historyModelState === 'function'
      ? {
          nativeReady: nativeHistoryReady,
          readyForKind: (kind) => (kind === 'history' && historyModelReady() ? true : undefined),
        }
      : {}),
    ready: () =>
      !deferredComposition &&
      !composing &&
      !pending &&
      !historyPending &&
      !inputIntents.size &&
      (!target || input.value === committed) &&
      controls.ready() &&
      !controls.busy(),
    history: (kind) => performHistory(kind),
    input: (intent) => applyOrderedInput(intent),
    error: (error) => report(`대기 명령을 적용할 수 없습니다: ${error.message}`),
    commandFinished: () => {
      if (composing && deferredComposition) return;
      const focused = heldUpdate !== null && activeElement() === input;
      applyHeldUpdate();
      // The keys keep going to the document when the command leaves no caret.
      if (focused && !target) canvas.focus({ preventScroll: true });
    },
  });
  // A running command reads the settled document, whatever was typed behind it meanwhile.
  const historyInputPending = () =>
    (historyIntents.size > 0 && !historyIntents.running) ||
    historyPaintBarrier?.pending === true ||
    RANGE_FORMATTING_KINDS.includes(pending?.kind);
  // What is typed now has to wait for a queued or running command.
  const orderedInputPending = () => historyIntents.running || historyInputPending();
  // A new paragraph, a join or a replaced block is on its way, and the next key starts at its caret.
  const structurePending = () =>
    (historyPending && structureTarget !== null) || pending?.kind === 'replace-paragraph-ranges';
  const inputWaits = () => orderedInputPending() || structurePending() || textAwaitingCommit();
  historyPaintBarrier = createHistoryPaintBarrier({
    isPainted(selection) {
      if (historyModelPreparation) return false;
      if (
        events.signal.aborted ||
        ownerDocument?.visibilityState === 'hidden' ||
        !sameHistoryPaintStamp(
          historySelectionStamp(selection),
          historySelectionStamp({ anchor, focus }),
        ) ||
        renderer.isSelectionPainted?.(selection) !== true
      )
        return false;
      // 기존 경로는 ACK에서 geometry를 확인했습니다. 빠른 모델 경로만 최종 frame에서 확인합니다.
      if (!historyModelWitness) return true;
      if (!historyModelReady()) return false;
      const paragraph = renderer.paragraph(selection.focus);
      if (
        !paragraphSelectionRanges([paragraph], selection.anchor, selection.focus, () => 'single', {
          sourcePositions: false,
          includeEmpty: true,
        })
      )
        return false;
      const currentLayout = renderer.layout();
      if (
        !caretGeometry(currentLayout, selection.anchor) ||
        !caretGeometry(currentLayout, selection.focus)
      )
        return false;
      const top = viewport.scrollTop,
        left = viewport.scrollLeft;
      reveal();
      if (top !== viewport.scrollTop || left !== viewport.scrollLeft) {
        paint();
        return false;
      }
      // layout/reveal 중 재진입이나 stamp 변경이 있으면 이전 paint로 다음 입력을 해제하지 않습니다.
      return (
        historyModelReady() &&
        sameHistoryPaintStamp(
          historySelectionStamp(selection),
          historySelectionStamp({ anchor, focus }),
        ) &&
        renderer.isSelectionPainted?.(selection) === true
      );
    },
    release() {
      if (indentRange?.awaitingPaint) indentRange = null;
      const completedFormatting = formattingPaint?.phase === 'paint' ? formattingPaint : null;
      const completedReport = completedFormatting?.report ?? historyPresentationReport;
      if (completedFormatting) formattingPaint = null;
      historyPresentationReport = null;
      // The place of an undo is on the screen now. The next paint must not wait for it again.
      historyModelWitness = null;
      canvas.dataset.selectionAuthority = 'current';
      input.setAttribute('aria-busy', 'false');
      // 확인한 Canvas 선택을 DOM에도 재확정한 뒤 대기 의도를 실행합니다.
      setSelection(anchor, focus, preferredX, selectionOrigin);
      // 기존 의도 큐의 Native 대기 표시도 해제한 뒤 현재 가용성을 알린다.
      historyIntents.wake();
      queueMicrotask(() => {
        if (
          !events.signal.aborted &&
          completedReport !== null &&
          reportedNoteRevision === completedReport &&
          !historyIntents.size &&
          !historyPaintBarrier.pending &&
          !historyPending &&
          !pending
        )
          report(
            completedFormatting
              ? '서식 처리 · 화면 반영 완료'
              : '실행 취소/다시 실행 적용 · 화면 반영 완료',
          );
        completedFormatting?.resolve(true);
      });
    },
  });
  let splitQueryAvailable = false;
  let paragraphBreakAvailable = false;
  const multipleParagraphs = () => Boolean(anchor && focus && !sameParagraph(anchor, focus));
  let indentRange = null;
  const clearHistoryIntents = () => {
    indentRange = null;
    historyIntents.clear();
  };
  const sameIndentRange = (range) =>
    range &&
    sameParagraph(range.anchor, anchor) &&
    sameParagraph(range.focus, focus) &&
    range.anchor.unit === anchor.unit &&
    range.focus.unit === focus.unit;
  const hasTabSelection = () =>
    multipleParagraphs() ||
    (anchor && focus && anchor.unit !== focus.unit) ||
    input.selectionStart !== input.selectionEnd;
  const rangePermission = createSelectionEditPermission();
  const splitPermission = createSelectionEditPermission({ kind: 'query-split-range' });
  const intentChange = (intent) => ({
    startUnit: intent.startUnit,
    endUnit: intent.endUnit,
    text: intent.text,
  });
  const draftTextChange = () => {
    if (!pending && !composing && inputIntents.size) {
      try {
        return intentChange(inputIntents.peek(committed));
      } catch {
        return null;
      }
    }
    return textChange(
      committed,
      input.value,
      draftSelection && {
        startUnit: Math.min(draftSelection.anchor.unit, draftSelection.focus.unit),
        endUnit: Math.max(draftSelection.anchor.unit, draftSelection.focus.unit),
        inputType: draftSelection.inputType,
      },
    );
  };
  const wholeTextEditable = () =>
    Boolean(target) &&
    !multipleParagraphs() &&
    renderer.paragraph(target)?.editable === true &&
    (!target.createdCell ||
      renderer.createdCellCanonicalRuns?.(target) !== true ||
      Boolean(renderer.createdCellTypingOwner?.(target)));
  const editRange = () => {
    if (target?.createdCell) return null;
    if (!target || !anchor || !focus || multipleParagraphs()) return null;
    const change = input.value !== committed ? draftTextChange() : null;
    const range = change ?? {
      startUnit: Math.min(anchor.unit, focus.unit),
      endUnit: Math.max(anchor.unit, focus.unit),
      text: '',
    };
    const source = sourceTextChange(range, renderer.paragraph(target)?.sourceOffsets);
    return {
      section: target.section,
      paragraph: target.paragraph,
      startUnit: source.startUnit,
      endUnit: source.endUnit,
    };
  };
  const textEditable = () =>
    !cellBlock &&
    (wholeTextEditable() || Boolean(editRange() && rangePermission.allowed(editRange())));
  const objectRanges = () => renderer.objectRangeReplacementAvailable?.() === true;
  // What a replacement of this selection covers. Null when a paragraph in it cannot change.
  const replaceableRanges = () => {
    const ranges =
      (objectRanges() && renderer.ownerReplacementRanges?.(anchor, focus)) ||
      renderer.replacementRanges?.(anchor, focus);
    const changes = (row) => (objectRanges() ? selectableText(row) : row?.editable === true);
    return ranges?.length && ranges.every((range) => changes(renderer.paragraph(range)))
      ? ranges
      : null;
  };
  const multiCompositionAvailable = () =>
    multipleParagraphs() &&
    renderer.paragraphReplacementAvailable?.() === true &&
    replaceableRanges() !== null;
  const updateReadOnly = () => {
    input.readOnly =
      Boolean(documentReadSelection) ||
      Boolean(cellBlock) ||
      compositionInvalidated ||
      !controls.ready() ||
      (!textEditable() && !multiCompositionAvailable() && !pendingDraftEditable());
    if (
      typeof queryEditRange === 'function' &&
      controls.ready() &&
      !controls.busy() &&
      !pending &&
      !historyPending &&
      target &&
      !wholeTextEditable() &&
      renderer.paragraph(target)?.selectable &&
      editRange()
    ) {
      const request = rangePermission.request(editRange());
      if (request && queryEditRange(request) === false) rangePermission.invalidate();
    }
    if (
      typeof querySplitRange === 'function' &&
      splitQueryAvailable &&
      controls.ready() &&
      !controls.busy() &&
      structureAvailable &&
      !pending &&
      !historyPending &&
      target &&
      !wholeTextEditable() &&
      renderer.paragraph(target)?.selectable &&
      editRange() &&
      input.value === committed
    ) {
      const request = splitPermission.request(editRange());
      if (
        request &&
        querySplitRange({
          ...request,
          anchored: renderer.paragraph(target)?.anchoredSplitAvailable === true,
        }) === false
      )
        splitPermission.invalidate();
    }
  };
  let reportedNote = '';
  let reportedNoteRevision = 0;
  const report = (text) => {
    note.textContent = text;
    reportedNote = text;
    reportedNoteRevision++;
  };
  const compositionProjection = () => {
    if (!multiComposition) return null;
    const start = paragraphSelectionEdge(multiComposition.anchor, multiComposition.focus);
    return paragraphCompositionProjection(renderer.paragraph(start), start, input.value);
  };
  const textOwner = (point) => paragraphSelectionOwner(renderer.paragraph(point));
  const bodyRow = (row) => textOwner(row) === `section:${row.section}:body`;
  // Where a caret may go: the whole body, or for a selection only beside its anchor.
  const reachableRow = (extend) => {
    if (!extend && !focus.createdCell) return bodyRow;
    const from = extend ? anchor : focus,
      owner = textOwner(from);
    return (row) => (owner === null ? sameParagraph(row, from) : textOwner(row) === owner);
  };
  // A table alone in its paragraph has no text line, but the caret can stand beside it.
  const caretLayout = () => withTableHostRows(renderer.layout(), renderer.paragraph);
  const documentEdge = (end, extend) => {
    const accept = reachableRow(extend);
    const rows = caretLayout().rows.filter((row) => selectableText(row) && accept(row));
    const row = rows.at(end ? -1 : 0);
    return (
      row && {
        ...paragraphTarget(row),
        unit: end ? row.endUnit : row.startUnit,
        affinity: end ? 'backward' : 'forward',
      }
    );
  };
  // One screen up or down, less a line that stays in view.
  const pagePoint = (forward, extend) => {
    const caret = caretGeometry(renderer.layout(), focus),
      box = caret?.screenBounds ?? caret;
    if (!box) return null;
    const step = Math.max(viewport.clientHeight / viewScale() - 2 * box.height, box.height);
    return nearestText(
      caretLayout(),
      preferredX ?? caret.x,
      box.y + box.height / 2 + (forward ? step : -step),
      reachableRow(extend),
    );
  };
  // The start of this paragraph or of the one before it, or the start of the next one.
  const paragraphPoint = (forward) => {
    const start = hwp5StructuralEditableStart(renderer.paragraph(focus));
    if (!forward && focus.unit > start) return { ...focus, unit: start, affinity: 'forward' };
    const next = renderer.adjacentParagraph?.(focus, forward);
    if (next) return { ...next, unit: 0, affinity: 'forward' };
    return { ...focus, unit: forward ? renderer.paragraph(focus).text.length : start };
  };
  // In text that runs down, the next letter is below and the next line to the left.
  const turnedKeys = {
    ArrowDown: 'ArrowRight',
    ArrowUp: 'ArrowLeft',
    ArrowLeft: 'ArrowDown',
    ArrowRight: 'ArrowUp',
  };
  const extendedNavigation = (
    { key: pressed, paragraphEdge = false, documentEdge: toDocumentEdge = false, word = false },
    extend = true,
  ) => {
    const layout = renderer.layout(),
      line = focus && layout?.rows[caretGeometry(layout, focus)?.row];
    const key =
      line?.vertical && !paragraphEdge && !toDocumentEdge && !word
        ? (turnedKeys[pressed] ?? pressed)
        : pressed;
    if (
      pending ||
      historyPending ||
      composing ||
      input.value !== committed ||
      !controls.ready() ||
      controls.busy()
    )
      return null;
    const paragraph = renderer.paragraph(focus);
    if (!paragraph) return null;
    const paging = ['PageUp', 'PageDown'].includes(key),
      vertical = ['ArrowUp', 'ArrowDown'].includes(key);
    if (toDocumentEdge || paging || (paragraphEdge && vertical)) {
      const caret = paging && caretGeometry(renderer.layout(), focus);
      const point = toDocumentEdge
        ? documentEdge(key === 'End', extend)
        : paging
          ? pagePoint(key === 'PageDown', extend)
          : paragraphPoint(key === 'ArrowDown');
      if (!point) return null;
      if (extend && !sameParagraph(anchor, point) && !renderer.selectionRanges?.(anchor, point))
        return null;
      const [from, to] = extend ? evenSelection(anchor, point, true) : [point, point];
      return { anchor: from, focus: to, preferredX: paging ? (preferredX ?? caret.x) : null };
    }
    // 선택을 접는 좌우 이동은 기존 선택의 끝점에서 멈춘다.
    if (!extend && anchor.unit !== focus.unit && ['ArrowLeft', 'ArrowRight'].includes(key)) {
      return navigateText(renderer.layout(), paragraph.text, anchor, focus, key);
    }
    const acceptRow = (row) =>
      sameParagraph(row, focus) ||
      Boolean(
        renderer.selectionRanges?.(anchor, {
          ...focus,
          section: row.section,
          paragraph: row.paragraph,
          unit: row.startUnit,
        }),
      );
    let next = navigateText(caretLayout(), paragraph.text, anchor, focus, key, {
      extend: true,
      crossParagraph: true,
      preferredX,
      word,
      wordEnd,
      acceptRow,
    });
    if (next?.focus.unit === focus.unit && ['ArrowLeft', 'ArrowRight'].includes(key)) {
      const point = renderer.adjacentParagraph
        ? renderer.adjacentParagraph(focus, key === 'ArrowRight')
        : adjacentParagraphBoundary(renderer.layout(), focus, key);
      if (!extend && renderer.adjacentParagraph)
        return point ? { anchor: point, focus: point } : null;
      if (point) next = { anchor, focus: point };
    }
    if (!next) return null;
    if (
      !sameParagraph(next.anchor, next.focus) &&
      !renderer.selectionRanges?.(next.anchor, next.focus)
    )
      return null;
    const [from, to] = extend
      ? evenSelection(next.anchor, next.focus, true)
      : [next.focus, next.focus];
    return { ...next, anchor: from, focus: to };
  };
  const place = () => {
    const caret = caretGeometry(
      renderer.layout(),
      compositionProjection()?.composition.focus ?? focus,
    );
    if (!caret) return;
    const bounds = canvasDocumentBounds(caret.screenBounds ?? caret, viewScale());
    if (!bounds) return;
    // Keep the real IME target at the painted caret, not far offscreen.
    const left = viewport.scrollLeft ?? 0;
    input.style.left = `${Math.max(left, Math.min(bounds.x, left + viewport.clientWidth - 2))}px`;
    input.style.height = `${bounds.height}px`;
    input.style.top = `${Math.max(viewport.scrollTop, Math.min(bounds.y, viewport.scrollTop + viewport.clientHeight - bounds.height))}px`;
  };
  renderer.onGeometry(() => {
    place();
    historyPaintBarrier.notify();
  });
  if (ownerDocument?.addEventListener)
    listen(ownerDocument, 'visibilitychange', () => {
      if (ownerDocument.visibilityState !== 'hidden') historyPaintBarrier.notify();
    });
  let mergeCapture = null;
  const paint = ({ deferGeometry = false, preserveQueuedTyping = false } = {}) => {
    if (mergeCapture?.block !== cellBlock) mergeCapture = null;
    if (composing || pending || historyPending || historyPaintBarrier?.pending || inputIntents.size)
      generatedGridSelectionEpoch++;

    let composition;
    if (multiComposition) composition = compositionProjection()?.composition;
    const change = composing && !multiComposition && draftTextChange();
    if (change)
      composition = {
        anchor: { ...target, unit: change.startUnit },
        focus: { ...target, unit: change.startUnit + change.text.length },
      };
    const interaction = {
      anchor,
      focus,
      // Keep the current cell-block highlight on its registered menu targets.
      // Recheck ownership on every paint; focus retention grants no edit permission.
      active:
        activeElement() === input ||
        drag !== null ||
        Boolean(cellBlock && allowsCellBlockMenuFocus(activeElement(), input)),
      composition,
      historyPending,
      cellBlock: cellBlock?.paint,
    };
    if (preserveQueuedTyping) renderer.select(interaction, true);
    else renderer.select(interaction);
    canvas.dataset.caret = focus ? `${focus.section}:${focus.paragraph}:${focus.unit}` : '';
    canvas.dataset.selection = anchor && focus ? `${anchor.unit}:${focus.unit}` : '';
    canvas.dataset.blockSelection = blockSelection?.stage ?? '';
    canvas.dataset.cellBlock = cellBlock?.stage ?? '';
    canvas.dataset.cellBlockCount = String(cellBlock?.paint.cells.size ?? 0);
    canvas.dataset.cellBlockActiveCell = cellBlock
      ? `${cellBlock.cell.row}:${cellBlock.cell.column}`
      : '';
    canvas.dataset.composing = String(composing);
    if (!deferGeometry) place();
    onComposition({
      composing,
      pending: Boolean(
        pending || historyPending || historyPaintBarrier.pending || inputIntents.size,
      ),
    });
    if (
      !composing &&
      !pending &&
      !historyPending &&
      !historyPaintBarrier.pending &&
      !inputIntents.size &&
      input.value === committed
    )
      onCommittedSelection(
        anchor && focus ? { anchor: { ...anchor }, focus: { ...focus } } : null,
        { origin: selectionOrigin },
      );
  };
  const sync = ({ deferGeometry = false } = {}) => {
    // 늦은 DOM select/keyup은 이력이 복원 중인 선택의 권위가 아닙니다.
    if (historyPaintBarrier.pending) return;
    if (!target || multipleParagraphs()) return;
    const backward = input.selectionDirection === 'backward';
    const minimum = hwp5StructuralEditableStart(renderer.paragraph(target));
    const start = Math.max(minimum, snapUnit(input.value, input.selectionStart)),
      end = Math.max(minimum, snapUnit(input.value, input.selectionEnd, true));
    if (input.selectionStart < minimum || input.selectionEnd < minimum)
      input.setSelectionRange(start, end, backward ? 'backward' : 'forward');
    const anchorUnit = backward ? end : start,
      focusUnit = backward ? start : end;
    if (anchor?.unit !== anchorUnit || focus?.unit !== focusUnit) {
      blockSelection = null;
      cellBlock = null;
    }
    if (anchor?.unit !== anchorUnit || focus?.unit !== focusUnit) preferredX = null;
    if (
      !(
        sameParagraph(anchor, target) &&
        anchor.unit === anchorUnit &&
        anchor.pageArea === target.pageArea &&
        anchor.pageOrdinal === target.pageOrdinal
      )
    )
      anchor = {
        ...target,
        unit: anchorUnit,
        affinity: anchor?.unit === anchorUnit ? anchor.affinity : 'forward',
      };
    if (
      !(
        sameParagraph(focus, target) &&
        focus.unit === focusUnit &&
        focus.pageArea === target.pageArea &&
        focus.pageOrdinal === target.pageOrdinal
      )
    )
      focus = {
        ...target,
        unit: focusUnit,
        affinity: focus?.unit === focusUnit ? focus.affinity : 'forward',
      };
    updateReadOnly();
    paint({ deferGeometry, preserveQueuedTyping: deferGeometry });
  };
  const resetTypingForUserSelection = (a, f) => {
    if (
      anchor &&
      focus &&
      (!sameParagraph(anchor, a) ||
        anchor.unit !== a.unit ||
        !sameParagraph(focus, f) ||
        focus.unit !== f.unit ||
        (richTyping && richTyping.owner !== currentTypingOwner(f)))
    ) {
      changedTypingIntent();
      typingFont = null;
      richTyping = null;
      changedTypingIntent();
      typingProperties = null;
    }
  };
  const editablePoint = (point) => {
    if (!point) return point;
    const minimum = hwp5StructuralEditableStart(renderer.paragraph(point));
    return point.unit < minimum ? { ...point, unit: minimum } : point;
  };
  /** A place that names no page of a repeated header is on the page in view. */
  const placedPoint = (point, beside) => {
    if (!point || point.pageArea) return point;
    const known = [beside, target].find((other) => other?.pageArea && sameParagraph(other, point));
    if (known) return { ...point, pageArea: known.pageArea, pageOrdinal: known.pageOrdinal };
    const middle = (viewport.scrollTop + viewport.clientHeight / 2) / viewScale();
    return pageAreaPoint(renderer.layout(), point, middle);
  };
  const setSelection = (
    a,
    f,
    nextX = null,
    origin = 'canvas',
    block = null,
    nextCellBlock = null,
    documentRead = null,
  ) => {
    if (!documentRead && documentReadSelectionCurrent(a, f)) documentRead = documentReadSelection;
    const read =
      documentRead && controls.admitDocumentReadSelection(documentRead.token, documentRead.range);
    if (documentRead && !read) return false;
    if (a && f && !composing) compositionInvalidated = false;
    documentReadSelection = read ? documentRead : null;
    if (!read) {
      a = editablePoint(placedPoint(a, f));
      f = editablePoint(placedPoint(f, a));
      if (f?.pageArea && !target?.pageArea && sameParagraph(target, f)) target = paragraphTarget(f);
    }
    blockSelection = block;
    if (cellBlock !== nextCellBlock) mergeCapture = null;
    cellBlock = nextCellBlock;
    selectionOrigin = origin;
    if (draftSelection && !sameParagraph(draftSelection.focus, f)) draftSelection = null;
    if (typingFont && !sameParagraph(typingFont, f)) {
      changedTypingIntent();
      typingFont = null;
    }
    if (richTyping && !sameParagraph(richTyping, f)) {
      changedTypingIntent();
      richTyping = null;
    }
    if (typingProperties && !sameParagraph(typingProperties, f)) {
      changedTypingIntent();
      typingProperties = null;
    }
    preferredX = nextX;
    anchor = a;
    focus = f;
    if (sameParagraph(a, f))
      input.setSelectionRange(
        Math.min(a.unit, f.unit),
        Math.max(a.unit, f.unit),
        a.unit > f.unit ? 'backward' : 'forward',
      );
    updateReadOnly();
    paint();
    return true;
  };
  // A range the user picks holds both hidden marks of a field or neither, so that commands accept it.
  // A key moves the focus only onward. Otherwise the next press would land on the same place.
  const evenSelection = (a, f, byKey = false) => {
    if (input.value !== committed) return [a, f];
    const forward = paragraphSelectionEdge(a, f) === a;
    const [first, last] = forward ? [a, f] : [f, a];
    const head = renderer.paragraph(first),
      tail = renderer.paragraph(last);
    if (!head || !tail) return [a, f];
    const start = byKey && !forward ? -1 : 0,
      end = byKey && forward ? 1 : 0;
    const [from, to] = sameParagraph(a, f)
      ? evenFieldMarks(head, first.unit, last.unit, { start, end })
      : [
          evenFieldMarks(head, first.unit, head.text.length, { start, end: null })[0],
          evenFieldMarks(tail, 0, last.unit, { start: null, end })[1],
        ];
    const placed = (at, unit) => (at.unit === unit ? at : { ...at, unit });
    return forward
      ? [placed(first, from), placed(last, to)]
      : [placed(last, to), placed(first, from)];
  };
  const canRequestBlockSelection = () =>
    !events.signal.aborted &&
    activeElement() === input &&
    !input.disabled &&
    Boolean(target && anchor && focus) &&
    !compositionInvalidated &&
    drag === null &&
    controller.settled() &&
    controls.ready() &&
    !controls.busy();
  const applyBlockSelection = (a, f, block, nextX = null, nextCellBlock = null, scroll = true) => {
    if (sameParagraph(a, f) && !sameParagraph(target, f)) {
      const row = renderer.paragraph(f);
      if (!selectableText(row)) return false;
      target = paragraphTarget(f);
      committed = input.value = row.text;
    }
    resetTypingForUserSelection(a, f);
    if (!setSelection(a, f, nextX, 'canvas', block, nextCellBlock)) return false;
    if (scroll) reveal();
    return true;
  };
  const currentCellBlockContext = () => {
    if (
      events.signal.aborted ||
      input.disabled ||
      !focus ||
      drag !== null ||
      compositionInvalidated ||
      !controller.settled() ||
      historyPaintBarrier.pending ||
      !controls.ready() ||
      controls.busy() ||
      !caretGeometry(renderer.layout(), focus)
    )
      return null;
    return tableCellBlockContext(renderer.viewContent?.(), focus, renderer.paragraph(focus));
  };
  const applyCellBlock = (context, stage, start, cell, point, scroll = true) => {
    const next = { ...context, stage, start, cell };
    next.paint = tableCellBlockPaint(next);
    return applyBlockSelection(point, point, null, null, next, scroll);
  };
  // The first place in a cell that can hold the block's hidden caret.
  const cellBlockPoint = ({ table, created }, cell) => {
    const { section, identity } = table;
    const points = created
      ? [{ section, createdCell: { identity, row: cell.row, column: cell.column } }]
      : cell.paragraphs.map((paragraph) => ({ section, paragraph }));
    for (const address of points) {
      const point = editablePoint({ ...address, unit: 0, affinity: 'forward' });
      if (
        tableCellBlockContext(renderer.viewContent?.(), point, renderer.paragraph(point))?.cell ===
          cell &&
        caretGeometry(renderer.layout(), point)
      )
        return point;
    }
    return null;
  };
  const captureSourceTableCellBlock = (purpose = 'merge') => {
    const split = purpose === 'split';
    const appearance = purpose === 'appearance';
    const alignment = purpose === 'vertical-alignment';
    const equalizeWidth = purpose === 'width';
    const equalizeHeight = purpose === 'height';
    const capability = alignment
      ? 'originalCellVerticalAlignmentBatchAvailable'
      : split
        ? 'sourceTableCellSplitAvailable'
        : equalizeHeight
          ? 'sourceTableCellHeightAvailable'
          : equalizeWidth
            ? 'sourceTableCellWidthAvailable'
            : 'sourceTableCellMergeAvailable';
    const block = cellBlock;
    const context = currentCellBlockContext();
    const savedFocus = focus;
    const content = renderer.viewContent?.();
    if (
      !context ||
      context.created ||
      (!split && !appearance && (!block || block.paint.cells.size < 2)) ||
      !['hwpx', 'hwp5'].includes(content?.format) ||
      (!appearance && content[capability] !== true)
    )
      return null;
    if (
      mergeCapture?.block === block &&
      mergeCapture.focus === savedFocus &&
      mergeCapture.purpose === purpose &&
      mergeCapture.content === content
    )
      return mergeCapture.value.current() ? mergeCapture.value : null;
    const table = context.table;
    const selected = block?.paint.cells ?? new Set([context.cell.listNode]);
    const current = () =>
      cellBlock === block &&
      renderer.viewContent?.() === content &&
      currentCellBlockContext()?.table === table &&
      (block != null || focus === savedFocus) &&
      cellBlock === block;
    if (!current()) return null;
    const { section, tableNode, rows, columns, cells } = table;
    const witness = {
      section,
      tableNode,
      rows,
      columns,
      cells: cells
        .filter((cell) => selected.has(cell.listNode))
        .map(({ listNode, row, column, paragraphs }) => ({
          listNode,
          row,
          column,
          paragraphs: [...paragraphs],
        })),
    };
    if (witness.cells.length !== selected.size || !current()) return null;
    const value = { witness, current, table };
    mergeCapture = { block, focus: savedFocus, purpose, content, value };
    return value;
  };
  const requestCellBlock = (extend = false, fromContext = false) => {
    const saved = focus;
    if (fromContext && (!currentCellBlockContext() || !focusInput() || focus !== saved))
      return false;
    const context = currentCellBlockContext();
    if (!context || activeElement() !== input) return false;
    const current = cellBlock?.table === context.table ? cellBlock : null;
    if (current?.stage === 'table') return true;
    if (extend && current?.stage === 'extend') return true;
    let stage = 'cell';
    if (extend || current?.stage === 'cell') stage = 'extend';
    else if (current?.stage === 'extend') stage = 'table';
    if (!applyCellBlock(context, stage, current?.start ?? context.cell, context.cell, focus))
      return false;
    report(
      stage === 'table'
        ? '표 전체를 셀 블록으로 선택했습니다.'
        : stage === 'extend'
          ? '방향키로 셀 블록을 확장할 수 있습니다.'
          : '현재 셀을 선택했습니다. 방향키로 선택 셀을 옮길 수 있습니다.',
    );
    return true;
  };
  const moveCellBlock = (key) => {
    const current = cellBlock;
    const context = currentCellBlockContext();
    if (!context || current.table !== context.table || current.stage === 'table') return;
    const cell = adjacentBlockCell(current.table, current.cell, key);
    if (!cell) return;
    const point = cellBlockPoint(current, cell);
    if (point)
      applyCellBlock(
        context,
        current.stage,
        current.stage === 'cell' ? cell : current.start,
        cell,
        point,
      );
  };
  /** The whole row or column of the current cell, from one edge of the table to the other. */
  const fillCellBlock = (row) => {
    const current = cellBlock;
    const context = currentCellBlockContext();
    if (!context || current.table !== context.table) return;
    const [start, end] = row
      ? [edgeBlockCell(current.table, current.cell, 'ArrowLeft'), 'ArrowRight']
      : [edgeBlockCell(current.table, current.cell, 'ArrowUp'), 'ArrowDown'];
    const cell = edgeBlockCell(current.table, current.cell, end);
    const point = cellBlockPoint(current, cell);
    if (point && applyCellBlock(context, 'extend', start, cell, point))
      report(row ? '줄 전체를 셀 블록으로 선택했습니다.' : '칸 전체를 셀 블록으로 선택했습니다.');
  };
  const dragText = (event) => {
    const free =
      !pending && !composing && !historyPending && input.value === committed ? point(event) : null;
    let next = free && renderer.selectionRanges?.(anchor, free) ? free : null;
    if (!next && !anchor.createdCell && controller.settled()) {
      const { x, y } = coordinates(event);
      next = nearestText(caretLayout(), x, y, reachableRow(true));
    }
    next ??= point(event, target);
    return next ? dragTextTo(next) : false;
  };
  const dragTextTo = (next) => {
    const [from, to] = evenSelection(...(dragUnit ? dragUnitRange(next) : [anchor, next]));
    resetTypingForUserSelection(from, to);
    return setSelection(from, to);
  };
  // The word or paragraph a double or triple click selects, and a drag after it adds.
  const unitRange = (kind, at) => {
    const row = renderer.paragraph(at);
    const [start, end] = (kind === 'paragraph'
      ? [0, row.text.length]
      : wordAround(row, (editablePoint(at) ?? at).unit)) ?? [at.unit, at.unit];
    return [
      { ...at, unit: start, affinity: 'forward' },
      { ...at, unit: end, affinity: 'backward' },
    ];
  };
  const dragUnitRange = (next) => {
    const [start, end] = dragUnit.range,
      [from, to] = unitRange(dragUnit.kind, next);
    return paragraphSelectionEdge(start, from) === start ? [start, to] : [end, from];
  };
  // Dragging from one cell into another selects cells. Coming back selects text again.
  const dragCellBlock = (event) => {
    if (
      compositionInvalidated ||
      !controller.settled() ||
      !controls.ready() ||
      controls.busy() ||
      documentReadSelection
    )
      return cellBlock !== null;
    const origin = cellBlock ? dragOrigin : anchor;
    const context = tableCellBlockContext(
      renderer.viewContent?.(),
      origin,
      origin && renderer.paragraph(origin),
    );
    if (!context) return false;
    const { x, y } = coordinates(event);
    const cell = tableCellAtPoint(renderer.layout(), context, x, y);
    if (!cell || cell === context.cell) {
      if (!cellBlock || !cell) return cellBlock !== null;
      target = paragraphTarget(origin);
      committed = input.value = renderer.paragraph(origin).text;
      anchor = focus = origin;
      cellBlock = mergeCapture = null;
      // Publish once. A second selection in the same move would arrive late and be refused.
      if (!dragText(event)) setSelection(origin, origin);
      return true;
    }
    if (cellBlock?.table === context.table && cellBlock.cell === cell) return true;
    const point = cellBlockPoint(context, cell);
    if (!point) return cellBlock !== null;
    dragOrigin = origin;
    return applyCellBlock(context, 'extend', context.cell, cell, point, false);
  };
  const requestBlockSelection = () => {
    if (cellBlock) return requestCellBlock(true);
    if (!canRequestBlockSelection()) return false;
    const base = blockSelection?.base ?? focus;
    switch (blockSelection?.stage) {
      case 'caret': {
        const row = renderer.paragraph(base);
        if (!selectableText(row)) return false;
        const range = wordAround(row, base.unit);
        const [start, end] = range ?? [base.unit, base.unit];
        return applyBlockSelection(
          { ...base, unit: start },
          { ...base, unit: end },
          { stage: 'word', base },
        );
      }
      case 'word': {
        const row = renderer.paragraph(base);
        if (!selectableText(row)) return false;
        return applyBlockSelection(
          { ...base, unit: 0 },
          { ...base, unit: row.text.length },
          { stage: 'paragraph', base },
        );
      }
      case 'paragraph': {
        const range = documentBlockRange(renderer.viewContent?.(), base);
        if (
          !range ||
          editablePoint(range.anchor).unit !== range.anchor.unit ||
          !applyBlockSelection(range.anchor, range.focus, { stage: 'document', base })
        )
          report('현재 미리보기에서는 문서 전체를 하나의 블록으로 선택할 수 없습니다.');
        return true;
      }
      case 'document':
        return true;
      default:
        if (!applyBlockSelection(base, base, { stage: 'caret', base })) return false;
        report('블록 시작 위치를 설정했습니다.');
        return true;
    }
  };
  const richTypingAvailable = () =>
    Number.isInteger(historyRevision) &&
    historyRevision >= 0 &&
    wholeTextEditable() &&
    Number.isSafeInteger(renderer.richTypingScope?.(target));
  const currentRichTyping = () =>
    richTyping && sameParagraph(richTyping, target) && richTyping.owner === currentTypingOwner()
      ? richTyping
      : null;
  const currentRichCharacter = () => currentRichTyping()?.character ?? null;
  const currentTypingOwner = (point = target) =>
    point?.createdCell
      ? (renderer.createdCellTypingOwner?.(point)?.owner ?? null)
      : paragraphSelectionOwner(renderer.paragraph(point));
  const setRichTyping = (owned, onCommit = null) => {
    if (!richTypingAvailable()) return false;
    const patch = caretRichCharacter(owned);
    if (!patch || !Object.keys(patch).length) return false;
    const scope = renderer.richTypingScope(target);
    const owner = currentTypingOwner();
    const current = currentRichTyping();
    let previous = current?.scope === scope && current.owner === owner ? current.character : {};
    if (typingProperties && sameParagraph(typingProperties, target))
      previous = mergeCaretRichCharacter(previous, typingProperties.properties);
    if (typingFont && sameParagraph(typingFont, target))
      previous = mergeCaretRichCharacter(
        previous,
        caretRichCharacter({ kind: 'font-name', ...typingFont }),
      );
    richTyping = {
      ...target,
      scope,
      owner,
      character: mergeCaretRichCharacter(previous, patch),
    };
    typingProperties = typingFont = null;
    changedTypingIntent();
    onCommit?.(typingIntentRevision);
    report('다음 입력에 적용할 글자 서식을 지정했습니다.');
    return true;
  };
  const rejectRichDraft = (message) => {
    clearInputIntents();
    draftSelection = null;
    input.value = committed;
    renderer.preview(null);
    if (anchor && focus) setSelection(anchor, focus);
    report(message);
  };
  const pump = (requestedChange = null) => {
    if (!target || composing || pending || historyPending || !controls.ready() || controls.busy())
      return;
    if (
      richTyping &&
      sameParagraph(richTyping, target) &&
      richTyping.owner !== currentTypingOwner()
    ) {
      richTyping = null;
      changedTypingIntent();
      rejectRichDraft('입력 대기 서식의 문단 소유자가 바뀌어 적용하지 않았습니다.');
      return;
    }
    const sourceRange =
      requestedChange &&
      sourceTextChange(requestedChange, renderer.paragraph(target)?.sourceOffsets);
    const permitted = requestedChange
      ? wholeTextEditable() ||
        rangePermission.allowed({
          ...target,
          startUnit: sourceRange.startUnit,
          endUnit: sourceRange.endUnit,
        })
      : textEditable();
    if (!permitted) {
      if (currentRichTyping() && input.value !== committed)
        rejectRichDraft('현재 입력 위치에 지정한 서식을 적용할 수 없습니다.');
      return;
    }
    let queued = null,
      change;
    try {
      queued = !requestedChange && inputIntents.size ? inputIntents.peek(committed) : null;
      change = requestedChange ?? (queued ? intentChange(queued) : draftTextChange());
    } catch {
      clearInputIntents();
      input.value = committed;
      renderer.preview(null);
      sync();
      report('대기 입력의 기준 문서를 확인할 수 없어 적용하지 않았습니다.');
      return;
    }
    if (!change) {
      draftSelection = null;
      return;
    }
    const intent = change.text ? (queued ? queued.richTyping : currentRichTyping()) : null;
    const character = intent?.character;
    if (
      intent &&
      (!richTypingAvailable() ||
        !sameParagraph(intent, target) ||
        intent.scope !== renderer.richTypingScope(target) ||
        intent.owner !== currentTypingOwner() ||
        /\r/.test(change.text) ||
        (/\n/.test(change.text) &&
          target.createdCell &&
          renderer.paragraph(target)?.softLineBreakAvailable !== true))
    ) {
      rejectRichDraft('현재 입력 위치에 지정한 서식을 적용할 수 없습니다.');
      return;
    }
    preferredX = null;
    const font = change.text && typingFont && sameParagraph(typingFont, target) ? typingFont : null;
    const properties =
      change.text && typingProperties && sameParagraph(typingProperties, target)
        ? { ...typingProperties.properties }
        : null;
    const cellTyping = target.createdCell ? renderer.createdCellTypingOwner?.(target) : null;
    if (target.createdCell && renderer.createdCellCanonicalRuns?.(target) === true && !cellTyping) {
      rejectRichDraft('현재 생성 셀의 Native 서식 입력 권한을 확인할 수 없습니다.');
      return;
    }
    pending = {
      kind: target.createdCell
        ? cellTyping
          ? 'created-cell-splice'
          : 'created-cell-text'
        : character
          ? 'splice-rich-character'
          : font
            ? 'splice-font-name'
            : properties
              ? 'splice-character-properties'
              : 'splice',
      start: change.startUnit,
      end: change.endUnit,
      afterText:
        committed.slice(0, change.startUnit) + change.text + committed.slice(change.endUnit),
      ...(cellTyping
        ? {
            cellTypingOwner: cellTyping.owner,
            cellTypingScope: cellTyping.scope,
            // This command's canonical caret, not the final queued local draft.
            afterSelection: {
              anchor: {
                ...target,
                createdCell: { ...target.createdCell },
                unit: change.startUnit + change.text.length,
              },
              focus: {
                ...target,
                createdCell: { ...target.createdCell },
                unit: change.startUnit + change.text.length,
              },
            },
          }
        : {}),
      beforeSelection: queued?.beforeSelection ??
        draftSelection ?? {
          anchor: { ...target, unit: change.startUnit },
          focus: { ...target, unit: change.endUnit },
        },
    };
    draftSelection = null;
    const command =
      sourceRange ?? sourceTextChange(change, renderer.paragraph(target)?.sourceOffsets);
    const request = target.createdCell
      ? {
          kind: pending.kind,
          origin: 'canvas',
          section: target.section,
          identity: target.createdCell.identity,
          row: target.createdCell.row,
          column: target.createdCell.column,
          ...(cellTyping
            ? {
                startUnit: change.startUnit,
                endUnit: change.endUnit,
                text: change.text,
                insertion: { character: character ?? {} },
                expectedHistoryRevision: historyRevision,
                createdCellTypingScope: cellTyping.scope,
              }
            : { text: pending.afterText }),
        }
      : {
          kind: pending.kind,
          origin: 'canvas',
          section: target.section,
          paragraph: target.paragraph,
          ...command,
          ...(font ? { language: font.language, name: font.name } : {}),
          ...(properties ? { properties } : {}),
          ...(intent
            ? {
                insertion: { character },
                expectedHistoryRevision: historyRevision,
                richTypingScope: intent.scope,
              }
            : {}),
        };
    const reference = renderer.paragraph(target)?.currentReference;
    if (
      ['splice', 'splice-rich-character', 'created-cell-text', 'created-cell-splice'].includes(
        pending.kind,
      ) &&
      reference
    )
      request.reference = reference;
    if (requestedChange === null && !pastedDraft) request.typing = true;
    pastedDraft = false;
    if (!controls.request(request)) {
      pending = null;
      if (character) rejectRichDraft('서식 입력 요청을 접수하지 못했습니다.');
    } else if (queued) inputIntents.consume(committed);
    input.setAttribute('aria-busy', String(Boolean(pending)));
  };
  const reveal = () => {
    if (activeElement() !== input) return;
    if (showCaret()) input.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };
  const showCaret = () => {
    const caret = caretGeometry(renderer.layout(), focus);
    if (!caret) return false;
    const bounds = canvasDocumentBounds(caret.screenBounds ?? caret, viewScale());
    if (!bounds) return false;
    const left = canvasCaretScrollLeft(bounds.x, viewport.scrollLeft ?? 0, viewport.clientWidth);
    if (left !== null) viewport.scrollLeft = left;
    if (bounds.y < viewport.scrollTop) viewport.scrollTop = bounds.y;
    else if (bounds.y + bounds.height > viewport.scrollTop + viewport.clientHeight)
      viewport.scrollTop = bounds.y + bounds.height - viewport.clientHeight;
    place();
    return true;
  };
  /** Moves the selection out from under an open window, such as the one that found the text. */
  const showBesideWindows = () => {
    const caret = caretGeometry(renderer.layout(), focus);
    const bounds = caret && canvasDocumentBounds(caret.screenBounds ?? caret, viewScale());
    if (!bounds) return;
    const view = viewport.getBoundingClientRect(),
      height = viewport.clientHeight,
      top = bounds.y - viewport.scrollTop,
      left = bounds.x - (viewport.scrollLeft ?? 0);
    const windows = [...(ownerDocument?.querySelectorAll?.('dialog[open]') ?? [])]
      .map((element) => element.getBoundingClientRect())
      .map((box) => ({
        top: box.top - view.top,
        bottom: box.bottom - view.top,
        left: box.left - view.left,
        right: box.right - view.left,
      }))
      .filter((box) => box.top < height && box.bottom > 0);
    const covering = windows.find(
      (box) =>
        top < box.bottom && top + bounds.height > box.top && left >= box.left && left <= box.right,
    );
    if (covering || top < 0 || top + bounds.height > height) {
      const window = covering ?? windows[0] ?? { top: 0, bottom: 0 };
      // Above or below the window, whichever is larger and within reach of the view.
      const last = Math.max(0, (viewport.scrollHeight ?? Infinity) - height);
      const places = [
        { room: window.top, middle: window.top / 2 },
        { room: height - window.bottom, middle: (window.bottom + height) / 2 },
      ]
        .filter(({ room }) => window.bottom > 0 && room > bounds.height)
        .toSorted((a, b) => b.room - a.room)
        .map(({ middle }) => bounds.y + bounds.height / 2 - middle);
      const place = places.find((scroll) => scroll >= 0 && scroll <= last) ?? places[0];
      viewport.scrollTop = Math.min(last, Math.max(0, place ?? bounds.y - height / 4));
    }
    showCaret();
  };
  // 응답을 받은 뒤에는 새 본문이 이미 배치돼 있을 수 있습니다. 그때는 다시 배치하지 않습니다.
  const clearDraft = () => (renderer.clearDraft ? renderer.clearDraft() : renderer.preview(null));
  const draftPreview = () => {
    const change =
      pending && textPending()
        ? { startUnit: pending.start, endUnit: pending.end }
        : draftTextChange();
    return {
      ...target,
      text: input.value,
      characterRanges:
        target.createdCell && renderer.createdCellCanonicalRuns?.(target) === true
          ? (renderer.createdCellTypingDraftRanges?.(target, input.value, change, committed) ??
            null)
          : projectTypingDraftRanges(renderer.paragraph(target), input.value, change),
    };
  };
  const preview = () => {
    renderer.preview(draftPreview());
    sync();
    reveal();
  };
  const coordinates = (event) => {
    const box = canvas.getBoundingClientRect();
    return canvasDocumentPoint(
      event,
      box,
      viewport.scrollTop,
      viewScale(),
      viewport.scrollLeft ?? 0,
    );
  };
  installCanvasPointerFrameGate({
    canvas,
    renderer,
    signal: events.signal,
    waitingForText: (id) => latePress.selection(id)?.down === true,
    cancelDrag(pointerId) {
      if (drag !== pointerId) return;
      drag = null;
      clearInterval(dragScroll);
      if (canvas.hasPointerCapture(pointerId)) canvas.releasePointerCapture(pointerId);
    },
    onBlocked(event) {
      if (event.type === 'pointerup') finishLateDrag(event);
      if (event.type === 'pointerdown' && !latePress.press(event))
        report('화면 갱신 중입니다. 갱신된 화면에서 다시 선택하세요.');
    },
  });
  const pressReady = () =>
    renderer.isPaintedFrameCurrent?.() !== false &&
    nativeHistoryReady() &&
    !inputWaits() &&
    !historyPaintBarrier.pending;
  const latePress = createLatePress({
    ready: pressReady,
    seen: (event) => underPointer(event),
    place: placeLatePress,
    lost: () => report('화면이 바뀌어 누른 자리가 달라졌습니다. 다시 누르세요.'),
    wait: (run, time) => setTimeout(() => !events.signal.aborted && run(), time),
  });
  for (const type of ['pointerdown', 'wheel']) listen(canvas, type, () => latePress.cancel());
  for (const type of ['keydown', 'compositionstart']) listen(input, type, () => latePress.cancel());
  /** What the pointer is over: the text and the letter in it, or an object. */
  function underPointer(event, hit = point(event)) {
    const { x, y } = coordinates(event);
    const object = renderer.objectCursorAtLogicalPoint?.(x, y);
    if (object || !hit) return object ? 'object' : 'blank';
    return `${renderer.paragraph(hit)?.text}\n${hit.unit}`;
  }
  // The paragraph being composed still has its old text in the renderer until the ACK.
  const dragHit = (hit) =>
    hit && bodyRow(hit)
      ? { hit, text: sameParagraph(hit, target) ? input.value : renderer.paragraph(hit)?.text }
      : null;
  const confirmDragHit = ({ hit, text }, event) => {
    const current = point(event);
    return sameParagraph(hit, current) &&
      hit.unit === current.unit &&
      bodyRow(current) &&
      renderer.paragraph(current)?.text === text
      ? current
      : null;
  };
  const finishLateDrag = (event) => {
    const selection = latePress.selection(event.pointerId);
    if (!selection?.down) return;
    if (event.type === 'pointercancel' || event.type === 'lostpointercapture') latePress.cancel();
    else selection.down = false;
  };
  function placeLatePress(event) {
    const selection = event.selection;
    if (selection) {
      const { start, end, scale, down } = selection;
      const from = confirmDragHit(start, event);
      const to = end && confirmDragHit(end, end);
      if (!from || (end && !to) || scale !== viewScale()) {
        report('화면이 바뀌어 누른 자리가 달라졌습니다. 다시 누르세요.');
        return;
      }
      if (!selectTextRangeInternal({ ...from, startUnit: from.unit, endUnit: from.unit })) return;
      dragUnit = press = null;
      if (to && (sameParagraph(from, to) || renderer.selectionRanges?.(from, to))) dragTextTo(to);
      if (down) {
        drag = event.pointerId;
        dragScale = scale;
      }
      return;
    }
    if (controls.pressObject?.(event) === true) return;
    const location = coordinates(event);
    const picture = renderer.pictureAtLogicalPoint?.(location.x, location.y);
    if (picture) {
      selectPaintedPicture(picture);
      return;
    }
    const next = point(event) ?? blankPoint(location);
    if (!next) return;
    renderer.selectPicture?.(null);
    selectTextRangeInternal({ ...next, startUnit: next.unit, endUnit: next.unit });
    report('커서 위치를 선택했습니다.');
  }
  const point = (event, constrained = null) => {
    const { x, y } = coordinates(event);
    const layout = renderer.layout();
    return (
      hitTableBoundary(layout, x, y, (target) => renderer.paragraph(target), constrained) ??
      hitDrawingBoundary(layout, x, y, constrained) ??
      hitText(layout, x, y, constrained)
    );
  };
  // A click in a margin, below the text or beside the sheet goes to the nearest line of that page,
  // and one on the card of a memo to the nearest line of the memo.
  const blankPoint = ({ x, y }) => {
    const layout = caretLayout(),
      page = nearestPage(layout, x, y);
    if (renderer.objectCursorAtLogicalPoint?.(x, y)) return null;
    const inMemo = memoCardRows(layout, x, y);
    if (inMemo) return nearestText(layout, x, y, inMemo);
    const onPage = (row) => page < 0 || row.pageOrdinal === page;
    return (
      nearestText(layout, x, y, (row) => onPage(row) && bodyRow(row)) ??
      nearestText(layout, x, y, onPage)
    );
  };
  listen(canvas, 'pointermove', (event) => {
    if (historyPaintBarrier.pending) return;
    const { x, y } = coordinates(event);
    const over = point(event);
    if (drag === null) latePress.hover(event, underPointer(event, over));
    const selection = latePress.selection(event.pointerId);
    if (selection?.down) {
      if (!(event.buttons & 1)) finishLateDrag(event);
      else {
        const end = dragHit(over);
        selection.end = end && { ...end, clientX: event.clientX, clientY: event.clientY };
      }
    }
    canvas.style.cursor =
      (drag === null ? renderer.objectCursorAtLogicalPoint?.(x, y) : null) ??
      (over || memoCardRows(renderer.layout(), x, y) ? 'text' : 'default');
    if (drag !== event.pointerId || !target) return;
    clearInterval(dragScroll);
    // A pointer held outside keeps scrolling without another move.
    dragScroll = extendDrag(event) ? setInterval(() => extendDrag(event), 50) : null;
  });
  const extendDrag = (event) => {
    if (dragScale !== viewScale()) {
      release(event);
      return false;
    }
    const box = viewport.getBoundingClientRect();
    const { scrollTop, scrollLeft } = viewport;
    if (event.clientY < box.top || event.clientY > box.bottom)
      viewport.scrollTop += event.clientY < box.top ? -LINE_HEIGHT : LINE_HEIGHT;
    if (Number.isFinite(box.left) && Number.isFinite(box.right)) {
      if (event.clientX < box.left)
        viewport.scrollLeft = Math.max(0, (viewport.scrollLeft ?? 0) - LINE_HEIGHT);
      else if (event.clientX > box.right)
        viewport.scrollLeft = (viewport.scrollLeft ?? 0) + LINE_HEIGHT;
    }
    if (!dragCellBlock(event)) dragText(event);
    return viewport.scrollTop !== scrollTop || viewport.scrollLeft !== scrollLeft;
  };
  // Shared actual picture-selection transition; both pointer and object-mode
  // admission use this existing SSOT rather than fabricating a selected picture.
  const selectPaintedPicture = (picture) => {
    if (
      events.signal.aborted ||
      historyPending ||
      composing ||
      pending ||
      input.value !== committed ||
      controls.busy()
    ) {
      report('입력 반영 중에는 그림 선택을 변경할 수 없습니다.');
      return false;
    }
    if (drag !== null && canvas.hasPointerCapture(drag)) canvas.releasePointerCapture(drag);
    rangePermission.invalidate();
    splitPermission.invalidate();
    changedTypingIntent();
    typingFont = null;
    richTyping = null;
    changedTypingIntent();
    typingProperties = null;
    draftSelection = null;
    // The place that an undo gave back is left for the picture.
    historyModelWitness = null;
    selectionOrigin = 'canvas';
    anchor = null;
    focus = null;
    target = null;
    drag = null;
    input.blur();
    input.value = '';
    committed = '';
    input.disabled = true;
    renderer.selectPicture?.(picture.picture, {
      x: picture.x + picture.width / 2,
      y: picture.y + picture.height / 2,
    });
    paint();
    report('그림을 선택했습니다. 지원되는 그림은 크기를 입력해 변경할 수 있습니다.');
    if (!controls.ready() && !controls.busy())
      controls.request({ kind: 'enable', origin: 'canvas' });
    return true;
  };
  const withinSelection = (location, next) => {
    if (cellBlock)
      return (renderer.layout().boxes ?? []).some(
        (box) =>
          tableCellBlockContainsBox(cellBlock.paint, box) &&
          location.x >= box.x &&
          location.x <= box.x + box.width &&
          location.y >= box.y &&
          location.y <= box.y + box.height,
      );
    if (!anchor || !focus || !next) return false;
    const ranges = sameParagraph(anchor, focus)
      ? [
          {
            ...focus,
            startUnit: Math.min(anchor.unit, focus.unit),
            endUnit: Math.max(anchor.unit, focus.unit),
          },
        ]
      : (renderer.selectionRanges?.(anchor, focus) ?? []);
    return ranges.some(
      (range) =>
        sameParagraph(range, next) &&
        range.startUnit < range.endUnit &&
        next.unit >= range.startUnit &&
        next.unit <= range.endUnit,
    );
  };
  // A menu opens for the place that was pressed, unless that place is already selected.
  const contextPress = (event) => {
    const location = coordinates(event);
    if (
      event.pointerType === 'touch' ||
      historyPaintBarrier.pending ||
      renderer.objectAtLogicalPoint?.(location.x, location.y) ||
      renderer.groupAtLogicalPoint?.(location.x, location.y) ||
      renderer.pictureAtLogicalPoint?.(location.x, location.y)
    )
      return;
    const next = point(event) ?? blankPoint(location);
    if (next && !withinSelection(location, next))
      selectTextRangeInternal({ ...next, startUnit: next.unit, endUnit: next.unit });
  };
  listen(canvas, 'pointerdown', (event) => {
    leavesOnTab = false;
    if (event.button === 2) contextPress(event);
    if (event.button !== 0) return;
    if (historyPaintBarrier.pending) {
      event.preventDefault();
      report('이력의 입력 위치를 확인 중입니다. 화면 반영 뒤 다시 선택하세요.');
      return;
    }
    const location = coordinates(event);
    // An object can only be taken once the text before it has come in.
    if (
      renderer.objectCursorAtLogicalPoint?.(location.x, location.y) &&
      !pressReady() &&
      !composing &&
      latePress.press(event)
    ) {
      event.preventDefault();
      return;
    }
    const picture =
      !event.shiftKey && !event.metaKey && !event.ctrlKey
        ? renderer.pictureAtLogicalPoint?.(location.x, location.y, {
            includeBehind: event.altKey === true,
          })
        : null;
    if (picture) {
      event.preventDefault();
      selectPaintedPicture(picture);
      return;
    }
    const hit = point(event);
    const next = hit ?? blankPoint(location);
    if (!next) {
      renderer.selectPicture?.(null);
      input.blur();
      return;
    }
    event.preventDefault();
    // A press elsewhere ends a composition with the text it shows.
    const start = composing && !historyPending && !orderedInputPending() && dragHit(hit);
    if (composing) controller.commitComposition();
    if (
      start &&
      !composing &&
      (pending || input.value !== committed) &&
      latePress.press(event, { start, scale: viewScale(), down: true, end: null })
    ) {
      canvas.setPointerCapture(event.pointerId);
      return;
    }
    if (
      historyPending ||
      composing ||
      ((pending || input.value !== committed) && !sameParagraph(next, target))
    ) {
      if (composing || !latePress.press(event))
        report('입력 반영 중입니다. 같은 문단에서 이어서 입력하거나 잠시 기다리세요.');
      return;
    }
    renderer.selectPicture?.(null);
    const extended =
      event.shiftKey &&
      anchor &&
      (sameParagraph(anchor, next) || renderer.selectionRanges?.(anchor, next))
        ? anchor
        : next;
    if (!sameParagraph(next, target)) {
      target = { section: next.section, paragraph: next.paragraph };
      committed = renderer.paragraph(next).text;
      input.value = committed;
    }
    target = paragraphTarget(next);
    const near =
      press !== null &&
      event.timeStamp - press.time < 500 &&
      Math.hypot(event.clientX - press.x, event.clientY - press.y) < 5;
    const clicks = near && !event.shiftKey ? (press.clicks % 3) + 1 : 1;
    press = { time: event.timeStamp, x: event.clientX, y: event.clientY, clicks };
    const kind = [null, 'word', 'paragraph'][clicks - 1];
    dragUnit = kind && { kind, range: unitRange(kind, next) };
    const [from, to] = evenSelection(...(dragUnit?.range ?? [extended, next]));
    resetTypingForUserSelection(from, to);
    setSelection(from, to);
    input.disabled = false;
    updateReadOnly();
    input.focus({ preventScroll: true });
    drag = event.pointerId;
    dragScale = viewScale();
    canvas.setPointerCapture(drag);
    paint();
    if (!controls.ready() && !controls.busy()) {
      report('편집 세션을 여는 중…');
      controls.request({ kind: 'enable', origin: 'canvas' });
    }
  });
  const release = (event) => {
    finishLateDrag(event);
    // A cancelled press is not the first click of a double click.
    if (event.type === 'pointercancel') press = null;
    if (drag === event.pointerId) {
      drag = null;
      clearInterval(dragScroll);
      if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
      paint();
      if (cellBlock) {
        report('방향키로 셀 블록을 확장할 수 있습니다.');
        return;
      }
      // 드래그 중 게시된 같은 caret도 종료 뒤에는 입력 서식 가용성을 다시 읽는다.
      // 기존 표시 알림만 보낸다. 선택 게시·포커스·문서 권한은 변경하지 않는다.
      if (
        event.type === 'pointerup' &&
        anchor &&
        focus &&
        sameParagraph(anchor, focus) &&
        anchor.unit === focus.unit
      )
        report('커서 위치를 선택했습니다.');
    }
  };
  listen(canvas, 'pointerup', release);
  listen(canvas, 'pointercancel', release);
  listen(canvas, 'lostpointercapture', release);
  // Core confirms the revision without a place: the caret stays where it was, as near as the
  // text now allows. Input that is already queued must not land there.
  const keptHistoryCaret = () => {
    const paragraph =
      focus && !focus.createdCell && !historyIntents.nextKind && renderer.paragraph(focus);
    if (!paragraph || !selectableText(paragraph)) return null;
    const unit = snapUnit(paragraph.text, Math.min(focus.unit, paragraph.text.length));
    return { anchor: { ...focus, unit }, focus: { ...focus, unit } };
  };
  const performHistory = (kind) => {
    if (!['undo', 'redo'].includes(kind)) return false;
    if (!historyAvailable) {
      report('이 문서 형식은 실행 취소/다시 실행을 아직 지원하지 않습니다.');
      return false;
    }
    const modelReady = historyModelReady();
    if (
      composing ||
      pending ||
      inputIntents.size ||
      historyPending ||
      (target && input.value !== committed) ||
      !controls.ready() ||
      (controls.busy() && !modelReady)
    ) {
      report('입력 반영이 끝난 뒤 실행 취소/다시 실행하세요.');
      return false;
    }
    blockSelection = cellBlock = null;
    updateReadOnly();
    historyModelWitness = null;
    historyModelPreparation = null;
    historyPending = true;
    historyPaintBarrier.begin();
    if (historyRevision !== null && anchor && focus)
      historySelections.remember(historyRevision, { anchor, focus });
    const previousNote = reportedNote;
    const pendingNote =
      '실행 취소/다시 실행 반영 중 · 현재 커서는 새 입력 위치가 아닙니다. 입력은 복원 위치 확인 뒤 적용됩니다.';
    canvas.dataset.selectionAuthority = 'history-pending';
    input.setAttribute('aria-busy', 'true');
    report(pendingNote);
    paint({ deferGeometry: modelReady });
    if (!controls.request({ kind, origin: 'canvas' })) {
      historyPending = false;
      historyModelWitness = null;
      historyModelPreparation = null;
      historyPaintBarrier.reset();
      canvas.dataset.selectionAuthority = 'current';
      input.setAttribute('aria-busy', 'false');
      if (reportedNote === pendingNote) report(previousNote);
      updateReadOnly();
      paint();
      return false;
    }
    return true;
  };
  // 기존 텍스트 소유 상태와 안정 비텍스트, 소유권 없는 대기를 구분한다.
  const historyRoute = () => {
    if (events.signal.aborted) return 'blocked';
    if (
      target !== null ||
      anchor !== null ||
      focus !== null ||
      inputIntents.size > 0 ||
      historyIntents.size > 0 ||
      historyPending ||
      historyPaintBarrier.pending ||
      queuedInputCapture !== null ||
      compositionInputCapture !== null ||
      deferredComposition !== null ||
      historyModelPreparation !== null ||
      historyModelWitness !== null ||
      draftSelection !== null ||
      textPending()
    )
      return 'text';
    if (
      compositionInvalidated ||
      structureTarget !== null ||
      drag !== null ||
      composing ||
      multiComposition !== null ||
      pending !== null ||
      deferredReplies.length > 0 ||
      deferredTypingCheck !== null ||
      historyPresentationReport !== null ||
      input.value !== committed
    )
      return 'blocked';
    return 'none';
  };
  const canRequestHistory = (kind) => {
    if (
      !['undo', 'redo'].includes(kind) ||
      !historyAvailable ||
      !controls.ready() ||
      !historyIntents.hasCapacity
    )
      return false;
    const available = historyAvailability?.();
    if (available?.available === false) return false;
    return (
      composing ||
      Boolean(
        pending ||
        inputIntents.size ||
        historyPending ||
        historyIntents.size ||
        (target && input.value !== committed),
      ) ||
      !available ||
      available[kind === 'undo' ? 'canUndo' : 'canRedo'] === true
    );
  };
  const travel = (kind) => {
    if (!canRequestHistory(kind)) return false;
    if (typeof requestStableNonTextHistory === 'function') {
      const route = historyRoute();
      if (route === 'blocked') return false;
      if (route === 'none') return requestStableNonTextHistory(kind) === true;
    }
    return historyIntents.history(kind);
  };
  const applyOrderedInput = ({ inputType, data }) => {
    if (!target || !anchor || !focus) return false;
    if (inputType === 'navigation') {
      const action = JSON.parse(data);
      if (action.key === 'SelectAll') {
        selectAll();
        return true;
      }
      if (action.key === 'Tab') return moveToCell(action.extend);
      const next = extendedNavigation(action, action.extend);
      if (!next) return true;
      if (!action.extend && !sameParagraph(target, next.focus)) {
        target = paragraphTarget(next.focus);
        committed = renderer.paragraph(target).text;
        input.value = committed;
      }
      resetTypingForUserSelection(next.anchor, next.focus);
      setSelection(next.anchor, next.focus, next.preferredX);
      reveal();
      return true;
    }
    // Missing beforeinput data and cancelled compositions carry no text.
    // Only explicit deletion intents may erase a restored selection.
    if (['insertText', 'insertReplacementText', 'insertFromPaste'].includes(inputType))
      return (
        data === '' ||
        (inputType === 'insertFromPaste' ? pasteText(data) : replaceSelectedText(data))
      );
    if (inputType === 'character') return insertCharacter(data);
    if (['insertLineBreak', 'insertParagraph'].includes(inputType)) return split() !== false;
    if (
      [
        'deleteContentBackward',
        'deleteContentForward',
        'deleteWordBackward',
        'deleteWordForward',
        'deleteByCut',
      ].includes(inputType)
    ) {
      if (
        !multipleParagraphs() &&
        input.selectionStart === input.selectionEnd &&
        inputType !== 'deleteByCut'
      ) {
        const unit = input.selectionStart;
        const backward = inputType.endsWith('Backward');
        const minimum = hwp5StructuralEditableStart(renderer.paragraph(target));
        if (backward && minimum > 0 && unit <= minimum) return true;
        const next = inputType.startsWith('deleteWord')
          ? wordBoundary(committed, unit, !backward, wordEnd)
          : snapUnit(committed, unit + (backward ? -1 : 1), !backward);
        if (next === unit) {
          mergeBoundary(backward);
          return true;
        }
        setSelection(
          { ...target, unit: Math.min(unit, next) },
          { ...target, unit: Math.max(unit, next) },
        );
      }
      return replaceSelectedText('');
    }
    return false;
  };
  const insertCharacter = (character) => {
    // A queued Tab can arrive after a selection was extended.
    if (character === '\t' && hasTabSelection()) return false;
    return character === '\n' && (multipleParagraphs() || target.createdCell)
      ? replaceSelection('\n')
      : spliceSelection(character);
  };
  const typeCharacter = (character) => {
    if (inputWaits()) queueOrderedInput('character', character);
    else if (!insertCharacter(character)) report('이 위치에는 입력할 수 없습니다.');
  };
  const moveToCell = (backward) => {
    const next = renderer.adjacentCell?.(target, backward);
    if (!next) {
      const atEnd = () => report('표의 마지막 셀입니다.');
      if (backward) report('표의 첫 셀입니다.');
      else if (!controls.extendTable) atEnd();
      // The next cell is in a row that does not exist yet.
      else return async () => (await controls.extendTable()) || atEnd();
      return true;
    }
    target = paragraphTarget(next);
    committed = renderer.paragraph(target).text;
    input.value = committed;
    updateReadOnly();
    resetTypingForUserSelection(next, next);
    setSelection(next, next);
    reveal();
    return true;
  };
  /** Lines after the first begin under the caret. The host owns the paragraph's margins. */
  const hangAtCaret = () => {
    const layout = renderer.layout();
    const caret = caretGeometry(layout, focus);
    const first = caretGeometry(layout, { ...focus, unit: 0, affinity: 'forward' });
    if (
      orderedInputPending() ||
      textAwaitingCommit() ||
      pending ||
      historyPending ||
      !controls.ready() ||
      controls.busy()
    )
      return void report('입력 반영이 끝난 뒤 내어쓰기를 바꾸세요.');
    const offset = caret && first ? (caret.x - first.x) / hwpUnitPixels(1) : -1;
    if (offset < 0) return void report('이 위치에 맞춰 내어쓰기를 할 수 없습니다.');
    const firstLine = Math.abs(caret.y - first.y) < 1;
    historyIntents.command(async () => {
      if (!(await controls.hangParagraph(Math.round(offset), firstLine)))
        report('이 문단의 내어쓰기를 바꿀 수 없습니다.');
    });
  };
  const selectAll = () => {
    const range = ownerBlockRange(renderer.viewContent?.(), focus) ?? {
      anchor: { ...target, unit: 0 },
      focus: { ...target, unit: committed.length },
    };
    resetTypingForUserSelection(range.anchor, range.focus);
    setSelection(range.anchor, range.focus);
  };
  // Command and Backspace or Delete: the rest of the line, or the paragraph end itself.
  const deleteToLineEdge = (backward) => {
    const key = backward ? 'Home' : 'End';
    if (inputWaits())
      return (
        queueOrderedInput('navigation', JSON.stringify({ key, extend: true })) &&
        queueOrderedInput(`deleteContent${backward ? 'Backward' : 'Forward'}`)
      );
    const next =
      input.selectionStart === input.selectionEnd &&
      !multipleParagraphs() &&
      extendedNavigation({ key });
    if (next && next.focus.unit === focus.unit) return mergeBoundary(backward);
    if (next) setSelection(next.anchor, next.focus);
    // Only a hidden mark lay between the caret and the edge.
    if (next && next.anchor.unit === next.focus.unit) return mergeBoundary(backward);
    return replaceSelectedText('');
  };
  /** Out of a cell to the text that holds its table, behind the table. */
  const leaveTable = () => {
    const own = renderer.paragraph(target)?.tableCell;
    const table = own
      ? renderer
          .viewContent?.()
          ?.tables?.find(
            (item) => item.section === target.section && item.tableNode === own.tableNode,
          )
      : null;
    if (!Number.isInteger(table?.hostParagraph) || inputWaits()) return false;
    const host = { section: table.section, paragraph: table.hostParagraph };
    const { length } = renderer.paragraph(host)?.text ?? '';
    const unit = Math.min(length, (table.anchorUnit ?? 0) + 1);
    return Boolean(selectTextRangeInternal({ ...host, startUnit: unit, endUnit: unit }));
  };
  /** Hangul's keys that erase: what is selected or comes next, a word, the line, or the rest of it. */
  const erasure = (event) => {
    if (event.code === 'KeyE' && !event.altKey && !event.shiftKey)
      return Boolean(event.ctrlKey) !== Boolean(event.metaKey) ? 'next' : null;
    if (event.shiftKey || event.metaKey || event.ctrlKey === event.altKey) return null;
    if (event.altKey) return event.code === 'KeyY' ? 'line-end' : null;
    if (event.code === 'KeyT') return 'word';
    // Ctrl+Y is redo where Ctrl is the command key.
    return event.code === 'KeyY' && wordEnd ? 'line' : null;
  };
  const erase = (kind) => {
    const run = (inputType, data = '') =>
      inputWaits() ? queueOrderedInput(inputType, data) : applyOrderedInput({ inputType, data });
    if (kind === 'word') return run('deleteWordForward');
    if (kind === 'next') return run('deleteContentForward');
    if (kind === 'line') run('navigation', JSON.stringify({ key: 'Home', extend: false }));
    return deleteToLineEdge(false);
  };
  const queueOrderedInput = (inputType, data = '') => {
    if (
      ![
        'insertText',
        'insertReplacementText',
        'insertFromPaste',
        'insertLineBreak',
        'insertParagraph',
        'deleteContentBackward',
        'deleteContentForward',
        'deleteWordBackward',
        'deleteWordForward',
        'deleteByCut',
        'navigation',
        'character',
      ].includes(inputType)
    )
      return false;
    const accepted = historyIntents.input(inputType, data ?? '');
    if (!accepted) report('대기 입력 한도에 도달했습니다. 명령 반영 후 이어서 입력하세요.');
    return accepted;
  };
  const split = (breakBefore = null) => {
    if (breakBefore !== null && !paragraphBreakAvailable) {
      report('수정키+Enter 명령은 아직 지원하지 않습니다. 문단은 변경하지 않았습니다.');
      return false;
    }
    if (breakBefore !== null && multipleParagraphs()) {
      report('쪽·단 나누기는 한 문단 안에서 선택한 범위에 적용하세요.');
      return false;
    }
    if (target?.createdCell) {
      report('생성 셀의 여러 문단 편집은 아직 지원하지 않습니다.');
      return;
    }
    if (
      !textEditable() &&
      !(splitQueryAvailable && editRange() && splitPermission.allowed(editRange()))
    ) {
      if (splitQueryAvailable && editRange())
        report(
          splitPermission.pending(editRange())
            ? '문단 분할 범위를 확인 중입니다. 확인 후 Enter를 다시 누르세요.'
            : '이 범위는 문단을 분할할 수 없습니다.',
        );
      return false;
    }
    if (!structureAvailable) {
      report('이 문서 형식의 문단 분할은 아직 지원하지 않습니다.');
      return false;
    }
    if (
      !target ||
      composing ||
      pending ||
      historyPending ||
      input.value !== committed ||
      !controls.ready() ||
      controls.busy()
    ) {
      report('입력 반영이 끝난 뒤 문단을 분할하세요.');
      return false;
    }
    const unit = snapUnit(committed, input.selectionStart);
    const end = snapUnit(committed, input.selectionEnd, true);
    const position = sourceTextChange(
      { startUnit: unit, endUnit: end, text: '' },
      renderer.paragraph(target)?.sourceOffsets,
    );
    structureTarget = {
      kind: 'split',
      ...paragraphTarget(target),
      paragraph: target.paragraph + 1,
    };
    historyPending = true;
    input.readOnly = false;
    const anchored =
      breakBefore === null && renderer.paragraph(target)?.anchoredSplitAvailable === true
        ? { anchored: true }
        : {};
    if (
      !controls.request({
        kind: 'split',
        origin: 'canvas',
        ...target,
        ...anchored,
        ...(breakBefore === null ? {} : { breakBefore }),
        atUnit: position.startUnit,
        endUnit: position.endUnit,
      })
    ) {
      structureTarget = null;
      historyPending = false;
      updateReadOnly();
      return false;
    }
    input.setAttribute('aria-busy', 'true');
    return true;
  };
  // Formatting leaves the text of a table or a text box between the two ends as it is.
  const formattingRanges = (a, f) => renderer.selectionRanges?.(a, f, { nested: false });
  const selectedCharacterPropertyRanges = () => {
    if (
      !multipleParagraphs() ||
      renderer.characterPropertyRangesAvailable?.() !== true ||
      composing ||
      pending ||
      historyPending ||
      input.value !== committed ||
      !controls.ready() ||
      controls.busy()
    )
      return null;
    return formattingRanges(anchor, focus) ?? null;
  };
  const setTypingProperties = (properties, onCommit = null) => {
    if (currentRichCharacter() || richTypingAvailable()) {
      const owned = ownCaretTypingIntent({ kind: 'character-properties', properties });
      return Boolean(owned && setRichTyping(owned, onCommit));
    }
    const previous =
      typingProperties && sameParagraph(typingProperties, target)
        ? typingProperties.properties
        : {};
    let merged;
    try {
      merged = mergeTypingProperties(previous, properties);
    } catch {
      return false;
    }
    changedTypingIntent();
    typingProperties = { ...target, properties: merged };
    onCommit?.(typingIntentRevision);
    report('다음 입력의 글자 속성을 지정했습니다. 입력 전에는 문서가 변경되지 않습니다.');
    return true;
  };
  const setCharacterProperties = (properties, guard = null) => {
    if (multipleParagraphs()) {
      const ranges = selectedCharacterPropertyRanges();
      if (!ranges?.length) return false;
      if (guard && guard() !== true) return false;
      pending = { kind: 'character-properties-ranges', anchor: { ...anchor }, focus: { ...focus } };
      if (
        !controls.request({
          kind: pending.kind,
          origin: 'canvas',
          ranges,
          properties: { ...properties },
        })
      ) {
        pending = null;
        return false;
      }
      input.setAttribute('aria-busy', 'true');
      return true;
    }
    const range = selectedRange();
    if (!range) return false;
    if (range.startUnit === range.endUnit) {
      if (!canSetTypingProperties() && !richTypingAvailable()) return false;
      if (guard && guard() !== true) return false;
      return setTypingProperties(properties);
    }
    pending = {
      kind: 'character-properties',
      start: input.selectionStart,
      end: input.selectionEnd,
    };
    if (
      !controls.request({
        kind: 'character-properties',
        origin: 'canvas',
        ...range,
        properties: { ...properties },
      })
    ) {
      pending = null;
      return false;
    }
    input.setAttribute('aria-busy', 'true');
    return true;
  };
  const replaceSelection = (text, guard = null, look = null) => {
    if (
      !target ||
      !anchor ||
      !focus ||
      typeof text !== 'string' ||
      !text.isWellFormed() ||
      composing ||
      pending ||
      historyPending ||
      input.value !== committed ||
      !controls.ready() ||
      controls.busy()
    )
      return false;
    // Several lines take the look of the text before the caret, not the format set for typing.
    if (
      !look &&
      currentRichTyping() &&
      !target.createdCell &&
      !multipleParagraphs() &&
      !/[\r\n]/.test(text)
    )
      return replaceSelectedText(text, guard);
    if (target.createdCell) {
      const normalized = normalizeParagraphReplacement(text);
      if (
        !textEditable() ||
        inputIntents.size ||
        (normalized.includes('\n') && renderer.paragraph(target)?.softLineBreakAvailable !== true)
      )
        return false;
      if (guard && guard() !== true) return false;
      sync();
      const start = snapUnit(committed, input.selectionStart),
        end = snapUnit(committed, input.selectionEnd, true);
      draftSelection = { anchor: { ...anchor }, focus: { ...focus } };
      input.value = committed.slice(0, start) + normalized + committed.slice(end);
      input.setSelectionRange(start + normalized.length, start + normalized.length);
      preview();
      pump({ startUnit: start, endUnit: end, text: normalized });
      return Boolean(pending);
    }
    if (renderer.paragraphReplacementAvailable?.() === false) {
      report('현재 WASM은 문단 교체를 지원하지 않습니다.');
      return false;
    }
    const ranges = replaceableRanges();
    if (!ranges) return false;
    if (!objectRanges() && renderer.selectionHoldsObject?.(anchor, focus)) {
      report(OBJECT_RANGE_NOTE);
      return false;
    }
    const start = paragraphSelectionEdge(anchor, focus),
      end = paragraphSelectionEdge(anchor, focus, true);
    const lines = normalizeParagraphReplacement(text).split('\n');
    const font = !look && typingFont && sameParagraph(typingFont, target) ? typingFont : null;
    const properties =
      !look && typingProperties && sameParagraph(typingProperties, target)
        ? { ...typingProperties.properties }
        : null;
    if (font && renderer.namedFontReplacementAvailable?.() !== true) {
      report('현재 WASM은 지정 글꼴의 문단 교체를 지원하지 않습니다.');
      return false;
    }
    if (
      properties &&
      (font
        ? renderer.namedFontPropertyReplacementAvailable?.()
        : renderer.characterPropertyReplacementAvailable?.()) !== true
    ) {
      report('현재 WASM은 입력 속성을 포함한 문단 교체를 지원하지 않습니다.');
      return false;
    }
    if (guard && guard() !== true) return false;
    pending = {
      kind: 'replace-paragraph-ranges',
      font,
      properties,
      anchor: { ...anchor },
      focus: { ...focus },
      start: { section: start.section, paragraph: start.paragraph },
      lines: lines.length,
      // The text after the selection stays, and the caret goes in front of it.
      kept: renderer.paragraph(end).text.length - end.unit,
    };
    if (
      !controls.request({
        kind: pending.kind,
        origin: 'canvas',
        ranges,
        text,
        ...(font ? { language: font.language, name: font.name } : {}),
        ...(properties ? { properties: { ...properties } } : {}),
        ...(look ? { look } : {}),
      })
    ) {
      pending = null;
      return false;
    }
    input.setAttribute('aria-busy', 'true');
    return true;
  };
  // 후속 입력은 교체 성공 위치에만 적용하며 native 문서 값을 복제하지 않는다.
  const queueReplacementTyping = (text) => {
    if (pending?.kind !== 'replace-paragraph-ranges') return false;
    return queueTyping(pending, text);
  };
  const queueTyping = (request, text) => {
    const queued = appendQueuedText(request.queuedText ?? '', text);
    if (!queued.accepted) return false;
    if (queued.overflow) {
      report('대기 입력 한도에 도달했습니다. 반영 후 다시 입력하세요.');
      return true;
    }
    request.queuedText = queued.text;
    return true;
  };
  const queueSplitTyping = (text) =>
    structureTarget?.kind === 'split' && historyPending && queueTyping(structureTarget, text);
  const caretDecorationState = (property) => {
    const character = currentRichCharacter();
    if (property === 'underline' && character?.underline?.kind !== undefined)
      return character.underline.kind !== 'none';
    if (property === 'strike' && character?.strike?.enabled !== undefined)
      return character.strike.enabled;
    if (target?.createdCell)
      return (
        renderer.createdCellTypingObservation?.({ ...target, unit: input.selectionStart })
          ?.observation?.[property] ?? null
      );
    const span = typingSourceSpan(committed, input.selectionStart);
    return span
      ? (renderer.characterState?.(target, span.start, span.end, property) ?? null)
      : (renderer.emptyCaretDecoration?.(target, property) ?? null);
  };
  const selectedCharacterPropertyState = (property) => {
    if (multipleParagraphs()) {
      if (
        !['bold', 'italic', 'underline', 'strike'].includes(property) ||
        (property === 'strike' && renderer.characterStrikeRangesAvailable?.() !== true) ||
        (property === 'underline' && renderer.characterUnderlineRangesAvailable?.() !== true) ||
        composing ||
        pending ||
        historyPending ||
        input.value !== committed ||
        !controls.ready() ||
        controls.busy()
      )
        return null;
      return renderer.selectionCharacterState?.(anchor, focus, property) ?? null;
    }
    if (!selectedRange()) return null;
    if (input.selectionStart === input.selectionEnd && ['underline', 'strike'].includes(property))
      return richTypingAvailable() ? caretDecorationState(property) : null;
    if (input.selectionStart === input.selectionEnd) {
      if (!canSetTypingProperties() && !richTypingAvailable()) return null;
      const properties =
        typingProperties && sameParagraph(typingProperties, target)
          ? typingProperties.properties
          : null;
      return characterTypingState(
        committed,
        input.selectionStart,
        property,
        currentRichCharacter() ?? properties,
        (start, end, key) => renderer.characterState?.(target, start, end, key),
      );
    }
    return (
      renderer.characterState?.(
        target,
        snapUnit(committed, input.selectionStart),
        snapUnit(committed, input.selectionEnd, true),
        property,
      ) ?? null
    );
  };
  const setCharacterUnderline = (underlineKind, guard = null) => {
    if (multipleParagraphs()) {
      if (
        renderer.characterUnderlineRangesAvailable?.() !== true ||
        composing ||
        pending ||
        historyPending ||
        input.value !== committed ||
        !controls.ready() ||
        controls.busy()
      )
        return false;
      const ranges = formattingRanges(anchor, focus);
      if (!ranges?.length) return false;
      if (guard && guard() !== true) return false;
      pending = { kind: 'character-underline-ranges', anchor: { ...anchor }, focus: { ...focus } };
      if (!controls.request({ kind: pending.kind, origin: 'canvas', ranges, underlineKind })) {
        pending = null;
        return false;
      }
      input.setAttribute('aria-busy', 'true');
      return true;
    }
    const range = selectedRange();
    if (!range) return false;
    if (range.startUnit === range.endUnit) {
      const owned = ownCaretTypingIntent({ kind: 'underline', underlineKind });
      return Boolean(owned && (!guard || guard() === true) && setRichTyping(owned));
    }
    pending = { kind: 'character-underline', start: input.selectionStart, end: input.selectionEnd };
    if (
      !controls.request({ kind: 'character-underline', origin: 'canvas', ...range, underlineKind })
    ) {
      pending = null;
      return false;
    }
    input.setAttribute('aria-busy', 'true');
    return true;
  };
  const toggleCharacterProperty = (property, guard = null) => {
    if (property === 'strike') {
      if (
        composing ||
        pending ||
        historyPending ||
        input.value !== committed ||
        !controls.ready() ||
        controls.busy()
      )
        return false;
      if (multipleParagraphs()) {
        if (renderer.characterStrikeRangesAvailable?.() !== true) return false;
        const state = selectedCharacterPropertyState(property);
        const ranges = formattingRanges(anchor, focus);
        if (state === null || !ranges?.length) return false;
        if (guard && guard() !== true) return false;
        pending = { kind: 'character-strike-ranges', anchor: { ...anchor }, focus: { ...focus } };
        if (
          !controls.request({
            kind: pending.kind,
            origin: 'canvas',
            ranges,
            enabled: state !== true,
          })
        ) {
          pending = null;
          return false;
        }
        input.setAttribute('aria-busy', 'true');
        return true;
      }
      const range = selectedRange();
      if (!range) return false;
      if (range.startUnit === range.endUnit) {
        const state = caretDecorationState('strike');
        if (state === null || state === 'mixed' || (guard && guard() !== true)) return false;
        return setRichTyping({ kind: 'strike', enabled: !state });
      }
      const state = selectedCharacterPropertyState(property);
      if (state === null) return false;
      pending = { kind: 'character-strike', start: input.selectionStart, end: input.selectionEnd };
      if (
        !controls.request({
          kind: pending.kind,
          origin: 'canvas',
          ...range,
          enabled: state !== true,
        })
      ) {
        pending = null;
        return false;
      }
      input.setAttribute('aria-busy', 'true');
      return true;
    }
    if (multipleParagraphs()) {
      const state = selectedCharacterPropertyState(property);
      return state === null
        ? false
        : property === 'underline'
          ? setCharacterUnderline(state === true ? 'none' : 'bottom', guard)
          : setCharacterProperties({ [property]: state !== true });
    }
    if (!selectedRange()) return false;
    if (input.selectionStart === input.selectionEnd && ['bold', 'italic'].includes(property)) {
      const state = selectedCharacterPropertyState(property);
      return state === null ? false : setCharacterProperties({ [property]: !state });
    }
    const properties = renderer.characterToggle?.(
      target,
      snapUnit(committed, input.selectionStart),
      snapUnit(committed, input.selectionEnd, true),
      property,
    );
    if (!properties) return false;
    return property === 'underline'
      ? setCharacterUnderline(properties.underline ? 'bottom' : 'none')
      : setCharacterProperties(properties);
  };
  const setCharacterColor = (kind, color, guard = null) => {
    const range = selectedRange();
    if (!range || (guard && guard() !== true)) return false;
    if (range.startUnit === range.endUnit) {
      const owned = ownCaretTypingIntent({ kind: kind.replace(/^character-/, ''), color });
      return Boolean(owned && setRichTyping(owned));
    }
    pending = { kind, start: input.selectionStart, end: input.selectionEnd };
    if (!controls.request({ kind, origin: 'canvas', ...range, color })) {
      pending = null;
      return false;
    }
    input.setAttribute('aria-busy', 'true');
    return true;
  };
  const setCharacterUnderlineColor = (color) =>
    setCharacterColor('character-underline-color', color);
  const setCharacterStrikeColor = (color) =>
    renderer.characterStrikeColorAvailable?.() === true &&
    setCharacterColor('character-strike-color', color);
  const selectedShadeRanges = () => {
    if (!multipleParagraphs()) {
      const range = selectedRange();
      return range ? [range] : null;
    }
    if (
      renderer.characterShadeRangesAvailable?.() !== true ||
      composing ||
      pending ||
      historyPending ||
      input.value !== committed ||
      !controls.ready() ||
      controls.busy()
    )
      return null;
    return formattingRanges(anchor, focus) ?? null;
  };
  const selectedOutlineRanges = () => {
    if (!multipleParagraphs()) {
      const range = renderer.characterOutlineAvailable?.() === true ? selectedRange() : null;
      return range ? [range] : null;
    }
    if (
      renderer.characterOutlineRangesAvailable?.() !== true ||
      composing ||
      pending ||
      historyPending ||
      input.value !== committed ||
      !controls.ready() ||
      controls.busy()
    )
      return null;
    const ranges = formattingRanges(anchor, focus);
    try {
      encodeCharacterRanges(ranges);
    } catch {
      return null;
    }
    return ranges;
  };
  const selectedOutlineValue = (named = false) => {
    if (
      composing ||
      pending ||
      historyPending ||
      input.value !== committed ||
      !controls.ready() ||
      controls.busy()
    )
      return null;
    if (multipleParagraphs())
      return selectedOutlineRanges()
        ? (renderer[named ? 'characterOutlineKindState' : 'characterOutlineState']?.(
            anchor,
            focus,
          ) ?? null)
        : null;
    if (!selectedRange() || input.selectionStart === input.selectionEnd) return null;
    return (
      renderer[named ? 'characterOutlineKind' : 'characterOutline']?.(
        target,
        snapUnit(committed, input.selectionStart),
        snapUnit(committed, input.selectionEnd, true),
      ) ?? null
    );
  };
  const characterOutlineKindAvailable = (kind) => {
    let value;
    try {
      value = hwp5CharacterOutlineArg(kind);
    } catch {
      return false;
    }
    if (!selectedOutlineRanges()?.some((range) => range.startUnit < range.endUnit)) return false;
    return (
      value <= 1 ||
      (multipleParagraphs()
        ? renderer.characterOutlineRangesExtendedAvailable?.()
        : renderer.characterOutlineExtendedAvailable?.()) === true
    );
  };
  const selectedEffectRanges = (exclusive = false) => {
    try {
      characterEffectMode(exclusive);
    } catch {
      return null;
    }
    if (multipleParagraphs()) {
      const available = exclusive
        ? renderer.characterEffectRangesExclusiveAvailable?.()
        : renderer.characterEffectRangesAvailable?.();
      if (
        available !== true ||
        composing ||
        pending ||
        historyPending ||
        input.value !== committed ||
        !controls.ready() ||
        controls.busy()
      )
        return null;
      const ranges = formattingRanges(anchor, focus);
      try {
        encodeCharacterRanges(ranges);
      } catch {
        return null;
      }
      return ranges;
    }
    if (
      (exclusive
        ? renderer.characterEffectExclusiveAvailable?.()
        : renderer.characterEffectAvailable?.()) !== true
    )
      return null;
    const range = selectedRange();
    return range ? [range] : null;
  };
  const setCharacterShade = (color, guard = null) => {
    if (renderer.characterShadeAvailable?.() !== true) return false;
    try {
      characterShadeArgs(color);
    } catch {
      return false;
    }
    if (multipleParagraphs()) {
      if (renderer.characterShadeRangesAvailable?.() !== true) return false;
      const ranges = selectedShadeRanges();
      if (!ranges?.some((range) => range.startUnit < range.endUnit)) return false;
      if (guard && guard() !== true) return false;
      pending = { kind: 'character-shade-ranges', anchor: { ...anchor }, focus: { ...focus } };
      if (!controls.request({ kind: pending.kind, origin: 'canvas', ranges, color })) {
        pending = null;
        return false;
      }
      input.setAttribute('aria-busy', 'true');
      return true;
    }
    return setCharacterColor('character-shade', color);
  };
  const setCharacterFont = (language, fontId, guard = null) => {
    if (multipleParagraphs()) {
      const ranges = selectedFontRanges();
      if (!ranges?.some((range) => range.startUnit < range.endUnit)) return false;
      if (guard && guard() !== true) return false;
      pending = { kind: 'character-font-ranges', anchor: { ...anchor }, focus: { ...focus } };
      if (!controls.request({ kind: pending.kind, origin: 'canvas', ranges, language, fontId })) {
        pending = null;
        return false;
      }
      input.setAttribute('aria-busy', 'true');
      return true;
    }
    if (renderer.characterFontAvailable?.() !== true) return false;
    const range = selectedRange();
    if (!range) return false;
    if (range.startUnit === range.endUnit) {
      const owned = ownCaretTypingIntent({ kind: 'font-id', language, fontId });
      return Boolean(owned && (!guard || guard() === true) && setRichTyping(owned));
    }
    pending = { kind: 'character-font', start: input.selectionStart, end: input.selectionEnd };
    if (
      !controls.request({ kind: 'character-font', origin: 'canvas', ...range, language, fontId })
    ) {
      pending = null;
      return false;
    }
    input.setAttribute('aria-busy', 'true');
    return true;
  };
  const setCharacterFontName = (language, name, guard = null) => {
    if (multipleParagraphs()) {
      const ranges = selectedFontNameRanges();
      if (!ranges?.some((range) => range.startUnit < range.endUnit)) return false;
      if (guard && guard() !== true) return false;
      pending = { kind: 'character-font-name-ranges', anchor: { ...anchor }, focus: { ...focus } };
      if (!controls.request({ kind: pending.kind, origin: 'canvas', ranges, language, name })) {
        pending = null;
        return false;
      }
      input.setAttribute('aria-busy', 'true');
      return true;
    }
    const range = selectedRange();
    if (!range) return false;
    if (range.startUnit === range.endUnit) {
      if (currentRichCharacter() || richTypingAvailable()) {
        const owned = ownCaretTypingIntent({ kind: 'font-name', language, name });
        return Boolean(owned && (!guard || guard() === true) && setRichTyping(owned));
      }
      if (renderer.namedFontTextAvailable?.() !== true || !textEditable()) return false;
      if (typingProperties && renderer.namedFontPropertyTextAvailable?.() !== true) return false;
      try {
        characterFontNameArgs(language, name);
      } catch {
        return false;
      }
      changedTypingIntent();
      typingFont = { ...target, language, name };
      report('다음 입력의 글꼴을 지정했습니다. 입력 전에는 문서가 변경되지 않습니다.');
      return true;
    }
    if (renderer.characterFontNameAvailable?.() !== true) return false;
    pending = { kind: 'character-font-name', start: input.selectionStart, end: input.selectionEnd };
    if (!controls.request({ kind: pending.kind, origin: 'canvas', ...range, language, name })) {
      pending = null;
      return false;
    }
    input.setAttribute('aria-busy', 'true');
    return true;
  };
  const selectedFontRanges = () => {
    if (!multipleParagraphs()) {
      const range = selectedRange();
      return range ? [range] : null;
    }
    if (
      renderer.characterFontRangesAvailable?.() !== true ||
      composing ||
      pending ||
      historyPending ||
      input.value !== committed ||
      !controls.ready() ||
      controls.busy()
    )
      return null;
    return formattingRanges(anchor, focus) ?? null;
  };
  const selectedFontNameRanges = () => {
    if (!multipleParagraphs()) {
      const range = selectedRange();
      if (range?.startUnit === range?.endUnit && !textEditable()) return null;
      return range;
    }
    if (
      renderer.characterFontNameRangesAvailable?.() !== true ||
      composing ||
      pending ||
      historyPending ||
      input.value !== committed ||
      !controls.ready() ||
      controls.busy()
    )
      return null;
    return formattingRanges(anchor, focus) ?? null;
  };
  const selectedTextColorRanges = () => {
    if (!multipleParagraphs()) {
      const range = selectedRange();
      return range ? [range] : null;
    }
    if (renderer.textColorRangesAvailable?.() === false) return null;
    if (
      composing ||
      pending ||
      historyPending ||
      input.value !== committed ||
      !controls.ready() ||
      controls.busy()
    )
      return null;
    return formattingRanges(anchor, focus) ?? null;
  };
  const setCharacterTextColor = (color, guard = null) => {
    if (!multipleParagraphs()) return setCharacterColor('character-text-color', color, guard);
    const ranges = selectedTextColorRanges();
    if (!ranges?.some((range) => range.startUnit < range.endUnit)) return false;
    if (guard && guard() !== true) return false;
    pending = { kind: 'character-text-color-ranges', anchor: { ...anchor }, focus: { ...focus } };
    if (!controls.request({ kind: pending.kind, origin: 'canvas', ranges, color })) {
      pending = null;
      return false;
    }
    input.setAttribute('aria-busy', 'true');
    return true;
  };
  // 필드 표식은 보이지 않으므로 지우기는 그 너머의 글자에 적용합니다.
  const skipFieldMarks = (backward) => {
    const paragraph = target && renderer.paragraph(target);
    const unit = input.selectionStart;
    if (!paragraph || composing || unit !== input.selectionEnd || multipleParagraphs()) return;
    const next = pastFieldMarks(paragraph, input.value, unit, backward);
    if (next === unit) return;
    input.setSelectionRange(next, next);
    sync();
  };
  const mergeBoundary = (backward) => {
    if (backward && target && input.selectionStart === input.selectionEnd) {
      const minimum = hwp5StructuralEditableStart(renderer.paragraph(target));
      if (minimum > 0 && input.selectionStart <= minimum) return true;
    }
    if (target?.createdCell) return false;
    if (!textEditable()) return false;
    if (
      !target ||
      input.selectionStart !== input.selectionEnd ||
      input.selectionStart !== (backward ? 0 : input.value.length)
    )
      return false;
    if (!mergeAvailable) return false;
    if (
      composing ||
      pending ||
      historyPending ||
      input.value !== committed ||
      !controls.ready() ||
      controls.busy()
    ) {
      if (!composing && inputWaits())
        queueOrderedInput(`deleteContent${backward ? 'Backward' : 'Forward'}`);
      return true;
    }
    const current = renderer.paragraph(target);
    const neighbor = backward ? current?.previousMergeParagraph : current?.nextMergeParagraph;
    if (neighbor === null) return true;
    const explicit = Number.isInteger(neighbor);
    const left = {
      ...paragraphTarget(target),
      paragraph: backward ? (explicit ? neighbor : target.paragraph - 1) : target.paragraph,
    };
    const rightParagraph = backward ? target.paragraph : explicit ? neighbor : target.paragraph + 1;
    const paragraph = renderer.paragraph(left);
    if (!paragraph || !renderer.paragraph({ ...left, paragraph: rightParagraph })) return true;
    structureTarget = { kind: 'merge', ...left, unit: paragraph.text.length };
    historyPending = true;
    // Closed to typing, the field would lose what comes before the caret is known.
    input.readOnly = false;
    if (
      !controls.request({
        kind: 'merge',
        origin: 'canvas',
        ...left,
        ...(explicit ? { rightParagraph } : {}),
      })
    ) {
      structureTarget = null;
      historyPending = false;
      updateReadOnly();
    } else input.setAttribute('aria-busy', 'true');
    return true;
  };
  listen(input, 'beforeinput', (event) => {
    if (event.defaultPrevented) return;
    if (
      cellBlock &&
      !historyIntents.running &&
      !['historyUndo', 'historyRedo'].includes(event.inputType)
    ) {
      event.preventDefault();
      return;
    }
    blockSelection = null;
    const newline = ['insertLineBreak', 'insertParagraph'].includes(event.inputType);
    if (compositionInvalidated || (newline && enterHandled)) {
      event.preventDefault();
      return;
    }
    // The undo key in a window reaches the text field that was edited last, which is this one.
    if (
      ['historyUndo', 'historyRedo'].includes(event.inputType) &&
      activeElement()?.closest?.('dialog')
    ) {
      event.preventDefault();
      return;
    }
    if (
      ['historyUndo', 'historyRedo'].includes(event.inputType) &&
      !composing &&
      !event.isComposing
    ) {
      event.preventDefault();
      travel(event.inputType === 'historyUndo' ? 'undo' : 'redo');
      return;
    }
    pastedDraft ||= !/^(insert(Composition)?Text|deleteContent(Back|For)ward)$/.test(
      event.inputType,
    );
    // A textarea may emit the newline before compositionend. Keep the intent
    // behind the composed text and its Native acknowledgement instead of
    // preventing the event and immediately attempting a still-blocked split.
    if (newline && (composing || event.isComposing || structurePending() || textAwaitingCommit())) {
      event.preventDefault();
      if (target && controls.ready()) queueOrderedInput(event.inputType);
      return;
    }
    if (deferredComposition) return;
    if (orderedInputPending() && !composing && !event.isComposing) {
      event.preventDefault();
      if (!queueOrderedInput(event.inputType, event.data))
        report('현재 대기 명령 뒤에 이 입력을 적용할 수 없습니다.');
      return;
    }
    if (structurePending()) {
      event.preventDefault();
      if (event.isComposing || composing) return;
      const typed = ['insertText', 'insertReplacementText'].includes(event.inputType);
      if (!typed || !(queueSplitTyping(event.data) || queueReplacementTyping(event.data)))
        queueOrderedInput(event.inputType, event.data);
      return;
    }
    if (!target || !controls.ready() || historyPending) {
      event.preventDefault();
      return;
    }
    if (['historyUndo', 'historyRedo'].includes(event.inputType)) {
      event.preventDefault();
      travel(event.inputType === 'historyUndo' ? 'undo' : 'redo');
      return;
    }
    if (multipleParagraphs()) {
      if (multiComposition && composing) return;
      event.preventDefault();
      if (event.isComposing || composing) return;
      if (
        ['insertText', 'insertReplacementText', 'insertFromPaste'].includes(event.inputType) &&
        typeof event.data === 'string'
      ) {
        replaceSelection(event.data);
      } else if (['insertLineBreak', 'insertParagraph'].includes(event.inputType))
        replaceSelection('\n');
      else if (
        ['deleteContentBackward', 'deleteContentForward', 'deleteByCut'].includes(event.inputType)
      )
        replaceSelection('');
      return;
    }
    if (
      event.inputType === 'insertLineBreak' &&
      target.createdCell &&
      renderer.paragraph(target)?.softLineBreakAvailable === true
    ) {
      event.preventDefault();
      replaceSelection('\n');
      return;
    }
    if (
      event.inputType === 'insertFromPaste' &&
      typeof event.data === 'string' &&
      /[\r\n]/.test(event.data)
    ) {
      event.preventDefault();
      sync();
      replaceSelection(event.data);
      return;
    }
    if (['insertLineBreak', 'insertParagraph'].includes(event.inputType)) {
      event.preventDefault();
      split();
      return;
    }
    if (!textEditable() && !pendingDraftEditable()) {
      event.preventDefault();
      return;
    }
    if (pendingDraftEditable() && !composing) {
      if (!inputIntents.hasCapacity) {
        event.preventDefault();
        report('대기 입력 한도에 도달했습니다. 반영 후 이어서 입력하세요.');
        return;
      }
      sync();
      queuedInputCapture = {
        before: input.value,
        selection: {
          startUnit: input.selectionStart,
          endUnit: input.selectionEnd,
          inputType: event.inputType,
        },
        beforeSelection: { anchor: { ...anchor }, focus: { ...focus } },
        richTyping: currentRichTyping(),
      };
    }
    if (!pending && !composing && input.value === committed) {
      sync();
      draftSelection = { anchor: { ...anchor }, focus: { ...focus }, inputType: event.inputType };
    }
    if (
      ['deleteContentBackward', 'deleteContentForward'].includes(event.inputType) &&
      mergeBoundary(event.inputType === 'deleteContentBackward')
    ) {
      event.preventDefault();
      return;
    }
    if (['insertLineBreak', 'insertParagraph'].includes(event.inputType)) {
      event.preventDefault();
      split();
    }
  });
  listen(input, 'input', () => {
    blockSelection = null;
    if (compositionInvalidated) {
      input.value = committed;
      renderer.preview(null);
      sync();
      return;
    }
    if (deferredComposition) return;
    if (!target) return;
    if (multiComposition && composing) {
      const projected = compositionProjection();
      if (!projected) {
        report('조합 문자열의 표시 경계를 확인할 수 없습니다.');
        return;
      }
      renderer.preview(projected.draft);
      paint();
      return;
    }
    if (!textEditable() && !pendingDraftEditable()) {
      if (
        typeof queryEditRange === 'function' &&
        renderer.paragraph(target)?.selectable &&
        !multipleParagraphs()
      ) {
        updateReadOnly();
        return;
      }
      input.value = committed;
      sync();
      return;
    }
    if (pendingDraftEditable() && !composing) {
      const capture = queuedInputCapture ?? {
        before: inputIntents.projected ?? pending?.afterText,
        selection: null,
        beforeSelection: null,
        richTyping: currentRichTyping(),
      };
      queuedInputCapture = null;
      try {
        inputIntents.append(
          capture.before,
          input.value,
          capture.selection,
          capture.beforeSelection,
          capture.richTyping,
        );
      } catch (error) {
        input.value = capture.before;
        renderer.preview(draftPreview());
        sync();
        report(`대기 입력을 추가하지 못했습니다: ${error.message}`);
        return;
      }
    }
    preview();
    if (!composing) pump();
  });
  listen(input, 'compositionstart', () => {
    if (cellBlock) {
      cellBlock = null;
      updateReadOnly();
    }
    blockSelection = null;
    if (!target || !controls.ready()) return;
    compositionInvalidated = false;
    if (orderedInputPending() || structurePending()) {
      const token = historyIntents.composition();
      if (!token) {
        report('조합 입력을 위한 대기 공간이 없습니다.');
        return;
      }
      deferredComposition = {
        token,
        before: input.value,
        start: input.selectionStart,
        end: input.selectionEnd,
        direction: input.selectionDirection,
      };
      composing = true;
      return;
    }
    if (multipleParagraphs()) {
      if (
        !multiCompositionAvailable() ||
        pending ||
        historyPending ||
        controls.busy() ||
        input.value !== committed
      )
        return;
      multiComposition = { anchor: { ...anchor }, focus: { ...focus } };
      input.value = '';
      input.setSelectionRange(0, 0);
      composing = true;
      paint();
      return;
    }
    if (!textEditable() && !pendingDraftEditable()) return;
    if (textPending() || inputIntents.size || currentRichTyping()) {
      sync();
      compositionInputCapture = {
        before: input.value,
        selection: { startUnit: input.selectionStart, endUnit: input.selectionEnd },
        beforeSelection: { anchor: { ...anchor }, focus: { ...focus } },
        richTyping: currentRichTyping(),
      };
      queuedInputCapture = null;
    }
    if (!pending && input.value === committed) {
      sync();
      draftSelection = { anchor: { ...anchor }, focus: { ...focus } };
    }
    composing = true;
    paint();
  });
  listen(input, 'compositionend', (event) => {
    if (compositionInvalidated) {
      compositionInvalidated = false;
      composing = false;
      multiComposition = null;
      input.value = committed;
      renderer.preview(null);
      sync();
      paint();
      return;
    }
    if (deferredComposition) {
      const capture = deferredComposition;
      const data =
        typeof event.data === 'string'
          ? event.data
          : (textChange(capture.before, input.value, {
              startUnit: capture.start,
              endUnit: capture.end,
            })?.text ?? '');
      deferredComposition = null;
      composing = false;
      input.value = capture.before;
      input.setSelectionRange(capture.start, capture.end, capture.direction);
      const replies = deferredReplies;
      deferredReplies = [];
      for (const reply of replies) controller.message(reply);
      const placed = heldRange;
      heldRange = null;
      if (placed) selectTextRangeInternal(...placed);
      else if (!historyIntents.running) applyHeldUpdate();
      if (!historyIntents.completeComposition(capture.token, data)) {
        clearHistoryIntents();
        report('조합 입력의 대기 문서를 확인할 수 없습니다.');
      }
      historyIntents.wake();
      return;
    }
    if (!composing) return;
    if (multiComposition) {
      const selected = multiComposition;
      const text = typeof event.data === 'string' ? event.data : input.value;
      multiComposition = null;
      composing = false;
      input.value = committed;
      renderer.preview(null);
      setSelection(selected.anchor, selected.focus);
      if (text) replaceSelection(text);
      return;
    }
    composing = false;
    if (event.data === '' && (currentRichCharacter() || compositionInputCapture?.richTyping)) {
      const capture = compositionInputCapture;
      compositionInputCapture = null;
      draftSelection = null;
      input.value = capture?.before ?? committed;
      if (capture?.selection)
        input.setSelectionRange(capture.selection.startUnit, capture.selection.endUnit);
      if (input.value === committed) renderer.preview(null);
      else preview();
      sync();
      historyIntents.wake();
      return;
    }
    if (compositionInputCapture) {
      const capture = compositionInputCapture;
      compositionInputCapture = null;
      try {
        inputIntents.append(
          capture.before,
          input.value,
          capture.selection,
          capture.beforeSelection,
          capture.richTyping,
        );
      } catch (error) {
        input.value = capture.before;
        renderer.preview(draftPreview());
        sync();
        report(`조합 입력을 추가하지 못했습니다: ${error.message}`);
        return;
      }
    }
    preview();
    queueMicrotask(pump);
    historyIntents.wake();
  });
  // Keys that act on finished text. Left to the browser, Tab after a Hangul syllable moves the focus
  // out of the document. Letters, Enter, Backspace and Escape stay with the input method.
  const leavesComposition = (event) =>
    event.metaKey ||
    event.ctrlKey ||
    /^(Tab|Home|End|PageUp|PageDown|Arrow(Left|Right|Up|Down)|F\d+)$/.test(event.key ?? '');
  // An Enter that its key already handled must not count again as an edit of the field.
  let enterHandled = false;
  listen(input, 'keydown', (event) => {
    enterHandled = false;
    if ((event.metaKey || event.ctrlKey) && event.key?.toLowerCase() === 'v') {
      plainPaste = event.shiftKey === true;
      // No paste event follows this key on a Mac.
      if (plainPaste && event.metaKey && !event.altKey) {
        event.preventDefault();
        plainPaste = false;
        if (!event.repeat) void pasteSelection(clipboardOf(), replaceSelectedText);
        return;
      }
    }
    if (
      !target &&
      (event.metaKey || event.ctrlKey) &&
      !event.altKey &&
      ['z', 'y'].includes(event.key?.toLowerCase())
    ) {
      event.preventDefault();
      travel(event.key.toLowerCase() === 'y' || event.shiftKey ? 'redo' : 'undo');
      return;
    }
    if (
      !target ||
      event.defaultPrevented ||
      event.getModifierState?.('AltGraph') ||
      event.keyCode === 229
    )
      return;
    if (
      (composing || event.isComposing) &&
      !(composing && leavesComposition(event) && controller.commitComposition())
    )
      return;
    if (event.code === 'F5' && !event.altKey && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      if (!event.repeat) requestCellBlock(event.shiftKey);
      return;
    }
    // The block goes away while its cells change and comes back for the next press.
    if (
      (cellBlock || controls.resizesCells?.()) &&
      event.key?.startsWith('Arrow') &&
      tableResizeScope(event)
    ) {
      event.preventDefault();
      if (cellBlock?.created) report('저장한 뒤 셀 크기를 바꾸세요.');
      else
        void controls.resizeCells?.({
          axis: ['ArrowLeft', 'ArrowRight'].includes(event.key) ? 'width' : 'height',
          scope: tableResizeScope(event),
          delta: ['ArrowRight', 'ArrowDown'].includes(event.key)
            ? TABLE_RESIZE_STEP
            : -TABLE_RESIZE_STEP,
        });
      return;
    }
    if (
      event.key === 'Escape' &&
      event.shiftKey &&
      !event.altKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      leaveTable()
    ) {
      event.preventDefault();
      return;
    }
    if (cellBlock && !event.altKey && !event.ctrlKey && !event.metaKey) {
      if ((!event.shiftKey && event.key === 'Escape') || event.key === 'Enter') {
        event.preventDefault();
        applyBlockSelection(focus, focus, null);
        return;
      }
      if (!event.shiftKey && ['F7', 'F8'].includes(event.key)) {
        event.preventDefault();
        if (!event.repeat) fillCellBlock(event.key === 'F8');
        return;
      }
      if (event.key?.startsWith('Arrow') || ['Backspace', 'Delete'].includes(event.key)) {
        event.preventDefault();
        if (!event.key.startsWith('Arrow')) {
          if (!event.repeat) controls.cellBlock?.()?.clear();
        } else if (!event.shiftKey) moveCellBlock(event.key);
        return;
      }
    }
    const erased = erasure(event);
    if (erased && (!cellBlock || erased === 'next')) {
      event.preventDefault();
      if (!cellBlock) erase(erased);
      else if (!event.repeat) controls.cellBlock?.()?.clear();
      return;
    }
    const navigation = navigationIntent(event, platform);
    const key = navigation?.key ?? event.key;
    // Escape and then Tab leaves the document for the next control.
    const leaving = leavesOnTab && key === 'Tab';
    leavesOnTab = key === 'Escape' || (leavesOnTab && key === 'Shift');
    if (leaving) return;
    if (!event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
      if (event.code === 'F3') {
        event.preventDefault();
        if (!event.repeat) requestBlockSelection();
        return;
      }
      if (blockSelection && key === 'Escape' && canRequestBlockSelection()) {
        event.preventDefault();
        if (applyBlockSelection(focus, focus, null)) report('블록 설정을 종료했습니다.');
        return;
      }
      if (blockSelection?.stage === 'caret' && ['ArrowLeft', 'ArrowRight'].includes(key)) {
        event.preventDefault();
        if (canRequestBlockSelection()) {
          const next = extendedNavigation({ key });
          if (next) applyBlockSelection(next.anchor, next.focus, blockSelection, next.preferredX);
        }
        return;
      }
    }
    if (inputWaits() && navigation) {
      event.preventDefault();
      queueOrderedInput(
        'navigation',
        JSON.stringify({ ...navigation, extend: event.shiftKey === true }),
      );
      return;
    }
    const erases = deletionUnit(event, platform);
    if ((orderedInputPending() || structurePending()) && ['character', 'word'].includes(erases)) {
      event.preventDefault();
      queueOrderedInput(
        `delete${erases === 'word' ? 'Word' : 'Content'}${key === 'Backspace' ? 'Backward' : 'Forward'}`,
      );
      return;
    }
    if (inputWaits() && !event.altKey && !event.metaKey && !event.ctrlKey && key === 'Enter') {
      event.preventDefault();
      enterHandled = true;
      if (event.shiftKey) typeCharacter('\n');
      else queueOrderedInput('insertParagraph');
      return;
    }
    if (
      orderedInputPending() &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.altKey &&
      (multipleParagraphs() || structurePending()) &&
      Array.from(key).length === 1 &&
      key.isWellFormed()
    ) {
      event.preventDefault();
      queueOrderedInput('insertText', key);
      return;
    }
    if (
      (multipleParagraphs() || structurePending()) &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.altKey &&
      Array.from(key).length === 1 &&
      key.isWellFormed()
    ) {
      event.preventDefault();
      if (!structurePending()) replaceSelection(key);
      else if (!queueSplitTyping(key) && !queueReplacementTyping(key))
        queueOrderedInput('insertText', key);
      return;
    }
    if (
      multipleParagraphs() &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.altKey &&
      ['Backspace', 'Delete'].includes(key)
    ) {
      event.preventDefault();
      replaceSelection('');
      return;
    }
    if (
      multipleParagraphs() &&
      (event.metaKey || event.ctrlKey) &&
      !event.altKey &&
      ['c', 'x'].includes(key.toLowerCase())
    ) {
      event.preventDefault();
      const options = { cut: key.toLowerCase() === 'x' };
      if (typeof transferMultiParagraphSelection === 'function')
        void transferMultiParagraphSelection(options);
      else void transferSelection(options);
      return;
    }
    if (multipleParagraphs() && navigation) {
      event.preventDefault();
      if (
        pending ||
        historyPending ||
        input.value !== committed ||
        !controls.ready() ||
        controls.busy()
      )
        return;
      if (event.shiftKey) {
        const next = extendedNavigation(navigation);
        if (next && renderer.selectionRanges?.(next.anchor, next.focus)) {
          resetTypingForUserSelection(next.anchor, next.focus);
          setSelection(next.anchor, next.focus, next.preferredX);
          reveal();
        }
        return;
      }
      const point =
        key === 'ArrowLeft' || key === 'ArrowRight'
          ? paragraphSelectionEdge(anchor, focus, key === 'ArrowRight')
          : focus;
      if (!point || !renderer.paragraph(point)) return;
      target = paragraphTarget(point);
      committed = renderer.paragraph(target).text;
      input.value = committed;
      resetTypingForUserSelection(point, point);
      setSelection(point, point);
      if (!['ArrowLeft', 'ArrowRight'].includes(key)) {
        const next = extendedNavigation(navigation, false);
        if (next) {
          resetTypingForUserSelection(next.anchor, next.focus);
          setSelection(next.anchor, next.focus, next.preferredX);
        }
      }
      reveal();
      return;
    }
    if (
      (event.metaKey || event.ctrlKey) &&
      !event.altKey &&
      !event.shiftKey &&
      !event.defaultPrevented &&
      ['b', 'i', 'u'].includes(key.toLowerCase())
    ) {
      event.preventDefault();
      if (event.repeat || cellBlock) return;
      toggleCharacterProperty({ b: 'bold', i: 'italic', u: 'underline' }[key.toLowerCase()]);
      return;
    }
    if (
      key === 'Tab' &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.altKey &&
      (target?.createdCell || renderer.paragraph(target)?.tableCell)
    ) {
      event.preventDefault();
      if (inputWaits())
        queueOrderedInput('navigation', JSON.stringify({ key: 'Tab', extend: event.shiftKey }));
      else if (
        pending ||
        historyPending ||
        input.value !== committed ||
        !controls.ready() ||
        controls.busy()
      )
        report('입력 반영이 끝난 뒤 셀을 이동하세요.');
      else {
        const extend = moveToCell(event.shiftKey);
        if (extend !== true) historyIntents.command(extend);
      }
      return;
    }
    if (
      (event.metaKey || event.ctrlKey) &&
      !event.altKey &&
      !event.shiftKey &&
      key.toLowerCase() === 'a'
    ) {
      event.preventDefault();
      if (inputWaits()) {
        queueOrderedInput('navigation', JSON.stringify({ key: 'SelectAll' }));
        return;
      }
      selectAll();
      return;
    }
    if (key === 'Tab' && !event.metaKey && !event.ctrlKey && !event.altKey && hasTabSelection()) {
      event.preventDefault();
      if (
        !sameIndentRange(indentRange) &&
        (inputWaits() || pending || historyPending || !controls.ready() || controls.busy())
      ) {
        report('입력 반영이 끝난 뒤 문단 여백을 바꾸세요.');
        return;
      }
      const unavailable = () => report('선택한 문단의 왼쪽 여백을 바꿀 수 없습니다.');
      if (
        !controls.indentParagraphs ||
        !anchor ||
        !focus ||
        (!multipleParagraphs() && anchor.unit === focus.unit)
      ) {
        unavailable();
        return;
      }
      const outdent = event.shiftKey === true;
      // Each repeat reads the margins left by the previous command. Never carry a
      // queued Tab over to a different selection or turn it into a text insertion.
      // The newest admitted Tab owns the range even while the queue is waiting
      // for a frame or yielding. An earlier completion cannot retire a later key.
      const previous = indentRange;
      const range = { anchor, focus, awaitingPaint: false };
      indentRange = range;
      const accepted = historyIntents.command(async () => {
        try {
          if (!sameIndentRange(range)) return;
          if (!(await controls.indentParagraphs(outdent))) unavailable();
        } finally {
          if (indentRange === range) {
            if (historyPaintBarrier.pending) range.awaitingPaint = true;
            else indentRange = null;
          }
        }
      });
      if (!accepted) {
        indentRange = previous;
        unavailable();
      }
      return;
    }
    // Shift+Tab, or the key that also works in a table, where Shift+Tab moves to another cell.
    const hangs =
      event.shiftKey &&
      !event.metaKey &&
      !event.altKey &&
      (event.ctrlKey ? event.code === 'Backquote' : key === 'Tab');
    if (hangs && controls.hangParagraph && !multipleParagraphs()) {
      event.preventDefault();
      hangAtCaret();
      return;
    }
    if (key === 'Tab' && !event.metaKey && !event.ctrlKey && !event.altKey) {
      event.preventDefault();
      if (event.shiftKey) report('들여쓰기와 내어쓰기는 문단 모양에서 바꿀 수 있습니다.');
      else typeCharacter('\t');
      return;
    }
    if (
      (event.metaKey || event.ctrlKey) &&
      !event.altKey &&
      ['z', 'y'].includes(key.toLowerCase())
    ) {
      event.preventDefault();
      travel(key.toLowerCase() === 'y' || event.shiftKey ? 'redo' : 'undo');
      return;
    }
    if (key === 'Enter') {
      event.preventDefault();
      enterHandled = true;
      if (event.metaKey || event.ctrlKey || event.altKey) {
        const intent = paragraphBreakShortcut(event);
        if (intent !== null && inputWaits()) historyIntents.command(() => void split(intent));
        else if (intent !== null) split(intent);
        else report('수정키+Enter 명령은 아직 지원하지 않습니다. 문단은 변경하지 않았습니다.');
        return;
      }
      if (multipleParagraphs()) replaceSelection('\n');
      else if (event.shiftKey) typeCharacter('\n');
      else split();
      return;
    }
    if (erases === 'line') {
      event.preventDefault();
      deleteToLineEdge(key === 'Backspace');
      return;
    }
    if (
      erases !== null &&
      (skipFieldMarks(key === 'Backspace'), mergeBoundary(key === 'Backspace'))
    ) {
      event.preventDefault();
      return;
    }
    if (erases === 'character' && key === 'Backspace') {
      const { selectionStart: end, selectionEnd } = input;
      const start = joinedSyllableStart(input.value, end);
      if (end === selectionEnd && start < end) {
        input.setSelectionRange(start, end);
        sync();
      }
    }
    if (!navigation) return;
    event.preventDefault();
    const next = extendedNavigation(navigation, event.shiftKey === true);
    if (!next) return;
    if (!event.shiftKey && !sameParagraph(target, next.focus)) {
      target = paragraphTarget(next.focus);
      committed = renderer.paragraph(target).text;
      input.value = committed;
    }
    resetTypingForUserSelection(next.anchor, next.focus);
    setSelection(next.anchor, next.focus, next.preferredX);
    // The first line shows with the page margin above it.
    if (navigation.documentEdge && navigation.key === 'Home' && bodyRow(next.focus))
      viewport.scrollTop = 0;
    reveal();
  });
  listen(input, 'keyup', (event) => {
    // A later beforeinput can come from a keyboard with no keydown.
    if (event.key === 'Enter') enterHandled = false;
    sync(event);
  });
  listen(input, 'select', sync);
  for (const kind of ['copy', 'cut'])
    listen(input, kind, (event) => {
      if (cellBlock) {
        event.preventDefault();
        if (event.clipboardData)
          controls.cellBlock?.()?.copyNow(event.clipboardData, kind === 'cut');
        return;
      }
      if (!multipleParagraphs()) {
        const text = input.value.slice(input.selectionStart, input.selectionEnd);
        if (!text || !event.clipboardData) return;
        const kept = keepSelection();
        if (!text.includes('\ufffc')) {
          // The browser cuts the text itself, and a paste finds its look here.
          if (kind === 'cut' || kept?.text !== text) return;
          event.preventDefault();
          event.clipboardData.setData('text/plain', text);
          event.clipboardData.setData('text/html', kept.html);
          return;
        }
        // An object has no plain text, and cutting would lose it.
        event.preventDefault();
        if (kind === 'copy') event.clipboardData.setData('text/plain', withoutObjects(text));
        else report(OBJECT_CUT_NOTE);
        return;
      }
      event.preventDefault();
      if (kind === 'cut' && selectionHoldsObject()) {
        report(OBJECT_CUT_NOTE);
        return;
      }
      if (typeof transferMultiParagraphSelection === 'function') {
        if (!event.clipboardData) return;
        void transferMultiParagraphSelection({
          cut: kind === 'cut',
          clipboard: {
            writeText(text) {
              const kept = keepSelection();
              event.clipboardData.setData('text/plain', text);
              if (kept?.text === text) event.clipboardData.setData('text/html', kept.html);
              return Promise.resolve();
            },
          },
        });
        return;
      }
      const text = renderer.selectionText?.(anchor, focus);
      if (
        typeof text !== 'string' ||
        !event.clipboardData ||
        pending ||
        composing ||
        historyPending ||
        input.value !== committed
      )
        return;
      event.clipboardData.setData('text/plain', withoutObjects(text));
      if (kind === 'cut') replaceSelection('');
    });
  listen(input, 'paste', (event) => {
    const text = event.clipboardData?.getData('text/plain');
    const html = plainPaste ? '' : (event.clipboardData?.getData('text/html') ?? '');
    const kept =
      !plainPaste && text && target && !target.createdCell && !composing
        ? keptLines(text, html, realm.DOMParser)
        : null;
    const pasted = plainPaste ? 'insertText' : 'insertFromPaste';
    plainPaste = false;
    if (
      html &&
      !composing &&
      controls.pasteObject?.(html, () => pasteText(text ?? '', null, html)) === true
    ) {
      event.preventDefault();
      return;
    }
    if (cellBlock || (text && !composing && target && renderer.paragraph(target)?.tableCell)) {
      const taken = text ? controls.pasteCells?.(text) === true : false;
      if (cellBlock || taken) {
        event.preventDefault();
        return;
      }
    }
    // Several paragraphs replace a selection, which waits for the text before it.
    const waits =
      orderedInputPending() ||
      (structurePending() && /[\r\n]/.test(text ?? '')) ||
      (textAwaitingCommit() &&
        (kept !== null || multipleParagraphs() || /[\r\n]/.test(text ?? '')));
    if (waits && typeof text === 'string' && !composing) {
      event.preventDefault();
      queueOrderedInput(pasted, text);
      return;
    }
    if (structurePending()) {
      event.preventDefault();
      if (!queueSplitTyping(text) && !queueReplacementTyping(text)) queueOrderedInput(pasted, text);
      return;
    }
    if (!multipleParagraphs() && !kept && (typeof text !== 'string' || !/[\r\n]/.test(text)))
      return;
    event.preventDefault();
    if (!multipleParagraphs()) sync();
    if (kept) {
      pasteText(text, null, html);
      return;
    }
    if (typeof text === 'string') replaceSelection(text);
  });
  // A dialog/browser can restore an older textarea range while focusing it.
  // In a settled projection the Canvas anchor/focus is the view authority;
  // reapply it before a queued select event can publish the restored DOM range.
  // Do not touch composing text, pending drafts or asynchronous acknowledgments.
  let cellBlockMenuFocus = null;
  const clearCellBlockOnFocusExit = () => {
    cellBlockMenuFocus = null;
    if (!cellBlock) return;
    cellBlock = mergeCapture = null;
    updateReadOnly();
  };
  const focusedSelection = () => {
    cellBlockMenuFocus = null;
    if (
      activeElement() === input &&
      target &&
      anchor &&
      focus &&
      sameParagraph(anchor, target) &&
      sameParagraph(focus, target) &&
      !composing &&
      !pending &&
      !historyPending &&
      !inputIntents.size &&
      input.value === committed &&
      !controls.busy()
    ) {
      input.setSelectionRange(
        Math.min(anchor.unit, focus.unit),
        Math.max(anchor.unit, focus.unit),
        anchor.unit > focus.unit ? 'backward' : 'forward',
      );
    }
    paint();
  };
  const focusInput = () => {
    if (events.signal.aborted) return false;
    input.focus({ preventScroll: true });
    if (activeElement() !== input) return false;
    // focus() on an already active input need not emit a focus event.
    focusedSelection();
    return true;
  };
  listen(input, 'focus', focusedSelection);
  listen(input, 'focus', () => {
    leavesOnTab = false;
  });
  listen(input, 'blur', (event) => {
    enterHandled = false;
    blockSelection = null;
    if (cellBlock && allowsCellBlockMenuFocus(event.relatedTarget, input))
      cellBlockMenuFocus = cellBlock;
    else clearCellBlockOnFocusExit();
    paint();
  });
  const exitCellBlockMenu = (event) => {
    if (!cellBlockMenuFocus || event.target === input) return;
    if (allowsCellBlockMenuFocus(event.target, input)) {
      // During blur activeElement can still be the document body. Paint again
      // only after focus has reached the registered owner of this held block.
      if (
        event.type === 'focusin' &&
        cellBlock === cellBlockMenuFocus &&
        activeElement() === event.target
      )
        paint();
      return;
    }
    if (cellBlock === cellBlockMenuFocus) {
      clearCellBlockOnFocusExit();
      paint();
    } else cellBlockMenuFocus = null;
  };
  if (ownerDocument?.addEventListener) {
    listen(ownerDocument, 'focusin', exitCellBlockMenu);
    listen(ownerDocument, 'pointerdown', exitCellBlockMenu);
  }
  const selectedRange = () => {
    if (cellBlock) return null;
    if (target?.createdCell) return null;
    if (
      !target ||
      multipleParagraphs() ||
      composing ||
      pending ||
      historyPending ||
      !controls.ready() ||
      controls.busy() ||
      input.value !== committed
    )
      return null;
    const startUnit = snapUnit(committed, input.selectionStart);
    const endUnit = snapUnit(committed, input.selectionEnd, true);
    const range = sourceTextChange(
      { startUnit, endUnit, text: '' },
      renderer.paragraph(target)?.sourceOffsets,
    );
    return {
      section: target.section,
      paragraph: target.paragraph,
      startUnit: range.startUnit,
      endUnit: range.endUnit,
    };
  };
  const canInsertParagraphBreak = () =>
    !events.signal.aborted &&
    paragraphBreakAvailable &&
    structureAvailable &&
    !inputIntents.size &&
    drag === null &&
    selectedRange() !== null &&
    renderer.paragraph(target)?.selectionOwner === `section:${target.section}:body` &&
    (textEditable() ||
      Boolean(splitQueryAvailable && editRange() && splitPermission.allowed(editRange())));
  const canSetTypingProperties = () =>
    Boolean(selectedRange()) &&
    input.selectionStart === input.selectionEnd &&
    textEditable() &&
    renderer.characterPropertyTextAvailable?.() === true &&
    (!typingFont || renderer.namedFontPropertyTextAvailable?.() === true);
  const resetExternalSelection = (
    controller,
    origin = 'canvas',
    { rememberSelection = true, preserveHistoryIntents = false } = {},
  ) => {
    if (rememberSelection && historyRevision !== null && anchor && focus)
      historySelections.remember(historyRevision, { anchor, focus });
    const available = historyAvailable,
      structure = structureAvailable,
      merge = mergeAvailable,
      splitQuery = splitQueryAvailable,
      breaks = paragraphBreakAvailable;
    controller.reset({ preserveHistory: true, preserveHistoryIntents, selectionOrigin: origin });
    historyAvailable = available;
    structureAvailable = structure;
    mergeAvailable = merge;
    splitQueryAvailable = splitQuery;
    paragraphBreakAvailable = breaks;
  };
  const settledSelection = (allowEmpty = false) => {
    if (cellBlock) return null;
    if (
      events.signal.aborted ||
      !target ||
      !anchor ||
      !focus ||
      composing ||
      pending ||
      historyPending ||
      controls.busy() ||
      input.value !== committed
    )
      return null;
    const text = multipleParagraphs()
      ? renderer.selectionText?.(anchor, focus)
      : committed.slice(
          snapUnit(committed, input.selectionStart),
          snapUnit(committed, input.selectionEnd, true),
        );
    if (typeof text !== 'string' || (!allowEmpty && !text)) return null;
    return {
      text,
      allowEmpty,
      anchor,
      focus,
      target,
      committed,
      revision: historyRevision,
      start: input.selectionStart,
      end: input.selectionEnd,
    };
  };
  const selectionCurrent = (saved) => {
    const current = settledSelection(saved.allowEmpty);
    return (
      current !== null &&
      current.anchor === saved.anchor &&
      current.focus === saved.focus &&
      current.target === saved.target &&
      current.committed === saved.committed &&
      current.revision === saved.revision &&
      current.start === saved.start &&
      current.end === saved.end &&
      current.text === saved.text
    );
  };
  const selectionTextEditAvailable = () => {
    if (!controls.ready()) return false;
    if (!multipleParagraphs()) return textEditable();
    return renderer.paragraphReplacementAvailable?.() !== false && replaceableRanges() !== null;
  };
  const canEditCreatedCellSelection = (saved) => {
    if (
      !saved ||
      !historyAvailable ||
      !richTypingAvailable() ||
      !controls.ready() ||
      controls.busy()
    )
      return false;
    const first = renderer.createdCellTypingObservation?.(anchor);
    const last = renderer.createdCellTypingObservation?.(focus);
    return Boolean(
      first && last && first.owner === last.owner && first.scope === last.scope && saved.current(),
    );
  };
  const replaceSelectedText = (text, guard = null) => {
    if (typeof text !== 'string' || !text.isWellFormed()) return false;
    return /[\r\n]/.test(text) || multipleParagraphs()
      ? replaceSelection(text, guard)
      : spliceSelection(text, guard);
  };
  /** The selected text with its look, kept for a paste. */
  const keepSelection = () =>
    target && anchor && focus && !composing && input.value === committed
      ? keepLines(renderer.selectionLines?.(anchor, focus))
      : null;
  /** Text copied here, or that came with HTML, takes its look along. */
  const pasteText = (text, guard = null, html = '') => {
    const kept = target?.createdCell ? null : keptLines(text, html, realm.DOMParser);
    const look =
      kept &&
      renderer.pasteLook?.(
        paragraphSelectionEdge(anchor, focus),
        paragraphSelectionEdge(anchor, focus, true),
        kept.lines,
      );
    return (
      (Boolean(look) && replaceSelection(kept.text, guard, look)) ||
      replaceSelectedText(text, guard)
    );
  };
  const spliceSelection = (text, guard = null) => {
    if (
      !target ||
      composing ||
      pending ||
      historyPending ||
      input.value !== committed ||
      !controls.ready() ||
      controls.busy() ||
      !textEditable()
    )
      return false;
    const start = snapUnit(committed, input.selectionStart),
      end = snapUnit(committed, input.selectionEnd, true);
    const next = committed.slice(0, start) + text + committed.slice(end);
    if (next === committed && !(text && currentRichTyping())) return true;
    if (guard && guard() !== true) return false;
    const previous = { anchor: { ...anchor }, focus: { ...focus } };
    draftSelection = previous;
    input.value = next;
    input.setSelectionRange(start + text.length, start + text.length);
    pump({ startUnit: start, endUnit: end, text });
    if (!pending) {
      input.value = committed;
      draftSelection = null;
      setSelection(previous.anchor, previous.focus);
      return false;
    }
    preview();
    return true;
  };
  const selectionHoldsObject = () =>
    multipleParagraphs()
      ? renderer.selectionHoldsObject?.(anchor, focus) === true ||
        renderer.selectionText?.(anchor, focus)?.includes('\ufffc') === true
      : input.value.slice(input.selectionStart, input.selectionEnd).includes('\ufffc');
  const transferableSelection = (cut, multiOnly) => {
    const saved = settledSelection();
    if (!saved || (cut && !selectionTextEditAvailable())) return null;
    if (
      multiOnly &&
      (!multipleParagraphs() || (cut && renderer.paragraphReplacementAvailable?.() !== true))
    )
      return null;
    // An object has no plain text. Copying takes the words around it; cutting would lose it.
    const copied = withoutObjects(saved.text);
    return !copied || (cut && selectionHoldsObject()) ? null : { ...saved, copied };
  };
  const captureTextPaste = (stillSelected) => {
    const epoch = generatedGridSelectionEpoch;
    const revision = typingIntentRevision;
    const current = () =>
      generatedGridSelectionEpoch === epoch &&
      Number.isSafeInteger(revision) &&
      typingIntentRevision === revision &&
      selectionTextEditAvailable() &&
      stillSelected();
    if (!current()) return null;
    return Object.freeze({
      current,
      replace(text, guard) {
        if (typeof text !== 'string' || !text || text.includes('\ufffc') || !current())
          return false;
        return pasteText(text, () => guard() && current());
      },
    });
  };
  const clipboardOf = () => environment.clipboard ?? realm.navigator?.clipboard;
  const pasteSelection = (clipboard, replace) => {
    const saved = settledSelection(true);
    if (!saved || !selectionTextEditAvailable()) return Promise.resolve(false);
    return pasteClipboardText({
      clipboard,
      isCurrent: () => selectionCurrent(saved) && selectionTextEditAvailable(),
      replace: (text) => replace(text),
      report,
      onDenied: () => input.focus({ preventScroll: true }),
    });
  };
  const captureTransferSelection = ({
    cut = false,
    clipboard = environment.clipboard ?? realm.navigator?.clipboard,
    multiOnly = false,
    isCurrent = null,
    onStatus = undefined,
  } = {}) => {
    const saved = transferableSelection(cut, multiOnly);
    if (!saved) return null;
    const current = () =>
      isCurrent
        ? selectionCurrent(saved) && isCurrent() === true && selectionCurrent(saved)
        : selectionCurrent(saved);
    let used = false;
    return () => {
      if (used) return Promise.resolve(false);
      used = true;
      return transferSelectedText({
        clipboard,
        text: saved.copied,
        isCurrent: current,
        cut,
        remove: () => replaceSelectedText('', isCurrent ? current : null),
        report: onStatus ?? report,
        onFailure: onStatus,
      });
    };
  };
  const transferSelection = (options = {}) =>
    captureTransferSelection(options)?.() ?? Promise.resolve(false);
  const startFormattingPaint = (bindingCurrent, rejectedCurrent) => {
    if (!pending || !RANGE_FORMATTING_KINDS.includes(pending.kind) || historyPaintBarrier.pending)
      return Promise.resolve(false);
    let resolve;
    const promise = new Promise((done) => {
      resolve = done;
    });
    formattingPaint = {
      pending,
      phase: 'native',
      bindingCurrent,
      rejectedCurrent,
      resolve,
      promise,
      report: null,
    };
    historyPaintBarrier.begin();
    canvas.dataset.selectionAuthority = 'formatting-pending';
    input.setAttribute('aria-busy', 'true');
    return promise;
  };
  const requestAtomicFormatting = (request, guard) => {
    if (
      !multipleParagraphs() ||
      !settledSelection() ||
      !controls.ready() ||
      controls.busy() ||
      guard() !== true
    )
      return false;
    pending = { kind: 'formatting-patch', anchor: { ...anchor }, focus: { ...focus } };
    if (!controls.request({ kind: 'formatting-patch', origin: 'canvas', request })) {
      pending = null;
      return false;
    }
    input.setAttribute('aria-busy', 'true');
    return true;
  };
  // 실제 단일 caret의 다음 입력 의도만 소유한다. Native 명령이나 가짜 범위를 만들지 않는다.
  const captureCaretFormatting = (isCurrent, postCurrent, ownedModalCurrent) => {
    const saved = settledSelection(true);
    if (
      !saved ||
      (saved.target.createdCell && !richTypingAvailable()) ||
      multipleParagraphs() ||
      saved.start !== saved.end ||
      saved.anchor.unit !== saved.focus.unit ||
      !sameParagraph(saved.anchor, saved.focus)
    )
      return null;
    let expectedTypingRevision = typingIntentRevision;
    const stable = (post = false) => {
      const modal = ownedModalCurrent?.() === true;
      if (!post && !modal && !selectionCurrent(saved)) return false;
      return (
        Number.isSafeInteger(expectedTypingRevision) &&
        typingIntentRevision === expectedTypingRevision &&
        !events.signal.aborted &&
        !composing &&
        !pending &&
        !historyPending &&
        !inputIntents.size &&
        !historyInputPending() &&
        drag === null &&
        controls.ready() &&
        !controls.busy() &&
        target === saved.target &&
        anchor === saved.anchor &&
        focus === saved.focus &&
        historyRevision === saved.revision &&
        committed === saved.committed &&
        input.value === saved.committed &&
        renderer.paragraph(target)?.text === saved.committed &&
        (post ? postCurrent() : isCurrent()) === true &&
        target === saved.target &&
        anchor === saved.anchor &&
        focus === saved.focus &&
        input.value === saved.committed &&
        !composing &&
        !pending &&
        !controls.busy() &&
        typingIntentRevision === expectedTypingRevision
      );
    };
    if (!stable()) return null;
    const caretEditable = () => {
      if (wholeTextEditable()) return true;
      try {
        const mapped = sourceTextChange(
          { startUnit: saved.anchor.unit, endUnit: saved.anchor.unit, text: '' },
          renderer.paragraph(target)?.sourceOffsets,
        );
        return rangePermission.allowed({
          ...target,
          startUnit: mapped.startUnit,
          endUnit: mapped.endUnit,
        });
      } catch {
        return false;
      }
    };
    const supported = (kind) => {
      if (!stable() || !caretEditable()) return false;
      if (richTypingAvailable())
        return (
          [
            'character-properties',
            'font-name',
            'font-names',
            'font-id',
            'underline',
            'strike',
            'text-color',
            'underline-color',
          ].includes(kind) ||
          (kind === 'strike-color' && renderer.characterStrikeColorAvailable?.() === true)
        );
      if (currentRichCharacter()) return false;
      if (kind === 'character-properties')
        return (
          renderer.characterPropertyTextAvailable?.() === true &&
          (!typingFont || renderer.namedFontPropertyTextAvailable?.() === true)
        );
      return (
        kind === 'font-name' &&
        renderer.namedFontTextAvailable?.() === true &&
        (!typingProperties || renderer.namedFontPropertyTextAvailable?.() === true)
      );
    };
    let used = false,
      accepted = false;
    return Object.freeze({
      current: () => !used && stable(),
      supported,
      typing: Object.freeze({
        character: currentRichCharacter() ? structuredClone(currentRichCharacter()) : null,
        underline: caretDecorationState('underline'),
        strike: caretDecorationState('strike'),
        properties:
          typingProperties && sameParagraph(typingProperties, target)
            ? Object.freeze({ ...typingProperties.properties })
            : null,
        font:
          typingFont && sameParagraph(typingFont, target)
            ? Object.freeze({ language: typingFont.language, name: typingFont.name })
            : null,
      }),
      request(intent) {
        if (used) return false;
        const owned = ownCaretTypingIntent(intent);
        if (!owned || !supported(owned.kind) || !stable()) return false;
        used = true;
        if (richTypingAvailable()) {
          accepted = setRichTyping(owned, (revision) => {
            expectedTypingRevision = revision;
          });
        } else if (owned.kind === 'character-properties')
          accepted = setTypingProperties(owned.properties, (revision) => {
            expectedTypingRevision = revision;
          });
        else if (owned.kind === 'font-name') {
          changedTypingIntent();
          typingFont = { ...target, language: owned.language, name: owned.name };
          expectedTypingRevision = typingIntentRevision;
          accepted = true;
          report('다음 입력의 글꼴을 지정했습니다. 입력 전에는 문서가 변경되지 않습니다.');
        }
        return accepted;
      },
      appliedCurrent: () => used && accepted && stable(true),
    });
  };
  const captureSelectionFormatting = (
    isCurrent = () => true,
    observe = () => ({}),
    ownedMultiFormattingModalCurrent = () => false,
  ) => {
    if (!multipleParagraphs()) return null;
    const saved = settledSelection();
    if (!saved) return null;
    // 소유한 실제 모달 안에서만 다문단 Canvas 범위를 기준으로 삼는다.
    // 클립보드와 모달 밖 캡처의 DOM 선택 검사는 기존 경로를 유지한다.
    const formattingSelectionCurrent = () => {
      if (ownedMultiFormattingModalCurrent() !== true) return selectionCurrent(saved);
      const value = settledSelection(saved.allowEmpty);
      return (
        value !== null &&
        multipleParagraphs() &&
        value.anchor === saved.anchor &&
        value.focus === saved.focus &&
        value.target === saved.target &&
        value.committed === saved.committed &&
        value.revision === saved.revision &&
        value.text === saved.text &&
        ownedMultiFormattingModalCurrent() === true
      );
    };
    const current = () =>
      formattingSelectionCurrent() && isCurrent() === true && formattingSelectionCurrent();
    const observed = observe(saved.anchor, saved.focus);
    const observation = Object.freeze({ ...observed });
    const supported = (kind) => {
      const readers = {
        'character-properties': 'characterPropertyRangesAvailable',
        underline: 'characterUnderlineRangesAvailable',
        strike: 'characterStrikeRangesAvailable',
        'text-color': 'textColorRangesAvailable',
        'font-name': 'characterFontNameRangesAvailable',
        'font-id': 'characterFontRangesAvailable',
        shade: 'characterShadeRangesAvailable',
        outline: 'characterOutlineRangesAvailable',
        effect: 'characterEffectRangesAvailable',
      };
      return Object.hasOwn(readers, kind) && renderer[readers[kind]]?.() === true;
    };
    if (!current()) return null;
    let used = false;
    return Object.freeze({
      observation,
      supported,
      current,
      request(intent) {
        if (used) return false;
        used = true;
        if (!current() || !intent || typeof intent !== 'object' || !supported(intent.kind))
          return false;
        const kind = intent.kind;
        const keys = {
          'character-properties': ['kind', 'properties'],
          underline: ['kind', 'underlineKind'],
          strike: ['kind', 'enabled'],
          'text-color': ['kind', 'color'],
          'font-name': ['kind', 'language', 'name'],
          'font-id': ['kind', 'language', 'fontId'],
          shade: ['kind', 'color'],
          outline: ['kind', 'outlineKind'],
          effect: ['kind', 'effect', 'enabled', 'exclusive'],
        };
        if (
          !Object.hasOwn(keys, kind) ||
          Object.keys(intent).some((key) => !keys[kind].includes(key))
        )
          return false;
        try {
          if (kind === 'character-properties') {
            const properties = { ...intent.properties };
            characterPropertyArgs(properties);
            return current() && setCharacterProperties(properties, current) === true;
          }
          if (kind === 'underline') {
            const value = intent.underlineKind;
            if (!['none', 'bottom', 'center', 'top'].includes(value)) return false;
            return current() && setCharacterUnderline(value, current) === true;
          }
          if (kind === 'strike') {
            const enabled = intent.enabled;
            if (typeof enabled !== 'boolean') return false;
            const ranges = formattingRanges(saved.anchor, saved.focus);
            if (!ranges?.length || !current()) return false;
            pending = {
              kind: 'character-strike-ranges',
              anchor: { ...anchor },
              focus: { ...focus },
            };
            if (!controls.request({ kind: pending.kind, origin: 'canvas', ranges, enabled })) {
              pending = null;
              return false;
            }
            input.setAttribute('aria-busy', 'true');
            return true;
          }
          if (kind === 'text-color') {
            const color = intent.color;
            characterColorArg(color);
            return current() && setCharacterTextColor(color, current) === true;
          }
          if (kind === 'font-name') {
            const language = intent.language,
              name = intent.name;
            characterFontNameArgs(language, name);
            return current() && setCharacterFontName(language, name, current) === true;
          }
          if (kind === 'font-id') {
            const language = intent.language,
              id = intent.fontId;
            if (
              !FONT_LANGUAGES.includes(language) ||
              !Number.isInteger(id) ||
              id < 0 ||
              id > 0xffffffff
            )
              return false;
            return current() && setCharacterFont(language, id, current) === true;
          }
          if (kind === 'shade') {
            const color = intent.color;
            characterShadeArgs(color);
            return current() && setCharacterShade(color, current) === true;
          }
          if (kind === 'outline') {
            const value = intent.outlineKind;
            hwp5CharacterOutlineArg(value);
            return current() && controller.setCharacterOutline(value, current) === true;
          }
          if (kind === 'effect') {
            const effect = intent.effect,
              enabled = intent.enabled,
              exclusive = intent.exclusive ?? false;
            characterEffectArgs(effect, enabled);
            characterEffectMode(exclusive);
            return (
              current() &&
              controller.setCharacterEffect(effect, enabled, exclusive, current) === true
            );
          }
        } catch {
          return false;
        }
        return false;
      },
    });
  };
  const captureRangeFormatting = (property, isCurrent = () => true) => {
    if (!['underline', 'strike'].includes(property) || !multipleParagraphs()) return null;
    const saved = settledSelection();
    if (!saved) return null;
    const available = () =>
      property === 'underline'
        ? renderer.characterUnderlineRangesAvailable?.() === true
        : renderer.characterStrikeRangesAvailable?.() === true;
    const supported = available();
    const observed = selectedCharacterPropertyState(property);
    const value = typeof observed === 'boolean' || observed === 'mixed' ? observed : null;
    if (!selectionCurrent(saved)) return null;
    let used = false;
    return Object.freeze({
      value,
      reason: !supported
        ? 'RangeFormattingUnsupported'
        : value === null
          ? 'RangeFormattingUnknown'
          : null,
      request() {
        if (used) return false;
        used = true;
        if (
          !selectionCurrent(saved) ||
          !available() ||
          value === null ||
          selectedCharacterPropertyState(property) !== value ||
          !selectionCurrent(saved)
        )
          return false;
        return (
          toggleCharacterProperty(
            property,
            () => selectionCurrent(saved) && isCurrent() === true && selectionCurrent(saved),
          ) === true
        );
      },
    });
  };
  const canDeleteSelection = () => settledSelection() !== null && selectionTextEditAvailable();
  const selectTextRangeInternal = (
    range,
    { focusInput = true, selectionOrigin: origin = 'canvas', show = false } = {},
    readToken = null,
  ) => {
    if (!range || events.signal.aborted) return false;
    // A command that ends with its caret meets a composition that began meanwhile.
    if (!heldUpdate && historyIntents.running && composing && deferredComposition)
      controller.external({ kind: 'external-update', origin });
    if (heldUpdate) {
      // Changing the input now would break off the composition.
      if (composing && deferredComposition) {
        heldRange = [range, { focusInput, selectionOrigin: origin, show }, readToken];
        return true;
      }
      applyHeldUpdate();
    }
    const { startUnit, endUnit, affinity = 'forward', expectedText } = range;
    if (readToken && !controls.admitDocumentReadSelection(readToken, range)) return false;
    if (!['forward', 'backward'].includes(affinity)) return false;
    if (
      composing ||
      pending ||
      historyPending ||
      drag !== null ||
      input.value !== committed ||
      controls.busy()
    )
      return false;
    const admitted = textRangeTarget(range, renderer.layout());
    if (!admitted) return false;
    const next = admitted.target,
      row = renderer.paragraph(next);
    if (
      !row ||
      (admitted.paragraph && row !== admitted.paragraph) ||
      (expectedText !== undefined && row.text !== expectedText) ||
      row.clipped ||
      !selectableText(row) ||
      ![startUnit, endUnit].every(Number.isInteger) ||
      startUnit < 0 ||
      endUnit < startUnit ||
      endUnit > row.text.length
    )
      return false;
    if (snapUnit(row.text, startUnit) !== startUnit || snapUnit(row.text, endUnit) !== endUnit)
      return false;
    if (!caretGeometry(renderer.layout(), { ...next, unit: startUnit })) return false;
    if (next.createdCell && !caretGeometry(renderer.layout(), { ...next, unit: endUnit }))
      return false;
    target = next;
    committed = row.text;
    input.value = committed;
    input.disabled = false;
    if (origin === 'canvas' || richTyping)
      resetTypingForUserSelection(
        { ...next, unit: affinity === 'backward' ? endUnit : startUnit },
        { ...next, unit: affinity === 'backward' ? startUnit : endUnit },
      );
    const selected = setSelection(
      { ...next, unit: affinity === 'backward' ? endUnit : startUnit },
      { ...next, unit: affinity === 'backward' ? startUnit : endUnit },
      null,
      origin,
      null,
      null,
      readToken ? { token: readToken, range } : null,
    );
    if (!selected) return false;
    if (focusInput) input.focus({ preventScroll: true });
    paint();
    // A window that keeps the focus, such as the one to find text, still shows what it selected.
    if (show) showBesideWindows();
    else reveal();
    return true;
  };
  const controller = {
    focusInput,
    canInsertParagraphBreak,
    insertParagraphBreak(kind) {
      const intent = paragraphBreakIntent({ kind: 'split', breakBefore: kind });
      if (!canInsertParagraphBreak()) return false;
      const accepted = split(intent) === true;
      if (accepted) input.focus({ preventScroll: true });
      return accepted;
    },
    canDeleteSelection,
    deleteSelection() {
      if (!canDeleteSelection()) return false;
      const accepted = replaceSelectedText('');
      if (accepted) input.focus({ preventScroll: true });
      return accepted;
    },
    canPasteSelection() {
      return (
        typeof clipboard?.readText === 'function' &&
        settledSelection(true) !== null &&
        selectionTextEditAvailable()
      );
    },
    canPasteInput() {
      return settledSelection(true) !== null && selectionTextEditAvailable();
    },
    pasteSelection: ({ clipboard = clipboardOf() } = {}) => pasteSelection(clipboard, pasteText),
    hasMultiParagraphSelection: () => multipleParagraphs(),
    canCutCreatedCellClipboardSelection() {
      return canEditCreatedCellSelection(this.captureCreatedCellClipboardSelection());
    },
    captureCreatedCellPaste() {
      if (!target?.createdCell) return null;
      const saved = this.captureCreatedCellClipboardSelection(true);
      return saved && captureTextPaste(() => canEditCreatedCellSelection(saved));
    },
    captureBodyMultilinePaste(selected) {
      const saved = settledSelection(true);
      if (!saved || !selected || selected.owner !== `section:${selected.section}:body`) return null;
      const captured = captureTextPaste(
        () =>
          !drag &&
          !inputIntents.size &&
          !historyPaintBarrier.pending &&
          !multipleParagraphs() &&
          !target?.createdCell &&
          selectionCurrent(saved) &&
          renderer.paragraphReplacementAvailable?.() === true &&
          currentTypingOwner() === selected.owner &&
          target.section === selected.section &&
          target.paragraph === selected.paragraph &&
          saved.start === selected.startUnit &&
          saved.end === selected.endUnit &&
          Math.min(anchor.unit, focus.unit) === saved.start &&
          Math.max(anchor.unit, focus.unit) === saved.end &&
          (objectRanges() || !saved.text.includes('\ufffc')),
      );
      return (
        captured &&
        Object.freeze({
          current: captured.current,
          replace: (text, guard) =>
            typeof text === 'string' && /[\r\n]/.test(text) && captured.replace(text, guard),
        })
      );
    },
    /** Keeps the look of the selection for a paste. Returns its text and HTML. */
    keepSelection,
    /** HTML that a clipboard gives with a text. */
    offerPaste: (text, html) => keptLines(text, html, realm.DOMParser) !== null,
    /** A paste of text whose look is known, at a caret or over a selection. */
    captureStyledPaste() {
      const saved = settledSelection(true);
      if (!saved || target?.createdCell) return null;
      const captured = captureTextPaste(
        () =>
          !drag &&
          !inputIntents.size &&
          !historyPaintBarrier.pending &&
          !target?.createdCell &&
          renderer.paragraphReplacementAvailable?.() === true &&
          selectionCurrent(saved),
      );
      return (
        captured &&
        Object.freeze({
          current: captured.current,
          replace: (text, guard) => keptLines(text) !== null && captured.replace(text, guard),
        })
      );
    },
    captureParagraphRangePaste() {
      if (!multipleParagraphs() || target?.createdCell) return null;
      const saved = objectRanges() ? settledSelection() : transferableSelection(true, true);
      if (!saved) return null;
      return captureTextPaste(
        () =>
          !drag &&
          !inputIntents.size &&
          !historyPaintBarrier.pending &&
          multipleParagraphs() &&
          renderer.paragraphReplacementAvailable?.() === true &&
          selectionCurrent(saved),
      );
    },
    captureCreatedCellClipboardSelection(allowEmpty = false) {
      const saved = settledSelection(allowEmpty);
      if (
        !saved?.target.createdCell ||
        multipleParagraphs() ||
        drag ||
        inputIntents.size ||
        historyPaintBarrier.pending
      )
        return null;
      const paragraph = renderer.paragraph(saved.target);
      const first = renderer.createdCellClipboardSource?.(saved.anchor);
      const last = renderer.createdCellClipboardSource?.(saved.focus);
      if (
        !paragraph ||
        paragraph.text !== saved.committed ||
        !first ||
        !last ||
        first.table !== last.table ||
        first.cell !== last.cell ||
        first.paragraphId !== last.paragraphId ||
        Math.min(saved.anchor.unit, saved.focus.unit) !== saved.start ||
        Math.max(saved.anchor.unit, saved.focus.unit) !== saved.end ||
        saved.text.includes('\ufffc')
      )
        return null;
      const table = first.table,
        cellSource = first.cell,
        paragraphId = first.paragraphId;
      const valid = () => {
        if (
          !selectionCurrent(saved) ||
          drag ||
          inputIntents.size ||
          historyPaintBarrier.pending ||
          renderer.paragraph(saved.target) !== paragraph ||
          paragraph.text !== saved.committed
        )
          return false;
        const a = renderer.createdCellClipboardSource?.(saved.anchor);
        const b = renderer.createdCellClipboardSource?.(saved.focus);
        return (
          a?.table === table &&
          b?.table === table &&
          a.cell === cellSource &&
          b.cell === cellSource &&
          a.paragraphId === paragraphId &&
          b.paragraphId === paragraphId &&
          Boolean(caretGeometry(renderer.layout(), saved.anchor)) &&
          Boolean(caretGeometry(renderer.layout(), saved.focus))
        );
      };
      if (!valid()) return null;
      let invalid = false;
      const cell = saved.target.createdCell;
      return Object.freeze({
        selector: Object.freeze({
          section: saved.target.section,
          identity: cell.identity,
          row: cell.row,
          column: cell.column,
        }),
        range: Object.freeze({ startUnit: saved.start, endUnit: saved.end }),
        text: saved.text,
        expectedText: saved.committed,
        current() {
          if (invalid) return false;
          if (valid()) return true;
          invalid = true;
          return false;
        },
      });
    },
    captureCreatedCellClipboardCutContinuation() {
      const saved = settledSelection();
      if (!saved?.target.createdCell || !this.canCutCreatedCellClipboardSelection()) return null;
      const owner = renderer.createdCellTypingOwner?.(saved.target);
      if (!owner) return null;
      const epoch = generatedGridSelectionEpoch;
      const lifetime = new AbortController();
      events.signal.addEventListener('abort', () => lifetime.abort(), {
        once: true,
        signal: lifetime.signal,
      });
      let invalid = false,
        used = false,
        resetState = null,
        resetSequence = null;
      const cancelIntent = () => {
        invalid = true;
      };
      for (const type of ['pointerdown', 'keydown', 'beforeinput', 'compositionstart'])
        ownerDocument.addEventListener(type, cancelIntent, {
          capture: true,
          signal: lifetime.signal,
        });
      ownerDocument.addEventListener(
        'focusin',
        (event) => {
          if (event.target !== input) invalid = true;
        },
        { capture: true, signal: lifetime.signal },
      );
      const windowBlur = (event) => {
        if (event.target === realm) invalid = true;
      };
      realm.addEventListener('blur', windowBlur, { capture: true, signal: lifetime.signal });
      viewport.addEventListener(
        'scroll',
        (event) => {
          if (event.target === viewport) invalid = true;
        },
        { capture: true, signal: lifetime.signal },
      );
      const point = { ...saved.target, unit: saved.start };
      const previous = {
        afterText: saved.committed.slice(0, saved.start) + saved.committed.slice(saved.end),
        afterSelection: { anchor: point, focus: point },
        cellTypingOwner: owner.owner,
        cellTypingScope: owner.scope,
      };
      return Object.freeze({
        reset(state) {
          if (used || resetState || target || anchor || focus || pending || composing) {
            invalid = true;
            return;
          }
          resetState = state;
          resetSequence = ackProjectionSequence;
        },
        complete(state, revision, current) {
          if (used) return false;
          used = true;
          const valid = () =>
            !invalid &&
            !events.signal.aborted &&
            resetState === state &&
            ackProjectionSequence === resetSequence &&
            generatedGridSelectionEpoch === epoch &&
            !pending &&
            !composing &&
            !drag &&
            !historyPending &&
            !historyPaintBarrier.pending &&
            !inputIntents.size &&
            controls.ready() &&
            !controls.busy() &&
            current();
          try {
            if (!valid() || target || anchor || focus) return false;
            const paragraph = renderer.paragraph(saved.target);
            const nativeOwner = renderer.createdCellTypingOwner?.(saved.target);
            if (
              !paragraph?.editable ||
              paragraph.clipped ||
              !selectableText(paragraph) ||
              !matchesCreatedCellAck({
                previous,
                target: saved.target,
                paragraph,
                nativeOwner,
                revision,
                current: valid,
              }) ||
              !caretGeometry(renderer.layout(), point) ||
              !valid()
            )
              return false;
            // ACK와 같은 현재 Native revision/선택 이력을 먼저 확정합니다.
            historySelections.remember(saved.revision, {
              anchor: saved.anchor,
              focus: saved.focus,
            });
            historyRevision = revision;
            historySelections.remember(revision, previous.afterSelection);
            target = paragraphTarget(saved.target);
            committed = paragraph.text;
            input.value = committed;
            input.disabled = false;
            // 논리 생성셀을 가짜 Core/source SelectionTarget으로 게시하지 않습니다.
            setSelection(point, point, null, 'core');
            if (!valid() || renderer.paragraph(saved.target) !== paragraph) return false;
            input.focus({ preventScroll: true });
            if (!valid()) return false;
            reveal();
            return valid();
          } finally {
            lifetime.abort();
          }
        },
        cancel() {
          used = true;
          invalid = true;
          lifetime.abort();
        },
      });
    },
    captureRangeFormatting,
    captureSelectionFormatting,
    captureCaretFormatting,
    // Captures UI coordinates only. Native owner query grants creation proof;
    // a generated cell never receives a fabricated source paragraph number.
    captureInlineObjectInsertCaret() {
      const saved = settledSelection(true);
      if (
        !saved ||
        multipleParagraphs() ||
        saved.start !== saved.end ||
        saved.anchor.unit !== saved.focus.unit ||
        !sameParagraph(saved.anchor, saved.focus) ||
        drag ||
        inputIntents.size ||
        historyPaintBarrier.pending ||
        !controls.ready()
      )
        return null;
      const paragraph = renderer.paragraph(saved.target);
      if (!paragraph || paragraph.clipped || paragraph.editable !== true) return null;
      const created = saved.target.createdCell;
      const selector = Object.freeze(
        created
          ? {
              section: saved.target.section,
              created_cell: Object.freeze({
                identity: created.identity,
                row: created.row,
                column: created.column,
              }),
            }
          : { section: saved.target.section, paragraph: saved.target.paragraph + 1 },
      );
      return Object.freeze({
        selector,
        unit: saved.focus.unit,
        affinity: saved.focus.affinity ?? 'forward',
        expected_text: paragraph.text,
        current: () =>
          selectionCurrent(saved) &&
          !drag &&
          !inputIntents.size &&
          !historyPaintBarrier.pending &&
          controls.ready() &&
          renderer.paragraph(saved.target) === paragraph,
      });
    },
    // The Surface supplies its settled source DTO; the actual Canvas selection owns the address.
    captureSourceTableGridSelection(content) {
      const saved = settledSelection(true);
      if (!saved || saved.target.createdCell || multipleParagraphs()) return null;
      const paragraph = renderer.paragraph(saved.target);
      const epoch = generatedGridSelectionEpoch;
      return captureSourceTableGridSelection({
        content,
        paragraph,
        point: saved.target,
        current: () =>
          generatedGridSelectionEpoch === epoch &&
          !drag &&
          !inputIntents.size &&
          !historyPaintBarrier.pending &&
          controls.ready() &&
          selectionCurrent(saved) &&
          renderer.paragraph(saved.target) === paragraph &&
          Boolean(caretGeometry(renderer.layout(), saved.anchor)) &&
          Boolean(caretGeometry(renderer.layout(), saved.focus)),
      });
    },
    captureGeneratedTableGridSelection() {
      const saved = settledSelection(true);
      if (
        !saved?.target.createdCell ||
        multipleParagraphs() ||
        drag ||
        inputIntents.size ||
        historyPaintBarrier.pending ||
        !controls.ready()
      )
        return null;
      const paragraph = renderer.paragraph(saved.target);
      if (
        !paragraph ||
        paragraph.clipped ||
        paragraph.editable !== true ||
        paragraph.createdCell?.identity !== saved.target.createdCell.identity ||
        paragraph.createdCell?.row !== saved.target.createdCell.row ||
        paragraph.createdCell?.column !== saved.target.createdCell.column
      )
        return null;
      const epoch = generatedGridSelectionEpoch;
      return captureGeneratedTableSelection({
        section: saved.target.section,
        createdCell: saved.target.createdCell,
        current: () =>
          generatedGridSelectionEpoch === epoch &&
          !drag &&
          !inputIntents.size &&
          !historyPaintBarrier.pending &&
          controls.ready() &&
          selectionCurrent(saved) &&
          renderer.paragraph(saved.target) === paragraph,
      });
    },
    startFormattingPaint,
    requestAtomicFormatting,
    // Read capture shares the existing input-interaction epoch. No edit capability is issued.
    captureDocumentTextSelectionFence() {
      const epoch = generatedGridSelectionEpoch;
      return () =>
        !events.signal.aborted &&
        generatedGridSelectionEpoch === epoch &&
        this.settled() &&
        !drag &&
        !historyPaintBarrier.pending &&
        !inputIntents.size;
    },
    currentFormattingSelection: () =>
      anchor && focus ? { anchor: { ...anchor }, focus: { ...focus } } : null,
    captureTransferSelection,
    selectionHoldsObject: () => Boolean(settledSelection()) && selectionHoldsObject(),
    canTransferSelection(cut = false, multiOnly = false, port = clipboard) {
      return (
        typeof port?.writeText === 'function' && transferableSelection(cut, multiOnly) !== null
      );
    },
    transferSelection,
    selectTextRange(range, options) {
      return selectTextRangeInternal(range, options);
    },
    /** Selects the text a select-all covers from the caret. */
    selectAllText() {
      if (!settledSelection(true)) return false;
      selectAll();
      return true;
    },
    /** Selects from one paragraph to another of the text that holds the caret. */
    selectAcross(from, to) {
      if (!settledSelection(true)) return false;
      const at = ({ section = target?.section, paragraph, unit }) => ({
        ...target,
        section,
        paragraph,
        unit,
      });
      if (![at(from), at(to)].every((point) => renderer.paragraph(point))) return false;
      resetTypingForUserSelection(at(from), at(to));
      setSelection(at(from), at(to));
      return true;
    },
    closeTextSelection(atStart = false) {
      if (cellBlock) {
        const reach = this.cellBlockReach();
        const end = atStart ? reach && { ...reach.cells[0], unit: 0 } : reach?.end;
        return Boolean(
          end && selectTextRangeInternal({ ...end, startUnit: end.unit, endUnit: end.unit }),
        );
      }
      const point = settledSelection(true) && paragraphSelectionEdge(anchor, focus, true);
      const row = point && renderer.paragraph(point);
      if (!row) return false;
      target = paragraphTarget(point);
      committed = row.text;
      input.value = committed;
      resetTypingForUserSelection(point, point);
      setSelection(point, point);
      return true;
    },
    /** Leaves the selected object for the text before or after it. */
    /** Where something that the pointer drags would come into the text, and the caret there. */
    /** Whether the pointer is over the selected text. A press there can become a drag of it. */
    overSelectedText(event) {
      if (event.shiftKey || drag !== null || target?.createdCell || !objectRanges()) return false;
      if (
        !anchor ||
        !focus ||
        cellBlock ||
        (sameParagraph(anchor, focus) && anchor.unit === focus.unit)
      )
        return false;
      const { x, y } = coordinates(event),
        next = point(event);
      const from = paragraphSelectionEdge(anchor, focus),
        to = paragraphSelectionEdge(anchor, focus, true);
      if (
        !next ||
        !from ||
        next.section !== from.section ||
        next.paragraph < from.paragraph ||
        next.paragraph > to.paragraph ||
        renderer.objectCursorAtLogicalPoint?.(x, y)
      )
        return false;
      const text = renderer.paragraph(next)?.text ?? '';
      const first = { ...next, unit: sameParagraph(next, from) ? from.unit : 0 },
        last = { ...next, unit: sameParagraph(next, to) ? to.unit : text.length };
      return renderer
        .layout()
        .rows.some(
          (row, index) =>
            sameParagraph(row, next) &&
            rowSelectionRects(row, index, first, last).some(
              (box) =>
                box.transform !== undefined ||
                (x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height),
            ),
        );
    },
    /** Keeps the selection under a press that could become a drag. False for one that selects. */
    holdSelectedText(event) {
      const again =
        press !== null &&
        event.timeStamp - press.time < 500 &&
        Math.hypot(event.clientX - press.x, event.clientY - press.y) < 5;
      if (again || !settledSelection() || !this.overSelectedText(event)) return false;
      press = { time: event.timeStamp, x: event.clientX, y: event.clientY, clicks: 1 };
      return true;
    },
    /** The held press ended where it began. */
    placeCaretAt: (event) => placeLatePress(event),
    selectedText: () => settledSelection()?.text ?? '',
    /** What a move of the selected text to a place would do. Null when it stays where it is. */
    planTextMove(place, copy = false) {
      if (!settledSelection() || target?.createdCell || !objectRanges()) return null;
      const from = paragraphSelectionEdge(anchor, focus),
        to = paragraphSelectionEdge(anchor, focus, true);
      return renderer.planTextMove?.({ from, to, place, copy }) ?? null;
    },
    /** Runs a plan. `done` hears where the text came in, or null when it did not. */
    moveSelectedText(plan, copy, done) {
      if (!settledSelection()) return false;
      if (!plan.request) {
        done(renderer.movedText(plan));
        return true;
      }
      pending = {
        kind: 'replace-paragraph-ranges',
        anchor: { ...anchor },
        focus: { ...focus },
        move: { plan, copy, done },
      };
      if (!controls.request({ kind: pending.kind, origin: 'canvas', ...plan.request })) {
        pending = null;
        return false;
      }
      input.setAttribute('aria-busy', 'true');
      return true;
    },
    /** The carets at both ends of the selected text. */
    selectionEnds() {
      if (
        cellBlock ||
        !anchor ||
        !focus ||
        (sameParagraph(anchor, focus) && anchor.unit === focus.unit)
      )
        return null;
      const box = (last) => {
        const caret = caretGeometry(renderer.layout(), paragraphSelectionEdge(anchor, focus, last));
        return caret && (caret.screenBounds ?? caret);
      };
      const from = box(false),
        to = box(true);
      return from && to ? { from, to } : null;
    },
    /** The next places move this end of the selection, letter by letter. */
    takeSelectionEnd(last) {
      if (cellBlock || composing || pending || historyPending || !this.selectionEnds())
        return false;
      const from = paragraphSelectionEdge(anchor, focus),
        to = paragraphSelectionEdge(anchor, focus, true);
      dragUnit = null;
      return setSelection(...(last ? [from, to] : [to, from])) !== false;
    },
    extendSelectionTo(event) {
      if (
        anchor &&
        focus &&
        !cellBlock &&
        !composing &&
        !pending &&
        !historyPending &&
        dragText(event)
      )
        paint();
    },
    dropPlaceAt(event) {
      const location = coordinates(event);
      const next = editablePoint(point(event) ?? blankPoint(location));
      if (!next || next.createdCell || !renderer.paragraph(next)?.editable) return null;
      const caret = caretGeometry(renderer.layout(), next);
      const box = caret && (caret.screenBounds ?? caret);
      if (!box) return null;
      const { section, paragraph, unit } = next;
      return { section, paragraph, unit, caret: { x: box.x, y: box.y, height: box.height } };
    },
    placeCaretBesideObject(forward, box = renderer.selectedObjectBox?.()) {
      if (!box) return false;
      const right = box.x + box.width,
        bottom = box.y + box.height;
      // A text box is left for the text around it, not for its own.
      const outside = (row) =>
        bodyRow(row) || row.x < box.x || row.x > right || row.y < box.y || row.y > bottom;
      const next = nearestText(
        caretLayout(),
        forward ? right : box.x,
        box.y + box.height / 2,
        outside,
      );
      return Boolean(
        next && selectTextRangeInternal({ ...next, startUnit: next.unit, endUnit: next.unit }),
      );
    },
    /** Where the caret is in its table. Null outside a table. */
    tableCellPlace: () => (target && renderer.tableCellPlace?.(target)) || null,
    /** The room and the look of the text for a table that comes in here. */
    tablePlace: (point) => renderer.tablePlace?.(point) ?? null,
    placeCaretInCell(place) {
      const point = renderer.tableCellPoint?.(place);
      return Boolean(
        point && selectTextRangeInternal({ ...point, startUnit: point.unit, endUnit: point.unit }),
      );
    },
    /** The rows and columns that the cell block covers, and where the text of its last cell ends. */
    cellBlockReach() {
      if (!cellBlock || cellBlock.created) return null;
      const { table, paint } = cellBlock;
      const cells = table.cells.filter((cell) => paint.cells.has(cell.listNode));
      if (!cells.length) return null;
      const row = Math.min(...cells.map((cell) => cell.row)),
        column = Math.min(...cells.map((cell) => cell.column));
      const last = cells.reduce((a, b) =>
        b.row > a.row || (b.row === a.row && b.column > a.column) ? b : a,
      );
      const place = { section: table.section, paragraph: last.paragraphs.at(-1) };
      const { text } = renderer.paragraph(place) ?? {};
      return {
        row,
        column,
        rows: table.rows,
        columns: table.columns,
        rowSpan: Math.max(...cells.map((cell) => cell.row + (cell.rowSpan ?? 1))) - row,
        columnSpan: Math.max(...cells.map((cell) => cell.column + (cell.columnSpan ?? 1))) - column,
        end: text === undefined ? null : { ...place, unit: text.length },
        cells: cells.map(({ paragraphs }) => ({
          section: table.section,
          paragraph: paragraphs[0],
        })),
      };
    },
    /** Where the cell block is in its table, which outlives a change of the document. */
    cellBlockPlace() {
      const place = cellBlock && renderer.tableCellPlace?.(focus);
      if (!place) return null;
      const at = ({ row, column }) => ({ row, column });
      return { place, stage: cellBlock.stage, from: at(cellBlock.start), to: at(cellBlock.cell) };
    },
    selectCellBlock({ place, stage, from, to }) {
      if (!this.placeCaretInCell({ ...place, ...to })) return false;
      const context = currentCellBlockContext();
      const cell = (at) =>
        context?.table.cells.find((next) => next.row === at.row && next.column === at.column);
      const start = cell(from),
        end = cell(to);
      return Boolean(start && end && applyCellBlock(context, stage, start, end, focus, false));
    },
    selectDocumentReadRange(range, token) {
      return selectTextRangeInternal(
        range,
        { focusInput: false, selectionOrigin: 'document-read', show: true },
        token,
      );
    },
    isDocumentReadSelectionCurrent: () => documentReadSelectionCurrent(anchor, focus),
    replaceSelection,
    replaceSelectedText,
    selectedRange,
    selectedCharacterPropertyState,
    selectedCharacterPropertyRanges,
    selectedCharacterSize() {
      if (
        composing ||
        pending ||
        historyPending ||
        input.value !== committed ||
        !controls.ready() ||
        controls.busy()
      )
        return null;
      if (multipleParagraphs()) return renderer.selectionCharacterSize?.(anchor, focus) ?? null;
      if (!selectedRange()) return null;
      if (input.selectionStart === input.selectionEnd) {
        const properties =
          typingProperties && sameParagraph(typingProperties, target)
            ? typingProperties.properties
            : null;
        return characterTypingSize(
          committed,
          input.selectionStart,
          currentRichCharacter() ?? properties,
          (start, end) => renderer.characterSize?.(target, start, end),
        );
      }
      return (
        renderer.characterSize?.(
          target,
          snapUnit(committed, input.selectionStart),
          snapUnit(committed, input.selectionEnd, true),
        ) ?? null
      );
    },
    canSetTypingProperties,
    toggleCharacterProperty,
    selectedParagraphFormat() {
      if (
        !target ||
        multipleParagraphs() ||
        composing ||
        pending ||
        historyPending ||
        input.value !== committed ||
        !controls.ready() ||
        controls.busy()
      )
        return null;
      const paragraph = renderer.paragraph(target);
      return !paragraph?.clipped && Number.isInteger(paragraph?.paraShapeId)
        ? {
            ...target,
            paraShapeId: paragraph.paraShapeId,
            paragraphShape: paragraph.paragraphShape ? { ...paragraph.paragraphShape } : undefined,
          }
        : null;
    },
    tableCreationSelection() {
      if (
        !target ||
        target.createdCell ||
        multipleParagraphs() ||
        composing ||
        pending ||
        historyPending ||
        input.value !== committed ||
        !controls.ready() ||
        controls.busy() ||
        renderer.tableCreationAvailable?.() !== true ||
        input.selectionStart !== input.selectionEnd
      )
        return null;
      const paragraph = renderer.paragraph(target);
      if (!paragraph || paragraph.clipped) return null;
      const unit = snapUnit(committed, input.selectionStart);
      const source = sourceTextChange(
        { startUnit: unit, endUnit: unit, text: '' },
        paragraph.sourceOffsets,
      );
      return { section: target.section, paragraph: target.paragraph, unit: source.startUnit };
    },
    tableCreationResources() {
      return renderer.tableCreationResources?.() ?? null;
    },
    tableCreationWidthHint() {
      return this.tableCreationSelection()
        ? (renderer.tableCreationWidthHint?.(target) ?? null)
        : null;
    },
    insertTable(options) {
      const selection = this.tableCreationSelection();
      if (!selection) return false;
      pending = {
        kind: 'insert-table',
        start: input.selectionStart,
        end: input.selectionEnd,
        beforeSelection: { anchor: { ...anchor }, focus: { ...focus } },
      };
      if (!controls.request({ kind: 'insert-table', origin: 'canvas', ...selection, options })) {
        pending = null;
        return false;
      }
      input.setAttribute('aria-busy', 'true');
      return true;
    },
    setParagraphFormat(paraShapeId) {
      const paragraph = this.selectedParagraphFormat();
      if (!paragraph) return false;
      pending = { kind: 'paragraph-format', start: input.selectionStart, end: input.selectionEnd };
      if (
        !controls.request({
          kind: 'paragraph-format',
          origin: 'canvas',
          section: paragraph.section,
          paragraph: paragraph.paragraph,
          paraShapeId,
        })
      ) {
        pending = null;
        return false;
      }
      input.setAttribute('aria-busy', 'true');
      return true;
    },
    setParagraphAlignment(alignment) {
      const paragraph = this.selectedParagraphFormat();
      if (!paragraph) return false;
      pending = {
        kind: 'paragraph-alignment',
        start: input.selectionStart,
        end: input.selectionEnd,
      };
      if (
        !controls.request({
          kind: 'paragraph-alignment',
          origin: 'canvas',
          section: paragraph.section,
          paragraph: paragraph.paragraph,
          alignment,
        })
      ) {
        pending = null;
        return false;
      }
      input.setAttribute('aria-busy', 'true');
      return true;
    },
    setParagraphSpacing(type, value) {
      const paragraph = this.selectedParagraphFormat();
      if (!paragraph) return false;
      pending = { kind: 'paragraph-spacing', start: input.selectionStart, end: input.selectionEnd };
      if (
        !controls.request({
          kind: 'paragraph-spacing',
          origin: 'canvas',
          section: paragraph.section,
          paragraph: paragraph.paragraph,
          type,
          value,
        })
      ) {
        pending = null;
        return false;
      }
      input.setAttribute('aria-busy', 'true');
      return true;
    },
    setParagraphMargins(margins) {
      const paragraph = this.selectedParagraphFormat();
      if (!paragraph) return false;
      pending = { kind: 'paragraph-margins', start: input.selectionStart, end: input.selectionEnd };
      if (
        !controls.request({
          kind: 'paragraph-margins',
          origin: 'canvas',
          section: paragraph.section,
          paragraph: paragraph.paragraph,
          margins,
        })
      ) {
        pending = null;
        return false;
      }
      input.setAttribute('aria-busy', 'true');
      return true;
    },
    formatSelection(charShapeId) {
      const range = selectedRange();
      if (!range || range.startUnit === range.endUnit) return false;
      pending = { kind: 'format', start: input.selectionStart, end: input.selectionEnd };
      if (!controls.request({ kind: 'format', origin: 'canvas', ...range, charShapeId })) {
        pending = null;
        return false;
      }
      input.setAttribute('aria-busy', 'true');
      return true;
    },
    setCharacterProperties,
    setCharacterUnderline,
    setCharacterUnderlineColor,
    setCharacterStrikeColor,
    setCharacterShade,
    setCharacterOutline(kind, guard = null) {
      if (!characterOutlineKindAvailable(kind)) return false;
      if (multipleParagraphs()) {
        const ranges = selectedOutlineRanges();
        if (!ranges?.some((range) => range.startUnit < range.endUnit)) return false;
        if (guard && guard() !== true) return false;
        pending = { kind: 'character-outline-ranges', anchor: { ...anchor }, focus: { ...focus } };
        if (
          !controls.request({ kind: pending.kind, origin: 'canvas', ranges, outlineKind: kind })
        ) {
          pending = null;
          return false;
        }
        input.setAttribute('aria-busy', 'true');
        return true;
      }
      if (renderer.characterOutlineAvailable?.() !== true) return false;
      const range = selectedRange();
      if (!range || range.startUnit === range.endUnit) return false;
      pending = { kind: 'character-outline', start: input.selectionStart, end: input.selectionEnd };
      if (
        !controls.request({ kind: pending.kind, origin: 'canvas', ...range, outlineKind: kind })
      ) {
        pending = null;
        return false;
      }
      input.setAttribute('aria-busy', 'true');
      return true;
    },
    selectedCharacterOutline: () => selectedOutlineValue(),
    selectedCharacterOutlineKind: () => selectedOutlineValue(true),
    selectedOutlineRanges,
    characterOutlineKindAvailable,
    setCharacterEffect(effect, enabled, exclusive = false, guard = null) {
      try {
        characterEffectArgs(effect, enabled);
        characterEffectMode(exclusive);
      } catch {
        return false;
      }
      const ranges = selectedEffectRanges(exclusive);
      if (!ranges?.some((range) => range.startUnit < range.endUnit)) return false;
      if (multipleParagraphs()) {
        if (guard && guard() !== true) return false;
        pending = { kind: 'character-effect-ranges', anchor: { ...anchor }, focus: { ...focus } };
        if (
          !controls.request({
            kind: pending.kind,
            origin: 'canvas',
            ranges,
            effect,
            enabled,
            ...(exclusive ? { exclusive: true } : {}),
          })
        ) {
          pending = null;
          return false;
        }
        input.setAttribute('aria-busy', 'true');
        return true;
      }
      const range = ranges[0];
      pending = { kind: 'character-effect', start: input.selectionStart, end: input.selectionEnd };
      if (
        !controls.request({
          kind: pending.kind,
          origin: 'canvas',
          ...range,
          effect,
          enabled,
          ...(exclusive ? { exclusive: true } : {}),
        })
      ) {
        pending = null;
        return false;
      }
      input.setAttribute('aria-busy', 'true');
      return true;
    },
    selectedEffectRanges,
    selectedCharacterEffect(effect) {
      if (
        composing ||
        pending ||
        historyPending ||
        input.value !== committed ||
        !controls.ready() ||
        controls.busy()
      )
        return null;
      if (multipleParagraphs())
        return renderer.characterEffectState?.(anchor, focus, effect) ?? null;
      if (!selectedRange() || input.selectionStart === input.selectionEnd) return null;
      return (
        renderer.characterEffect?.(
          target,
          snapUnit(committed, input.selectionStart),
          snapUnit(committed, input.selectionEnd, true),
          effect,
        ) ?? null
      );
    },
    selectedShadeRanges,
    selectedCharacterFontIds(language) {
      if (
        composing ||
        pending ||
        historyPending ||
        input.value !== committed ||
        !controls.ready() ||
        controls.busy()
      )
        return null;
      if (multipleParagraphs()) return renderer.selectionFontIds?.(anchor, focus, language) ?? null;
      if (!selectedRange()) return null;
      if (input.selectionStart === input.selectionEnd) {
        if (typingFont && sameParagraph(typingFont, target)) return null;
        const span = typingSourceSpan(committed, input.selectionStart);
        return span
          ? (renderer.characterFontIds?.(target, span.start, span.end, language) ?? null)
          : null;
      }
      return (
        renderer.characterFontIds?.(
          target,
          snapUnit(committed, input.selectionStart),
          snapUnit(committed, input.selectionEnd, true),
          language,
        ) ?? null
      );
    },
    selectedCharacterShade() {
      if (
        composing ||
        pending ||
        historyPending ||
        input.value !== committed ||
        !controls.ready() ||
        controls.busy()
      )
        return null;
      if (multipleParagraphs()) return renderer.characterShadeState?.(anchor, focus) ?? null;
      if (!selectedRange() || input.selectionStart === input.selectionEnd) return null;
      return (
        renderer.characterShade?.(
          target,
          snapUnit(committed, input.selectionStart),
          snapUnit(committed, input.selectionEnd, true),
        ) ?? null
      );
    },
    setCharacterFont,
    setCharacterFontName,
    selectedCharacterRange: selectedRange,
    selectedFontRanges,
    selectedFontNameRanges,
    setCharacterTextColor,
    selectedTextColorRanges,
    selectedCell() {
      if (cellBlock) return null;
      if (
        !target ||
        composing ||
        pending ||
        historyPending ||
        input.value !== committed ||
        !controls.ready() ||
        controls.busy()
      )
        return null;
      return renderer.cell?.(target) ?? null;
    },
    selectedFormula() {
      if (
        !target ||
        composing ||
        pending ||
        historyPending ||
        input.value !== committed ||
        !controls.ready() ||
        controls.busy()
      )
        return null;
      return renderer.formula?.(target) ?? null;
    },
    setCellSize(width, height) {
      const cell = this.selectedCell();
      if (!cell) return false;
      pending = { kind: 'cell-size', start: input.selectionStart, end: input.selectionEnd };
      if (
        !controls.request({
          kind: 'cell-size',
          origin: 'canvas',
          section: cell.section,
          listNode: cell.listNode,
          width,
          height,
        })
      ) {
        pending = null;
        return false;
      }
      input.setAttribute('aria-busy', 'true');
      return true;
    },
    setTableColumnWidth(width, height) {
      if (!this.selectedCell() || !Number.isInteger(width) || width < 1 || width > 0xffffffff)
        return false;
      if (height !== undefined && (!Number.isInteger(height) || height < 0 || height > 0xffffffff))
        return false;
      const cell = renderer.cell?.(target, { includeTableNode: true });
      if (!cell || !Number.isInteger(cell.tableNode)) return false;
      pending = {
        kind: 'table-column-width',
        start: input.selectionStart,
        end: input.selectionEnd,
      };
      if (
        !controls.request({
          kind: 'table-column-width',
          origin: 'canvas',
          section: cell.section,
          tableNode: cell.tableNode,
          listNode: cell.listNode,
          width,
          expectedWidth: cell.width,
          ...(height === undefined ? {} : { height, expectedHeight: cell.height }),
        })
      ) {
        pending = null;
        return false;
      }
      input.setAttribute('aria-busy', 'true');
      return true;
    },
    // Internal UX transition only. This never returns a Native/edit target.
    selectPaintedObject(identity, x, y, current, behindTextOnly = false, groupOnly = false) {
      if (
        events.signal.aborted ||
        !this.settled() ||
        drag !== null ||
        historyPaintBarrier.pending ||
        !controls.ready() ||
        controls.busy() ||
        typeof current !== 'function' ||
        !current()
      )
        return false;
      if ((behindTextOnly || groupOnly) && identity?.kind !== 'drawing') return false;
      const actual = groupOnly
        ? renderer.groupAtLogicalPoint?.(x, y)
        : behindTextOnly
          ? renderer.behindTextObjectAtLogicalPoint?.(x, y)
          : (renderer.objectAtLogicalPoint?.(x, y) ?? renderer.groupAtLogicalPoint?.(x, y));
      const field =
        identity?.kind === 'chart'
          ? 'wrapper'
          : identity?.kind === 'hwp5-chart'
            ? 'controlNode'
            : identity?.kind === 'picture'
              ? 'pictureNode'
              : identity?.kind === 'drawing'
                ? 'drawingNode'
                : identity?.kind === 'equation'
                  ? 'equationNode'
                  : null;
      if (
        !field ||
        actual?.kind !== identity.kind ||
        actual.section !== identity.section ||
        actual[field] !== identity[field] ||
        !current()
      )
        return false;
      if (identity.kind === 'picture') {
        const picture = renderer.pictureAtLogicalPoint?.(x, y);
        if (
          !picture ||
          picture.picture.section !== identity.section ||
          picture.picture.pictureNode !== identity.pictureNode ||
          !current() ||
          !selectPaintedPicture(picture)
        )
          return false;
      } else {
        // The current painted hit owns the object transition.
        resetExternalSelection(this, 'core');
      }
      // Undo returns to the object rather than to the caret that preceded it.
      if (historyRevision !== null) historySelections.remember(historyRevision, null);
      input.blur();
      canvas.focus({ preventScroll: true });
      return !events.signal.aborted && this.settled() && this.historyRoute() === 'none';
    },
    selectedPicture() {
      if (
        !pictureResizeAvailable ||
        composing ||
        pending ||
        historyPending ||
        input.value !== committed ||
        !controls.ready() ||
        controls.busy()
      )
        return null;
      return pictureResizeTarget(renderer.selectedPicture?.());
    },
    resizePicture(width, height) {
      const picture = this.selectedPicture();
      if (
        !picture ||
        ![width, height].every(
          (value) => Number.isInteger(value) && value > 0 && value <= 0xffffffff,
        )
      )
        return false;
      pending = { kind: 'picture-resize' };
      if (
        !controls.request({
          kind: 'picture-resize',
          origin: 'canvas',
          section: picture.section,
          pictureNode: picture.resizeRecordNode ?? picture.pictureNode,
          width,
          height,
        })
      ) {
        pending = null;
        return false;
      }
      input.setAttribute('aria-busy', 'true');
      return true;
    },
    observeSourceTableGridHistory(observation) {
      if (events.signal.aborted || !this.settled() || drag || historyPaintBarrier.pending)
        return false;
      const mapped = sourceTableGridHistory(observation);
      if (!mapped) return false;
      // Register the actual Native destination even when the structural edit cleared the caret.
      this.initializeCapabilities({
        ...observation.after.capabilities,
        historyRevision: mapped.afterRevision,
        historyRevisions: observation.after.nativeHistoryRevisions,
      });
      historySelections.remember(mapped.beforeRevision, mapped.beforeSelection);
      historySelections.remember(mapped.afterRevision, mapped.afterSelection);
      return true;
    },
    initializeCapabilities(value = {}) {
      this.message({ ...value, kind: 'enable', origin: 'surface-init' });
    },
    compositionActive: () => composing,
    /** Ends an active composition with the text it shows, as leaving the input does. */
    commitComposition() {
      if (!composing) return true;
      if (activeElement() !== input) return false;
      input.blur();
      input.focus({ preventScroll: true });
      return !composing;
    },
    /** Typed text has not reached the document yet. A running command already works on a settled one. */
    inputSettling: () => Boolean(composing || historyInputPending() || textAwaitingCommit()),
    /**
     * Gives a command its place among the typing: after what is still being saved, before what is
     * typed next. False when there is nothing to wait for, and the caller runs it at once.
     * With `hold` it also takes its place when it can run now, so that what is typed while the
     * document changes is written at the caret that the command leaves.
     */
    whenInputSettled(run, hold = false) {
      if (composing) return false;
      if (orderedInputPending() || textAwaitingCommit()) return historyIntents.command(run);
      if (!hold) return false;
      if (nativeHistoryReady()) return historyIntents.command(run);
      // The page still reads something about the last edit. The typing waits, the command does not.
      let begin;
      if (!controller.holdInput(new Promise((resolve) => (begin = resolve)))) return false;
      begin(Promise.resolve().then(run));
      return true;
    },
    /**
     * Keeps what is typed from now on until `task` ends, and writes it at the caret that the task
     * leaves. False when the typing waits already, or when there is no settled caret to hold.
     */
    holdInput(task) {
      if (!target || input.disabled || !controller.settled()) return false;
      return historyIntents.hold(task);
    },
    /** A held command has changed the document, and nothing has placed the caret yet. */
    awaitsCaret: () => heldUpdate !== null && !heldRange && historyIntents.running,
    flushComposition() {
      if (composing || pending || historyPending || inputIntents.size || historyInputPending())
        return 'blocked';
      if (target && input.value !== committed) {
        pump();
        return 'blocked';
      }
      return 'unchanged';
    },
    cancelComposition() {
      const capture = deferredComposition,
        replies = deferredReplies;
      deferredComposition = null;
      deferredReplies = [];
      clearHistoryIntents();
      clearInputIntents();
      composing = false;
      multiComposition = null;
      input.value = capture?.before ?? committed;
      if (capture) input.setSelectionRange(capture.start, capture.end, capture.direction);
      for (const reply of replies) this.message(reply);
      renderer.preview(null);
      sync();
    },
    consumeDeferredTypingProjection() {
      const check = deferredTypingCheck;
      deferredTypingCheck = null;
      return check?.() === true;
    },
    historyRoute,
    settled: () =>
      !composing &&
      !pending &&
      !inputIntents.size &&
      !historyPending &&
      !historyInputPending() &&
      (!target || input.value === committed),
    /**
     * An edit from outside may go on. A composition that a running command holds back has not
     * reached the document, and it is written behind the command.
     */
    admitsEdit: () =>
      (historyIntents.running && composing && deferredComposition !== null) || controller.settled(),
    canHistory: () =>
      historyAvailable &&
      !composing &&
      !pending &&
      !inputIntents.size &&
      !historyPending &&
      !historyInputPending() &&
      (!target || input.value === committed) &&
      controls.ready() &&
      !controls.busy(),
    // 기존 동기식 도구 계약은 유지하며, 키보드와 새 surface 포트는 접수 큐를 사용합니다.
    history: (kind) => !historyIntents.size && performHistory(kind),
    canRequestHistory,
    historyModelReady,
    requestHistory: travel,
    canRequestBlockSelection,
    requestBlockSelection,
    canRequestCellBlock: (requireFocus = false) =>
      (!requireFocus || activeElement() === input) && currentCellBlockContext() !== null,
    requestCellBlock,
    registerCellBlockMenu(menu, ownsInput = () => true) {
      bindCellBlockMenuFocus(
        menu,
        (candidate) => candidate === input && !events.signal.aborted && ownsInput(input) === true,
      );
    },
    hasCellBlock: () => cellBlock !== null,
    captureSourceTableCellBlock,
    captureSourceTableCellSplit: () => captureSourceTableCellBlock('split'),
    captureSourceTableCellHeight() {
      const block = captureSourceTableCellBlock('height');
      if (!block) throw Error('MissingSourceTableCellHeightSelection');
      const { witness } = block;
      const rectangle = sourceTableBlockRectangle(cellBlock.table, witness);
      const measured = renderer.captureSourceTableCellHeightMinimums(cellBlock.table, rectangle);
      const current = () => block.current() && measured.current() && block.current();
      if (!current()) throw Error('StaleSourceTableCellHeightMeasurement');
      return { witness, minimums: measured.minimums, current };
    },
    reset({
      preserveHistory = false,
      preserveHistoryIntents = false,
      selectionOrigin: origin = 'canvas',
    } = {}) {
      latePress.cancel();
      indentRange = null;
      ackProjectionSequence++;
      deferredTypingCheck = null;
      historyPresentationReport = null;
      const interruptedFormatting = formattingPaint;
      formattingPaint = null;
      interruptedFormatting?.resolve(false);
      selectionOrigin = origin;
      if (events.signal.aborted) return;
      historyModelWitness = null;
      historyModelPreparation = null;
      blockSelection = cellBlock = null;
      historyPaintBarrier.reset();
      canvas.dataset.selectionAuthority = 'current';
      if (!preserveHistoryIntents) clearHistoryIntents();
      heldUpdate = heldRange = null;
      deferredComposition = null;
      deferredReplies = [];
      if (!preserveHistory) pictureResizeAvailable = false;
      renderer.selectPicture?.(null);
      rangePermission.invalidate();
      splitPermission.invalidate();
      changedTypingIntent();
      typingFont = null;
      richTyping = null;
      changedTypingIntent();
      typingProperties = null;
      draftSelection = null;
      clearInputIntents({ preserveHistoryIntents });
      if (drag !== null && canvas.hasPointerCapture(drag)) canvas.releasePointerCapture(drag);
      composing = false;
      multiComposition = null;
      drag = null;
      target = null;
      pending = null;
      anchor = null;
      focus = null;
      committed = '';
      preferredX = null;
      historyAvailable = false;
      historyPending = false;
      structureAvailable = false;
      mergeAvailable = false;
      structureTarget = null;
      splitQueryAvailable = false;
      paragraphBreakAvailable = false;
      if (!preserveHistory) {
        historyRevision = null;
        historySelections.reset();
      }
      input.value = '';
      input.disabled = true;
      input.setAttribute('aria-busy', 'false');
      canvas.style.cursor = 'default';
      report('');
      renderer.preview(null);
      paint();
    },
    /** A command selects an object, so the text gets no caret from it. */
    leaveText() {
      if (events.signal.aborted) return;
      if (heldUpdate) applyHeldUpdate();
      else resetExternalSelection(this, 'core', { preserveHistoryIntents: true });
    },
    external(message) {
      if (events.signal.aborted) return;
      if (message.kind === 'set-edit-window') return;
      if (message.origin !== 'canvas' && !['enable', 'save'].includes(message.kind)) {
        const origin = message.origin === 'core' ? 'core' : 'canvas';
        if (historyIntents.running && target && !input.disabled) {
          if (!heldUpdate && historyRevision !== null && anchor && focus)
            historySelections.remember(historyRevision, { anchor, focus });
          heldUpdate = { origin };
          return;
        }
        resetExternalSelection(this, origin, {
          preserveHistoryIntents: historyIntents.running,
        });
      }
    },
    message(message) {
      if (events.signal.aborted) return;
      const ackSequence = ++ackProjectionSequence;
      let retiredAckPublication = false;
      deferredTypingCheck = null;
      const pendingFormattingReply =
        formattingPaint &&
        formattingPaint.pending === pending &&
        message.origin === 'canvas' &&
        message.kind === pending?.kind
          ? formattingPaint
          : null;
      const preserveRejectedFormattingInput =
        pendingFormattingReply?.pending.kind === 'formatting-patch' &&
        message.error &&
        message.applied === false &&
        pendingFormattingReply.rejectedCurrent?.() === true;
      const pendingHistoryReply =
        historyPaintBarrier.pending &&
        historyPending &&
        message.origin === 'canvas' &&
        ['undo', 'redo'].includes(message.kind);
      if (
        deferredComposition &&
        composing &&
        !['enable', 'save', 'query-edit-range', 'query-split-range', 'set-edit-window'].includes(
          message.kind,
        )
      ) {
        deferredReplies.push(message);
        return;
      }
      if (
        message.error &&
        !['save', 'query-edit-range', 'query-split-range'].includes(message.kind) &&
        !pendingHistoryReply &&
        !preserveRejectedFormattingInput
      )
        clearHistoryIntents();
      historyIntents.wake();
      if (message.kind === 'set-edit-window') {
        if (!message.error) resetExternalSelection(this);
        return;
      }
      if (message.kind === 'enable' && !message.error)
        pictureResizeAvailable = message.pictureResizeAvailable === true;
      if (message.kind === 'query-split-range') {
        if (!splitPermission.accept(message) && !splitPermission.reject(message)) return;
        if (message.error) report(`문단 분할 범위를 확인하지 못했습니다: ${message.error}`);
        updateReadOnly();
        return;
      }
      if (message.kind === 'query-edit-range') {
        if (!rangePermission.accept(message) && !rangePermission.reject(message)) return;
        if (
          (!message.allowed || message.error) &&
          (input.value !== committed || inputIntents.size)
        ) {
          clearInputIntents();
          input.value = committed;
          sync();
          report('이 범위는 편집할 수 없습니다.');
        }
        if (message.error) report(`입력 범위를 확인하지 못했습니다: ${message.error}`);
        updateReadOnly();
        if (message.allowed && !message.error && input.value !== committed) {
          preview();
          pump();
        }
        return;
      }
      if (message.kind !== 'save') rangePermission.invalidate();
      if (message.kind !== 'save') splitPermission.invalidate();
      const revision = message.historyRevision;
      const versioned = Number.isInteger(revision) && revision >= 0 && revision < 0xffffffff;
      const travelMessage = ['undo', 'redo'].includes(message.kind);
      const revisionChanged = versioned && revision !== historyRevision;
      if (versioned && !message.error) {
        try {
          historySelections.retain(message.historyRevisions, revision);
        } catch {
          const available = historyAvailable,
            structure = structureAvailable,
            merge = mergeAvailable,
            splitQuery = splitQueryAvailable,
            breaks = paragraphBreakAvailable;
          this.reset();
          historyAvailable = available;
          structureAvailable = structure;
          mergeAvailable = merge;
          splitQueryAvailable = splitQuery;
          paragraphBreakAvailable = breaks;
          report('문서 이력 응답의 선택 정보를 확인할 수 없습니다. 문단을 다시 선택하세요.');
          return;
        }
      }
      if (
        versioned &&
        !message.error &&
        !travelMessage &&
        historyRevision !== null &&
        revisionChanged &&
        anchor &&
        focus
      ) {
        historySelections.remember(
          historyRevision,
          pending?.beforeSelection ??
            (pending?.anchor
              ? { anchor: pending.anchor, focus: pending.focus }
              : { anchor, focus }),
        );
      }
      try {
        if (['undo', 'redo', 'merge'].includes(message.kind)) {
          changedTypingIntent();
          typingFont = null;
          richTyping = null;
          changedTypingIntent();
          typingProperties = null;
        }
        if (message.kind === 'save') {
          pump();
          return;
        }
        if (
          (message.applied && message.error) ||
          (message.kind === 'splice-rich-character' &&
            (message.historyPoisoned || message.formattingRefreshRequired))
        ) {
          this.reset();
          return;
        }
        if (
          message.origin === 'canvas' &&
          message.kind === 'picture-resize' &&
          pending?.kind === 'picture-resize'
        ) {
          pending = null;
          input.setAttribute('aria-busy', 'false');
          report(
            message.error ? `그림 크기 변경 실패: ${message.error}` : '그림 크기를 변경했습니다.',
          );
          return;
        }
        if (message.kind === 'enable') {
          if (!message.error) {
            historyAvailable = message.historyAvailable === true;
            structureAvailable = message.structureAvailable === true;
            splitQueryAvailable = message.splitQueryAvailable === true;
            mergeAvailable = message.mergeAvailable === true;
            paragraphBreakAvailable = message.paragraphBreakAvailable === true;
          }
          updateReadOnly();
          report(
            message.error
              ? `편집 시작 실패: ${message.error}`
              : '클릭·드래그 선택 후 입력하세요. 변경 후 재조판이 필요합니다.',
          );
          pump();
          return;
        }
        if (
          message.origin === 'canvas' &&
          structureTarget &&
          message.kind === structureTarget.kind
        ) {
          const queued = structureTarget.queuedText ?? '';
          const next =
            message.kind === 'split' && message.splitTarget
              ? { ...structureTarget, ...message.splitTarget }
              : structureTarget;
          structureTarget = null;
          historyPending = false;
          updateReadOnly();
          input.setAttribute('aria-busy', 'false');
          const operation = message.kind === 'merge' ? '병합' : '분할';
          if (message.error) {
            report(
              structureErrorMessage(operation, message.error) +
                (queued ? ' · 대기 입력은 적용되지 않았습니다.' : ''),
            );
            return;
          }
          if (
            message.kind === 'split' &&
            Object.hasOwn(message, 'splitTarget') &&
            (!message.splitTarget ||
              message.splitTarget.section !== target.section ||
              !Number.isInteger(message.splitTarget.paragraph) ||
              message.splitTarget.paragraph <= target.paragraph)
          ) {
            this.reset();
            report(
              '문단 분할은 적용됐지만 새 문단 위치를 확인할 수 없어 직접 입력을 중단했습니다.' +
                (queued ? ' 대기 입력은 적용되지 않았습니다.' : ''),
            );
            return;
          }
          const paragraph = renderer.paragraph(next);
          if (!paragraph?.editable && !paragraph?.selectable) {
            this.reset();
            report(
              `문단 ${operation}은 적용됐지만 표시 한도로 직접 입력을 중단했습니다.${queued ? ' 대기 입력은 적용되지 않았습니다.' : ''}`,
            );
            return;
          }
          if (message.kind === 'split' && typingFont && sameParagraph(typingFont, target)) {
            changedTypingIntent();
            typingFont = {
              ...paragraphTarget(next),
              language: typingFont.language,
              name: typingFont.name,
            };
          }
          if (
            message.kind === 'split' &&
            typingProperties &&
            sameParagraph(typingProperties, target)
          ) {
            changedTypingIntent();
            typingProperties = {
              ...paragraphTarget(next),
              properties: { ...typingProperties.properties },
            };
          }
          const rich = message.kind === 'split' ? currentRichTyping() : null;
          target = paragraphTarget(next);
          if (rich) {
            changedTypingIntent();
            richTyping = richTypingAvailable()
              ? {
                  ...target,
                  scope: renderer.richTypingScope(target),
                  owner: currentTypingOwner(),
                  character: rich.character,
                }
              : null;
          }
          committed = paragraph.text;
          input.value = committed;
          renderer.preview(null);
          const unit = snapUnit(committed, Math.min(next.unit ?? 0, committed.length));
          setSelection({ ...target, unit }, { ...target, unit });
          reveal();
          if (queued && textEditable()) {
            input.value = committed.slice(0, unit) + queued + committed.slice(unit);
            input.setSelectionRange(unit + queued.length, unit + queued.length);
            preview();
            pump();
          }
          report(
            `문단 ${operation} 적용 · 재조판 필요${queued && !textEditable() ? ' · 보호된 문단의 대기 입력은 적용되지 않았습니다.' : ''}`,
          );
          return;
        }
        if (
          ['undo', 'redo'].includes(message.kind) &&
          message.origin === 'canvas' &&
          historyPending
        ) {
          historyPending = false;
          updateReadOnly();
          if (message.error) {
            report(`실행 취소/다시 실행 실패: ${message.error}`);
            return;
          }
          const modelState =
            message.changed === true && typeof historyModelState === 'function'
              ? historyModelState()
              : null;
          // Core alone knows the place of an edit that began from a selected object.
          const restored =
            versioned && message.changed
              ? (historySelections.selection(revision) ??
                historyModelPoints(modelState, revision) ??
                (modelState?.nativeHistoryRevision === revision ? keptHistoryCaret() : null))
              : null;
          const restoredParagraph = restored && renderer.paragraph(restored.focus);
          let modelSelectionAccepted = false;
          const applyModelSelection = (state) => {
            if (
              !restored ||
              !state ||
              !matchHistoryModelSelection(state, revision, restored, restoredParagraph)
            )
              return false;
            modelSelectionAccepted = true;
            target = paragraphTarget(restored.focus);
            committed = restoredParagraph.text;
            input.value = committed;
            // DOM 선택·화면 권위는 실제 최신 paint 뒤 기존 barrier가 복원합니다.
            anchor = restored.anchor;
            focus = restored.focus;
            preferredX = null;
            selectionOrigin = 'canvas';
            historyModelWitness = state;
            // 중간 paint를 생략해도 기존 선택 게시와 core의 공개 알림을 생략하지 않습니다.
            try {
              onCommittedSelection(
                { anchor: { ...anchor }, focus: { ...focus } },
                { origin: 'canvas' },
              );
            } catch (error) {
              historyModelWitness = null;
              throw error;
            }
            if (events.signal.aborted || historyModelWitness !== state) return false;
            report('실행 취소/다시 실행 적용 · 화면 반영 대기');
            historyPresentationReport = reportedNoteRevision;
            return true;
          };
          if (applyModelSelection(modelState) || modelSelectionAccepted) return;
          if (
            modelState &&
            modelState.selection === undefined &&
            isHistoryModelPlace(restored, restoredParagraph) &&
            typeof prepareHistoryModelSelection === 'function'
          ) {
            const preparation = {};
            historyModelPreparation = preparation;
            let preparing;
            try {
              preparing = prepareHistoryModelSelection({
                revision,
                selection: restored,
                sourceState: modelState,
              });
            } catch (error) {
              historyModelPreparation = null;
              throw error;
            }
            if (preparing && typeof preparing.then === 'function') {
              if (events.signal.aborted || historyModelPreparation !== preparation) return;
              // 검증·게시 대기 동안 논리 위치만 보존합니다. DOM/paint 권위는 기존 barrier가 소유합니다.
              target = paragraphTarget(restored.focus);
              committed = restoredParagraph?.text ?? committed;
              input.value = committed;
              anchor = restored.anchor;
              focus = restored.focus;
              return Promise.resolve(preparing)
                .then((freshState) => {
                  if (events.signal.aborted || historyModelPreparation !== preparation) return;
                  const accepted =
                    sameHistoryModelObservation(modelState, freshState) &&
                    freshState === historyModelState() &&
                    applyModelSelection(freshState);
                  if (events.signal.aborted || historyModelPreparation !== preparation) return;
                  if (!accepted) {
                    historyModelWitness = null;
                    historyPaintBarrier.begin();
                    historyPaintBarrier.acknowledge(null);
                    canvas.dataset.selectionAuthority = 'history-unresolved';
                    report(
                      '복원 선택을 확인하지 못했습니다. 대기 입력은 아직 적용되지 않았습니다.',
                    );
                    return;
                  }
                  historyModelPreparation = null;
                  historyIntents.wake();
                  historyPaintBarrier.notify();
                  return true;
                })
                .catch((error) => {
                  if (events.signal.aborted || historyModelPreparation !== preparation) return;
                  historyModelWitness = null;
                  historyPaintBarrier.begin();
                  historyPaintBarrier.acknowledge(null);
                  canvas.dataset.selectionAuthority = 'history-unresolved';
                  report(`복원 선택 게시를 확인하지 못했습니다: ${error.message}`);
                })
                .finally(() => {
                  if (historyModelPreparation === preparation) historyModelPreparation = null;
                });
            }
            if (historyModelPreparation === preparation) historyModelPreparation = null;
          }
          const restoredRanges =
            restored &&
            (sameParagraph(restored.anchor, restored.focus)
              ? restored.focus.createdCell
                ? Boolean(restoredParagraph)
                : paragraphSelectionRanges(
                    [restoredParagraph],
                    restored.anchor,
                    restored.focus,
                    () => 'single',
                    { sourcePositions: false, includeEmpty: true },
                  )
              : renderer.selectionRanges?.(restored.anchor, restored.focus));
          if (
            restored &&
            selectableText(restoredParagraph) &&
            restoredRanges &&
            caretGeometry(renderer.layout(), restored.anchor) &&
            caretGeometry(renderer.layout(), restored.focus)
          ) {
            target = paragraphTarget(restored.focus);
            committed = renderer.paragraph(target).text;
            input.value = committed;
            clearDraft();
            setSelection(restored.anchor, restored.focus);
            reveal();
            report('실행 취소/다시 실행 적용 · 재조판 필요');
            // 모델 빠른 경로와 같이 실제 paint 해제 뒤 현재 가용성을 다시 알린다.
            historyPresentationReport = reportedNoteRevision;
            return;
          }
          if (message.changed) {
            if (
              pendingHistoryReply &&
              message.applied === true &&
              !restored &&
              modelState?.nativeHistoryRevision === revision &&
              modelState.selection == null &&
              historyIntents.nextKind !== 'input' &&
              !composing &&
              !deferredComposition &&
              !inputIntents.size &&
              input.value === committed
            ) {
              // A committed revision can have no caret (e.g. replace all).
              // A history intent can still run, but typing at the head must wait for a valid caret.
              resetExternalSelection(this, 'core', {
                rememberSelection: false,
                preserveHistoryIntents: true,
              });
              report('실행 취소/다시 실행 적용 · 텍스트 복원 위치 없음');
              return;
            }
            // 복원 권한이 없으면 대기 입력을 보존하며 임의 위치로 보내지 않습니다.
            target = anchor = focus = null;
            input.disabled = true;
            clearDraft();
            paint();
            report('이력은 적용됐지만 복원 위치를 확인할 수 없어 대기 입력을 보존했습니다.');
            return;
          }
          if (!target) {
            report(
              message.changed
                ? '실행 취소/다시 실행 적용 · 재조판 필요'
                : '이동할 편집 이력이 없습니다.',
            );
            return;
          }
          const paragraph = renderer.paragraph(target);
          if (!selectableText(paragraph)) {
            this.reset();
            return;
          }
          const a = anchor?.unit ?? 0,
            f = focus?.unit ?? 0;
          const multi = multipleParagraphs()
            ? { anchor: { ...anchor }, focus: { ...focus } }
            : null;
          committed = paragraph.text;
          input.value = committed;
          clearDraft();
          if (multi && renderer.selectionRanges?.(multi.anchor, multi.focus))
            setSelection(multi.anchor, multi.focus);
          else
            setSelection(
              { ...target, unit: snapUnit(committed, Math.min(a, committed.length)) },
              { ...target, unit: snapUnit(committed, Math.min(f, committed.length)) },
            );
          report(
            message.changed
              ? '실행 취소/다시 실행 적용 · 재조판 필요'
              : '이동할 편집 이력이 없습니다.',
          );
          return;
        }
        if (message.origin !== 'canvas' || !pending || !target || message.kind !== pending.kind)
          return;
        const previous = pending;
        pending = null;
        input.setAttribute('aria-busy', 'false');
        if (previous.kind === 'replace-paragraph-ranges') {
          const { move } = previous;
          if (message.error) {
            setSelection(previous.anchor, previous.focus);
            move?.done(null);
            report(
              `${move ? '글을 옮기지 못했습니다' : '교체 실패'}: ${replacementRefusal(message.error) ?? message.error}${previous.queuedText ? ' · 대기 입력도 적용되지 않았습니다.' : ''}`,
            );
            return;
          }
          // Paragraphs of a table or a note may stand between the lines.
          const moved = move && renderer.movedText(move.plan);
          const next = moved
            ? moved.end && paragraphTarget(moved.end)
            : (renderer.followingOwnerParagraph?.(previous.start, previous.lines - 1) ?? {
                ...previous.start,
                paragraph: previous.start.paragraph + previous.lines - 1,
              });
          const paragraph = renderer.paragraph(next);
          if (!selectableText(paragraph) || paragraph.clipped) {
            this.reset();
            move?.done(null);
            report('교체는 적용됐지만 표시 범위에서 입력을 계속할 수 없습니다.');
            return;
          }
          changedTypingIntent();
          typingFont = previous.font
            ? { ...next, language: previous.font.language, name: previous.font.name }
            : null;
          changedTypingIntent();
          typingProperties = previous.properties
            ? { ...next, properties: { ...previous.properties } }
            : null;
          target = next;
          committed = paragraph.text;
          input.value = committed;
          clearDraft();
          const unit = moved
            ? moved.end.unit
            : snapUnit(committed, Math.max(0, committed.length - previous.kept));
          // Text that was moved stays selected.
          const begin = moved && !previous.queuedText ? moved.start : { ...target, unit };
          setSelection(begin, { ...target, unit });
          reveal();
          if (move) {
            report(move.copy ? '글을 복사했습니다.' : '글을 옮겼습니다.');
            move.done(moved);
          } else
            report(
              previous.anchor.paragraph === previous.focus.paragraph &&
                previous.anchor.unit === previous.focus.unit
                ? '붙여넣기 적용 · 재조판 필요'
                : '선택 교체 적용 · 재조판 필요',
            );
          if (previous.queuedText) {
            input.value = committed.slice(0, unit) + previous.queuedText + committed.slice(unit);
            input.setSelectionRange(
              unit + previous.queuedText.length,
              unit + previous.queuedText.length,
            );
            preview();
            pump();
          }
          return;
        }
        if (RANGE_FORMATTING_KINDS.includes(previous.kind)) {
          if (
            !message.error &&
            pendingFormattingReply?.bindingCurrent?.() !== true &&
            pendingFormattingReply
          ) {
            this.reset({ preserveHistory: true, selectionOrigin: 'core' });
            report('서식 응답 뒤 현재 범위를 확인할 수 없어 대기 입력을 적용하지 않았습니다.');
            return;
          }
          setSelection(previous.anchor, previous.focus);
          report(
            message.error
              ? `서식은 적용되지 않았습니다: ${message.error}`
              : '여러 문단 서식 적용 · 재조판 필요',
          );
          return;
        }
        if (message.error) {
          clearInputIntents();
          if (previous.kind === 'splice-font-name') {
            changedTypingIntent();
            typingFont = null;
          }
          if (['splice-font-name', 'splice-character-properties'].includes(previous.kind)) {
            changedTypingIntent();
            typingProperties = null;
          }
          if (
            [
              'format',
              'character-properties',
              'character-outline',
              'character-effect',
              'character-strike',
              'character-strike-color',
              'character-underline',
              'character-underline-color',
              'character-text-color',
              'character-shade',
              'character-font',
              'character-font-name',
            ].includes(previous.kind) &&
            input.value !== committed
          ) {
            report(`서식은 적용되지 않았습니다: ${message.error}`);
            preview();
            pump();
            return;
          }
          input.value = committed;
          renderer.preview(null);
          const restored = previous.beforeSelection;
          setSelection(
            restored?.anchor ?? { ...target, unit: snapUnit(committed, previous.start) },
            restored?.focus ?? { ...target, unit: snapUnit(committed, previous.end, true) },
          );
          report(
            `입력이 적용되지 않았습니다: ${replacementRefusal(message.error) ?? message.error}`,
          );
          return;
        }
        if (previous.kind === 'insert-table') {
          const next = {
            section: target.section,
            createdCell: { identity: message.identity, row: 0, column: 0 },
          };
          const cell = renderer.paragraph(next);
          if (!cell?.editable || !caretGeometry(renderer.layout(), { ...next, unit: 0 })) {
            resetExternalSelection(this);
            report('표는 생성됐지만 현재 표시 위치에서는 셀 입력을 시작할 수 없습니다.');
            return;
          }
          target = next;
          committed = cell.text;
          input.value = committed;
          setSelection({ ...next, unit: 0 }, { ...next, unit: 0 });
          input.focus({ preventScroll: true });
          reveal();
          report('표 생성 · 첫 셀에서 입력할 수 있습니다.');
          return;
        }
        const acknowledgedTarget = target,
          paragraph = renderer.paragraph(acknowledgedTarget);
        // This branch owns cell ACK publication, including fail-closed exits.
        // Its outer finally must never overwrite a nested ACK or a reset.
        const cellAck = previous.kind === 'created-cell-splice';
        if (cellAck) retiredAckPublication = true;
        if (!selectableText(paragraph)) {
          this.reset();
          report(
            '표시 한도에 도달해 직접 입력을 중단했습니다. 적용된 변경은 native 모델에 유지됩니다.',
          );
          return;
        }
        committed = paragraph.text;
        if (cellAck) {
          const after = previous.afterSelection;
          const nativeOwner = renderer.createdCellTypingOwner?.(acknowledgedTarget);
          if (
            !versioned ||
            !matchesCreatedCellAck({
              previous,
              target: acknowledgedTarget,
              paragraph,
              nativeOwner,
              revision,
              current: () => ackProjectionSequence === ackSequence,
            })
          ) {
            this.reset();
            report('셀 입력 응답의 현재 소유자와 범위를 확인할 수 없어 대기 입력을 중단했습니다.');
            return;
          }
          // Semantic Native ACK authority, before any presentation callbacks.
          // A later nested ACK may decrease the revision through undo/redo.
          historyRevision = revision;
          historySelections.remember(revision, after);
        }
        if (inputIntents.size) {
          try {
            inputIntents.peek(committed);
          } catch {
            clearInputIntents();
            input.value = committed;
            renderer.preview(null);
            sync();
            report('대기 입력의 기준 문서를 확인할 수 없어 적용하지 않았습니다.');
            return;
          }
        }
        report('변경 적용 · 재조판 필요');
        // 앞선 Native 입력은 모두 적용한다. 이력 대기 중인 중간 plain ACK의 기하만 유예한다.
        const canStage =
          typeof deferQueuedTypingProjection === 'function' &&
          previous.kind === 'splice' &&
          !message.error &&
          message.applied !== false &&
          inputIntents.size > 0 &&
          historyIntents.nextKind === 'history' &&
          !composing &&
          !deferredComposition &&
          !multiComposition &&
          !historyPending &&
          !historyPaintBarrier.pending &&
          !richTyping &&
          !typingFont &&
          !typingProperties &&
          !target.createdCell &&
          !multipleParagraphs() &&
          wholeTextEditable();
        if (canStage) {
          const capturedTarget = target,
            capturedValue = input.value;
          const unchanged = () =>
            !events.signal.aborted &&
            ackProjectionSequence === ackSequence &&
            target === capturedTarget &&
            input.value === capturedValue &&
            !composing &&
            !deferredComposition &&
            !multiComposition &&
            !historyPending &&
            !historyPaintBarrier.pending &&
            !richTyping &&
            !typingFont &&
            !typingProperties &&
            historyIntents.nextKind === 'history';
          const current = () => {
            if (!unchanged()) return false;
            const observed = renderer.paragraph(capturedTarget);
            return unchanged() && observed === paragraph;
          };
          if (
            current() &&
            deferQueuedTypingProjection(draftPreview(), current) === true &&
            current()
          ) {
            sync({ deferGeometry: true });
            if (!current()) return;
            pump();
            if (current() && pending?.kind === 'splice') deferredTypingCheck = current;
            return;
          }
          // callback의 문서/선택 교체 뒤에는 이전 ACK의 preview/pump를 실행하지 않는다.
          if (!current()) return;
        }
        // A plain ACK can leave an identical preview after Native has committed.
        // Retire only this request's settled no-op draft; real local/preedit,
        // queued history/input and formatting drafts keep their existing path.
        const acknowledgedPlainDraftCurrent = () =>
          previous.kind === 'splice' &&
          message.applied === true &&
          versioned &&
          message.section === acknowledgedTarget.section &&
          message.paragraph === acknowledgedTarget.paragraph &&
          nativeHistoryReady() &&
          renderer.paragraph(acknowledgedTarget) === paragraph &&
          this.settled() &&
          paragraph.text === previous.afterText &&
          committed === previous.afterText &&
          input.value === previous.afterText &&
          !deferredComposition &&
          !multiComposition &&
          !formattingPaint &&
          !draftSelection &&
          !richTyping &&
          !typingFont &&
          !typingProperties &&
          !historyIntents.nextKind &&
          !historyPaintBarrier.pending &&
          target === acknowledgedTarget &&
          ackProjectionSequence === ackSequence;
        if (acknowledgedPlainDraftCurrent()) {
          // Publish the confirmed revision/bookmark before presentation callbacks:
          // a nested input must not remember its pre-edit caret under the old revision.
          retiredAckPublication = true;
          historyRevision = revision;
          if (revisionChanged && !travelMessage)
            historySelections.remember(revision, anchor && focus ? { anchor, focus } : null);
          clearDraft();
          if (!acknowledgedPlainDraftCurrent()) return;
          sync();
          if (!acknowledgedPlainDraftCurrent()) return;
          reveal();
          if (!acknowledgedPlainDraftCurrent()) return;
          pump();
          return;
        }
        if (previous.kind === 'splice-rich-character' && input.value === committed) {
          clearDraft();
          sync();
          reveal();
        } else preview();
        if (previous.kind === 'splice-rich-character' || currentRichTyping()) {
          const owner = target;
          queueMicrotask(() => {
            if (target === owner) pump();
          });
        } else pump();
      } finally {
        if (versioned && !message.error && !retiredAckPublication) {
          historyRevision = revision;
          if (revisionChanged && !travelMessage)
            historySelections.remember(revision, anchor && focus ? { anchor, focus } : null);
        }
        if (pendingFormattingReply && formattingPaint === pendingFormattingReply) {
          if (message.error) {
            formattingPaint = null;
            historyPaintBarrier.reset();
            pendingFormattingReply.resolve(false);
            canvas.dataset.selectionAuthority = 'current';
            input.setAttribute('aria-busy', 'false');
            if (preserveRejectedFormattingInput) historyIntents.wake();
          } else {
            pendingFormattingReply.phase = 'paint';
            pendingFormattingReply.report = reportedNoteRevision;
            const selected = target && anchor && focus ? { anchor, focus } : null;
            historyPaintBarrier.acknowledge(selected);
            canvas.dataset.selectionAuthority = selected
              ? 'awaiting-formatting-paint'
              : 'history-unresolved';
            input.setAttribute('aria-busy', 'true');
            paint();
          }
        }
        if (pendingHistoryReply && historyPaintBarrier.pending && !historyPending) {
          const restoredSelection = target && anchor && focus ? { anchor, focus } : null;
          historyPaintBarrier.acknowledge(restoredSelection);
          canvas.dataset.selectionAuthority = restoredSelection
            ? 'awaiting-history-paint'
            : 'history-unresolved';
          input.setAttribute('aria-busy', 'true');
          paint({ deferGeometry: Boolean(historyModelPreparation) || historyModelReady() });
        }
      }
    },
    close() {
      if (events.signal.aborted) return;
      this.reset();
      events.abort();
      renderer.onGeometry(() => {});
    },
  };
  guardReadSelectionEvent = (node, type, event) => {
    if (node !== input) return true;
    const historyKey =
      type === 'keydown' &&
      (event.metaKey || event.ctrlKey) &&
      !event.altKey &&
      ['z', 'y'].includes(event.key?.toLowerCase());
    if (historyKey) return true;
    if (
      documentReadSelectionCurrent(anchor, focus) &&
      ([
        'beforeinput',
        'compositionstart',
        'compositionupdate',
        'compositionend',
        'paste',
        'cut',
      ].includes(type) ||
        (type === 'keydown' &&
          !['Tab', 'Escape'].includes(event.key) &&
          !((event.metaKey || event.ctrlKey) && !event.altKey && event.key?.toLowerCase() === 'c')))
    ) {
      event.preventDefault?.();
      return false;
    }
    return true;
  };
  return controller;
}
