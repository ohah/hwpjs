import {
  captureSurfaceFormatting,
  type FormattingPresentation,
} from './surface-formatting-capture.ts';
import { formattingObservationLabels, readSelectionSize } from './formatting-observation-label.ts';
import type { SurfaceFormattingHost } from './surface-formatting-port.ts';
// Public core entry only; no runtime protocol, native facade or private selection helpers.
import {
  getSelectionFormatting,
  SET_CHARACTER_STRIKE_COMMAND,
  SET_CHARACTER_UNDERLINE_COMMAND,
  SET_CHARACTER_PROPERTIES_COMMAND,
  SET_PARAGRAPH_ALIGNMENT_COMMAND,
  type HeadlessEditor,
  type CommandResult,
  type SelectionFormatting,
} from '@hwpjs/core';
// @ts-ignore Shared alignment enum; no independent Native ordinal model.
import { paragraphAlignmentValue } from '../../../web/preview/paragraph-alignments.mjs';
import type {
  DemoAction,
  DemoCommand,
  DemoShellState,
  ActionAvailability,
} from './shell-contract.ts';

export type FormattingDialogKind = 'character' | 'paragraph';
export type DialogField<T> = {
  readonly enabled: boolean;
  readonly reason: string | null;
  readonly value: T | 'mixed' | null;
};
export interface FormattingDialogObservation {
  readonly kind: FormattingDialogKind;
  readonly state: ReturnType<HeadlessEditor['getEditorState']>;
  readonly formatting: SelectionFormatting;
  readonly fields: {
    readonly size: DialogField<number>;
    readonly bold: DialogField<boolean>;
    readonly italic: DialogField<boolean>;
    readonly alignment: DialogField<string>;
  };
}
export type FormattingDialogPatch =
  | {
      readonly kind: 'character';
      readonly properties: Readonly<{ size?: number; bold?: boolean; italic?: boolean }>;
    }
  | { readonly kind: 'paragraph'; readonly alignment?: string };
export type FormattingDialogApplyResult =
  | { readonly kind: 'unchanged' }
  | { readonly kind: 'command'; readonly result: CommandResult }
  | { readonly kind: 'rejected'; readonly error: string };
/** Same unit/range policy as the existing toolbar; never infer unknown source size. */
export function characterSizeFromPoints(points: number): number {
  const size = Math.round(points * 100);
  if (
    !Number.isFinite(points) ||
    points <= 0 ||
    points > 4096 ||
    Math.abs(size / 100 - points) > 1e-9
  )
    throw Error('InvalidCharacterSize');
  return size;
}

