import {
  captureHyperlinkOption,
  checkedHyperlinkUrl,
  type EditorState,
  type HyperlinkCapture,
  type HyperlinkOption,
} from '@hwpjs/core';
import { createDialogLayer } from './dialog-layer.ts';

/** An address typed without its scheme, as people read it out, is a web address. */
const withScheme = (value: string) =>
  value.includes('://') || /^[a-z][a-z0-9+.-]*:\D/i.test(value) ? value : `https://${value}`;

export interface HyperlinkCommands {
  /** Return the exact operation and physical owner admitted for this selection and revision. */
  option(state: EditorState): HyperlinkOption | null;
  canDiscover?(): boolean;
  discover?(): Promise<HyperlinkOption | null>;
  /** Implementations must carry the capture's revision and target witnesses to Native. */
  apply(capture: HyperlinkCapture, url: string): Promise<void>;
  /** Take the selected link away and keep its text. */
  remove?(capture: HyperlinkCapture): Promise<void>;
}

export function createHyperlinkTool(options: {
  root: HTMLElement;
  state(): EditorState;
  commands?: HyperlinkCommands;
  onStatus(message: string): void;
  onClose(): void;
}) {
  let dialog: ReturnType<typeof createDialogLayer> | undefined;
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
    const open = dialog;
    dialog = undefined;
    open?.destroy();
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

      const dismiss = () => {
        close();
        options.onClose();
      };
      const editing = activeCapture.operation === 'retarget';
      const view = createDialogLayer(options.root, {
        role: 'hyperlink-dialog',
        title: editing ? '하이퍼링크 주소 변경' : '하이퍼링크 삽입',
        mode: 'modal',
        onDismiss: dismiss,
      });
      const label = options.root.ownerDocument.createElement('label');
      const input = options.root.ownerDocument.createElement('input');
      const apply = options.root.ownerDocument.createElement('button');
      const cancel = options.root.ownerDocument.createElement('button');
      const status = options.root.ownerDocument.createElement('p');
      label.textContent = '웹 주소 ';
      label.dataset.wide = '';
      input.type = 'text';
      input.inputMode = 'url';
      input.placeholder = 'https://';
      input.value = editing ? activeCapture.target.url : '';
      apply.textContent = '적용';
      cancel.textContent = '취소';
      apply.type = cancel.type = 'button';
      status.setAttribute('role', 'status');
      label.append(input);
      view.body.className += ' hwp-dialog-fields';
      view.body.append(label, status);
      if (editing && commands.remove) {
        const erase = options.root.ownerDocument.createElement('button');
        erase.type = 'button';
        erase.textContent = '링크 지우기';
        erase.addEventListener('click', () =>
          run(() => commands.remove!(activeCapture), '하이퍼링크를 지우지 못했습니다.'),
        );
        view.footer.append(erase);
      }
      view.footer.append(apply, cancel);
      view.setDefaultButton(apply);
      dialog = view;
      cancel.addEventListener('click', dismiss);
      async function run(edit: () => Promise<void>, failure: string) {
        if (pending || dialog !== view) return;
        if (state !== options.state()) {
          apply.disabled = true;
          status.textContent = '문서 또는 선택이 바뀌었습니다. 창을 다시 열어주세요.';
          return;
        }
        pending = apply.disabled = true;
        try {
          await edit();
          if (dialog === view) dismiss();
        } catch {
          if (dialog === view) status.textContent = failure;
          else if (!disposed) options.onStatus(failure);
        } finally {
          pending = apply.disabled = false;
        }
      }
      apply.addEventListener('click', async () => {
        if (pending || dialog !== view) return;
        let url: string;
        try {
          url = checkedHyperlinkUrl(withScheme(input.value.trim()));
        } catch {
          status.textContent = '올바른 HTTP 또는 HTTPS 주소를 입력하세요.';
          return;
        }
        if (activeCapture.operation === 'retarget' && url === activeCapture.target.url) {
          dismiss();
          return;
        }
        await run(() => commands.apply(activeCapture, url), '하이퍼링크를 적용하지 못했습니다.');
      });
      view.show(input);
      input.select();
    },
    dispose() {
      disposed = true;
      close();
    },
  };
}
