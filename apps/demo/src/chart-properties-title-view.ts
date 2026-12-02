import type { ObjectPropertiesEditGate } from './object-properties-edit-gate.ts';

export function createChartPropertiesTitleView(options: {
  body: HTMLElement;
  footer: HTMLElement;
  gate: ObjectPropertiesEditGate;
  onApply(value: string): Promise<void>;
  onChange(): void;
  rows?: number;
}) {
  const { gate } = options;
  const doc = options.body.ownerDocument;
  const label = doc.createElement('label'),
    field = doc.createElement('textarea'),
    status = doc.createElement('p'),
    apply = doc.createElement('button');
  label.textContent = '차트 제목';
  label.hidden = status.hidden = apply.hidden = true;
  field.dataset.role = 'chart-properties-title';
  field.setAttribute('aria-label', '차트 제목');
  field.rows = options.rows ?? 2;
  status.setAttribute('role', 'status');
  label.append(field);
  apply.type = 'button';
  apply.disabled = field.disabled = true;
  apply.textContent = '제목 적용';
  apply.dataset.role = 'chart-properties-apply-title';
  options.body.append(label, status);
  options.footer.append(apply);
  let offer: { title: string; valid(value: string): boolean } | undefined;
  let composing = false,
    applying = false,
    disposed = false;
  const changed = () => !!offer && field.value !== offer.title;
  function refresh() {
    const invalid = !!offer && !offer.valid(field.value);
    apply.disabled = disposed || composing || !changed() || invalid || !gate.allowed('chartTitle');
    field.disabled = disposed || !offer || gate.busy;
    field.setAttribute('aria-invalid', String(invalid));
    status.textContent = invalid
      ? '지원되는 문자와 제목 길이 범위로 입력하세요.'
      : gate.conflict
        ? '차트 제목과 크기·위치는 따로 적용하세요.'
        : '';
    options.onChange();
  }
  const unsubscribe = gate.subscribe(refresh);
  const input = () => {
    gate.setDirty('chartTitle', changed());
    refresh();
  };
  const compositionStart = () => {
    composing = true;
    refresh();
  };
  const compositionEnd = () => {
    composing = false;
    input();
  };
  const submit = async (event: MouseEvent & { isComposing?: boolean }) => {
    if (disposed || apply.disabled || event.isComposing || !gate.begin('chartTitle')) return;
    applying = true;
    refresh();
    try {
      await options.onApply(field.value);
    } finally {
      applying = false;
      gate.end('chartTitle');
    }
  };
  field.addEventListener('input', input);
  field.addEventListener('compositionstart', compositionStart);
  field.addEventListener('compositionend', compositionEnd);
  apply.addEventListener('click', submit);
  return {
    get shown() {
      return !!offer;
    },
    get composing() {
      return composing;
    },
    get applying() {
      return applying;
    },
    show(title: string, valid: (value: string) => boolean) {
      if (disposed) return;
      offer = { title, valid };
      field.value = title;
      label.hidden = status.hidden = apply.hidden = false;
      input();
    },
    dispose() {
      disposed = true;
      unsubscribe();
      field.removeEventListener('input', input);
      field.removeEventListener('compositionstart', compositionStart);
      field.removeEventListener('compositionend', compositionEnd);
      apply.removeEventListener('click', submit);
    },
  };
}
