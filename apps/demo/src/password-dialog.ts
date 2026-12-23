import { createDialogLayer } from './dialog-layer.ts';
import './message-dialog.css';

/** Keep the password only in this short-lived input and the caller's unlock request. */
export function askDocumentPassword(
  root: HTMLElement,
  signal: AbortSignal,
  message?: string,
): Promise<string | undefined> {
  if (signal.aborted) return Promise.resolve(undefined);
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value?: string) => {
      if (settled) return;
      settled = true;
      input.value = '';
      signal.removeEventListener('abort', aborted);
      layer.destroy();
      resolve(value);
    };
    const aborted = () => finish();
    const layer = createDialogLayer(root, {
      role: 'document-password',
      title: '문서 암호',
      mode: 'modal',
      onDismiss: aborted,
    });
    const doc = root.ownerDocument,
      label = doc.createElement('label'),
      input = doc.createElement('input'),
      submit = doc.createElement('button'),
      cancel = doc.createElement('button');
    layer.element.classList.add('hwp-message-dialog');
    label.textContent = '암호 ';
    input.type = 'password';
    input.autocomplete = 'off';
    input.setAttribute('aria-label', '문서 암호');
    label.append(input);
    submit.type = cancel.type = 'button';
    submit.textContent = '문서 열기';
    submit.disabled = true;
    cancel.textContent = '취소';
    if (message) {
      const error = doc.createElement('p');
      error.setAttribute('role', 'alert');
      error.textContent = message;
      layer.body.append(error);
    }
    layer.body.append(label);
    layer.footer.append(submit, cancel);
    layer.setDefaultButton(submit);
    signal.addEventListener('abort', aborted, { once: true });
    input.addEventListener('input', () => (submit.disabled = input.value === ''));
    submit.addEventListener('click', () => finish(input.value));
    cancel.addEventListener('click', () => finish());
    layer.show(input);
  });
}
