import {
  EDIT_OBJECTS_COMMAND,
  FORMAT_TEXT_RANGES_COMMAND,
  type CommandResult,
  type HeadlessEditor,
  type ObjectEdit,
  type SelectionTarget,
} from '@hwpjs/core';
import {
  dropCapEdits,
  dropCapRemoval,
  dropCapSource,
  dropCapText,
  type DropCapLook,
  type DropCapStyle,
} from '../../../web/preview/drop-cap.mjs';
import { createDialogLayer } from './dialog-layer.ts';
import { sendFresh, takesBack } from './edit-steps.ts';
import type { ActionAvailability } from './shell-contract.ts';

const MM = 7200 / 25.4;
const styles = { none: '없음', double: '2줄', triple: '3줄', margin: '여백' } as const;
const fonts = ['함초롬바탕', '함초롬돋움', '맑은 고딕', '바탕', '돋움', '궁서'];
const languages = ['hangul', 'latin', 'hanja', 'japanese', 'other', 'symbol', 'user'] as const;
type Look = DropCapLook & Readonly<{ font: string }>;

/** 문단의 첫 글자를 두 줄이나 세 줄 높이의 글상자에 넣는다. 한 번에 되돌린다. */
export function createDropCapTool(options: {
  readonly root: HTMLElement;
  readonly editor: HeadlessEditor;
  moveCaret(place: { section: number; paragraph: number; unit: number }): Promise<void>;
  presentation(): ActionAvailability;
  onStatus(text: string): void;
  onClose(): void;
}) {
  const { editor, root } = options;
  let dialog: ReturnType<typeof createDialogLayer> | undefined,
    busy = false;
  const close = () => {
    dialog?.destroy();
    dialog = undefined;
  };
  const content = () => editor.getEditorState().content;
  const done = ({ status }: CommandResult) =>
    status.startsWith('committed') || status === 'known-no-op';
  const edit = (edits: readonly ObjectEdit[], joined: boolean) =>
    sendFresh(editor, () =>
      editor.dispatchCommand(EDIT_OBJECTS_COMMAND, {
        token: editor.getEditorState().token,
        edits,
        ...(joined && { undoWithPrevious: true as const }),
      }),
    );
  /** 글자의 너비를 높이로 나눈 값. */
  function wideOf(letter: string, font: string): number {
    const context = root.ownerDocument.createElement('canvas').getContext('2d');
    if (!context) return 1;
    context.font = `100px ${font ? JSON.stringify(font) + ', ' : ''}serif`;
    return Math.min(1.2, Math.max(0.35, context.measureText(letter).width / 100));
  }

  async function apply(place: { section: number; paragraph: number }, look: Look | null) {
    if (busy) return;
    busy = true;
    try {
      const own = dropCapSource(content(), place);
      if (!own) return options.onStatus('문단의 첫 글자를 찾지 못했습니다.');
      if (!look) {
        const back = dropCapRemoval(content(), place);
        const ok = back === null || done(await edit([back], false));
        await options.moveCaret({ ...place, unit: own.unit }).catch(() => {});
        return options.onStatus(
          ok ? '문단 첫 글자 장식을 없앴습니다.' : '장식을 없애지 못했습니다.',
        );
      }
      const first = dropCapEdits(content(), place, {
        ...look,
        wide: wideOf(own.letter, look.font),
      });
      if (!first || !done(await edit(first.edits, false)))
        return options.onStatus('이 문단에는 첫 글자 장식을 넣을 수 없습니다.');
      const undo = takesBack(editor);
      const text = dropCapText(content(), place, { ...first, ...look });
      if (!text || !done(await edit(text.edits, true))) {
        await undo();
        return options.onStatus('첫 글자를 글상자에 넣지 못했습니다.');
      }
      const face = { name: look.font };
      const formatted = await sendFresh(editor, () => {
        const state = editor.getEditorState();
        return editor.dispatchCommand(FORMAT_TEXT_RANGES_COMMAND, {
          schemaVersion: 1,
          ranges: [
            {
              section: place.section,
              paragraph: text.paragraph,
              startUnit: 0,
              endUnit: first.letter.length,
            },
          ],
          patch: {
            character: {
              size: first.size,
              ...(look.font && {
                fonts: Object.fromEntries(languages.map((language) => [language, face])),
              }),
            },
            paragraph: {
              alignment: 'CENTER',
              spacing: { kind: 'percent', value: 100 },
              margins: { left: 0, right: 0, indent: 0, before: 0, after: 0 },
            },
          },
          undoWithPrevious: true,
          layoutToken: state.token,
          stateVersion: state.stateVersion,
        });
      });
      options.onStatus(
        done(formatted)
          ? '문단 첫 글자를 장식했습니다.'
          : '첫 글자를 글상자에 넣었지만 크기를 바꾸지 못했습니다.',
      );
      await options.moveCaret({ ...place, unit: first.unit + 1 }).catch(() => {});
    } catch (error) {
      options.onStatus(`장식하지 못했습니다. (${error instanceof Error ? error.message : error})`);
    } finally {
      busy = false;
      options.onClose();
    }
  }

  function open() {
    if (dialog || busy || !options.presentation().enabled) return;
    if (root.querySelector('dialog:modal')) return options.onStatus('열린 창을 먼저 닫아주세요.');
    const caret = (editor.getEditorState() as { selection?: SelectionTarget | null }).selection;
    const place = caret && { section: caret.section, paragraph: caret.paragraph };
    const own = place && dropCapSource(content(), place);
    if (!place || !own) return options.onStatus('본문에서 글자로 시작하는 문단에 커서를 놓으세요.');
    const doc = root.ownerDocument;
    const dismiss = () => {
      close();
      options.onClose();
    };
    const view = createDialogLayer(root, {
      role: 'drop-cap-dialog',
      title: '문단 첫 글자 장식',
      mode: 'modal',
      onDismiss: dismiss,
    });
    dialog = view;
    const fields = doc.createElement('div');
    fields.className = 'hwp-dialog-fields';
    const add = <T extends HTMLElement>(title: string, field: T): T => {
      const label = doc.createElement('label');
      label.append(`${title} `, field);
      fields.append(label);
      return field;
    };
    const choice = (title: string, names: Readonly<Record<string, string>>, value: string) => {
      const field = doc.createElement('select');
      for (const [key, text] of Object.entries(names)) {
        const option = doc.createElement('option');
        option.value = key;
        option.textContent = text;
        field.append(option);
      }
      field.value = value;
      return add(title, field);
    };
    const color = (title: string, value: string) => {
      const field = doc.createElement('input');
      field.type = 'color';
      field.value = value;
      return add(title, field);
    };
    const style = choice('모양', styles, own.made ? own.style! : 'double');
    const font = choice(
      '글꼴',
      { '': '문단과 같게', ...Object.fromEntries(fonts.map((name) => [name, name])) },
      '',
    );
    const line = choice('선', { none: '없음', solid: '실선' }, own.line ? 'solid' : 'none');
    const lineColor = color('선 색', own.line ?? '#000000');
    const fill = choice('면', { none: '색 없음', solid: '색' }, own.fill ? 'solid' : 'none');
    const fillColor = color('면 색', own.fill ?? '#dbe7f5');
    const gap = doc.createElement('input');
    Object.assign(gap, { type: 'number', min: '0', max: '30', step: '0.1' });
    gap.value = String(Math.round(((own.gap ?? 850) / MM) * 10) / 10);
    add('본문과의 간격 (mm)', gap);
    lineColor.addEventListener('input', () => {
      line.value = 'solid';
    });
    fillColor.addEventListener('input', () => {
      fill.value = 'solid';
    });
    const enable = () => {
      for (const field of [font, line, lineColor, fill, fillColor, gap])
        field.disabled = style.value === 'none';
    };
    style.addEventListener('change', enable);
    enable();
    view.body.append(fields);
    const button = (text: string, press: () => void) => {
      const element = doc.createElement('button');
      element.type = 'button';
      element.textContent = text;
      element.addEventListener('click', press);
      return element;
    };
    const set = button('설정', () => {
      if (!gap.validity.valid && !gap.validity.stepMismatch) return gap.focus();
      const look =
        style.value === 'none'
          ? null
          : {
              style: style.value as DropCapStyle,
              font: font.value,
              line: line.value === 'solid' ? lineColor.value : null,
              fill: fill.value === 'solid' ? fillColor.value : null,
              gap: Math.round(Number(gap.value) * MM),
            };
      close();
      void apply(place, look);
    });
    view.footer.append(set, button('취소', dismiss));
    view.setDefaultButton(set);
    view.show(style);
  }
  return { open, presentation: options.presentation, dispose: close };
}
