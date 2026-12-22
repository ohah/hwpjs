import type { createHwpxDrawingOutlineWidthEditor, HeadlessEditor, StateToken } from '@hwpjs/core';
import { createDialogLayer } from './dialog-layer.ts';

type WidthPort = ReturnType<typeof createHwpxDrawingOutlineWidthEditor>;
type WidthCapture = Awaited<ReturnType<WidthPort['capture']>>;
export type DrawingOutlineWidthSelection = Readonly<{
  format: 'hwp5' | 'hwpx';
  token: StateToken;
  target: Parameters<WidthPort['capture']>[0];
  current(): boolean;
}>;

function widthValue(text: string, maxWidth: number): number | null {
  if (!/^[0-9]{1,10}$/.test(text)) return null;
  const value = Number(text);
  return Number.isSafeInteger(value) && value > 0 && value <= maxWidth ? value : null;
}

export function createDrawingOutlineWidthTool(options: {
  root: HTMLElement;
  editor: Pick<HeadlessEditor, 'getEditorState' | 'registerStateListener'>;
  ports: Readonly<Record<DrawingOutlineWidthSelection['format'], WidthPort>>;
  onClose(): void;
  dialog?: typeof createDialogLayer;
}) {
  const { root, editor, ports } = options;
  const createDialog = options.dialog ?? createDialogLayer;
  let close: (() => void) | undefined;

  function open(selected: DrawingOutlineWidthSelection, ownerCurrent: () => boolean) {
    const port = ports[selected.format];
    if (close || !port.available() || !selected.current() || !ownerCurrent()) return;
    const state = editor.getEditorState(),
      token = selected.token;
    if (
      state.token.editorId !== token.editorId ||
      state.token.documentId !== token.documentId ||
      state.token.generation !== token.generation ||
      state.token.operationRevision !== token.operationRevision ||
      state.token.viewRevision !== token.viewRevision
    )
      return;

    let active = true,
      applying = false,
      composing = false;
    let capture: WidthCapture | undefined;
    const current = () =>
      active && ownerCurrent() && selected.current() && editor.getEditorState() === state;
    const release = (value: WidthCapture) => {
      void port.release(value).catch(() => {});
    };
    const dismiss = () => {
      if (!active) return;
      active = false;
      close = undefined;
      unsubscribe();
      layer.destroy();
      if (capture) release(capture);
      capture = undefined;
      if (ownerCurrent()) options.onClose();
    };
    const layer = createDialog(root, {
      role: 'drawing-outline-width',
      title: '윤곽선 두께',
      mode: 'modal',
      onDismiss: () => {
        if (!applying) dismiss();
      },
    });
    const doc = root.ownerDocument;
    const field = doc.createElement('input');
    const label = doc.createElement('label');
    const status = doc.createElement('p');
    const apply = doc.createElement('button');
    const cancel = doc.createElement('button');
    label.textContent = '선 두께 (HWPUNIT)';
    field.type = 'text';
    field.inputMode = 'numeric';
    field.maxLength = 10;
    field.dataset.role = 'drawing-outline-width-value';
    field.disabled = true;
    label.append(field);
    status.setAttribute('role', 'status');
    status.textContent = '현재 선의 두께를 확인하고 있습니다.';
    apply.type = cancel.type = 'button';
    apply.textContent = '두께 적용';
    apply.dataset.role = 'apply-drawing-outline-width';
    cancel.textContent = '취소';
    layer.body.append(label, status);
    layer.footer.append(cancel, apply);
    layer.setDefaultButton(apply);

    const value = () => (capture ? widthValue(field.value, capture.maxWidth) : null);
    const refresh = () => {
      const ready = !!capture && current() && port.current(capture);
      const next = value();
      field.disabled = !ready || applying;
      field.setAttribute('aria-invalid', String(ready && !composing && next === null));
      apply.disabled = !ready || applying || composing || next === null || next === capture?.width;
      cancel.disabled = applying;
    };
    const unsubscribe = editor.registerStateListener(() => {
      if (!current() && !applying) dismiss();
    });
    close = dismiss;
    field.addEventListener('input', refresh);
    field.addEventListener('compositionstart', () => {
      composing = true;
      refresh();
    });
    field.addEventListener('compositionend', () => {
      composing = false;
      refresh();
    });
    cancel.addEventListener('click', () => {
      if (!applying) dismiss();
    });
    apply.addEventListener('click', async () => {
      const owned = capture,
        width = value();
      if (!owned || width === null || apply.disabled || !current() || !port.current(owned)) return;
      applying = true;
      refresh();
      try {
        const result = await port.apply(owned, { expectedWidth: owned.width, width });
        if (!active) return;
        if (
          result.status === 'committed-with-snapshot' ||
          result.status === 'known-no-op' ||
          !current()
        )
          dismiss();
        else status.textContent = '두께를 적용하지 못했습니다. 선을 다시 선택하세요.';
      } catch {
        if (active) status.textContent = '두께를 확인하지 못했습니다. 선을 다시 선택하세요.';
      } finally {
        if (capture === owned) {
          capture = undefined;
          release(owned);
        }
        applying = false;
        if (active) refresh();
      }
    });
    refresh();
    layer.show(cancel);
    void (async () => {
      try {
        const owned = await port.capture(selected.target, token, current);
        if (!current() || !port.current(owned)) {
          release(owned);
          if (active) dismiss();
          return;
        }
        capture = owned;
        field.value = String(owned.width);
        status.textContent = `1–${owned.maxWidth} HWPUNIT 사이의 정수를 입력하세요.`;
        refresh();
        field.focus();
      } catch {
        if (current()) status.textContent = '현재 선의 두께를 확인할 수 없습니다.';
        else if (active) dismiss();
      }
    })();
  }

  return {
    available: (format: DrawingOutlineWidthSelection['format']) => ports[format].available(),
    open,
    dispose: () => close?.(),
  };
}
