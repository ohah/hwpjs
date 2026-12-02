import type { ObjectPropertiesEditGate } from './object-properties-edit-gate.ts';

export function createChartPropertiesTitleView(options: {
  body: HTMLElement;
  footer: HTMLElement;
  gate: ObjectPropertiesEditGate;
  onApply(value: string): Promise<void>;
  onClear?(): Promise<void>;
  onChange(): void;
  rows?: number;
}) {
  const { gate } = options;
  const doc = options.body.ownerDocument;
  const label = doc.createElement('label'),
    field = doc.createElement('textarea'),
    status = doc.createElement('p'),
    apply = doc.createElement('button');
  const clear = options.onClear ? doc.createElement('button') : undefined;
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
  if (clear) {
    clear.type = 'button';
    clear.textContent = '제목 지우기';
    clear.dataset.role = 'chart-properties-clear-title';
    clear.hidden = clear.disabled = true;
    options.footer.append(clear);
  }
  let offer: { title: string | null; canClear: boolean; valid(value: string): boolean } | undefined;
  let composing = false,
    applying = false,
    disposed = false;
  const changed = () => !!offer && field.value !== (offer.title ?? '');
  function refresh() {
    const invalid = !!offer && changed() && !offer.valid(field.value);
    const blocked = disposed || composing || !gate.allowed('chartTitle');
    apply.disabled = blocked || !changed() || invalid;
    if (clear) {
      clear.hidden = offer?.canClear !== true;
      clear.disabled = blocked || clear.hidden;
    }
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
  async function submit(
    button: HTMLButtonElement,
    event: MouseEvent & { isComposing?: boolean },
    action: () => Promise<void>,
  ) {
    if (disposed || button.disabled || event.isComposing || !gate.begin('chartTitle')) return;
    applying = true;
    refresh();
    try {
      await action();
    } finally {
      applying = false;
      gate.end('chartTitle');
    }
  }
  const applyClick = (event: MouseEvent) => {
    const value = field.value;
    void submit(apply, event, () => options.onApply(value));
  };
  const clearClick = (event: MouseEvent) => {
    if (clear && options.onClear) void submit(clear, event, options.onClear);
  };
  field.addEventListener('input', input);
  field.addEventListener('compositionstart', compositionStart);
  field.addEventListener('compositionend', compositionEnd);
  apply.addEventListener('click', applyClick);
  clear?.addEventListener('click', clearClick);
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
    show(title: string | null, valid: (value: string) => boolean, canClear = false) {
      if (disposed) return;
      offer = { title, valid, canClear: title !== null && canClear };
      field.value = title ?? '';
      apply.textContent = title === null ? '제목 추가' : '제목 적용';
      label.hidden = status.hidden = apply.hidden = false;
      input();
    },
    dispose() {
      disposed = true;
      unsubscribe();
      field.removeEventListener('input', input);
      field.removeEventListener('compositionstart', compositionStart);
      field.removeEventListener('compositionend', compositionEnd);
      apply.removeEventListener('click', applyClick);
      clear?.removeEventListener('click', clearClick);
    },
  };
}