export interface FormattingBridgeOptions {
  readonly editor: Pick<HeadlessEditor, 'getEditorState' | 'dispatchCommand'> &
    Partial<Pick<HeadlessEditor, 'update'>>;
  readonly onStatus: (message: string) => void;
  readonly onResult?: (result: CommandResult) => void;
  readonly onFocus?: () => void;
  readonly getSurfaceFormattingHost?: () => SurfaceFormattingHost | undefined;
}
/** A partial shell API: caller composes this with file/history/zoom actions. */
export function createFormattingBridge({
  editor,
  onStatus,
  onResult,
  onFocus,
  getSurfaceFormattingHost,
}: FormattingBridgeOptions) {
  const alignments = {
    'align-left': 'LEFT',
    'align-center': 'CENTER',
    'align-right': 'RIGHT',
    'align-justify': 'JUSTIFY',
    'align-distribute': 'DISTRIBUTE',
    'align-distribute-space': 'DISTRIBUTE_SPACE',
  } as const;
  const supported = (command: string) =>
    command === 'bold' ||
    command === 'italic' ||
    command === 'underline' ||
    command === 'strike' ||
    command === 'set-font-size' ||
    command === 'grow-font-size' ||
    command === 'shrink-font-size' ||
    Object.hasOwn(alignments, command);
  let pending = false;
  let disposed = false;
  function surfaceCapture(
    property: 'underline' | 'strike',
    state: ReturnType<HeadlessEditor['getEditorState']>,
  ) {
    try {
      if (pending || state.status !== 'ready' || state.selection != null) return null;
      const host = getSurfaceFormattingHost?.();
      const captured = host?.captureRangeFormatting?.(property);
      if (!captured) return null;
      const value = captured.value,
        reason = captured.reason,
        ownerState = captured.state;
      const request = captured.request.bind(captured);
      if (
        getSurfaceFormattingHost?.() !== host ||
        editor.getEditorState() !== state ||
        ownerState !== state
      )
        return { value: null, reason: 'StaleSurfaceFormatting', request: () => false };
      if (reason !== null || (value !== true && value !== false && value !== 'mixed'))
        return {
          value: null,
          reason: reason ?? 'UnknownCharacterFormatting',
          request: () => false,
        };
      return { value, reason: null, request };
    } catch {
      return { value: null, reason: 'SurfaceFormattingUnavailable', request: () => false };
    }
  }

  function presentation(
    state: SelectionFormatting,
    size: SelectionFormatting['size'] = state.size,
  ): Pick<
    DemoShellState,
    | 'actions'
    | 'fontSizePoints'
    | 'fontName'
    | 'fontNameTitle'
    | 'fontNameLanguage'
    | 'styleLabel'
    | 'fontSizeStatus'
    | 'fontSizeHint'
  > {
    const availability = (reason: string | null, pressed?: boolean | 'mixed'): ActionAvailability =>
      Object.freeze({
        enabled: !pending && reason === null,
        reason: pending ? 'FormattingPending' : (reason ?? undefined),
        pressed,
      });
    const actions: Partial<Record<DemoCommand, ActionAvailability>> = {
      bold: availability(
        state.characterAvailableReason ??
          (state.bold === null ? 'UnknownCharacterFormatting' : null),
        state.bold ?? undefined,
      ),
      italic: availability(
        state.characterAvailableReason ??
          (state.italic === null ? 'UnknownCharacterFormatting' : null),
        state.italic ?? undefined,
      ),
      underline: availability(
        state.underlineAvailableReason ??
          (state.underline === null ? 'UnknownCharacterFormatting' : null),
        state.underline ?? undefined,
      ),
      strike: availability(state.strikeAvailableReason, state.strike ?? undefined),
      'set-font-size': availability(state.characterAvailableReason),
      'grow-font-size': availability(state.characterAvailableReason),
      'shrink-font-size': availability(state.characterAvailableReason),
    };
    for (const [command, alignment] of Object.entries(alignments))
      actions[command as DemoCommand] = availability(
        state.paragraphAvailableReason,
        state.align === 'mixed' ? 'mixed' : state.align === alignment,
      );
    return Object.freeze({
      actions: Object.freeze(actions),
      ...formattingObservationLabels(state, size),
      fontSizePoints: typeof size === 'number' ? size / 100 : undefined,
    });
  }
  /** Returns false only for commands belonging to another bridge. */
  async function bridgeAction(action: DemoAction): Promise<boolean> {
    if (!supported(action.command)) return false;
    if (disposed) return true;
    // Fresh selection/target at invocation; never retain the presentation's token.
    const state = editor.getEditorState();
    const formatting = getSelectionFormatting(state);
    const rangeCapture = captureSurfaceFormatting(
      editor,
      getSurfaceFormattingHost,
      state,
      formatting,
    );
    if (action.command === 'grow-font-size' || action.command === 'shrink-font-size') {
      const { size } = rangeCapture?.observation ?? formatting;
      if (typeof size !== 'number') {
        onStatus('선택한 글자의 크기가 서로 달라 한 단계씩 바꿀 수 없습니다.');
        return true;
      }
      const points = size / 100 + (action.command === 'grow-font-size' ? 1 : -1);
      return bridgeAction({
        command: 'set-font-size',
        points: Math.min(4096, Math.max(1, points)),
      });
    }
    if (
      rangeCapture &&
      (rangeCapture.mode !== 'typing' || !Object.hasOwn(alignments, action.command))
    ) {
      const observed = rangeCapture.observation;
      // 값이 같은 Apply도 기존 host의 포커스 복귀만 요청한다. 쓰기/ACK를 만들지 않는다.
      const focusUnchanged = () => {
        if (
          !disposed &&
          editor.getEditorState() === state &&
          rangeCapture.current() &&
          editor.getEditorState() === state &&
          !disposed
        )
          onFocus?.();
      };
      if (
        action.command === 'strike' &&
        rangeCapture.mode === 'range' &&
        observed.strike === null
      ) {
        onStatus('UnknownCharacterFormatting');
        return true;
      }
      const available = presentation(observed).actions?.[action.command];
      if (!available?.enabled) {
        onStatus(available?.reason ?? 'SurfaceFormattingUnavailable');
        return true;
      }
      let intent: import('./surface-formatting-port.ts').SurfaceFormattingIntent;
      if (action.command === 'bold' || action.command === 'italic')
        intent = {
          kind: 'character-properties',
          properties: { [action.command]: observed[action.command] !== true },
        };
      else if (action.command === 'underline')
        intent = {
          kind: 'underline',
          underlineKind: observed.underline === true ? 'none' : 'bottom',
        };
      else if (action.command === 'strike')
        intent = { kind: 'strike', enabled: observed.strike !== true };
      else if (action.command === 'set-font-size') {
        try {
          intent = {
            kind: 'character-properties',
            properties: { size: characterSizeFromPoints(action.points) },
          };
        } catch {
          onStatus('InvalidCharacterSize');
          return true;
        }
        if (intent.properties.size === observed.size) {
          focusUnchanged();
          return true;
        }
      } else {
        const alignment = alignments[action.command as keyof typeof alignments];
        if (observed.align === alignment) {
          focusUnchanged();
          return true;
        }
        intent = { kind: 'alignment', alignment };
      }
      pending = true;
      try {
        if (!editor.update) {
          onStatus('FormattingBarrierUnavailable');
          return true;
        }
        await editor.update(() => {});
        if (
          disposed ||
          !(await rangeCapture.prepare(intent)) ||
          disposed ||
          !rangeCapture.current() ||
          disposed
        ) {
          if (!disposed) onStatus('StaleSurfaceFormatting');
          return true;
        }
        const admitted = rangeCapture.request(intent);
        if (disposed) return true;
        onStatus(
          admitted
            ? '서식 변경을 접수했습니다.'
            : '선택 범위가 바뀌었거나 현재 서식을 변경할 수 없습니다.',
        );
        if (!admitted || disposed) return true;
        if (rangeCapture.mode === 'typing') {
          const focusState = editor.getEditorState();
          onStatus('다음 입력에 사용할 서식을 설정했습니다.');
          if (
            !disposed &&
            editor.getEditorState() === focusState &&
            rangeCapture.settledCurrent() &&
            editor.getEditorState() === focusState &&
            !disposed
          )
            onFocus?.();
          return true;
        }
        if (!rangeCapture.hasSettlement) return true;
        const settled = await rangeCapture.settle();
        if (disposed) return true;
        const result = settled.result;
        const focusState = settled.current ? editor.getEditorState() : undefined;
        if (!result) {
          onStatus('SurfaceFormattingSettlementUnknown');
          return true;
        }
        onResult?.(result);
        if (disposed) return true;
        if (result.error) {
          onStatus(result.error);
          return true;
        }
        if (
          (result.status === 'committed-with-snapshot' || result.status === 'known-no-op') &&
          settled.current
        ) {
          onStatus('서식을 적용했습니다.');
          if (
            !disposed &&
            focusState !== undefined &&
            editor.getEditorState() === focusState &&
            rangeCapture.settledCurrent() &&
            editor.getEditorState() === focusState &&
            !disposed
          )
            onFocus?.();
        } else onStatus('서식 결과와 현재 선택 범위를 다시 확인해야 합니다.');
      } catch (error) {
        if (!disposed) onStatus(error instanceof Error ? error.message : String(error));
      } finally {
        pending = false;
      }
      return true;
    }
    if (
      (action.command === 'underline' || action.command === 'strike') &&
      formatting.target === null &&
      formatting.characterAvailableReason === 'MissingSelection' &&
      state.selection == null &&
      getSurfaceFormattingHost
    ) {
      const capture = surfaceCapture(action.command, state);
      if (!capture || capture.reason !== null) {
        onStatus(pending ? 'FormattingPending' : (capture?.reason ?? 'MissingSelection'));
        return true;
      }
      pending = true;
      try {
        if (editor.getEditorState() !== state) {
          onStatus('StaleSurfaceFormatting');
          return true;
        }
        const accepted = capture.request();
        onStatus(
          accepted
            ? '서식 변경을 접수했습니다.'
            : '선택 범위가 바뀌었거나 현재 서식을 변경할 수 없습니다.',
        );
      } catch (error) {
        onStatus(error instanceof Error ? error.message : String(error));
      } finally {
        pending = false;
      }
      return true;
    }
    const availability = presentation(formatting).actions?.[action.command];
    if (!availability?.enabled || !formatting.target) {
      onStatus(availability?.reason ?? 'MissingSelection');
      return true;
    }
    const target = formatting.target;
    pending = true;
    try {
      const focusHost = getSurfaceFormattingHost?.();
      // 호스트 조회도 외부 콜백이므로 요청 직전 원래 상태를 다시 확인한다.
      if (disposed || editor.getEditorState() !== state) return true;
      let result: CommandResult;
      if (action.command === 'bold' || action.command === 'italic') {
        const property = action.command;
        result = await editor.dispatchCommand(SET_CHARACTER_PROPERTIES_COMMAND, {
          target,
          properties: { [property]: formatting[property] !== true },
        });
      } else if (action.command === 'strike') {
        result = await editor.dispatchCommand(SET_CHARACTER_STRIKE_COMMAND, {
          target,
          enabled: formatting.strike !== true,
        });
      } else if (action.command === 'underline') {
        result = await editor.dispatchCommand(SET_CHARACTER_UNDERLINE_COMMAND, {
          target,
          kind: formatting.underline === true ? 'none' : 'bottom',
        });
      } else if (action.command === 'set-font-size') {
        let size: number;
        try {
          size = characterSizeFromPoints(action.points);
        } catch {
          onStatus('InvalidCharacterSize');
          return true;
        }
        result = await editor.dispatchCommand(SET_CHARACTER_PROPERTIES_COMMAND, {
          target,
          properties: { size },
        });
      } else {
        result = await editor.dispatchCommand(SET_PARAGRAPH_ALIGNMENT_COMMAND, {
          target,
          alignment: alignments[action.command as keyof typeof alignments],
        });
      }
      onStatus(result.error ? `${result.status}: ${result.error}` : result.status);
      onResult?.(result);
      // 결과 콜백 뒤에도 같은 terminal 상태와 호스트인 경우 기존 focus 경로만 요청한다.
      if (
        !disposed &&
        !result.error &&
        (result.status === 'committed-with-snapshot' || result.status === 'known-no-op') &&
        focusHost !== undefined &&
        editor.getEditorState() === result.state &&
        getSurfaceFormattingHost?.() === focusHost &&
        editor.getEditorState() === result.state &&
        !disposed
      )
        onFocus?.();
    } catch (error) {
      onStatus(error instanceof Error ? error.message : String(error));
    } finally {
      pending = false;
    }
    return true;
  }

  function captureDialog(kind: FormattingDialogKind): FormattingDialogObservation {
    const state = editor.getEditorState(),
      formatting = getSelectionFormatting(state);
    const reason = (value: string | null) =>
      pending
        ? 'FormattingPending'
        : typeof editor.update !== 'function'
          ? 'FormattingBarrierUnavailable'
          : value;
    const field = <T>(value: T | 'mixed' | null, why: string | null): DialogField<T> =>
      Object.freeze({ value, enabled: reason(why) === null, reason: reason(why) });
    return Object.freeze({
      kind,
      state,
      formatting,
      fields: Object.freeze({
        size: field<number>(formatting.size, formatting.characterAvailableReason),
        bold: field<boolean>(formatting.bold, formatting.characterAvailableReason),
        italic: field<boolean>(formatting.italic, formatting.characterAvailableReason),
        alignment: field<string>(formatting.align, formatting.paragraphAvailableReason),
      }),
    });
  }
  async function applyDialog(
    observation: FormattingDialogObservation,
    patch: FormattingDialogPatch,
  ): Promise<FormattingDialogApplyResult> {
    if (pending) return { kind: 'rejected', error: 'FormattingPending' };
    try {
      if (patch.kind !== observation.kind) throw Error('InvalidFormattingDialogPatch');
      if (editor.getEditorState() !== observation.state) throw Error('StaleFormattingDialog');
      const why =
        patch.kind === 'character'
          ? observation.fields.size.reason
          : observation.fields.alignment.reason;
      if (why) throw Error(why);
      const target = observation.formatting.target;
      if (!target) throw Error('MissingSelection');
      let properties: { size?: number; bold?: boolean; italic?: boolean } | undefined,
        alignment: string | undefined;
      if (patch.kind === 'character') {
        properties = {};
        if (!patch.properties || Object.getPrototypeOf(patch.properties) !== Object.prototype)
          throw Error('InvalidCharacterProperties');
        for (const key of Reflect.ownKeys(patch.properties)) {
          if (!['size', 'bold', 'italic'].includes(String(key)))
            throw Error('InvalidCharacterProperties');
          const descriptor = Object.getOwnPropertyDescriptor(patch.properties, key)!;
          if (!('value' in descriptor)) throw Error('InvalidCharacterProperties');
          const value = descriptor.value;
          if (key === 'size') {
            if (!Number.isInteger(value) || value <= 0 || value > 409600)
              throw Error('InvalidCharacterSize');
          } else if (typeof value !== 'boolean') throw Error('InvalidCharacterProperties');
          if (value !== observation.fields[key as 'size' | 'bold' | 'italic'].value)
            (properties as Record<string, unknown>)[key as string] = value;
        }
        if (!Object.keys(properties).length) return { kind: 'unchanged' };
      } else {
        if (Reflect.ownKeys(patch).some((key) => key !== 'kind' && key !== 'alignment'))
          throw Error('InvalidParagraphAlignment');
        if (patch.alignment === undefined) return { kind: 'unchanged' };
        if (paragraphAlignmentValue(patch.alignment) === undefined)
          throw Error('InvalidParagraphAlignment');
        if (patch.alignment === observation.fields.alignment.value) return { kind: 'unchanged' };
        alignment = patch.alignment;
      }
      pending = true;
      // Flush earlier admissions, then recheck exact snapshot. This is not a core
      // selectionVersion admission fence for a later selection-only queue race.
      if (!editor.update) throw Error('FormattingBarrierUnavailable');
      await editor.update(() => {});
      if (editor.getEditorState() !== observation.state) throw Error('StaleFormattingDialog');
      const result = properties
        ? await editor.dispatchCommand(SET_CHARACTER_PROPERTIES_COMMAND, { target, properties })
        : await editor.dispatchCommand(SET_PARAGRAPH_ALIGNMENT_COMMAND, {
            target,
            alignment: alignment!,
          });
      return { kind: 'command', result };
    } catch (error) {
      return { kind: 'rejected', error: error instanceof Error ? error.message : String(error) };
    } finally {
      pending = false;
    }
  }

  const getPresentation = (shared?: FormattingPresentation) => {
    const state = editor.getEditorState(),
      formatting =
        shared && shared.state === state ? shared.formatting : getSelectionFormatting(state);
    const rangeCapture = shared
      ? shared.state === state && shared.capture?.current()
        ? shared.capture
        : null
      : captureSurfaceFormatting(editor, getSurfaceFormattingHost, state, formatting);
    if (rangeCapture) {
      const rangePresentation = presentation(rangeCapture.observation);
      const actions = Object.fromEntries(
        Object.entries(rangePresentation.actions ?? {}).map(([key, value]) => [
          key,
          {
            ...value,
            surfaceSelection:
              value.enabled === true &&
              (rangeCapture.mode !== 'typing' || !Object.hasOwn(alignments, key)),
          },
        ]),
      );
      return Object.freeze({ ...rangePresentation, actions: Object.freeze(actions) });
    }
    const base = presentation(formatting, readSelectionSize(state, formatting));
    if (
      formatting.target !== null ||
      formatting.characterAvailableReason !== 'MissingSelection' ||
      state.selection != null ||
      !getSurfaceFormattingHost
    )
      return base;
    const actions = { ...base.actions };
    for (const property of ['underline', 'strike'] as const) {
      const capture = surfaceCapture(property, state);
      if (capture)
        actions[property] = Object.freeze({
          enabled: !pending && capture.reason === null,
          reason: pending ? 'FormattingPending' : (capture.reason ?? undefined),
          pressed: capture.value ?? undefined,
          surfaceSelection: !pending && capture.reason === null,
        });
    }
    return Object.freeze({ ...base, actions: Object.freeze(actions) });
  };
  return Object.freeze({
    action: bridgeAction,
    getPresentation,
    captureDialog,
    applyDialog,
    dispose() {
      disposed = true;
    },
  });
}
