import {
  type CommandResult,
  type FormattingPatch,
  type FormattingQueryResult,
  type HeadlessEditor,
  type SelectionFormatting,
  type SelectionTarget,
} from '@hwpjs/core';
import {
  captureFormattingPresentation,
  chosenFormatting,
  type FormattingPresentation,
} from './surface-formatting-capture.ts';
import type { SurfaceFormattingHost } from './surface-formatting-port.ts';

/**
 * 여러 문단에 걸친 선택. 문단 하나를 가리키는 SelectionTarget과 달리 화면이 범위를 소유하므로,
 * 읽기와 쓰기도 그 화면을 거친다. 창 하나가 한 번 쓰고 버린다.
 */
export interface RangeShapeTarget {
  readonly kind: 'paragraph-range';
  readonly format: 'hwp5' | 'hwpx';
  readonly observation: SelectionFormatting;
  /** 연 창을 이 선택의 주인으로 등록한다. 등록하지 않으면 창이 열린 동안 선택이 무효가 된다. */
  bindDialog(element: HTMLDialogElement): boolean;
  query(fields: readonly string[], character: boolean): Promise<FormattingQueryResult>;
  /** undoWithPrevious이면 바로 앞의 편집과 함께 되돌아간다. */
  apply(patch: FormattingPatch, undoWithPrevious?: boolean): Promise<CommandResult>;
  /** 창을 닫은 뒤에도 같은 범위가 선택되어 있는가. */
  kept(): boolean;
}
export type ShapeTarget = SelectionTarget | RangeShapeTarget;
export const isRangeShapeTarget = (
  target: ShapeTarget | null | undefined,
): target is RangeShapeTarget => !!target && 'kind' in target && target.kind === 'paragraph-range';

type Editor = Pick<HeadlessEditor, 'getEditorState'>;
type GetHost = (() => SurfaceFormattingHost | undefined) | undefined;

/**
 * 창을 열 수 있으면 null, 아니면 이유. 여러 문단을 선택하지 않았으면 undefined.
 * 표시 갱신마다 부르므로 호출자가 이미 만든 관측을 함께 쓴다.
 */
export function rangeShapeReason(
  editor: Editor,
  getHost: GetHost,
  shared: FormattingPresentation = captureFormattingPresentation(editor, getHost),
): string | null | undefined {
  if (shared.state !== editor.getEditorState() || shared.capture?.mode !== 'range')
    return undefined;
  return shared.capture.shapeAvailableReason;
}

/** 열린 창이 없을 때만 만들 수 있다. */
export function captureRangeShapeTarget(editor: Editor, getHost: GetHost): RangeShapeTarget | null {
  const { state, capture } = captureFormattingPresentation(editor, getHost);
  if (capture?.mode !== 'range' || capture.shapeAvailableReason !== null) return null;
  return Object.freeze({
    kind: 'paragraph-range' as const,
    format: (state.content as { format: 'hwp5' | 'hwpx' }).format,
    observation: capture.observation,
    bindDialog: (element: HTMLDialogElement) => capture.bindDialog(element),
    query: (fields: readonly string[], character: boolean) =>
      capture.queryFormatting(fields, character),
    async apply(patch: FormattingPatch, undoWithPrevious = false): Promise<CommandResult> {
      const intent = {
        kind: 'patch',
        patch,
        ...(undoWithPrevious && { undoWithPrevious: true as const }),
      } as const;
      if (!(await capture.prepare(intent)) || !capture.request(intent))
        throw Error('StaleFormattingSelection');
      const { result } = await capture.settle();
      if (!result) throw Error('StaleFormattingSelection');
      return result;
    },
    kept: () =>
      chosenFormatting(editor.getEditorState(), getHost).target === null &&
      (editor.getEditorState() === state || capture.settledCurrent()),
  });
}
