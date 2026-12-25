import {
  MOVE_PARAGRAPHS_COMMAND,
  createParagraphSelection,
  getParagraphMoveAvailability,
  type HeadlessEditor,
  type ParagraphMoveDirection,
  type SelectionTarget,
} from '@hwpjs/core';
import type { BodyPlace } from '../../../packages/vanilla/src/new-drawing.ts';
import type { ActionAvailability } from './shell-contract.ts';

export interface ParagraphMoveHost {
  getTextSelection?(): { anchor: BodyPlace; focus: BodyPlace } | null;
  selectText?(anchor: BodyPlace, focus: BodyPlace): Promise<boolean>;
}
const reasons: Readonly<Record<string, string>> = {
  ParagraphMoveUnavailable: '이 문서에서는 문단을 옮길 수 없습니다.',
  ParagraphMoveRequiresFullDocument: '문서 전체가 열린 상태에서 사용할 수 있습니다.',
  HistoryV2Required: '편집 이력 지원이 확인되지 않아 옮길 수 없습니다.',
  MissingSelection: '옮길 문단에 커서를 놓으세요.',
  ParagraphHoldsSection: '구역 설정이 든 첫 문단은 자리를 바꿀 수 없습니다.',
  ParagraphHoldsColumns: '다단 설정이 든 문단은 자리를 바꿀 수 없습니다.',
  ParagraphHoldsMemos: '구역의 마지막 문단에 메모 내용이 있어 자리를 바꿀 수 없습니다.',
  ParagraphCutsField: '누름틀이나 링크가 여러 문단에 걸쳐 있어 옮길 수 없습니다.',
  ParagraphMoveReordersNumbers: '각주나 캡션 번호의 순서가 바뀌어 옮길 수 없습니다.',
};
const edge = { up: '더 위로 옮길 문단이 없습니다.', down: '더 아래로 옮길 문단이 없습니다.' };
const done = { up: '문단을 위로 옮겼습니다.', down: '문단을 아래로 옮겼습니다.' };

/** 커서가 있는 문단이나 선택한 문단들을 이웃 문단과 바꾼다. 선택은 옮긴 글을 따라간다. */
export function createParagraphMoveTool(options: {
  editor: HeadlessEditor;
  getHost(): ParagraphMoveHost | undefined;
  onStatus(message: string): void;
}) {
  const { editor } = options;
  let busy = false,
    disposed = false;
  return {
    presentation(): ActionAvailability {
      const { enabled, reason } = getParagraphMoveAvailability(editor.getEditorState());
      return enabled ? { enabled } : { enabled, reason: reasons[reason ?? ''] ?? reason };
    },
    async run(direction: ParagraphMoveDirection) {
      if (busy || disposed) return;
      busy = true;
      try {
        const state = editor.getEditorState();
        const points = options.getHost()?.getTextSelection?.() ?? null;
        // 여러 문단의 선택은 화면만 안다. Core의 선택은 한 문단 안에 있다.
        const several =
          points &&
          points.anchor.section === points.focus.section &&
          points.anchor.paragraph !== points.focus.paragraph
            ? points
            : null;
        const selection = state.selection as SelectionTarget | null;
        const range = several
          ? {
              section: several.anchor.section,
              paragraph: Math.min(several.anchor.paragraph, several.focus.paragraph),
              startUnit: 0,
            }
          : selection && {
              section: selection.section,
              paragraph: selection.paragraph,
              startUnit: selection.startUnit,
              endUnit: selection.endUnit,
            };
        if (!range) throw Error('MissingSelection');
        const first = range.paragraph;
        const result = await editor.dispatchCommand(MOVE_PARAGRAPHS_COMMAND, {
          direction,
          target: createParagraphSelection(state, range),
          lastParagraph: several
            ? Math.max(several.anchor.paragraph, several.focus.paragraph)
            : first,
          selectionVersion: state.stateVersion,
        });
        if (disposed) return;
        if (result.error) throw Error(result.error);
        const moved = result.state.selection as SelectionTarget | null;
        if (several && moved) {
          const along = (place: BodyPlace) => ({
            ...place,
            paragraph: place.paragraph + moved.paragraph - first,
          });
          await options.getHost()?.selectText?.(along(several.anchor), along(several.focus));
        }
        if (!disposed) options.onStatus(done[direction]);
      } catch (error) {
        const code = error instanceof Error ? error.message : '';
        if (!disposed)
          options.onStatus(
            code === 'NoParagraphBeside'
              ? edge[direction]
              : (reasons[code] ?? '이 문단은 옮길 수 없습니다.'),
          );
      } finally {
        busy = false;
      }
    },
    dispose() {
      disposed = true;
    },
  };
}
