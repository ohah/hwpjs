export type ConvertibleKind = 'lineChart' | 'areaChart';
export type ChartKindChange = Readonly<{ expected: ConvertibleKind; value: ConvertibleKind }>;
const labels: Readonly<Record<ConvertibleKind, string>> = {
  lineChart: '꺾은선',
  areaChart: '영역',
};

export function createChartKindChangeView(options: {
  body: HTMLElement;
  kind: ConvertibleKind;
  onChange(): void;
}) {
  const { body, kind } = options;
  const doc = body.ownerDocument;
  const label = doc.createElement('label');
  label.textContent = '차트 종류 ';
  const select = doc.createElement('select');
  select.setAttribute('aria-label', '차트 종류');
  const other: ConvertibleKind = kind === 'lineChart' ? 'areaChart' : 'lineChart';
  for (const choice of [kind, other] as const) {
    const option = doc.createElement('option');
    option.value = choice;
    option.textContent = labels[choice];
    select.append(option);
  }
  select.value = kind;
  select.addEventListener('change', options.onChange);
  const status = doc.createElement('p');
  status.setAttribute('role', 'status');
  label.append(select);
  body.append(label, status);
  return {
    change(): ChartKindChange | null {
      return select.value === other ? { expected: kind, value: other } : null;
    },
    refresh(disabled: boolean, error?: string) {
      select.disabled = disabled;
      select.setAttribute('aria-invalid', String(!!error));
      status.textContent = error ?? '';
    },
    destroy() {
      select.removeEventListener('change', options.onChange);
      label.remove();
      status.remove();
    },
  };
}
