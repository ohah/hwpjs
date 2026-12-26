import {
  SPLICE_TEXT_COMMAND,
  REPLACE_ALL_COMMAND,
  findDocumentTextMatch,
  selectionMatchesText,
  textHasMatch,
  type HeadlessEditor,
  type SelectionTarget,
  type TextMatchOptions,
} from '@hwpjs/core';
import type { DemoAction, DemoCommand, ActionAvailability } from './shell-contract.ts';
import {
  createTextToolsDialog,
  type SearchDraft,
  type SearchDirection,
} from './text-tools-dialog.ts';
import { createDocumentStatisticsController } from './document-statistics-controller.ts';
import { createDocumentStatisticsView } from './document-statistics-view.ts';
import {
  createDocumentSearchController,
  type DocumentSearchSelectionPort,
  type DocumentSearchCaretPort,
} from './document-search-controller.ts';
import {
  createParagraphEndSearch,
  holdsSigns,
  readSigns,
  type ParagraphEndSearchHost,
} from './paragraph-end-search.ts';

const emptyDraft: SearchDraft = {
  query: '',
  replacement: '',
  direction: 'down',
  matchCase: false,
  wholeWord: false,
  ignoreSpace: false,
  regularExpression: false,
};
const matchOptions = ({
  matchCase,
  wholeWord,
  ignoreSpace,
  regularExpression,
}: SearchDraft): TextMatchOptions => ({
  matchCase,
  wholeWord,
  ignoreSpace,
  regularExpression,
});
/** The draft with the signs for the end of a paragraph and a tab read. A pattern has its own. */
const readDraft = (draft: SearchDraft): SearchDraft => ({
  ...draft,
  query: draft.regularExpression ? draft.query : readSigns(draft.query),
  replacement: readSigns(draft.replacement),
});
/** What the last search looked for. Another choice in the dialog starts a new one. */
const searchKey = (draft: SearchDraft) => JSON.stringify([draft.query, matchOptions(draft)]);

