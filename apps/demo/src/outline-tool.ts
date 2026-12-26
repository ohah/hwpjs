import type { HeadlessEditor, NumberingLevel, SelectionTarget } from '@hwpjs/core';
import { outlineLevel } from './contents-tool.ts';
import type { DefineParagraph } from './definition-tools.ts';
import { createDialogLayer } from './dialog-layer.ts';
import {
  createReferenceTargets,
  visibleText,
  type ReferencePlace as Place,
} from './reference-targets.ts';
import './outline-tool.css';

const level = (format: NumberingLevel['format'], text: string): NumberingLevel => ({
  format,
  text,
  start: 1,
});
/** What Hancom Office gives the outline of a new document. */
export const outlineLevels: readonly NumberingLevel[] = [
  level('digit', '^1.'),
  level('hangul-syllable', '^2.'),
  level('digit', '^3)'),
  level('hangul-syllable', '^4)'),
  level('digit', '(^5)'),
  level('hangul-syllable', '(^6)'),
  level('circled-digit', '^7'),
];

/** The numbering definition of the outline in the section of the caret, or null without one. */
export async function outlineDefinition(editor: HeadlessEditor): Promise<number | null> {
  const { selection, content, token } = editor.getEditorState() as any;
  const { sections } = (await editor.readResource(
    { kind: 'document-properties' },
    { token },
  )) as any;
  const id = sections?.find((row: any) => row?.section === (selection?.section ?? 0))?.outline;
  return content?.numberingDefinitions?.some((row: any) => row.id === id) ? id : null;
}

/** A list of the headings beside the document. A press on one goes there. */
export function createOutlineTool(options: {
  root: HTMLElement;
  editor: HeadlessEditor;
  placePage(place: Place): number | null | undefined;
  define: DefineParagraph;
  moveCaret(place: Place): Promise<void>;
  onStatus(text: string): void;
  onClose(): void;
}) {
  const { editor } = options;
  const targets = createReferenceTargets(options);
  let view: ReturnType<typeof createDialogLayer> | undefined,
    leave: (() => void) | undefined,
    timer: ReturnType<typeof setTimeout> | undefined,
    disposed = false;
  const close = () => {
    clearTimeout(timer);
    timer = undefined;
    leave?.();
    leave = undefined;
    view?.destroy();
    view = undefined;
  };

  function show(list: HTMLElement) {
    const { selection } = editor.getEditorState() as { selection?: SelectionTarget | null };
    const doc = options.root.ownerDocument;
    const rows = targets.outline();
    const behind = rows.filter(
      (row) =>
        selection &&
        (row.section < selection.section ||
          (row.section === selection.section && row.paragraph <= selection.paragraph)),
    );
    const current = behind.at(-1);
    list.replaceChildren(
      ...rows.map((row) => {
        const button = doc.createElement('button');
        button.type = 'button';
        button.textContent = [row.numberingLabel?.text, visibleText(row.text)]
          .filter(Boolean)
          .join(' ');
        button.title = button.textContent;
        button.style.paddingInlineStart = `${8 + 14 * (outlineLevel(row) - 1)}px`;
        if (row === current) button.setAttribute('aria-current', 'true');
        button.addEventListener('click', () => {
          const { section, paragraph } = row;
          void options.moveCaret({ section, paragraph, unit: 0 }).then(options.onClose, () => {
            if (!disposed) options.onStatus('그 자리에는 커서를 놓을 수 없습니다.');
          });
        });
        return button;
      }),
    );
    if (!rows.length) {
      const empty = doc.createElement('p');
      empty.textContent = '개요가 없습니다. 제목 문단에서 서식 → 개요 적용/해제를 고르세요.';
      list.append(empty);
    }
  }

  return {
    isOpen: () => view !== undefined,
    toggle() {
      if (disposed) return;
      if (view) {
        close();
        options.onClose();
        return;
      }
      view = createDialogLayer(options.root, {
        role: 'outline-view',
        title: '개요 보기',
        mode: 'modeless',
        onDismiss: () => {
          close();
          options.onClose();
        },
      });
      const list = options.root.ownerDocument.createElement('nav');
      list.className = 'hwp-outline-list';
      list.setAttribute('aria-label', '개요');
      view.body.append(list);
      view.footer.remove();
      show(list);
      let seen = editor.getEditorState();
      leave = editor.registerStateListener(() => {
        if (timer !== undefined) return;
        timer = setTimeout(() => {
          timer = undefined;
          const now = editor.getEditorState();
          if (!view || (now.content === seen.content && now.selection === seen.selection)) return;
          seen = now;
          show(list);
        }, 200);
      });
      view.show();
      options.onClose();
    },
    /** A document without numbers for its outline gets those of a new one. */
    async prepare(): Promise<boolean> {
      if ((await outlineDefinition(editor).catch(() => 0)) !== null) return true;
      return options.define(
        () => ({ kind: 'numbering', numbering: { levels: outlineLevels, outline: true } }),
        '',
      );
    },
    dispose() {
      disposed = true;
      close();
    },
  };
}
