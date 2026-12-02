// UI adapter contract only. IDs belong to the current injected capture; they are
// never interpreted as chart XML addresses or reused after a mutation.
interface ChartSeriesPlot {
  readonly kind: string;
  readonly canAdd: boolean;
  readonly categories: readonly { readonly id: string; readonly name: string | null }[];
  readonly series: readonly {
    readonly id: string;
    readonly name: string | null;
    readonly canRemove: boolean;
  }[];
}
export interface ChartSeriesCapture {
  readonly plots: readonly ChartSeriesPlot[];
}
export type ChartSeriesDraft =
  | {
      readonly kind: 'add';
      readonly name: string;
      readonly values: readonly { readonly categoryId: string; readonly value: string }[];
    }
  | { readonly kind: 'remove'; readonly seriesId: string };

const supportedPlots = new Set([
  'barChart',
  'lineChart',
  'areaChart',
  'bar3DChart',
  'line3DChart',
  'area3DChart',
  'radarChart',
  'surfaceChart',
  'surface3DChart',
  'doughnutChart',
]);
const uniqueIds = (rows: readonly { id: string }[]) =>
  rows.every(({ id }) => typeof id === 'string' && id.length > 0) &&
  new Set(rows.map(({ id }) => id)).size === rows.length;

export function editableChartSeriesPlot(capture: ChartSeriesCapture | null) {
  if (capture?.plots.length !== 1) return null;
  const [plot] = capture.plots;
  return supportedPlots.has(plot.kind) && uniqueIds(plot.categories) && uniqueIds(plot.series)
    ? plot
    : null;
}

export function matchesChartSeriesCategories(
  plot: ChartSeriesPlot,
  values: Extract<ChartSeriesDraft, { kind: 'add' }>['values'],
): boolean {
  return (
    Array.isArray(values) &&
    plot.categories.length > 0 &&
    values.length === plot.categories.length &&
    plot.categories.every(({ id }, index) => values[index]?.categoryId === id)
  );
}

// Provisional UI preflight from the structure-wire ceilings and the existing
// explicit create profiles. The injected port still owns Native admission.
const maxCategories = 4096;
const maxSeries = 64;
const maxSlots = 16384;
const maxNameBytes = 4096;
const maxNumberBytes = 128;
const encoder = new TextEncoder();
const decimal = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

export function chartSeriesAddBudgetError(plot: ChartSeriesPlot): string | undefined {
  const { categories, series } = plot;
  if (categories.length > maxCategories) return '새 계열은 범주 4,096개까지 입력할 수 있습니다.';
  if (series.length >= maxSeries) return '차트에는 계열을 64개까지 추가할 수 있습니다.';
  // These supported categorical profiles charge one category and one value slot per cell.
  if (categories.length * (series.length + 1) * 2 > maxSlots)
    return '새 계열을 추가하면 범주·값 슬롯 한도(16,384개)를 초과합니다.';
}

export function chartSeriesAddInputError(
  draft: Extract<ChartSeriesDraft, { kind: 'add' }>,
): string | undefined {
  const { name } = draft;
  if (typeof name !== 'string' || !name.trim()) return '계열 이름을 입력하세요.';
  // XML 1.0, preserving legal tabs, line breaks, and Unicode scalars.
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ud800-\udfff\ufffe\uffff]/u.test(name))
    return '계열 이름에 XML에서 사용할 수 없는 문자가 있습니다.';
  if (name.length > maxNameBytes || encoder.encode(name).length > maxNameBytes)
    return '계열 이름은 UTF-8 4,096바이트 이하여야 합니다.';
  for (const [index, { value }] of draft.values.entries()) {
    const label = `범주 ${index + 1} 값`;
    if (typeof value !== 'string' || !value.trim()) return `${label}을 입력하세요.`;
    // The Native wire uses ASCII decimal syntax and finite f64 admission.
    // The create decimal parser also bounds the explicit exponent, which the wire does not.
    if (value.length > maxNumberBytes)
      return `${label}은 ASCII 숫자 표기로 128바이트 이하여야 합니다.`;
    if (!decimal.test(value) || !Number.isFinite(Number(value)))
      return `${label}에 유한한 숫자를 입력하세요.`;
  }
}

export function chartSeriesDisplayNames(
  rows: readonly { readonly name: string | null }[],
  fallback: string,
): string[] {
  const labels = rows.map(({ name }) => {
    // Escape control and bidi override/isolate characters in labels without
    // rewriting the source name, category ID or an authored Unicode name.
    const text =
      name
        ?.replace(
          // eslint-disable-next-line no-control-regex
          /[\ud800-\udfff\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]/gu,
          '�',
        )
        .trim() ?? '';
    const characters = [...text];
    return characters.length > 80 ? characters.slice(0, 80).join('') + '…' : text;
  });
  return labels.map((label, i) => (label ? `${i + 1}. ${label}` : `${fallback} ${i + 1}`));
}
