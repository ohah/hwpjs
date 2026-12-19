export type ConvertibleKind = 'lineChart' | 'areaChart';
export type ChartChoiceChange<Choice extends string> = Readonly<{
  expected: Choice;
  value: Choice;
}>;
export type ChartKindChange = ChartChoiceChange<ConvertibleKind | Convertible3DKind>;
export type BarDirection = 'col' | 'bar';
export type LineAreaGrouping = 'standard' | 'stacked' | 'percentStacked';
export type BarGrouping = 'standard' | 'clustered' | 'stacked' | 'percentStacked';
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
    choices: [options.kind, oppositeChartKind[options.kind]],
    title: '차트 종류',
    labels,
    onChange: options.onChange,
  });
}

export type Convertible3DKind = 'line3DChart' | 'area3DChart';

export const oppositeChartKind = {
  lineChart: 'areaChart',
  areaChart: 'lineChart',
  line3DChart: 'area3DChart',
  area3DChart: 'line3DChart',
} as const;

export function createChart3DKindChangeView(options: {
  body: HTMLElement;
  kind: Convertible3DKind;
  onChange(): void;
}) {
  return createChartChoiceChangeView<Convertible3DKind>({
    body: options.body,
    value: options.kind,
    choices: [options.kind, oppositeChartKind[options.kind]],
    title: '차트 종류',
    labels: { line3DChart: '3차원 꺾은선', area3DChart: '3차원 영역' },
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
    choices: [options.direction, options.direction === 'col' ? 'bar' : 'col'],
    title: '막대 방향',
    labels: { col: '세로', bar: '가로' },
    onChange: options.onChange,
  });
}

type LegacyBarGrouping = Exclude<BarGrouping, 'standard'>;
type BarGroupingOptions = {
  body: HTMLElement;
  grouping: BarGrouping;
  standardAvailable?: boolean;
  onChange(): void;
};
export function createChartBarGroupingChangeView(
  options: BarGroupingOptions & { grouping: LegacyBarGrouping; standardAvailable?: false },
): ReturnType<typeof createChartChoiceChangeView<LegacyBarGrouping>>;
export function createChartBarGroupingChangeView(
  options: BarGroupingOptions,
): ReturnType<typeof createChartChoiceChangeView<BarGrouping>>;
export function createChartBarGroupingChangeView(options: BarGroupingOptions) {
  return createChartChoiceChangeView<BarGrouping>({
    body: options.body,
    value: options.grouping,
    choices: options.standardAvailable
      ? ['standard', 'clustered', 'stacked', 'percentStacked']
      : ['clustered', 'stacked', 'percentStacked'],
    title: '막대 그룹 방식',
    labels: {
      standard: '표준',
      clustered: '묶은 막대',
      stacked: '누적 막대',
      percentStacked: '100% 누적 막대',
    },
    onChange: options.onChange,
  });
}

export function createChartLineAreaGroupingChangeView(options: {
  body: HTMLElement;
  grouping: LineAreaGrouping;
  onChange(): void;
}) {
  return createChartChoiceChangeView<LineAreaGrouping>({
    body: options.body,
    value: options.grouping,
    choices: ['standard', 'stacked', 'percentStacked'],
    title: '선·영역 그룹 방식',
    labels: { standard: '표준', stacked: '누적', percentStacked: '100% 누적' },
    onChange: options.onChange,
  });
}

export function createChartChoiceChangeView<Choice extends string>(options: {
  body: HTMLElement;
  value: Choice;
  choices: readonly Choice[];
  title: string;
  labels: Readonly<Record<Choice, string>>;
  onChange(): void;
}) {
  const { body, value, choices, title, labels } = options;
  const doc = body.ownerDocument;
  const label = doc.createElement('label');
  label.textContent = title + ' ';
  const select = doc.createElement('select');
  select.setAttribute('aria-label', title);
  for (const choice of choices) {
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
      const next = choices.find((choice) => choice === select.value);
      return next !== undefined && next !== value ? { expected: value, value: next } : null;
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
