import {
  INSERT_CONTROL_COMMAND,
  createParagraphSelection,
  getControlInsertAvailability,
  type Bookmark,
  type HeadlessEditor,
  type SelectionTarget,
} from '@hwpjs/core';
import { hwp5StructuralEditableStart } from '../../../js/hwp5-structural-edit-boundary.mjs';
import type { ActionAvailability } from './shell-contract.ts';
import { createDialogLayer } from './dialog-layer.ts';

/** 커서 자리에 이름을 붙이고, 이름을 골라 그 자리로 간다. */
export function createBookmarkTool(options: {
  root: HTMLElement;
  editor: HeadlessEditor;
  onStatus(message: string): void;
  onClose(): void;
}) {
  const { editor } = options;
  let dialog: ReturnType<typeof createDialogLayer> | undefined,
    busy = false,
    disposed = false;
  const close = () => {
    dialog?.destroy();
    dialog = undefined;
  };

  async function insert(name: string) {
    const state = editor.getEditorState();
    const selection = state.selection as SelectionTarget | null;
    if (!selection) throw Error('MissingSelection');
    const { section, paragraph, startUnit } = selection;
    const content = state.content as {
      format?: string;
      paragraphs?: { section: number; paragraph: number }[];
    };
    const hwp5 = content.format === 'hwp5';
    const row = content.paragraphs?.find(
      (item) => item.section === section && item.paragraph === paragraph,
    );
    const unit = hwp5 && row ? Math.max(startUnit, hwp5StructuralEditableStart(row)) : startUnit;
    const target = hwp5
      ? createParagraphSelection(state, { section, paragraph, startUnit: unit })
      : await editor.getInlineObjectInsertTarget({ section, paragraph: paragraph + 1 }, unit);
    const result = await editor.dispatchCommand(INSERT_CONTROL_COMMAND, {
      target,
      selectionVersion: editor.getEditorState().stateVersion,
      options: { kind: 'bookmark', bookmark: { name } },
    });
    if (result.error || !result.status.startsWith('committed'))
      throw Error(result.error ?? result.status);
    // HWP5 counts the new mark as a letter, and typing goes on behind it.
    if (!disposed) await go({ section, paragraph, unit: unit + (hwp5 ? 1 : 0), name });
  }

  async function go({ section, paragraph, unit }: Bookmark) {
    const state = editor.getEditorState();
    await editor.setSelection(
      createParagraphSelection(state, { section, paragraph, startUnit: unit }),
      { stateVersion: state.stateVersion },
    );
  }

  return {
    presentation(): ActionAvailability {
      return editor.getEditorState().status === 'ready'
        ? { enabled: true }
        : { enabled: false, reason: '문서를 준비하는 중입니다.' };
    },
    async open() {
      if (dialog || busy || disposed) return;
      if (options.root.querySelector('dialog:modal')) {
        options.onStatus('열린 창을 먼저 닫아주세요.');
        return;
      }
      busy = true;
      let bookmarks: readonly Bookmark[];
      try {
        bookmarks = await editor.listBookmarks();
      } catch {
        options.onStatus('이 문서의 책갈피를 읽을 수 없습니다.');
        return;
      } finally {
        busy = false;
      }
      if (disposed) return;
      const doc = options.root.ownerDocument;
      const view = createDialogLayer(options.root, {
        role: 'bookmark-dialog',
        title: '책갈피',
        mode: 'modal',
        onDismiss: () => {
          close();
          options.onClose();
        },
      });
      dialog = view;
      view.body.className += ' hwp-dialog-fields';
      const field = <T extends HTMLElement>(title: string, input: T): T => {
        const label = doc.createElement('label');
        label.append(`${title} `, input);
        view.body.append(label);
        return input;
      };
      const button = (title: string, run: () => void) => {
        const made = doc.createElement('button');
        made.type = 'button';
        made.textContent = title;
        made.addEventListener('click', run);
        return made;
      };
      const name = field('책갈피 이름', doc.createElement('input'));
      Object.assign(name, { type: 'text', maxLength: 200 });
      const list = field('책갈피 목록', doc.createElement('select'));
      list.size = 8;
      for (const [index, bookmark] of bookmarks.entries()) {
        const option = doc.createElement('option');
        option.value = String(index);
        option.textContent = bookmark.name;
        list.append(option);
      }
      const status = doc.createElement('p');
      status.setAttribute('role', 'status');
      view.body.append(status);

      /** Closes the window first, so that the caret and the focus return to the text. */
      const finish = async (work: () => Promise<void>, done: string, failed: string) => {
        close();
        busy = true;
        let message = done;
        try {
          await work();
        } catch (error) {
          message =
            error instanceof Error && error.message === 'BookmarkNameExists'
              ? '같은 이름의 책갈피가 이미 있습니다.'
              : failed;
        }
        busy = false;
        if (disposed) return;
        options.onClose();
        options.onStatus(message);
      };
      const add = button('넣기', () => {
        const text = name.value.trim();
        void finish(
          () => insert(text),
          `"${text}" 책갈피를 넣었습니다.`,
          '이 자리에는 책갈피를 넣을 수 없습니다. 본문 문단에 커서를 두고 다시 해 보세요.',
        );
      });
      const visit = button('이동', () => {
        const chosen = bookmarks[Number(list.value)];
        if (list.value !== '' && chosen)
          void finish(
            () => go(chosen),
            `"${chosen.name}" 책갈피로 옮겼습니다.`,
            '이 책갈피가 있는 자리로는 커서를 옮길 수 없습니다.',
          );
      });
      const available = getControlInsertAvailability(editor.getEditorState()).enabled;
      const refresh = () => {
        const text = name.value.trim();
        const taken = bookmarks.some((bookmark) => bookmark.name === text);
        add.disabled = !available || !text || taken;
        visit.disabled = list.value === '';
        status.textContent = !available
          ? '이 문서에는 책갈피를 새로 넣을 수 없습니다.'
          : taken
            ? '같은 이름의 책갈피가 이미 있습니다.'
            : '';
      };
      name.addEventListener('input', refresh);
      list.addEventListener('change', refresh);
      list.addEventListener('dblclick', () => visit.click());
      list.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        visit.click();
      });
      view.footer.append(
        add,
        visit,
        button('닫기', () => {
          close();
          options.onClose();
        }),
      );
      view.setDefaultButton(add);
      refresh();
      view.show(name);
    },
    dispose() {
      disposed = true;
      close();
    },
  };
}
