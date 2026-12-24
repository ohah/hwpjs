import { DEMO_COMMAND_REGISTRY } from './command-support.ts';
import { createDialogLayer } from './dialog-layer.ts';
export type NewDocumentFormat = 'hwp5' | 'hwpx';
export function newDocumentName(format: NewDocumentFormat): string {
  return format === 'hwp5' ? '새문서.hwp' : '새문서.hwpx';
}
/** HWPX is the initial choice; Escape, close and replacement all cancel. */
export function askNewDocumentFormat(
  root: HTMLElement,
  signal: AbortSignal,
): Promise<NewDocumentFormat | undefined> {
  if (signal.aborted) return Promise.resolve(undefined);
  const doc = root.ownerDocument,
    layer = createDialogLayer(root, {
      role: 'new-document-dialog',
      title: DEMO_COMMAND_REGISTRY['new-document'].label,
      mode: 'modal',
      onDismiss: () => finish(),
    });
  let finish: (format?: NewDocumentFormat) => void = () => {};
  const label = doc.createElement('label'),
    select = doc.createElement('select');
  layer.body.className += ' hwp-dialog-fields';
  label.textContent = '문서 형식';
  select.dataset.role = 'new-document-format';
  for (const [value, text] of [
    ['hwpx', 'HWPX (.hwpx)'],
    ['hwp5', 'HWP 5.0 (.hwp)'],
  ]) {
    const option = doc.createElement('option');
    option.value = value;
    option.textContent = text;
    select.append(option);
  }
  select.value = 'hwpx';
  label.append(select);
  const accept = doc.createElement('button'),
    cancel = doc.createElement('button');
  accept.type = cancel.type = 'button';
  accept.dataset.role = 'create-new-document';
  cancel.dataset.role = 'cancel-new-document';
  accept.textContent = '만들기';
  cancel.textContent = '취소';
  layer.body.append(label);
  layer.footer.append(accept, cancel);
  return new Promise((resolve) => {
    let settled = false;
    finish = (format) => {
      if (settled) return;
      settled = true;
      signal.removeEventListener('abort', aborted);
      layer.destroy();
      resolve(format);
    };
    const aborted = () => finish();
    signal.addEventListener('abort', aborted, { once: true });
    const create = () => finish(select.value === 'hwp5' ? 'hwp5' : 'hwpx');
    accept.addEventListener('click', create);
    cancel.addEventListener('click', () => finish());
    select.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || event.repeat) return;
      event.preventDefault();
      create();
    });
    layer.element.addEventListener('close', () => finish());
    layer.show(select);
  });
}