export function createTextToolsBridge({
  editor,
  root,
  onStatus,
  onClose,
  onPresentationChange,
  resolveShortcut,
  selectDocumentText,
  captureDocumentTextCaret,
  prepareDocumentTextReadView,
  getHost,
}: {
  editor: HeadlessEditor;
  root: HTMLElement;
  onStatus: (message: string) => void;
  onClose?: () => void;
  onPresentationChange?: () => void;
  resolveShortcut?: (event: KeyboardEvent) => string | undefined;
  selectDocumentText?: DocumentSearchSelectionPort;
  captureDocumentTextCaret?: DocumentSearchCaretPort;
  prepareDocumentTextReadView?: (
    current: () => boolean,
  ) => Promise<'current' | 'refreshed' | 'unavailable'>;
  getHost?: () => ParagraphEndSearchHost | undefined;
}) {
  let view: ReturnType<typeof createTextToolsDialog> | undefined,
    closed = false,
    pending = false,
    epoch = 0,
    subscribed = false;
  let draft: SearchDraft = { ...emptyDraft },
    replaceMode = false,
    blockDone: string | undefined,
    continuation: { version: number; query: string; mode: string } | undefined;
  let documentId = editor.getEditorState().documentId,
    generation = editor.getEditorState().generation;
  const statistics = createDocumentStatisticsController({
    editor,
    createView: (dismiss) => createDocumentStatisticsView(root, dismiss),
    onClose,
    onStatus,
  });
  const search = createDocumentSearchController({
    editor,
    findMatch: findDocumentTextMatch,
    getCaret: captureDocumentTextCaret,
    prepareRead: prepareDocumentTextReadView,
    select: (observation, current, match) =>
      selectDocumentText?.(observation, current, match) ?? Promise.resolve(null),
  });
  const across = createParagraphEndSearch(editor, () => getHost?.());
  const current = () => readDraft(view?.getDraft() ?? draft);
  const clearContinuation = () => {
    continuation = undefined;
    view?.continueFromEnd();
  };
  const notify = () => {
    if (!closed && subscribed) {
      try {
        onPresentationChange?.();
      } catch {
        /* 표시 관측 실패로 편집 접수나 정리를 중단하지 않는다. */
      }
    }
  };
  const close = (restoreFocus = false, clearDraft = false) => {
    epoch++;
    search.reset();
    if (view) {
      draft = view.getDraft();
      view.destroy();
      view = undefined;
    }
    statistics.close();
    clearContinuation();
    if (clearDraft) draft = { ...emptyDraft };
    notify();
    if (restoreFocus && !closed && editor.getEditorState().status === 'ready') onClose?.();
  };
  const unsubscribe = editor.registerStateListener((state) => {
    if (
      state.documentId !== documentId ||
      state.generation !== generation ||
      state.status !== 'ready'
    )
      close(false, true);
    documentId = state.documentId;
    generation = state.generation;
  });
  subscribed = true;
  const presentation = (): Partial<Record<DemoCommand, ActionAvailability>> => {
    const state = editor.getEditorState(),
      reason = closed
        ? '종료된 데모입니다.'
        : pending
          ? '찾기·바꾸기 작업이 진행 중입니다.'
          : state.status !== 'ready'
            ? '문서를 먼저 열어주세요.'
            : undefined,
      value = { enabled: reason === undefined, reason };
    return { find: value, 'find-next': value, replace: value, 'word-count': value };
  };
  const report = (error: unknown) => {
    if (closed) return;
    const message = error instanceof Error ? error.message : String(error);
    const stale = [
      'StaleSearchSelection',
      'StaleSelectionObservation',
      'StaleSearchQuery',
      'StaleDocumentTextSnapshot',
      'StaleDocumentTextReference',
      'StaleDocumentTextReadBinding',
      'StaleTarget',
    ].includes(message);
    const unavailable = [
      'DocumentTextSnapshotUnavailable',
      'DocumentTextSelectionUnavailable',
      'DocumentTextAnchorUnavailable',
      'DocumentTextReadBindingRequired',
      'UnsupportedAtomicRuntime',
      'IncompleteDocumentTextSnapshot',
    ].includes(message);
    const human =
      message === 'InvalidSearchPattern'
        ? '조건식이 올바르지 않습니다. 괄호나 기호를 확인하세요.'
        : stale
          ? '문서나 검색 조건이 바뀌었습니다. 다시 찾아주세요.'
          : unavailable
            ? '현재 문서에서는 전체 검색을 준비할 수 없습니다.'
            : message === 'DocumentSearchCaretUnavailable'
              ? '현재 커서 위치를 확인할 수 없습니다. 문서에서 찾기 시작할 위치를 다시 선택해주세요.'
              : message === 'DocumentSearchSelectionUnavailable'
                ? '일치하는 내용은 찾았지만 현재 화면에서 선택할 수 없습니다.'
                : '찾기·바꾸기를 완료하지 못했습니다. 문서 상태를 확인한 뒤 다시 시도해주세요.';
    onStatus(human);
    view?.setStatus(human);
  };
  const run = async (operation: (active: () => boolean) => Promise<void>) => {
    if (closed || pending) return;
    const capturedEpoch = epoch,
      active = () => !closed && epoch === capturedEpoch;
    pending = true;
    try {
      notify();
      view?.setBusy(true);
      await operation(active);
    } catch (error) {
      if (active()) report(error);
    } finally {
      pending = false;
      try {
        view?.setBusy(false);
      } finally {
        notify();
      }
    }
  };
  const status = (message: string) => {
    if (view) view.setStatus(message);
    else onStatus(message);
  };
  /** Selects the next match and tells what it did. `done` is what came before it. */
  const findNext = async (
    active: () => boolean,
    continuing: boolean,
    override?: SearchDirection,
    done = '',
    from?: Readonly<{ row: number; unit: number }>,
  ) => {
    const values = current(),
      text = values.query,
      requestedMode = override ?? values.direction,
      key = searchKey(values);
    if (!text) {
      status('찾을 내용을 입력하세요.');
      return;
    }
    const captured = editor.getEditorState();
    if (
      continuing &&
      (!continuation ||
        continuation.version !== captured.stateVersion ||
        continuation.query !== key ||
        continuation.mode !== requestedMode)
    ) {
      clearContinuation();
      status('선택이나 검색 조건이 바뀌었습니다. 다시 찾아주세요.');
      return;
    }
    clearContinuation();
    status(`${done}찾는 중입니다…`);
    const found = holdsSigns(text) && !values.regularExpression;
    if (found) await editor.update(() => {});
    if (!active()) return;
    const result = found
      ? {
          status: await across.find(
            text,
            matchOptions(values),
            requestedMode === 'up',
            requestedMode === 'all' || continuing,
          ),
        }
      : await search.find({
          query: text,
          direction: requestedMode === 'up' ? 'backward' : 'forward',
          wrap: requestedMode === 'all' || continuing,
          match: matchOptions(values),
          ...(from && { from }),
          current: () =>
            active() && searchKey(current()) === key && current().direction === values.direction,
        });
    if (!active()) return;
    if (result.status === 'selected') status(`${done}일치하는 내용을 선택했습니다.`);
    else if (result.status === 'unavailable') throw Error('DocumentSearchSelectionUnavailable');
    else if (result.status === 'edge') {
      continuation = {
        version: editor.getEditorState().stateVersion,
        query: key,
        mode: requestedMode,
      };
      view?.continueFromEnd(requestedMode === 'up' ? '끝부터 계속 찾기' : '처음부터 계속 찾기');
      if (!view)
        status(
          requestedMode === 'up'
            ? '처음까지 찾았습니다. 한 번 더 찾으면 끝부분부터 찾습니다.'
            : '끝까지 찾았습니다. 한 번 더 찾으면 앞부분부터 찾습니다.',
        );
      else
        status(
          requestedMode === 'up'
            ? `${done}처음까지 찾았습니다. 끝부분에서 이어서 찾을까요?`
            : `${done}끝까지 찾았습니다. 앞부분에서 이어서 찾을까요?`,
        );
    } else if (result.status === 'not-found')
      status(done ? `${done}더 바꿀 내용이 없습니다.` : '문서 전체에서 찾지 못했습니다.');
  };
  const find = (continuing = false, override?: SearchDirection) =>
    run((active) => findNext(active, continuing, override));
  /** Finds the last text again without the dialog. At an edge the next call goes on around it. */
  const findAgain = (override?: SearchDirection) => {
    if (!current().query) {
      open(replaceMode);
      return;
    }
    const around =
      !view && continuation?.version === editor.getEditorState().stateVersion
        ? continuation.mode === (override ?? current().direction)
        : false;
    void find(around, override);
  };
  const replaceSelection = () =>
    run(async (active) => {
      const values = current(),
        state = editor.getEditorState();
      // Nothing to replace yet: show the match that the next press replaces.
      const match = matchOptions(values);
      if (holdsSigns(values.query, values.replacement) && !values.regularExpression) {
        const chosen = across.current(values.query, match);
        if (!chosen) {
          await findNext(active, false);
          return;
        }
        await editor.update(() => {});
        if (!active()) return;
        const replaced = await across.replace([chosen], values.replacement);
        if (!active()) return;
        if (replaced.error) throw Error(replaced.error);
        await across.leave(chosen, values.replacement, values.direction === 'up');
        clearContinuation();
        await findNext(active, false, undefined, '바꿨습니다. ');
        return;
      }
      const found = search.selected(values.query, match),
        overField = found?.overField === true;
      if (!overField && !selectionMatchesText(state, values.query, match)) {
        await findNext(active, false);
        return;
      }
      const text = values.replacement;
      await editor.update(() => {});
      if (!active()) return;
      if (editor.getEditorState().stateVersion !== state.stateVersion)
        throw Error('StaleSearchSelection');
      if (overField) {
        // The part in front of the end of the field takes the new text, and the field stays.
        const { ordinal: row, startUnit, endUnit } = found!;
        const replaced = await editor.dispatchCommand(REPLACE_ALL_COMMAND, {
          schemaVersion: 1,
          query: values.query,
          replacement: text,
          match,
          within: { from: { row, unit: startUnit }, to: { row, unit: endUnit } },
          layoutToken: state.token,
          stateVersion: state.stateVersion,
        });
        if (!active()) return;
        if (replaced.error) throw Error(replaced.error);
        clearContinuation();
        await findNext(active, false, undefined, '바꿨습니다. ', {
          row,
          unit: startUnit + (values.direction === 'up' ? 0 : text.length),
        });
        return;
      }
      const result = await editor.dispatchCommand(SPLICE_TEXT_COMMAND, {
        target: state.selection as SelectionTarget,
        text,
        selectionVersion: state.stateVersion,
      });
      if (!active()) return;
      if (result.error) throw Error(result.error);
      if (!result.status.startsWith('committed')) throw Error('선택한 내용을 바꿀 수 없습니다.');
      clearContinuation();
      if (!result.state.selection) {
        status('내용을 바꿨습니다. 새 위치를 확인하지 못해 문서에서 다시 선택해주세요.');
        return;
      }
      // Upwards from the end of the new text, a match inside it would come first.
      if (values.direction === 'up' && textHasMatch(text, values.query, match))
        status('선택한 내용을 바꿨습니다.');
      else await findNext(active, false, undefined, '바꿨습니다. ');
    });
  const replaceAll = () =>
    run(async (active) => {
      const values = current();
      if (!values.query) {
        status('찾을 내용을 입력하세요.');
        return;
      }
      // Let the existing input admission barrier settle before capturing the
      // immutable planning fence. No second input queue or per-hit edit loop.
      await editor.update(() => {});
      if (!active()) return;
      const state = editor.getEditorState(),
        attempt = `${state.stateVersion} ${searchKey(values)}`;
      // As in Hangul, a selected block goes first and the rest of the document after it.
      const within =
        blockDone === attempt || selectionMatchesText(state, values.query, matchOptions(values))
          ? null
          : await search.selectedRange(active);
      if (!active()) return;
      const place = within ? '선택한 부분' : '문서 전체',
        more = within ? ' 한 번 더 누르면 문서 전체에서 바꿉니다.' : '';
      if (holdsSigns(values.query, values.replacement)) {
        const count = await across.replaceAll(
          values.query,
          matchOptions(values),
          values.replacement,
          within !== null,
        );
        if (!active()) return;
        blockDone = within
          ? `${editor.getEditorState().stateVersion} ${searchKey(values)}`
          : undefined;
        status(
          count
            ? `${place}에서 ${count.toLocaleString('ko-KR')}곳을 바꿨습니다.${more}`
            : `${place}에 바꿀 내용이 없습니다.${more}`,
        );
        clearContinuation();
        return;
      }
      const result = await editor.dispatchCommand(REPLACE_ALL_COMMAND, {
        schemaVersion: 1,
        query: values.query,
        replacement: values.replacement,
        match: matchOptions(values),
        ...(within && { within }),
        layoutToken: state.token,
        stateVersion: state.stateVersion,
      });
      if (!active()) return;
      if (result.error) throw Error(result.error);
      blockDone = within
        ? `${editor.getEditorState().stateVersion} ${searchKey(values)}`
        : undefined;
      if (result.status === 'known-no-op')
        status(within ? `선택한 부분에는 바꿀 내용이 없습니다.${more}` : '바뀐 내용이 없습니다.');
      else if (result.status === 'committed-with-snapshot')
        status(
          result.replacements === undefined
            ? `${place}의 일치하는 내용을 바꿨습니다.${more}`
            : `${place}에서 ${result.replacements.toLocaleString('ko-KR')}곳을 바꿨습니다.${more}`,
        );
      else throw Error('내용 적용 상태를 확인해주세요. 문서를 새로고침해야 할 수 있습니다.');
      clearContinuation();
    });
  const open = (replace: boolean) => {
    if (view) {
      replaceMode = replace;
      view.setMode(replace);
      view.focus();
      return;
    }
    close();
    const openingEpoch = epoch;
    replaceMode = replace;
    view = createTextToolsDialog(root, {
      replace,
      draft,
      onDismiss: () => close(true),
      onChange: () => {
        search.reset();
        clearContinuation();
      },
      onFind: (continuing) => {
        if (epoch === openingEpoch && view) void find(continuing);
      },
      onReplace: () => {
        if (epoch === openingEpoch && view) void replaceSelection();
      },
      onReplaceAll: () => {
        if (epoch === openingEpoch && view) void replaceAll();
      },
      onMode: (mode) => {
        if (!pending) {
          replaceMode = mode;
          view?.setMode(mode);
        }
      },
    });
    view.show();
    const openedView = view;
    if (typeof editor.getReplaceAllCapabilities === 'function') {
      void editor
        .update(() => {})
        .then(() => {
          if (closed || epoch !== openingEpoch || view !== openedView) return undefined;
          return editor.getReplaceAllCapabilities();
        })
        .then((cap) => {
          if (!closed && epoch === openingEpoch && view === openedView)
            openedView.setReplaceAllAvailable(cap?.available === true);
        })
        .catch(() => {
          if (!closed && epoch === openingEpoch && view === openedView)
            openedView.setReplaceAllAvailable(false);
        });
    } else openedView.setReplaceAllAvailable(false);
  };
  const keyboard = (event: KeyboardEvent) => {
    if (closed || event.defaultPrevented || event.isComposing || event.keyCode === 229) return;
    if (statistics.isOpen || root.ownerDocument.querySelector?.('dialog:modal')) return;
    const target = event.target as Element | null,
      inside = view?.element.contains(target),
      documentInput = target?.closest?.('[data-hwpjs-document-input]');
    if (inside) {
      const command = resolveShortcut?.(event);
      if (command === 'find' || command === 'replace') {
        event.preventDefault();
        event.stopPropagation();
        if (!pending) open(command === 'replace');
        return;
      }
    }
    if (
      event.code !== 'F3' ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      (!inside &&
        (documentInput
          ? !event.shiftKey || Boolean(resolveShortcut?.(event))
          : target?.closest?.('input,textarea,select,[contenteditable]')))
    )
      return;
    event.preventDefault();
    event.stopPropagation();
    if (event.repeat || pending || editor.getEditorState().status !== 'ready') return;
    findAgain(event.shiftKey ? 'up' : current().direction);
  };
  root.addEventListener('keydown', keyboard, true);
  return {
    presentation,
    async action(action: DemoAction): Promise<boolean> {
      if (!['find', 'find-next', 'replace', 'word-count'].includes(action.command)) return false;
      if (closed) return true;
      const available = presentation()[action.command];
      if (!available?.enabled) {
        onStatus(available?.reason ?? '문서를 먼저 열어주세요.');
        return true;
      }
      if (action.command === 'find-next') {
        findAgain();
        return true;
      }
      if (action.command !== 'word-count') {
        open(action.command === 'replace');
        return true;
      }
      close();
      statistics.open();
      return true;
    },
    dispose() {
      if (closed) return;
      closed = true;
      search.dispose();
      root.removeEventListener('keydown', keyboard, true);
      try {
        unsubscribe();
        statistics.dispose();
      } finally {
        close(false, true);
      }
    },
  };
}
