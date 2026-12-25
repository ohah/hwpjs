import {
  REMOVE_FIELD_COMMAND,
  getFieldRemoveAvailability,
  selectsMemo,
  selectsPageArea,
  type HeadlessEditor,
  type RemovableFieldKind,
  type SelectionTarget,
} from '@hwpjs/core';
import type { ActionAvailability } from './shell-contract.ts';

const reasons: Record<string, string> = {
  FieldRemovalUnavailable: '이 문서에서는 메모와 링크를 지울 수 없습니다.',
  FieldRemovalRequiresFullDocument: '문서 전체가 열린 상태에서 사용할 수 있습니다.',
  HistoryV2Required: '편집 이력 지원이 확인되지 않아 지울 수 없습니다.',
};
const messages = {
  memo: '메모를 지웠습니다. 메모가 달린 글은 그대로입니다.',
  hyperlink: '링크를 지웠습니다. 글은 그대로입니다.',
  'page-area': '머리말이나 꼬리말을 지웠습니다. 실행 취소로 되돌릴 수 있습니다.',
} as const;

/** Memos and links that go while their text stays, and headers and footers that go with it. */
export function createFieldRemoveTool(options: {
  editor: HeadlessEditor;
  onStatus(text: string): void;
  onClose(): void;
}) {
  const { editor } = options;
  let busy = false;

  function presentation(kind: 'memo' | 'page-area' = 'memo'): ActionAvailability {
    if (busy) return { enabled: false, reason: '지우는 중입니다.' };
    const state = editor.getEditorState();
    const available = getFieldRemoveAvailability(state);
    if (!available.enabled)
      return { enabled: false, reason: reasons[available.reason ?? ''] ?? available.reason };
    const target = state.selection as SelectionTarget | null;
    if (kind === 'memo' ? selectsMemo(target) : selectsPageArea(target)) return { enabled: true };
    return {
      enabled: false,
      reason:
        kind === 'memo'
          ? '지울 메모 안에 커서를 두세요.'
          : '지울 머리말이나 꼬리말 안에 커서를 두세요.',
    };
  }

  /** False when nothing was removed. The status line tells why. */
  async function remove(kind: RemovableFieldKind) {
    const { selection, stateVersion } = editor.getEditorState();
    if (busy || !selection) return false;
    busy = true;
    try {
      const result = await editor.dispatchCommand(REMOVE_FIELD_COMMAND, {
        kind,
        target: selection,
        selectionVersion: stateVersion,
      });
      const removed = result.status === 'committed-with-snapshot';
      options.onStatus(removed ? messages[kind] : '이 자리에서는 지울 수 없습니다.');
      return removed;
    } catch {
      options.onStatus('이 자리에서는 지울 수 없습니다.');
      return false;
    } finally {
      busy = false;
      options.onClose();
    }
  }

  return { presentation, remove };
}
