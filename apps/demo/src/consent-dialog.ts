import { createDialogLayer } from './dialog-layer.ts';
import './message-dialog.css';

export function askConsent(
  root: HTMLElement,
  signal: AbortSignal,
  options: {
    role: string;
    label: string;
    message: string;
    accept: string;
    acceptRole: string;
    cancelRole: string;
    /** The button that Enter presses. An answer that loses work keeps the default. */
    focus?: 'accept' | 'cancel';
  },
): Promise<boolean> {
  if (signal.aborted) return Promise.resolve(false);
  return new Promise((resolve) => {
    let settled = false;
    const finish = (accepted = false) => {
      if (settled) return;
      settled = true;
      signal.removeEventListener('abort', aborted);
      layer.destroy();
      resolve(accepted);
    };
    const aborted = () => finish();
    const layer = createDialogLayer(root, {
      role: options.role,
      title: options.label,
      mode: 'modal',
      onDismiss: aborted,
    });
    const doc = root.ownerDocument,
      message = doc.createElement('p'),
      accept = doc.createElement('button'),
      cancel = doc.createElement('button');
    layer.element.classList.add('hwp-message-dialog');
    message.textContent = options.message;
    accept.type = cancel.type = 'button';
    accept.textContent = options.accept;
    cancel.textContent = '취소';
    accept.dataset.role = options.acceptRole;
    cancel.dataset.role = options.cancelRole;
    layer.body.append(message);
    layer.footer.append(accept, cancel);
    signal.addEventListener('abort', aborted, { once: true });
    accept.addEventListener('click', () => finish(true));
    cancel.addEventListener('click', () => finish());
    layer.show(options.focus === 'accept' ? accept : cancel);
  });
}
