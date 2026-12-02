import { chartSeriesDisplayNames, emptyChartSeriesXyPoint } from './chart-series-draft.ts';
import { createChartSeriesXyFields } from './chart-series-xy-fields.ts';
import type { Hwp5ChartPointSeries, Hwp5ChartPointUiChange } from './hwp5-chart-point-ui-port.ts';

export function createChartPointStructureView(options: {
  body: HTMLElement;
  apply: HTMLButtonElement;
  bubble: boolean;
  onOpen(): void;
  onChange(): void;
}) {
  const { body, bubble, apply } = options;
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
  let rows: readonly Hwp5ChartPointSeries[] | null = null;
  let series: Hwp5ChartPointSeries | undefined;
  let draft: Hwp5ChartPointUiChange | null = null;
  let actionsDisabled = true;
  let inputsDisabled = true;
  let disposed = false;
  const fields = createChartSeriesXyFields({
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

  function refresh() {
    open.hidden = rows !== null;
    open.disabled = actionsDisabled;
    seriesChoice.hidden = rows === null;
    seriesChoice.disabled = actionsDisabled;
    append.hidden = pointChoice.hidden = remove.hidden = !series;
    append.disabled = actionsDisabled || !series || series.points.length >= series.maxPoints;
    pointChoice.disabled = remove.disabled =
      actionsDisabled || !series || series.points.length <= series.minPoints;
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
  function selectSeries() {
    series = rows?.[Number(seriesChoice.value)];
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
    selectSeries();
    setDraft(null);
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
  return {
    setAvailable(available: boolean) {
      panel.hidden = !available;
    },
    show(next: readonly Hwp5ChartPointSeries[] | null) {
      rows = next;
      draft = null;
      fields.show([]);
      seriesChoice.replaceChildren();
      if (next)
        for (const [i, name] of chartSeriesDisplayNames(next, '계열').entries()) {
          const option = doc.createElement('option');
          option.value = String(i);
          option.textContent = name;
          seriesChoice.append(option);
        }
      seriesChoice.value = '0';
      selectSeries();
      refresh();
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
      series = undefined;
      draft = null;
      fields.destroy();
      panel.remove();
    },
  };
}
