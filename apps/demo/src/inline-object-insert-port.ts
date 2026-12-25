import { hwp5PendingChartBox } from '../../../web/preview/hwp5-chart-cell.mjs';
import { hwp5PendingEquationBox } from '../../../web/preview/hwp5-equation-cell.mjs';
import type { ActionAvailability } from './shell-contract.ts';
import {
  HWP5_CHART_CREATE_PROFILE,
  supportsHwp5ChartCreateProfile,
  isHwp5ChartCreateProfileVersion,
} from '../../../js/hwp5-chart-create-profiles.mjs';
import type { Hwp5ChartCreatePreviewCore } from './hwp5-chart-create-preview-port.ts';
import type { Hwp5ChartCreateOptions } from '../../../js/hwp5-chart-create.mjs';
import type {
  HeadlessEditor,
  EditorState,
  CreatedCellTextTarget,
  InsertEquationPayload,
  CreateChartPayload,
  EditorCommand,
  SelectionTarget,
  CommandResult,
} from '@hwpjs/core';
import type {
  InlineObjectKind,
  EquationInsertOptions,
  ChartCreateOptions,
} from '../../../packages/core/src/commands/inline-object-insert.ts';
import {
  captureInlineObjectCreateTarget,
  type InlineObjectCreateTarget,
} from '../../../packages/core/src/commands/inline-object-owner.ts';
import type { InlineObjectSelector } from '../../../js/hwpx-inline-object-placement.mjs';
export interface InlineObjectCaretCapture {
  readonly state: EditorState;
  readonly selector: InlineObjectSelector;
  readonly unit: number;
  readonly affinity?: 'forward' | 'backward';
  readonly expected_text: string;
  readonly cellLine?: Readonly<{
    tableNode: number;
    listNode: number;
    suggested: number;
    maximum: number;
  }>;
  current(): boolean;
}
/** 각주의 번호는 글 앞의 개체이지만 화면에는 이름표로 보입니다. Core가 다시 확인합니다. */
export function isCaretText(text: string, caret: Pick<InlineObjectCaretCapture, 'expected_text'>) {
  return (
    text.endsWith(caret.expected_text) &&
    /^\ufffc*$/.test(text.slice(0, text.length - caret.expected_text.length))
  );
}
export interface InlineObjectInsertCore {
  INSERT_EQUATION_COMMAND: EditorCommand<InsertEquationPayload>;
  CREATE_CHART_COMMAND: EditorCommand<CreateChartPayload>;
  hwp5ChartCreatePreviewMessage?: Hwp5ChartCreatePreviewCore['hwp5ChartCreatePreviewMessage'];
  getInlineObjectInsertAvailability(
    state: EditorState,
    kind: InlineObjectKind,
    chart?: 'combo',
    target?: InlineObjectCreateTarget | CreatedCellTextTarget,
  ): { enabled: boolean; reason?: string };
}
type Editor = Pick<
  HeadlessEditor,
  'getEditorState' | 'dispatchCommand' | 'registerStateListener'
