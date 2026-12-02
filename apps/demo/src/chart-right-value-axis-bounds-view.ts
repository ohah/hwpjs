export type RightAxisBoundsViewValue = Readonly<{ min: string; max: string }>;

export function createChartRightValueAxisBoundsView(options: {
  body: HTMLElement;
  bounds: RightAxisBoundsViewValue;
  onInput(): void;
}) {
  const { body, bounds } = options;
  const doc = body.ownerDocument;
  const group = doc.createElement('fieldset');
  const legend = doc.createElement('legend');
  legend.textContent = '오른쪽 값 축 범위';
  group.append(legend);

  function field(text: string, value: string) {
    const label = doc.createElement('label');
    label.textContent = text + ' ';
    const input = doc.createElement('input');
    input.type = 'text';
    input.inputMode = 'decimal';
    input.value = value;
    input.setAttribute('aria-label', text);
    input.addEventListener('input', options.onInput);
    label.append(input);
    group.append(label);
    return input;
  }

  const min = field('오른쪽 값 축 최소', bounds.min);
  const max = field('오른쪽 값 축 최대', bounds.max);
  const status = doc.createElement('p');
  status.setAttribute('role', 'status');
  group.append(status);
  body.append(group);
  return {
    change() {
      if (min.value === bounds.min && max.value === bounds.max) return null;
      return { expected: bounds, value: { min: min.value, max: max.value } };
    },
    refresh(disabled: boolean, error?: string) {
      min.disabled = max.disabled = disabled;
      min.setAttribute('aria-invalid', String(!!error));
      max.setAttribute('aria-invalid', String(!!error));
      status.textContent = error ?? '';
    },
    destroy() {
      min.removeEventListener('input', options.onInput);
      max.removeEventListener('input', options.onInput);
      group.remove();
    },
  };
}
