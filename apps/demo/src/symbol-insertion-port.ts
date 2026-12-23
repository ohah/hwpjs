import { SPLICE_TEXT_COMMAND, type HeadlessEditor, type SelectionTarget } from '@hwpjs/core';
import type { SymbolInsertionPort } from './symbol-dialog-controller.ts';
import { symbolTextError } from './symbol-catalog.ts';

/** 큐·대상 발급·이력은 기존 core 계약만 사용한다. */
export function createSymbolInsertionPort(editor: HeadlessEditor): SymbolInsertionPort {
  return {
    capture() {
      const state = editor.getEditorState();
      const content = state.content as { readOnly?: boolean } | undefined;
      return {
        state,
        target: state.selection as SelectionTarget | null,
        reason:
          state.status !== 'ready'
            ? '문서를 먼저 열어주세요.'
            : content?.readOnly ||
                (state.capabilities as { readOnly?: boolean } | undefined)?.readOnly === true
              ? '읽기 전용 문서입니다.'
              : !state.selection
                ? '문서에서 넣을 위치를 선택하세요.'
                : null,
      };
    },
    subscribe: (listener) => editor.registerStateListener(listener),
    async insert(captured, text) {
      const invalid = symbolTextError(text);
      if (invalid) throw Error(invalid);
      if (!captured.target) throw Error('MissingSelection');
      const requireCurrent = () => {
        const now = editor.getEditorState();
        if (now !== captured.state || now.selection !== captured.target)
          throw Error('StaleSymbolSelection');
        if (now.status !== 'ready') throw Error('DocumentNotReady');
        if (
          (now.content as { readOnly?: boolean } | undefined)?.readOnly === true ||
          (now.capabilities as { readOnly?: boolean } | undefined)?.readOnly === true
        )
          throw Error('ReadOnlyDocument');
        if (!captured.target) throw Error('MissingSelection');
      };
      requireCurrent();
      const update = await editor.update((collector) => {
        requireCurrent();
        collector.dispatchCommand(SPLICE_TEXT_COMMAND, {
          target: captured.target!,
          text,
          selectionVersion: captured.state.stateVersion,
        });
      });
      const result = update.results[0];
      if (!result || update.results.length !== 1) throw Error('UnexpectedSymbolCommandResult');
      return result.status === 'committed-with-snapshot'
        ? { ...result, caretRestored: Boolean(result.state.selection) }
        : result;
    },
  };
}
