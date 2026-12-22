import type { HeadlessEditor, StateToken } from '@hwpjs/core';
// @ts-ignore Shared exact RGB parser.
import { parseCharacterColor } from '../../../js/character-color-args.mjs';
import { createDialogLayer } from './dialog-layer.ts';

export type ObjectColorSelection<Target> = Readonly<{
  token: StateToken;
  target: Target;
  current(): boolean;
}>;

type Port<Target, Capture> = {
  available(): boolean;
  capture(target: Target, token: StateToken, current: () => boolean): Promise<Capture>;
  current(capture: Capture): boolean;
  apply(
    capture: Capture,
    change: { expectedColorRgb: number; colorRgb: number },
  ): Promise<{ status: string }>;
  release(capture: Capture): Promise<unknown>;
};

export type ObjectColorToolOptions<
  Target,
  Capture,
  Selection extends ObjectColorSelection<Target>,
> = {
  root: HTMLElement;
  editor: Pick<HeadlessEditor, 'getEditorState' | 'registerStateListener'>;
  onClose: () => void;
  port: Port<Target, Capture>;
  dialog?: typeof createDialogLayer;
  role(selection: Selection): string;
  title: string;
  subject: string;
  fieldLabel: string;
  fieldPrefix: string;
};
export function createObjectColorTool<
  Target,
  Capture extends { readonly colorRgb: number },
  Selection extends ObjectColorSelection<Target>,
>(options: ObjectColorToolOptions<Target, Capture, Selection>) {
  const { root, editor, onClose } = options;
  const { port } = options;
  const createDialog = options.dialog ?? createDialogLayer;
  let close: (() => void) | undefined;

  function open(selection: Selection, ownerCurrent: () => boolean) {
    if (close || !port.available() || !ownerCurrent() || !selection.current()) return;
    const state = editor.getEditorState();
    const token = selection.token;
    if (
      state.token.editorId !== token.editorId ||
      state.token.documentId !== token.documentId ||
      state.token.generation !== token.generation ||
      state.token.operationRevision !== token.operationRevision ||
      state.token.viewRevision !== token.viewRevision
    )
      return;

    let active = true;
    let busy = true;
    let applying = false;
    let composing = false;
    let capture: Capture | undefined;
    const current = () =>
      active && ownerCurrent() && selection.current() && editor.getEditorState() === state;
    const release = (owned: Capture) => {
      void port.release(owned).catch(() => {});
    };
    const dismiss = () => {
      if (!active) return;
      active = false;
      close = undefined;
      unsubscribe();
      layer.destroy();
      if (capture) release(capture);
      capture = undefined;
      if (ownerCurrent()) onClose();
    };
    const layer = createDialog(root, {
      role: options.role(selection),
      title: options.title,
      mode: 'modal',
      onDismiss: () => {
        if (!applying) dismiss();
      },
    });
    const doc = root.ownerDocument;
    const input = doc.createElement('input');
    input.type = 'color';
    input.dataset.role = options.fieldPrefix + '-color';
    input.disabled = true;
    const label = doc.createElement('label');
    label.textContent = options.fieldLabel;
    label.append(input);
    const hex = doc.createElement('input');
    hex.type = 'text';
    hex.dataset.role = options.fieldPrefix + '-hex';
    hex.placeholder = '#RRGGBB';
    hex.maxLength = 7;
    hex.spellcheck = false;
    hex.disabled = true;
    hex.setAttribute('aria-label', options.fieldLabel + ' RGB 값');
    const status = doc.createElement('p');
    status.setAttribute('role', 'status');
    status.textContent = `현재 ${options.subject}의 색상을 확인하고 있습니다.`;
    layer.body.append(label, hex, status);
    const apply = doc.createElement('button');
    apply.type = 'button';
    apply.textContent = '적용';
    apply.disabled = true;
    const cancel = doc.createElement('button');
    cancel.type = 'button';
    cancel.textContent = '취소';
    layer.footer.append(cancel, apply);
    layer.setDefaultButton(apply);
    const color = (): number | null => parseCharacterColor(hex.value);
    const refresh = () => {
      const valid = current() && capture !== undefined && port.current(capture);
      const value = color();
      input.disabled = hex.disabled = !valid || busy;
      hex.setAttribute('aria-invalid', String(valid && !composing && value === null));
      apply.disabled = !valid || busy || composing || value === null || value === capture?.colorRgb;
    };
    const unsubscribe = editor.registerStateListener(() => {
      if (!current() && !applying) dismiss();
    });
    close = dismiss;
    const syncFromPicker = () => {
      hex.value = input.value;
      refresh();
    };
    const syncFromHex = () => {
      if (!composing && color() !== null) input.value = hex.value;
      refresh();
    };
    input.addEventListener('input', syncFromPicker);
    input.addEventListener('change', syncFromPicker);
    hex.addEventListener('input', syncFromHex);
    hex.addEventListener('compositionstart', () => {
      composing = true;
      refresh();
    });
    hex.addEventListener('compositionend', () => {
      composing = false;
      syncFromHex();
    });
    cancel.addEventListener('click', () => {
      if (!applying) dismiss();
    });
    apply.addEventListener('click', async () => {
      const owned = capture;
      const colorRgb = color();
      if (
        busy ||
        apply.disabled ||
        !owned ||
        !current() ||
        !port.current(owned) ||
        colorRgb === null
      )
        return;
      applying = busy = true;
      cancel.disabled = true;
      refresh();
      try {
        const result = await port.apply(owned, { expectedColorRgb: owned.colorRgb, colorRgb });
        if (!active) return;
        if (
          result.status === 'committed-with-snapshot' ||
          result.status === 'known-no-op' ||
          !current()
        ) {
          dismiss();
        } else {
          status.textContent = `색상을 적용하지 못했습니다. ${options.subject}을 다시 선택하세요.`;
        }
      } catch {
        if (active)
          status.textContent = `색상을 확인하지 못했습니다. ${options.subject}을 다시 선택하세요.`;
      } finally {
        if (capture === owned) {
          capture = undefined;
          release(owned);
        }
        applying = busy = false;
        cancel.disabled = false;
        if (active) refresh();
      }
    });

    layer.show(cancel);
    void (async () => {
      try {
        const owned = await port.capture(selection.target, token, current);
        if (!current() || !port.current(owned)) {
          release(owned);
          if (active) dismiss();
          return;
        }
        capture = owned;
        hex.value = input.value = '#' + owned.colorRgb.toString(16).padStart(6, '0');
        status.textContent = '';
        busy = false;
        refresh();
        hex.focus();
      } catch {
        if (current()) status.textContent = `현재 ${options.subject}의 색상을 확인할 수 없습니다.`;
        else if (active) dismiss();
      } finally {
        busy = false;
        if (active) refresh();
      }
    })();
  }

  return { available: port.available, open, dispose: () => close?.() };
}
