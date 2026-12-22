import type { createHwpxDrawingOutlineStyleEditor, HeadlessEditor, StateToken } from '@hwpjs/core';
import { createDialogLayer } from './dialog-layer.ts';

type StylePort = ReturnType<typeof createHwpxDrawingOutlineStyleEditor>;
type StyleCapture = Awaited<ReturnType<StylePort['capture']>>;
export type DrawingOutlineStyleSelection = Readonly<{
  format: 'hwp5' | 'hwpx';
  token: StateToken;
  target: Parameters<StylePort['capture']>[0];
  current(): boolean;
}>;

type Style = StyleCapture['style'];
const styles = {
  solid: '실선',
  dash: '파선',
  dot: '점선',
  'dash-dot': '일점쇄선',
  'dash-dot-dot': '이점쇄선',
} as const satisfies Record<Style, string>;

export function createDrawingOutlineStyleTool(options: {
  root: HTMLElement;
  editor: Pick<HeadlessEditor, 'getEditorState' | 'registerStateListener'>;
  ports: Readonly<Record<DrawingOutlineStyleSelection['format'], StylePort>>;
  onClose(): void;
  dialog?: typeof createDialogLayer;
}) {
  const { root, editor, ports } = options;
  const createDialog = options.dialog ?? createDialogLayer;
  let close: (() => void) | undefined;

  function open(selected: DrawingOutlineStyleSelection, ownerCurrent: () => boolean) {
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
      applying = false;
    let capture: StyleCapture | undefined;
    const current = () =>
      active && ownerCurrent() && selected.current() && editor.getEditorState() === state;
    const release = (value: StyleCapture) => {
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
      role: 'drawing-outline-style',
      title: '윤곽선 스타일',
      mode: 'modal',
      onDismiss: () => {
        if (!applying) dismiss();
      },
    });
    const doc = root.ownerDocument;
    const field = doc.createElement('select');
    const label = doc.createElement('label');
    const status = doc.createElement('p');
    const apply = doc.createElement('button');
    const cancel = doc.createElement('button');
    label.textContent = '선 스타일';
    for (const [value, text] of Object.entries(styles)) {
      const option = doc.createElement('option');
      option.value = value;
      option.textContent = text;
      field.append(option);
    }
    field.dataset.role = 'drawing-outline-style-value';
    field.disabled = true;
    label.append(field);
    status.setAttribute('role', 'status');
    status.textContent = '현재 선의 스타일을 확인하고 있습니다.';
    apply.type = cancel.type = 'button';
    apply.textContent = '스타일 적용';
    apply.dataset.role = 'apply-drawing-outline-style';
    cancel.textContent = '취소';
    layer.body.append(label, status);
    layer.footer.append(cancel, apply);
    layer.setDefaultButton(apply);

    const value = () => (Object.hasOwn(styles, field.value) ? (field.value as Style) : null);
    const refresh = () => {
      const ready = !!capture && current() && port.current(capture);
      const next = value();
      field.disabled = !ready || applying;
      apply.disabled = !ready || applying || next === null || next === capture?.style;
      cancel.disabled = applying;
    };
    const unsubscribe = editor.registerStateListener(() => {
      if (!current() && !applying) dismiss();
    });
    close = dismiss;
    field.addEventListener('change', refresh);
    cancel.addEventListener('click', () => {
      if (!applying) dismiss();
    });
    apply.addEventListener('click', async () => {
      const owned = capture,
        style = value();
      if (!owned || style === null || apply.disabled || !current() || !port.current(owned)) return;
      applying = true;
      refresh();
      try {
        const result = await port.apply(owned, { expectedStyle: owned.style, style });
        if (!active) return;
        if (
          result.status === 'committed-with-snapshot' ||
          result.status === 'known-no-op' ||
          !current()
        )
          dismiss();
        else status.textContent = '스타일을 적용하지 못했습니다. 선을 다시 선택하세요.';
      } catch {
        if (active) status.textContent = '스타일을 확인하지 못했습니다. 선을 다시 선택하세요.';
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
        field.value = owned.style;
        status.textContent = '';
        refresh();
        field.focus();
      } catch {
        if (current()) status.textContent = '현재 선의 스타일을 확인할 수 없습니다.';
        else if (active) dismiss();
      }
    })();
  }

  return {
    available: (format: DrawingOutlineStyleSelection['format']) => ports[format].available(),
    open,
    dispose: () => close?.(),
  };
}