> & {
  getHwp5ChartCreatePreviewMessage?: HeadlessEditor['getHwp5ChartCreatePreviewMessage'];
  getCreatedCellTextTarget?: HeadlessEditor['getCreatedCellTextTarget'];
  readResource?: HeadlessEditor['readResource'];
  getInlineObjectInsertTarget?(
    selector: InlineObjectSelector,
    unit: number,
    options?: { affinity?: 'forward' | 'backward' },
  ): Promise<InlineObjectCreateTarget>;
};
export interface InlineObjectInsertCapture {
  readonly state: EditorState;
  readonly kind: InlineObjectKind;
  readonly target?: InlineObjectCreateTarget;
  readonly created?: {
    readonly target: CreatedCellTextTarget;
    readonly box: { width: number; height: number };
  };
  readonly caretCurrent?: () => boolean;
}
export function createInlineObjectInsertPort(
  editor: Editor,
  core: Partial<InlineObjectInsertCore>,
  captureCaret?: () => InlineObjectCaretCapture | null,
) {
  let busy = false;
  let activeCapture: InlineObjectInsertCapture | undefined;
  const captures = new WeakSet<InlineObjectInsertCapture>();
  const inspect = (kind: InlineObjectKind): ActionAvailability => {
    if (busy) return { enabled: false, reason: '삽입 처리 중입니다.' };
    if (
      !core.getInlineObjectInsertAvailability ||
      !(kind === 'equation' ? core.INSERT_EQUATION_COMMAND : core.CREATE_CHART_COMMAND)
    )
      return { enabled: false, reason: '새 개체 삽입 SDK가 연결되지 않았습니다.' };
    const observed = editor.getEditorState();
    const hwp5Chart =
      kind === 'chart' &&
      (observed.content as Record<string, unknown> | undefined)?.format === 'hwp5';
    if (
      hwp5Chart &&
      (!core.hwp5ChartCreatePreviewMessage ||
        !editor.readResource ||
        !supportsHwp5ChartCreateProfile(
          (observed.content as Record<string, unknown> | undefined)?.hwp5ChartCreateProfileVersion,
          HWP5_CHART_CREATE_PROFILE,
        ) ||
        !captureCaret ||
        captureCaret()?.current() !== true)
    )
      return {
        enabled: false,
        reason: '현재 HWP5 차트 생성과 커서 위치를 확인할 수 없습니다.',
      };
    const position = (observed.content as any)?.format === 'hwp5' ? captureCaret?.() : null;
    if (position?.selector.created_cell) {
      const doc = observed.content as Record<string, unknown>;
      if (
        editor.getCreatedCellTextTarget &&
        observed.status === 'ready' &&
        !observed.historyRecoveryRequired &&
        doc.readOnly !== true &&
        (observed.capabilities as any)?.readOnly !== true &&
        doc.limited !== true &&
        !doc.window &&
        observed.nativeHistoryStats?.protocolVersion === 2 &&
        Number.isSafeInteger(observed.nativeHistoryRevision) &&
        (kind === 'chart'
          ? doc.chartCreationAvailable === true && !!editor.getHwp5ChartCreatePreviewMessage
          : doc.equationInsertionAvailable === true) &&
        position.state === observed &&
        position.current() &&
        editor.getEditorState() === observed &&
        (kind === 'chart'
          ? hwp5PendingChartBox(doc, position)
          : hwp5PendingEquationBox(doc, position))
      )
        return { enabled: true, surfaceSelection: true };
      return { enabled: false, reason: '새 표의 편집 가능한 셀에 커서를 놓으세요.' };
    }
    const result = core.getInlineObjectInsertAvailability(observed, kind);
    if (result.enabled) return result;
    const state = editor.getEditorState(),
      content = state.content as Record<string, unknown> | undefined;
    // This permits asking Native for a target, not writing without proof.
    if (
      content?.format === 'hwpx' &&
      captureCaret &&
      editor.getInlineObjectInsertTarget &&
      content?.inlineObjectPlacementVersion === 1 &&
      state.status === 'ready' &&
      !state.historyRecoveryRequired &&
      content.readOnly !== true &&
      (state.capabilities as any)?.readOnly !== true &&
      content.limited !== true &&
      !content.window &&
      state.nativeHistoryStats?.protocolVersion === 2 &&
      Number.isSafeInteger(state.nativeHistoryRevision) &&
      content[kind === 'chart' ? 'chartCreationAvailable' : 'equationInsertionAvailable'] === true
    ) {
      const caret = captureCaret();
      if (caret?.state === state && caret.current() && editor.getEditorState() === state)
        return { enabled: true, surfaceSelection: true };
    }
    const reasons: Record<string, string> = {
      ChartCreateProfileUnavailable: '현재 엔진은 선택한 차트 종류 생성을 지원하지 않습니다.',
      InlineObjectPlacementUnavailable:
        '현재 엔진에서 표 셀·구역 대상의 소유권 검증 지원이 확인되지 않았습니다.',
      InlineObjectOwnerRequired:
        '현재 위치는 Native 소유권 조회가 연결된 새 엔진에서 사용할 수 있습니다.',
      InlineObjectInsertionUnavailable:
        '현재 엔진에서 새 개체 생성 지원이 확인되지 않았습니다. 구형 엔진에서는 사용할 수 없습니다.',
      HistoryNotEnabled: '편집 이력 지원이 확인되지 않아 새 개체를 생성할 수 없습니다.',
      EditorNotReady: '문서를 연 뒤 편집 준비가 끝나면 사용할 수 있습니다.',
      HistoryRecoveryRequired: '편집 이력을 복구한 뒤 다시 시도하세요.',
      ReadOnlyDocument: '읽기 전용 문서에는 삽입할 수 없습니다.',
      InlineObjectRequiresFullDocument: '문서 전체가 열린 상태에서 사용할 수 있습니다.',
    };
    return {
      enabled: false,
      reason:
        reasons[result.reason ?? ''] ??
        '편집 가능한 본문이나 표 셀에 선택 영역 없이 커서를 놓으세요.',
    };
  };
  const titleVersion = (state: EditorState) => {
    const content = state.content as Record<string, unknown> | undefined;
    if (content?.format === 'hwp5') return content.hwp5ChartCreateTitleVersion === 1 ? 1 : 0;
    return content?.format === 'hwpx' && content.chartCreateTitleVersion === 1 ? 1 : 0;
  };
  function chartCreateTitleVersion() {
    const state = editor.getEditorState();
    return titleVersion(state) === 1 &&
      ((activeCapture?.state === state && activeCapture.caretCurrent?.() === true) ||
        inspect('chart').enabled) &&
      editor.getEditorState() === state
      ? 1
      : 0;
  }
  return {
    subscribe: (listener: () => void) => editor.registerStateListener(listener),
    presentation: inspect,
    chartCreateProfileVersion() {
      const state = editor.getEditorState();
      if (
        !(activeCapture?.state === state && activeCapture.caretCurrent?.() === true) &&
        !inspect('chart').enabled
      )
        return 0;
      const content = state.content as Record<string, unknown> | undefined;
      if (content?.format === 'hwp5') {
        const version = content.hwp5ChartCreateProfileVersion;
        return isHwp5ChartCreateProfileVersion(version) ? version : 0;
      }
      return content?.chartCreateProfileVersion === 1 ? 1 : 0;
    },
    chartCreateTitleVersion,
    chartCreateComboVersion() {
      const state = editor.getEditorState();
      if (
        !(activeCapture?.state === state && activeCapture.caretCurrent?.() === true) &&
        !inspect('chart').enabled
      )
        return 0;
      const content = state.content as Record<string, unknown> | undefined;
      const version =
        content?.format === 'hwp5'
          ? content.hwp5ChartCreateComboVersion
          : content?.chartCreateComboVersion;
      return version === 1 ? 1 : 0;
    },
    capture(kind: InlineObjectKind): InlineObjectInsertCapture {
      const initial = editor.getEditorState();
      const availability = inspect(kind);
      if (!availability.enabled) throw Error(availability.reason);
      if (availability.surfaceSelection && (initial.content as any)?.format === 'hwp5')
        throw Error('InlineObjectOwnerRequired');
      if (editor.getEditorState() !== initial) throw Error('StaleInlineObjectInsert');
      const caret =
        kind === 'chart' &&
        (initial.content as Record<string, unknown> | undefined)?.format === 'hwp5'
          ? captureCaret?.()
          : null;
      if (
        kind === 'chart' &&
        (initial.content as Record<string, unknown> | undefined)?.format === 'hwp5'
      ) {
        const target = initial.selection as SelectionTarget | null;
        const rows = (initial.content as Record<string, unknown> | undefined)?.paragraphs;
        const row = Array.isArray(rows)
          ? rows.find(
              (p: unknown): p is Record<string, unknown> =>
                p !== null &&
                typeof p === 'object' &&
                'section' in p &&
                'paragraph' in p &&
                p.section === target?.section &&
                p.paragraph === target?.paragraph,
            )
          : undefined;
        if (
          !caret ||
          caret.state !== initial ||
          !caret.current() ||
          !target ||
          target.startUnit !== target.endUnit ||
          caret.unit !== target.startUnit ||
          caret.selector.section !== target.section ||
          !('paragraph' in caret.selector) ||
          caret.selector.paragraph !== target.paragraph + 1 ||
          caret.expected_text !== row?.text
        )
          throw Error('StaleInlineObjectInsert');
      }
      const capture = Object.freeze({
        state: initial,
        kind,
        ...(caret ? { caretCurrent: () => caret.current() } : {}),
      });
      captures.add(capture);
      return capture;
    },
    async captureAtCaret(kind: InlineObjectKind): Promise<InlineObjectInsertCapture> {
      const initial = editor.getEditorState();
      const pending = (initial.content as any)?.format === 'hwp5' ? captureCaret?.() : null;
      if (pending?.selector.created_cell) {
        const box =
          kind === 'chart'
            ? hwp5PendingChartBox(initial.content, pending)
            : hwp5PendingEquationBox(initial.content, pending);
        if (
          !box ||
          !editor.getCreatedCellTextTarget ||
          !inspect(kind).enabled ||
          pending.state !== initial ||
          !pending.current() ||
          editor.getEditorState() !== initial
        )
          throw Error('StaleInlineObjectInsert');
        const target = await editor.getCreatedCellTextTarget(
          { section: pending.selector.section, ...pending.selector.created_cell },
          { startUnit: pending.unit, endUnit: pending.unit },
          { token: initial.token },
        );
        if (
          target.format !== 'hwp5' ||
          target.startUnit !== pending.unit ||
          target.endUnit !== pending.unit ||
          target.text !== pending.expected_text ||
          !pending.current() ||
          editor.getEditorState() !== initial
        )
          throw Error('StaleInlineObjectInsert');
        const permission = core.getInlineObjectInsertAvailability?.(
          initial,
          kind,
          undefined,
          target,
        );
        if (!permission?.enabled)
          throw Error(permission?.reason ?? 'InlineObjectInsertionUnavailable');
        const capture = Object.freeze({
          state: initial,
          kind,
          created: Object.freeze({ target, box: Object.freeze(box) }),
          caretCurrent: () => pending.current(),
        });
        captures.add(capture);
        if (kind === 'chart') activeCapture = capture;
        return capture;
      }
      // Preserve the actual existing section0 body/default wire, even when the
      // newer placement query is available. Explicit owner targets opt in.
      if (core.getInlineObjectInsertAvailability?.(initial, kind).enabled)
        return this.capture(kind);
      const caret = captureCaret?.();
      if (
        !caret ||
        !editor.getInlineObjectInsertTarget ||
        (initial.content as any)?.inlineObjectPlacementVersion !== 1
      )
        return this.capture(kind);
      if (caret.state !== initial || !caret.current()) throw Error('StaleInlineObjectInsert');
      const observed = await editor.getInlineObjectInsertTarget(caret.selector, caret.unit, {
        affinity: caret.affinity ?? 'forward',
      });
      const target = captureInlineObjectCreateTarget(observed);
      if (
        editor.getEditorState() !== initial ||
        !caret.current() ||
        !isCaretText(target.address.expected_text, caret) ||
        target.address.unit !== caret.unit ||
        (target.address.affinity ?? 'forward') !== (caret.affinity ?? 'forward')
      )
        throw Error('StaleInlineObjectInsert');
      const availability = core.getInlineObjectInsertAvailability?.(
        initial,
        kind,
        undefined,
        target,
      );
      if (!availability?.enabled)
        throw Error(availability?.reason ?? 'InlineObjectInsertionUnavailable');
      const capture = Object.freeze({
        state: initial,
        kind,
        target,
        caretCurrent: () => caret.current(),
      });
      captures.add(capture);
      activeCapture = capture;
      return capture;
    },
    current(capture: InlineObjectInsertCapture) {
      return (
        captures.has(capture) &&
        capture.state === editor.getEditorState() &&
        (capture.caretCurrent ? capture.caretCurrent() === true : inspect(capture.kind).enabled)
      );
    },
    async insert(
      capture: InlineObjectInsertCapture,
      options: EquationInsertOptions | ChartCreateOptions | Hwp5ChartCreateOptions,
    ): Promise<CommandResult> {
      if (busy || !captures.has(capture) || capture.state !== editor.getEditorState())
        throw Error('StaleInlineObjectInsert');
      if ('title' in options && (capture.kind !== 'chart' || titleVersion(capture.state) !== 1))
        throw Error('ChartCreateTitleUnavailable');
      if ('combo' in options) {
        const combination = core.getInlineObjectInsertAvailability?.(
          capture.state,
          'chart',
          'combo',
          capture.created?.target ?? capture.target,
        );
        if (!combination?.enabled)
          throw Error(combination?.reason ?? 'ChartCreateComboUnavailable');
      }
      const issued = capture.created?.target ?? capture.target;
      const availability = issued
        ? core.getInlineObjectInsertAvailability?.(capture.state, capture.kind, undefined, issued)
        : capture.caretCurrent
          ? core.getInlineObjectInsertAvailability?.(capture.state, capture.kind)
          : inspect(capture.kind);
      if (capture.caretCurrent && !capture.caretCurrent()) throw Error('StaleInlineObjectInsert');
      if (!availability?.enabled)
        throw Error(availability?.reason ?? 'InlineObjectInsertionUnavailable');
      captures.delete(capture); // Each capture permits at most one dispatch, including unknown results.
      busy = true;
      try {
        const payload = {
          target: issued ?? (capture.state.selection as SelectionTarget),
          selectionVersion: capture.state.stateVersion,
          options,
        };
        return capture.kind === 'equation'
          ? await editor.dispatchCommand(
              core.INSERT_EQUATION_COMMAND!,
              payload as InsertEquationPayload,
            )
          : await editor.dispatchCommand(core.CREATE_CHART_COMMAND!, payload as CreateChartPayload);
      } finally {
        busy = false;
      }
    },
  };
}
export type InlineObjectInsertPort = ReturnType<typeof createInlineObjectInsertPort>;
