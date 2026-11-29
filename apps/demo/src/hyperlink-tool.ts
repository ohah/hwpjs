import {
  captureHyperlinkOption,
  checkedHyperlinkUrl,
  type EditorState,
  type HyperlinkCapture,
  type HyperlinkOption,
} from '@hwpjs/core';

export interface HyperlinkCommands {
  /** Return the exact operation and physical owner admitted for this selection and revision. */
  option(state: EditorState): HyperlinkOption | null;
  canDiscover?(): boolean;
  discover?(): Promise<HyperlinkOption | null>;
  /** Implementations must carry the capture's revision and target witnesses to Native. */
  apply(capture: HyperlinkCapture, url: string): Promise<void>;
}

export function createHyperlinkTool(options: {
  root: HTMLElement;
  state(): EditorState;
  commands?: HyperlinkCommands;
  onStatus(message: string): void;
  onClose(): void;
}) {
  let dialog: HTMLDialogElement | undefined;
  let disposed = false;
  let pending = false;
  let resolving = false;

  function capture(state: EditorState) {
    if (disposed || pending || !options.commands) return undefined;
    try {
      const option = options.commands.option(state);
      return option ? captureHyperlinkOption(state, option) : undefined;
    } catch {
      return undefined;
    }
  }

  function close() {
    if (!dialog) return;
    dialog.remove();
    dialog = undefined;
  }

  return {
    presentation() {
      return options.commands?.canDiscover?.() || capture(options.state())
        ? { enabled: true }
        : { enabled: false, reason: '현재 문서·선택에서 하이퍼링크 편집을 사용할 수 없습니다.' };
    },
    async open() {
      if (dialog || pending || resolving || disposed || !options.commands) return;
      const commands = options.commands;
      const state = options.state();
      let captured = capture(state);
      if (commands.canDiscover?.() && commands.discover) {
        resolving = true;
        try {
          const discovered = await commands.discover();
          if (disposed || state !== options.state()) return;
          if (discovered) captured = captureHyperlinkOption(state, discovered);
        } catch {
          if (!disposed && state === options.state())
            options.onStatus('현재 선택의 하이퍼링크를 확인할 수 없습니다.');
          return;
        } finally {
          resolving = false;
        }
      }
      if (!captured) {
        options.onStatus('현재 선택에서 하이퍼링크를 편집할 수 없습니다.');
        return;
      }
      const activeCapture = captured;

      const view = options.root.ownerDocument.createElement('dialog');
      const form = options.root.ownerDocument.createElement('form');
      const title = options.root.ownerDocument.createElement('h2');
      const label = options.root.ownerDocument.createElement('label');
      const input = options.root.ownerDocument.createElement('input');
      const apply = options.root.ownerDocument.createElement('button');
      const cancel = options.root.ownerDocument.createElement('button');
      const status = options.root.ownerDocument.createElement('p');
      const editing = activeCapture.operation === 'retarget';
      title.textContent = editing ? '하이퍼링크 주소 변경' : '하이퍼링크 삽입';
      view.setAttribute('aria-label', title.textContent);
      label.textContent = '웹 주소 ';
      input.type = 'url';
      input.required = true;
      input.value = editing ? activeCapture.target.url : '';
      apply.textContent = '적용';
      apply.type = 'submit';
      cancel.textContent = '닫기';
      cancel.type = 'button';
      status.setAttribute('role', 'status');
      label.append(input);
      form.append(title, label, apply, cancel, status);
      view.append(form);
      options.root.append(view);
      dialog = view;
      const dismiss = () => {
        close();
        options.onClose();
      };
      cancel.addEventListener('click', dismiss);
      view.addEventListener('cancel', (event) => {
        event.preventDefault();
        dismiss();
      });
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (pending || dialog !== view || !options.commands) return;
        if (state !== options.state()) {
          apply.disabled = true;
          status.textContent = '문서 또는 선택이 바뀌었습니다. 창을 다시 열어주세요.';
          return;
        }
        let url: string;
        try {
          url = checkedHyperlinkUrl(input.value);
        } catch {
          status.textContent = '올바른 HTTP 또는 HTTPS 주소를 입력하세요.';
          return;
        }
        if (activeCapture.operation === 'retarget' && url === activeCapture.target.url) {
          dismiss();
          return;
        }
        pending = apply.disabled = true;
        try {
          await options.commands.apply(activeCapture, url);
          if (dialog === view) dismiss();
        } catch {
          if (dialog === view) status.textContent = '하이퍼링크를 적용하지 못했습니다.';
          else if (!disposed) options.onStatus('하이퍼링크를 적용하지 못했습니다.');
        } finally {
          pending = apply.disabled = false;
        }
      });
      view.showModal();
      input.focus();
    },
    dispose() {
      disposed = true;
      close();
    },
  };
}
