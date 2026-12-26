import './dialog-layer.css';
export interface DialogLayerOptions {
  role: string;
  title: string;
  mode: 'modeless' | 'modal';
  onDismiss: () => void;
}
const submitsOnEnter = (field: HTMLInputElement) =>
  field.tagName === 'SELECT' ||
  (field.tagName === 'INPUT' && !['button', 'color', 'file', 'image'].includes(field.type));
/** Common window lifecycle. Modeless search never makes the document inert or traps focus. */
export function createDialogLayer(root: HTMLElement, options: DialogLayerOptions) {
  const doc = root.ownerDocument,
    element = doc.createElement('dialog'),
    header = doc.createElement('header'),
    title = doc.createElement('h2'),
    dismiss = doc.createElement('button'),
    body = doc.createElement('div'),
    footer = doc.createElement('footer');
  let defaultButton: HTMLButtonElement | undefined;
  element.className = 'hwp-dialog-layer';
  element.dataset.role = options.role;
  element.dataset.mode = options.mode;
  element.setAttribute('aria-label', options.title);
  element.setAttribute('aria-modal', String(options.mode === 'modal'));
  header.className = 'hwp-dialog-header';
  header.dataset.role = 'dialog-titlebar';
  title.textContent = options.title;
  dismiss.type = 'button';
  dismiss.className = 'hwp-dialog-dismiss';
  dismiss.textContent = '×';
  dismiss.setAttribute('aria-label', '창 닫기');
  dismiss.dataset.role = 'dialog-dismiss';
  body.className = 'hwp-dialog-body';
  footer.className = 'hwp-dialog-footer';
  header.append(title, dismiss);
  element.append(header, body, footer);
  let disposed = false,
    drag: { id: number; x: number; y: number; left: number; top: number } | undefined;
  const removals: (() => void)[] = [];
  const listen = (node: EventTarget, type: string, handler: (event: any) => void) => {
    node.addEventListener(type, handler);
    removals.push(() => node.removeEventListener(type, handler));
  };
  const stopDrag = () => {
    if (drag) {
      if (header.hasPointerCapture?.(drag.id)) header.releasePointerCapture(drag.id);
      drag = undefined;
    }
  };
  listen(dismiss, 'click', () => {
    if (!disposed) options.onDismiss();
  });
  // 창을 열면 첫 칸의 값이 선택되어, 치는 값이 그 자리에 들어간다. 누른 칸은 누른 자리를 지킨다.
  let pressed = false;
  listen(element, 'pointerdown', () => {
    pressed = true;
  });
  for (const type of ['pointerup', 'pointercancel', 'keydown'])
    listen(element, type, () => {
      pressed = false;
    });
  listen(element, 'focusin', (event: FocusEvent) => {
    const field = event.target as HTMLInputElement;
    if (!pressed && field.tagName === 'INPUT' && ['text', 'number', 'search'].includes(field.type))
      field.select?.();
  });
  listen(element, 'cancel', (event: Event) => {
    if (event.target !== element) return;
    event.preventDefault();
    if (!disposed) options.onDismiss();
  });
  listen(element, 'keydown', (event: KeyboardEvent) => {
    if (event.isComposing || event.keyCode === 229) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      stopDrag();
      options.onDismiss();
      return;
    }
    if (event.key === 'Enter') {
      const field = event.target as HTMLInputElement;
      if (!defaultButton || event.defaultPrevented || event.repeat || !submitsOnEnter(field))
        return;
      event.preventDefault();
      // Leaving the field first commits its value, as clicking the button would.
      defaultButton.focus();
      if (!defaultButton.disabled) defaultButton.click();
      if (!disposed && element.open && !field.disabled) field.focus();
      return;
    }
    if (options.mode !== 'modal' || event.key !== 'Tab') return;
    const items = [
      ...element.querySelectorAll<HTMLElement>(
        'button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex="0"]',
      ),
    ].filter((node) => !node.hidden && node.getClientRects().length > 0);
    if (!items.length) {
      event.preventDefault();
      element.focus();
      return;
    }
    const first = items[0],
      last = items[items.length - 1];
    if (event.shiftKey && (doc.activeElement === first || doc.activeElement === element)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && doc.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });
  listen(header, 'pointerdown', (event: PointerEvent) => {
    if (disposed || event.button !== 0 || (event.target as Element)?.closest?.('button')) return;
    const rect = element.getBoundingClientRect();
    drag = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      left: rect.left,
      top: rect.top,
    };
    event.preventDefault();
    header.setPointerCapture?.(event.pointerId);
  });
  listen(header, 'pointermove', (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.id) return;
    const rect = element.getBoundingClientRect(),
      win = doc.defaultView;
    const left = Math.max(
      8,
      Math.min((win?.innerWidth ?? 1024) - rect.width - 8, drag.left + event.clientX - drag.x),
    );
    const top = Math.max(
      8,
      Math.min((win?.innerHeight ?? 768) - rect.height - 8, drag.top + event.clientY - drag.y),
    );
    element.style.inset = 'auto';
    element.style.margin = '0';
    element.style.left = left + 'px';
    element.style.top = top + 'px';
  });
  // A dragged window uses pixel offsets; recentering CSS no longer follows viewport resize.
  const clampToViewport = () => {
    if (disposed || !element.open || !element.style.left) return;
    const win = doc.defaultView,
      rect = element.getBoundingClientRect();
    if (!win) return;
    const left = Math.max(8, Math.min(Math.max(8, win.innerWidth - rect.width - 8), rect.left));
    const top = Math.max(8, Math.min(Math.max(8, win.innerHeight - rect.height - 8), rect.top));
    element.style.left = left + 'px';
    element.style.top = top + 'px';
  };
  if (doc.defaultView) listen(doc.defaultView, 'resize', clampToViewport);
  listen(header, 'pointerup', stopDrag);
  listen(header, 'pointercancel', stopDrag);
  listen(header, 'lostpointercapture', () => {
    drag = undefined;
  });
  return {
    element,
    body,
    footer,
    /** Enter in a field or a list presses this button. Text areas and buttons keep their own Enter. */
    setDefaultButton(button: HTMLButtonElement) {
      defaultButton = button;
    },
    setTitle(value: string) {
      title.textContent = value;
      element.setAttribute('aria-label', value);
    },
    show(focus?: HTMLElement, beforeOpen?: (element: HTMLDialogElement) => void) {
      if (disposed) return;
      if (!element.parentElement) root.append(element);
      if (!element.open) {
        beforeOpen?.(element);
        if (options.mode === 'modal') element.showModal();
        else element.show();
      }
      focus?.focus();
    },
    /** For a window that fills in its fields after it opened: from the title bar to the first one. */
    focusFirstField() {
      const now = doc.activeElement;
      if (disposed || (now && now !== dismiss && now !== element && element.contains(now))) return;
      body
        .querySelector<HTMLElement>(
          'input:not(:disabled),select:not(:disabled),textarea:not(:disabled)',
        )
        ?.focus();
    },
    /** Out of the way while its edit runs, so that what is typed next goes to the document. */
    setAside(aside: boolean) {
      if (disposed || aside === !element.open) return;
      if (aside) element.close();
      else if (options.mode === 'modal') element.showModal();
      else element.show();
    },
    destroy() {
      if (disposed) return;
      disposed = true;
      stopDrag();
      for (const remove of removals.splice(0)) remove();
      if (element.open) element.close();
      element.remove();
    },
  };
}
