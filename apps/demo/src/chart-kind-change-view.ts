export type ConvertibleKind = 'lineChart' | 'areaChart';
export type ChartChoiceChange<Choice extends string> = Readonly<{
  expected: Choice;
  value: Choice;
}>;
export type ChartKindChange = ChartChoiceChange<ConvertibleKind>;
export type BarDirection = 'col' | 'bar';
const labels: Readonly<Record<ConvertibleKind, string>> = {
  lineChart: '꺾은선',
  areaChart: '영역',
};

export function createChartKindChangeView(options: {
  body: HTMLElement;
  kind: ConvertibleKind;
  onChange(): void;
}) {
  return createChartChoiceChangeView({
    body: options.body,
    value: options.kind,
    next: options.kind === 'lineChart' ? 'areaChart' : 'lineChart',
    title: '차트 종류',
    labels,
    onChange: options.onChange,
  });
}

export function createChartBarDirectionChangeView(options: {
  body: HTMLElement;
  direction: BarDirection;
  onChange(): void;
}) {
  return createChartChoiceChangeView({
    body: options.body,
    value: options.direction,
    next: options.direction === 'col' ? 'bar' : 'col',
    title: '막대 방향',
    labels: { col: '세로', bar: '가로' },
    onChange: options.onChange,
  });
}

export function createChartChoiceChangeView<Choice extends string>(options: {
  body: HTMLElement;
  value: Choice;
  next: Choice;
  title: string;
  labels: Readonly<Record<Choice, string>>;
  onChange(): void;
}) {
  const { body, value, next, title, labels } = options;
  const doc = body.ownerDocument;
  const label = doc.createElement('label');
  label.textContent = title + ' ';
  const select = doc.createElement('select');
  select.setAttribute('aria-label', title);
  for (const choice of [value, next]) {
    const option = doc.createElement('option');
    option.value = choice;
    option.textContent = labels[choice];
    select.append(option);
  }
  select.value = value;
  select.addEventListener('change', options.onChange);
  const status = doc.createElement('p');
  status.setAttribute('role', 'status');
  label.append(select);
  body.append(label, status);
  return {
    change(): ChartChoiceChange<Choice> | null {
      return select.value === next ? { expected: value, value: next } : null;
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
