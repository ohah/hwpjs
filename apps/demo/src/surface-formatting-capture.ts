import { getSelectionFormatting } from '@hwpjs/core';
import type { HeadlessEditor, SelectionFormatting } from '@hwpjs/core';
import type { SurfaceFormattingHost, SurfaceFormattingIntent } from './surface-formatting-port.ts';

const isCaret = (state: ReturnType<HeadlessEditor['getEditorState']>, core: SelectionFormatting) =>
  state.selection != null &&
  core.target !== null &&
  Number.isSafeInteger(core.target.startUnit) &&
  core.target.startUnit >= 0 &&
  core.target.startUnit === core.target.endUnit;

/**
 * 셀 블록에서는 숨은 커서가 아니라 고른 셀이 대상이다. 커서를 대상으로 삼는 도구가 셀 하나만
 * 바꾸지 않도록 대상을 비운다.
 */
export function chosenFormatting(
  state: ReturnType<HeadlessEditor['getEditorState']>,
  getHost?: () => SurfaceFormattingHost | undefined,
): SelectionFormatting {
  const formatting = getSelectionFormatting(state);
  return isCaret(state, formatting) && getHost?.()?.hasCellBlock?.() === true
    ? { ...formatting, target: null }
    : formatting;
}

/** UI가 소유 범위 캡처를 소비할 뿐 Core target/Native 권한을 만들지 않는다. */
export function captureSurfaceFormatting(
  editor: Pick<HeadlessEditor, 'getEditorState'>,
  getHost: (() => SurfaceFormattingHost | undefined) | undefined,
  state: ReturnType<HeadlessEditor['getEditorState']>,
  core: SelectionFormatting,
) {
  if (!getHost || state.status !== 'ready') return null;
  const collapsed = isCaret(state, core);
  if (
    !collapsed &&
    (state.selection != null ||
      core.target !== null ||
      core.characterAvailableReason !== 'MissingSelection')
  )
    return null;
  try {
    const host = getHost();
    // 셀 블록에도 숨은 커서가 있다. 글을 범위로 고른 때에는 셀 블록이 없으므로 묻지 않는다.
    const caret = collapsed && host?.hasCellBlock?.() !== true;
    const capture = caret ? host?.captureCaretFormatting?.() : host?.captureSelectionFormatting?.();
    if (!capture || capture.state !== state) return null;
    const currentCall = capture.current.bind(capture);
    const requestCall = capture.request.bind(capture);
    const bindDialogCall = capture.bindDialog?.bind(capture);
    const settledCurrentCall =
      'appliedCurrent' in capture
        ? capture.appliedCurrent.bind(capture)
        : capture.settledCurrent?.bind(capture);
    const settleCall = 'settle' in capture ? capture.settle?.bind(capture) : undefined;
    const prepareCall = 'prepare' in capture ? capture.prepare?.bind(capture) : undefined;
    const queryCall =
      'queryFormatting' in capture ? capture.queryFormatting?.bind(capture) : undefined;
    let reasons = capture.reasons;
    let observation = { ...core, ...capture.observation, ...reasons, target: null };
    // A writable caret can explicitly enable strike even without a source value.
    if (!caret && observation.strike === null && observation.strikeAvailableReason === null)
      observation.strikeAvailableReason = 'UnknownCharacterFormatting';
    const current = () => {
      try {
        return (
          getHost() === host &&
          editor.getEditorState() === state &&
          currentCall() === true &&
          getHost() === host &&
          editor.getEditorState() === state
        );
      } catch {
        return false;
      }
    };
    if (!current()) return null;
    let used = false;
    return Object.freeze({
      mode: caret ? ('typing' as const) : ('range' as const),
      get observation() {
        return observation;
      },
      get fontNamesAvailableReason() {
        return (
          reasons.fontNamesAvailableReason ??
          (reasons.fontNamesAvailableReason === null ? null : 'AtomicFontNamesUnavailable')
        );
      },
      /** null이면 창에서 모은 변경을 이 범위에 한 번에 적용할 수 있다. */
      get shapeAvailableReason(): string | null {
        if (caret || !queryCall || !settleCall) return 'RangeFormattingUnsupported';
        return reasons.shapeAvailableReason === undefined
          ? 'RangeFormattingUnsupported'
          : reasons.shapeAvailableReason;
      },
      current,
      async queryFormatting(fields: readonly string[], character: boolean) {
        if (used || !queryCall || !current()) throw Error('StaleFormattingSelection');
        const result = await queryCall(fields, character);
        if (used || !current()) throw Error('StaleFormattingSelection');
        return result;
      },
      async prepare(intent?: SurfaceFormattingIntent): Promise<boolean> {
        if (used || !current()) return false;
        const ready = prepareCall ? await prepareCall(intent) : current();
        if (!ready || !current()) return false;
        const nextReasons = capture.reasons;
        const next = { ...core, ...capture.observation, ...nextReasons, target: null };
        if (!current()) return false;
        if (!caret && next.strike === null && next.strikeAvailableReason === null)
          next.strikeAvailableReason = 'UnknownCharacterFormatting';
        reasons = nextReasons;
        observation = next;
        return true;
      },
      settledCurrent() {
        try {
          return (
            used && getHost() === host && settledCurrentCall?.() === true && getHost() === host
          );
        } catch {
          return false;
        }
      },
      hasSettlement: typeof settleCall === 'function',
      async settle() {
        if (!used || !settleCall) return { result: null, current: false };
        return await settleCall();
      },
      bindDialog(element: HTMLDialogElement): boolean {
        try {
          return (
            !used &&
            getHost() === host &&
            editor.getEditorState() === state &&
            typeof bindDialogCall === 'function' &&
            bindDialogCall(element) === true &&
            current()
          );
        } catch {
          return false;
        }
      },
      request(intent: SurfaceFormattingIntent): boolean {
        if (used) return false;
        used = true;
        return current() && requestCall(intent) === true;
      },
    });
  } catch {
    return null;
  }
}

/** 한 번의 controller 표시 호출에서만 공유한다. action/open 권한 캡처로 보관하지 않는다. */
export function captureFormattingPresentation(
  editor: Pick<HeadlessEditor, 'getEditorState'>,
  getHost?: () => SurfaceFormattingHost | undefined,
) {
  const state = editor.getEditorState();
  const formatting = chosenFormatting(state, getHost);
  const capture = captureSurfaceFormatting(editor, getHost, state, formatting);
  return { state, formatting, capture };
}
export type FormattingPresentation = ReturnType<typeof captureFormattingPresentation>;
