import { chartSeriesDisplayNames } from './chart-series-draft.ts';

export interface ChartCategoryObservation {
  readonly categories: readonly string[];
  readonly series: readonly { readonly seriesNode: number; readonly name: string }[];
  readonly minCategories: number;
  readonly maxCategories: number;
}

export type ChartCategoryChange =
  | {
      readonly kind: 'append_category';
      readonly label: string;
      readonly values: readonly { readonly seriesNode: number; readonly value: string }[];
    }
  | {
      readonly kind: 'remove_category';
      readonly categoryIndex: number;
      readonly expectedLabel: string;
    };

const encoder = new TextEncoder();
const decimal = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/u;

export function chartCategoryChangeError(change: ChartCategoryChange): string | undefined {
  if (change.kind === 'remove_category') return;
  if (
    // eslint-disable-next-line no-control-regex -- XML 1.0 character admission.
    /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ud800-\udfff\ufffe\uffff]/u.test(change.label) ||
    encoder.encode(change.label).length > 4096
  )
    return '범주 이름에 사용할 수 있는 문자와 UTF-8 4,096바이트 한도를 확인하세요.';
  if (
    change.values.some(
      ({ value }) =>
        value.length > 128 ||
        /\s/u.test(value) ||
        !decimal.test(value) ||
        !Number.isFinite(Number(value)),
    )
  )
    return '각 계열의 새 범주 값을 유한한 숫자로 입력하세요.';
}

export function createChartCategoryStructureView(options: {
  body: HTMLElement;
  onOpen(): void;
  onChange(): void;
}) {
  const { body } = options;
  const doc = body.ownerDocument;
  const panel = doc.createElement('section');
  panel.setAttribute('aria-label', '차트 범주 변경');
  const open = doc.createElement('button');
  const append = doc.createElement('button');
  const remove = doc.createElement('button');
  const clear = doc.createElement('button');
  open.type = append.type = remove.type = clear.type = 'button';
  open.textContent = '차트 범주 변경';
  append.textContent = '범주 추가';
  remove.textContent = '선택 범주 삭제';
  clear.textContent = '범주 변경 취소';
  const category = doc.createElement('select');
  category.setAttribute('aria-label', '삭제할 범주');
  const label = doc.createElement('textarea');
  label.rows = 1;
  label.setAttribute('aria-label', '새 범주 이름');
  const fieldList = doc.createElement('div');
  const status = doc.createElement('p');
  status.setAttribute('role', 'status');
  panel.append(open, append, category, remove, label, fieldList, clear, status);
  body.append(panel);
  let capture: ChartCategoryObservation | null = null;
  let mode: 'append' | 'remove' | null = null;
  let removalIndex = -1;
  let fields: { seriesNode: number; input: HTMLInputElement }[] = [];
  let actionsDisabled = true;
  let inputsDisabled = true;
  let disposed = false;

  function refresh() {
    open.hidden = capture !== null;
    open.disabled = actionsDisabled;
    append.hidden = category.hidden = remove.hidden = !capture;
    append.disabled =
      actionsDisabled || !capture || capture.categories.length >= capture.maxCategories;
    category.disabled = remove.disabled =
      actionsDisabled || !capture || capture.categories.length <= capture.minCategories;
    label.hidden = fieldList.hidden = mode !== 'append';
    clear.hidden = !mode;
    clear.disabled = actionsDisabled;
    label.disabled = inputsDisabled;
    for (const { input } of fields) input.disabled = inputsDisabled;
    status.textContent = mode === 'remove' ? `삭제 예정 · 범주 ${removalIndex + 1}` : '';
  }
  open.addEventListener('click', () => {
    if (!disposed && !open.disabled && !open.hidden) options.onOpen();
  });
  append.addEventListener('click', () => {
    if (disposed || append.disabled) return;
    if (mode !== 'append') {
      mode = 'append';
      label.value = '';
      for (const { input } of fields) input.value = '';
      options.onChange();
    }
    label.focus();
  });
  remove.addEventListener('click', () => {
    if (disposed || remove.disabled || !capture) return;
    const index = Number(category.value);
    if (!Number.isSafeInteger(index) || index < 0 || index >= capture.categories.length) return;
    removalIndex = index;
    mode = 'remove';
    options.onChange();
  });
  clear.addEventListener('click', () => {
    if (disposed || clear.disabled) return;
    mode = null;
    options.onChange();
  });
  return {
    show(next: ChartCategoryObservation | null) {
      capture = next;
      mode = null;
      removalIndex = -1;
      category.replaceChildren();
      fieldList.replaceChildren();
      fields = [];
      if (next) {
        for (const [i, name] of chartSeriesDisplayNames(
          next.categories.map((name) => ({ name })),
          '범주',
        ).entries()) {
          const option = doc.createElement('option');
          option.value = String(i);
          option.textContent = name;
          category.append(option);
        }
        category.value = '0';
        const names = chartSeriesDisplayNames(next.series, '계열');
        fields = next.series.map(({ seriesNode }, index) => {
          const row = doc.createElement('label');
          const input = doc.createElement('input');
          const text = `${names[index]} 새 범주 값`;
          row.textContent = text + ' ';
          row.style.display = 'block';
          input.type = 'text';
          input.inputMode = 'decimal';
          input.setAttribute('aria-label', text);
          row.append(input);
          fieldList.append(row);
          return { seriesNode, input };
        });
      }
      refresh();
    },
    focusAction() {
      (append.disabled ? category : append).focus();
    },
    hasDraft() {
      return mode !== null;
    },
    change(): ChartCategoryChange | null {
      if (!capture || disposed) return null;
      if (mode === 'append')
        return {
          kind: 'append_category',
          label: label.value,
          values: fields.map(({ seriesNode, input }) => ({ seriesNode, value: input.value })),
        };
      if (mode === 'remove')
        return {
          kind: 'remove_category',
          categoryIndex: removalIndex,
          expectedLabel: capture.categories[removalIndex],
        };
      return null;
    },
    refresh(blockInputs: boolean, blockActions: boolean) {
      inputsDisabled = blockInputs;
      actionsDisabled = blockActions;
      refresh();
    },
    destroy() {
      disposed = true;
      capture = null;
      mode = null;
      panel.remove();
    },
  };
}
