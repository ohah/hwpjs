import type { HeadlessEditor, ParagraphStyleInsertValues } from '@hwpjs/core';
import { createDialogLayer } from './dialog-layer.ts';
import { createParagraphShapeApi, type ParagraphShapeCoreApi } from './paragraph-shape-api.ts';
import type { SurfaceFormattingHost } from './surface-formatting-port.ts';
import type { DefineParagraph } from './definition-tools.ts';
import './paragraph-style.css';

const field = 'paragraph.style';
const reasons: Readonly<Record<string, string>> = {
  MissingSelection: '스타일을 바꿀 문단에 커서를 놓으세요.',
  ParagraphStylesUnavailable: '이 문서에는 적용할 수 있는 스타일이 없습니다.',
  StaleParagraphStyle: '문서나 선택이 바뀌었습니다. 창을 닫고 다시 여세요.',
  ProtectedFormattingOwner: '보호된 문단의 스타일은 바꿀 수 없습니다.',
};
const reasonOf = (error: unknown) =>
  reasons[error instanceof Error ? error.message : String(error)] ??
  '현재 문단에는 스타일을 적용할 수 없습니다.';

/** 문단 스타일을 고르는 창. 스타일은 문단 모양과 문단 전체의 글자 모양을 함께 바꾼다. */
export function createParagraphStyleTool(options: {
  root: HTMLElement;
  editor: HeadlessEditor;
  core: ParagraphShapeCoreApi;
  getHost(): SurfaceFormattingHost | undefined;
  /** 지금 문단의 모양으로 스타일을 만들거나 바꾼다. */
  define: DefineParagraph;
  onClose(): void;
  onStatus(message: string): void;
  onPresentationChange(): void;
}) {
  const { root, editor } = options;
  const api = createParagraphShapeApi(editor, options.core, options.getHost);
  let disposed = false;
  let close: (() => void) | undefined;

  async function read() {
    const state = editor.getEditorState();
    const target = api.target(state);
    if (state.status !== 'ready' || !target) throw Error('MissingSelection');
    const capabilities = await api.capabilities({ token: state.token });
    const styles = capabilities.atomic ? (capabilities.styles ?? []) : [];
    if (!styles.length) throw Error('ParagraphStylesUnavailable');
    const { observations } = await api.query(target, { fields: [field] });
    if (disposed || editor.getEditorState() !== state) throw Error('StaleParagraphStyle');
    const observed = observations.aggregate[field];
    return { state, target, styles, current: observed?.state === 'known' ? observed.value : null };
  }
  async function open() {
    if (disposed || close || root.ownerDocument.querySelector('dialog:modal')) return;
    let captured: Awaited<ReturnType<typeof read>>;
    try {
      captured = await read();
    } catch (error) {
      options.onStatus(reasonOf(error));
      return;
    }
    const { state, target, styles, current } = captured;
    const doc = root.ownerDocument;
    const layer = createDialogLayer(root, {
      role: 'paragraph-style-dialog',
      title: '스타일',
      mode: 'modal',
      onDismiss: () => close?.(),
    });
    close = () => {
      close = undefined;
      layer.destroy();
      if (disposed) return;
      options.onClose();
      options.onPresentationChange();
    };
    const label = doc.createElement('label');
    label.className = 'hwp-paragraph-style-list';
    const list = doc.createElement('select');
    list.size = 12;
    list.dataset.role = 'paragraph-style-list';
    for (const style of styles) {
      const option = doc.createElement('option');
      option.value = String(style.id);
      option.textContent = style.id === current ? `${style.name} (현재)` : style.name;
      option.selected = style.id === current;
      list.append(option);
    }
    label.append('스타일 목록', list);
    const note = doc.createElement('p');
    note.className = 'hwp-paragraph-style-note';
    note.textContent = '문단 모양과 문단 전체의 글자 모양이 스타일에 정한 대로 바뀝니다.';
    const status = doc.createElement('p');
    status.setAttribute('role', 'status');
    status.dataset.role = 'paragraph-style-status';
    const nameLabel = doc.createElement('label');
    nameLabel.className = 'hwp-paragraph-style-name';
    const nameField = doc.createElement('input');
    Object.assign(nameField, { type: 'text', maxLength: 80, placeholder: '새 이름' });
    nameField.dataset.role = 'paragraph-style-name';
    const add = doc.createElement('button');
    const update = doc.createElement('button');
    add.type = update.type = 'button';
    add.textContent = '지금 모양으로 새 스타일';
    add.dataset.role = 'paragraph-style-add';
    update.textContent = '고른 스타일을 지금 모양으로 바꾸기';
    update.dataset.role = 'paragraph-style-update';
    const rename = doc.createElement('button');
    const remove = doc.createElement('button');
    rename.type = remove.type = 'button';
    rename.textContent = '고른 스타일 이름 바꾸기';
    rename.dataset.role = 'paragraph-style-rename';
    remove.textContent = '고른 스타일 지우기';
    remove.dataset.role = 'paragraph-style-remove';
    const make = doc.createElement('div');
    make.className = 'hwp-paragraph-style-make';
    nameLabel.append('스타일 이름', nameField);
    make.append(nameLabel, add, rename, update, remove);
    layer.body.append(label, note, make, status);
    const button = (text: string, role: string) => {
      const element = doc.createElement('button');
      element.type = 'button';
      element.textContent = text;
      element.dataset.role = role;
      layer.footer.append(element);
      return element;
    };
    const apply = button('적용', 'paragraph-style-apply');
    button('취소', 'paragraph-style-cancel').addEventListener('click', () => close?.());
    let busy = false;
    const run = async () => {
      const style = Number(list.value);
      if (busy || list.value === '') return;
      busy = apply.disabled = true;
      try {
        if (editor.getEditorState() !== state) throw Error('StaleParagraphStyle');
        const result = await api.dispatch(api.command, {
          target,
          selectionVersion: state.stateVersion,
          patch: { paragraph: { style } },
        });
        if (result.error) throw Error(result.error);
        close?.();
        const { name } = styles.find((item) => item.id === style)!;
        options.onStatus(`‘${name}’ 스타일을 적용했습니다.`);
      } catch (error) {
        status.textContent = reasonOf(error);
        busy = apply.disabled = false;
      }
    };
    const define = async (value: ParagraphStyleInsertValues, done: string) => {
      if (busy) return;
      if (editor.getEditorState() !== state) {
        status.textContent = reasonOf(Error('StaleParagraphStyle'));
        return;
      }
      busy = true;
      close?.();
      await options.define(() => ({ kind: 'paragraph-style', paragraphStyle: value }), done);
      // 편집하는 동안 화면이 잠겨 초점을 잃는다.
      if (!disposed) options.onClose();
    };
    const newName = (): string | null => {
      const name = nameField.value.trim();
      if (name && !styles.some((style) => style.name === name)) return name;
      status.textContent = name
        ? `‘${name}’ 스타일이 이미 있습니다. 다른 이름을 적어 주세요.`
        : '이름을 적어 주세요.';
      nameField.focus();
      return null;
    };
    const chosenStyle = () => {
      const chosen = styles.find((style) => String(style.id) === list.value);
      if (!chosen) status.textContent = '바꿀 스타일을 목록에서 고르세요.';
      return chosen;
    };
    add.addEventListener('click', () => {
      const name = newName();
      if (name) void define({ name }, `‘${name}’ 스타일을 만들어 지금 문단에 적용했습니다.`);
    });
    rename.addEventListener('click', () => {
      const chosen = chosenStyle();
      const name = chosen && newName();
      if (name)
        void define(
          { id: chosen.id, name },
          `‘${chosen.name}’ 스타일의 이름을 ‘${name}’(으)로 바꿨습니다.`,
        );
    });
    remove.addEventListener('click', () => {
      const chosen = chosenStyle();
      if (!chosen) return;
      if (chosen.id === styles[0].id)
        status.textContent = `‘${chosen.name}’은(는) 문서의 기본 스타일이라 지울 수 없습니다.`;
      else
        void define(
          { id: chosen.id, remove: true },
          `‘${chosen.name}’ 스타일을 지웠습니다. 쓰던 문단은 ‘${styles[0].name}’이(가) 됐습니다.`,
        );
    });
    nameField.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || event.isComposing) return;
      event.preventDefault();
      add.click();
    });
    update.addEventListener('click', () => {
      const chosen = chosenStyle();
      if (chosen)
        void define({ id: chosen.id }, `‘${chosen.name}’ 스타일을 지금 문단 모양으로 바꿨습니다.`);
    });
    apply.addEventListener('click', () => void run());
    list.addEventListener('dblclick', () => void run());
    list.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || event.isComposing) return;
      event.preventDefault();
      void run();
    });
    layer.element.classList.add('hwp-paragraph-style-dialog');
    layer.show(list);
    options.onPresentationChange();
  }
  return {
    open,
    dispose() {
      disposed = true;
      close?.();
    },
  };
}
