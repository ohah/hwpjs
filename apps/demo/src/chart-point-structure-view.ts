import { chartSeriesDisplayNames, emptyChartSeriesXyPoint } from './chart-series-draft.ts';
import { createChartSeriesXyFields } from './chart-series-xy-fields.ts';
import type { Hwp5ChartPointUiChange } from './hwp5-chart-point-ui-port.ts';
import type { ChartSeriesXyPoint } from './chart-series-draft.ts';

export type ChartPointSeriesChoice = { readonly seriesNode: number; readonly name: string | null };
export interface ChartPointSeriesView extends ChartPointSeriesChoice {
  readonly points: readonly ChartSeriesXyPoint[];
  readonly canAdd: boolean;
  readonly canRemove: boolean;
}

export function createChartPointStructureView(options: {
  body: HTMLElement;
  apply: HTMLButtonElement;
  bubble: boolean;
  onOpen(): void;
  onSelect?(series: ChartPointSeriesChoice | null): void;
  onChange(): void;
}) {
  const { body, apply } = options;
  let bubble = options.bubble;
  const doc = body.ownerDocument;
  const panel = doc.createElement('section');
  panel.setAttribute('aria-label', '차트 점 변경');
  panel.hidden = true;
  const open = doc.createElement('button');
  const append = doc.createElement('button');
  const remove = doc.createElement('button');
  const clear = doc.createElement('button');
  open.type = append.type = remove.type = clear.type = 'button';
  open.textContent = '차트 점 변경';
  append.textContent = '선택 계열에 점 추가';
  remove.textContent = '선택 점 삭제';
  clear.textContent = '점 변경 취소';
  const seriesChoice = doc.createElement('select');
  seriesChoice.setAttribute('aria-label', '점을 변경할 계열');
  const pointChoice = doc.createElement('select');
  pointChoice.setAttribute('aria-label', '삭제할 점');
  const inputs = doc.createElement('div');
  const status = doc.createElement('p');
  status.setAttribute('role', 'status');
  panel.append(open, seriesChoice, append, pointChoice, remove, inputs, clear, status);
  body.append(panel);
  let rows: readonly ChartPointSeriesChoice[] | null = null;
  let localRows: readonly ChartPointSeriesView[] = [];
  let series: ChartPointSeriesView | undefined;
  let draft: Hwp5ChartPointUiChange | null = null;
  let actionsDisabled = true;
  let inputsDisabled = true;
  let disposed = false;
  let fields = createFields();
  function createFields() {
    return createChartSeriesXyFields({
      host: inputs,
      bubble,
      fixedRows: true,
      minPoints: 1,
      maxPoints: 1,
      apply,
      update([point]) {
        if (draft?.kind !== 'append_point') return;
        draft = { ...draft, point };
        fields.show([point]);
      },
      focusNext(event, target) {
        if (
          !actionsDisabled &&
          !event.isComposing &&
          event.keyCode !== 229 &&
          event.key === 'Enter'
        ) {
          event.preventDefault();
          target.focus();
        }
      },
    });
  }

  function refresh() {
    open.hidden = rows !== null;
    open.disabled = actionsDisabled;
    seriesChoice.hidden = rows === null;
    seriesChoice.disabled = actionsDisabled;
    append.hidden = pointChoice.hidden = remove.hidden = !series;
    append.disabled = actionsDisabled || !series?.canAdd;
    pointChoice.disabled = remove.disabled = actionsDisabled || !series?.canRemove;
    inputs.hidden = draft?.kind !== 'append_point';
    clear.hidden = !draft;
    clear.disabled = actionsDisabled;
    fields.refresh(inputsDisabled, actionsDisabled);
    status.textContent =
      draft?.kind === 'remove_point' ? `삭제 예정 · 점 ${draft.pointIndex + 1}` : '';
  }
  function setDraft(next: Hwp5ChartPointUiChange | null) {
    draft = next;
    fields.show(next?.kind === 'append_point' ? [next.point] : []);
    options.onChange();
  }
  function showSeries(next: ChartPointSeriesView | undefined) {
    series = next;
    pointChoice.replaceChildren();
    for (const [i, { x, y, size }] of (series?.points ?? []).entries()) {
      const item = doc.createElement('option');
      item.value = String(i);
      item.textContent = `${i + 1}. (${x}, ${y}${size === undefined ? '' : `, ${size}`})`;
      pointChoice.append(item);
    }
    pointChoice.value = '0';
  }
  open.addEventListener('click', () => {
    if (!disposed && !panel.hidden && !open.disabled && !open.hidden) options.onOpen();
  });
  seriesChoice.addEventListener('change', () => {
    if (disposed || seriesChoice.disabled) return;
    const index = seriesChoice.value === '' ? -1 : Number(seriesChoice.value);
    showSeries(localRows[index]);
    setDraft(null);
    options.onSelect?.(rows?.[index] ?? null);
  });
  append.addEventListener('click', () => {
    if (disposed || append.disabled || !series) return;
    if (draft?.kind !== 'append_point')
      setDraft({
        kind: 'append_point',
        seriesNode: series.seriesNode,
        point: emptyChartSeriesXyPoint(bubble),
      });
    fields.first()?.focus();
  });
  remove.addEventListener('click', () => {
    if (disposed || remove.disabled || !series) return;
    const pointIndex = Number(pointChoice.value);
    const expected = series.points[pointIndex];
    if (expected)
      setDraft({ kind: 'remove_point', seriesNode: series.seriesNode, pointIndex, expected });
  });
  clear.addEventListener('click', () => {
    if (!disposed && !clear.disabled) setDraft(null);
  });
  function showChoices(next: readonly ChartPointSeriesChoice[] | null) {
    rows = next;
    draft = null;
    fields.show([]);
    seriesChoice.replaceChildren();
    if (next && options.onSelect) {
      const placeholder = doc.createElement('option');
      placeholder.value = '';
      placeholder.textContent = '계열 선택';
      seriesChoice.append(placeholder);
    }
    if (next)
      for (const [i, name] of chartSeriesDisplayNames(next, '계열').entries()) {
        const option = doc.createElement('option');
        option.value = String(i);
        option.textContent = name;
        seriesChoice.append(option);
      }
    seriesChoice.value = options.onSelect ? '' : '0';
  }
  return {
    setAvailable(available: boolean) {
      panel.hidden = !available;
    },
    show(next: readonly ChartPointSeriesView[] | null) {
      localRows = next ?? [];
      showChoices(next);
      showSeries(localRows[0]);
      refresh();
    },
    showChoices(next: readonly ChartPointSeriesChoice[] | null) {
      showChoices(next);
      showSeries(undefined);
      refresh();
    },
    showSelected(next: ChartPointSeriesView | null) {
      draft = null;
      fields.show([]);
      showSeries(next ?? undefined);
      refresh();
    },
    setBubble(next: boolean) {
      if (next === bubble) return;
      bubble = next;
      fields.destroy();
      fields = createFields();
    },
    focusAction() {
      seriesChoice.focus();
    },
    change: () => draft,
    refresh(blockInputs: boolean, blockActions: boolean) {
      inputsDisabled = blockInputs;
      actionsDisabled = blockActions;
      refresh();
    },
    destroy() {
      disposed = true;
      rows = null;
      localRows = [];
      series = undefined;
      draft = null;
      fields.destroy();
      panel.remove();
    },
  };
}
