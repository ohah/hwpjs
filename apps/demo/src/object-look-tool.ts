import './object-look.css';
import type { HeadlessEditor } from '@hwpjs/core';
import type { HeldObjects } from '@hwpjs/vanilla';
import {
  lookEdits,
  memberLook,
  objectLook,
  type ChosenLook,
  type ObjectLook,
} from '../../../web/preview/object-look.mjs';
import { createDialogLayer } from './dialog-layer.ts';
import { objectLookFields } from './object-look-fields.ts';

/** 그림, 도형, 묶음의 속성을 탭으로 모은 한 창이다. 고른 개체를 함께 바꾸고 한 번에 되돌린다. */
export function createObjectLookTool(options: {
  readonly root: HTMLElement;
  readonly editor: Pick<HeadlessEditor, 'getEditorState'>;
  onStatus(text: string): void;
  /** 창을 닫고 같은 개체를 다시 고른다. */
  onClose(held: HeldObjects): void;
}) {
  let dialog: ReturnType<typeof createDialogLayer> | undefined;
  const close = () => {
    dialog?.destroy();
    dialog = undefined;
  };
  return {
    /** 이 창이 보여 줄 수 없는 개체이면 false. `more`는 개체 하나에만 있는 나머지 속성을 연다. */
    open(held: HeldObjects | null | undefined, more?: () => void, tab?: 'line' | 'fill'): boolean {
      if (dialog || !held || options.root.querySelector('dialog[open]')) return false;
      const { content } = options.editor.getEditorState();
      const [group] = held.targets;
      const looks =
        held.part !== undefined && group.kind === 'drawing'
          ? [memberLook(content, group, held.part)]
          : held.targets.map((target) => objectLook(content, target));
      if (!looks.length || looks.some((look) => !look)) return false;
      const own = looks as ObjectLook[];
      const doc = options.root.ownerDocument;
      const dismiss = () => {
        close();
        options.onClose(held);
      };
      const view = createDialogLayer(options.root, {
        role: 'object-look-dialog',
        title:
          own.length > 1
            ? `개체 속성 (${own.length}개)`
            : held.part === undefined
              ? '개체 속성'
              : '묶음 안의 개체 속성',
        mode: 'modal',
        onDismiss: dismiss,
      });
      dialog = view;
      view.element.classList.add('hwp-object-look');
      const fields = objectLookFields(doc, own);
      view.body.append(fields.element);
      const button = (text: string, press: () => void) => {
        const element = doc.createElement('button');
        element.type = 'button';
        element.textContent = text;
        element.addEventListener('click', press);
        return element;
      };
      const apply = button('적용', () => {
        const wrong = fields.wrong();
        if (wrong) {
          options.onStatus('값의 범위를 확인하세요.');
          wrong.focus();
          return;
        }
        const chosen: ChosenLook = fields.chosen();
        const edits = own.flatMap((look) => lookEdits(look, chosen));
        close();
        if (!edits.length) return options.onClose(held);
        void held.edit(edits, '개체 속성을 바꿨습니다.').catch((error) => {
          options.onStatus(String(error));
        });
      });
      const others =
        more &&
        own.length === 1 &&
        own[0].kind !== 'group' &&
        own[0].kind !== 'line' &&
        held.part === undefined;
      view.footer.append(
        ...(others
          ? [
              button('그 밖의 속성…', () => {
                close();
                void held.again().then((again) => {
                  if (again) more!();
                });
              }),
            ]
          : []),
        apply,
        button('취소', dismiss),
      );
      view.setDefaultButton(apply);
      view.show((tab && fields.show(tab)) ?? fields.first);
      return true;
    },
    dispose: close,
  };
}
