import type { HwpxChartSeriesPlotDiscovery } from '@hwpjs/core';
import { createDialogLayer } from './dialog-layer.ts';
import { editableChartPoint, type ChartCapture } from './chart-data-port.ts';
import type { ChartDataViewFactory } from './chart-data-controller.ts';
import {
  chartSeriesAddBudgetError,
  chartSeriesDisplayNames,
  editableChartSeriesPlot,
  type ChartSeriesCapture,
  type ChartSeriesDraft,
} from './chart-series-draft.ts';

export function chartDataViewFactory(root: HTMLElement): ChartDataViewFactory {
  return (targets, callbacks) => {
    const doc = root.ownerDocument;
    let disposed = false,
      busy = false,
      valid = false,
      composing = false,
      key229 = false;
    let fields: HTMLInputElement[] = [];
    let series: ChartSeriesCapture | null = null;
    let draft: ChartSeriesDraft | null = null;
    let seriesButtons: HTMLButtonElement[] = [];
    const seriesListeners: (() => void)[] = [];
    const seriesPanel = doc.createElement('section');
    let categoryFields: { categoryId: string; input: HTMLInputElement }[] = [];
    const seriesValues = doc.createElement('div');
    const seriesActions = doc.createElement('div');
    const seriesStatus = doc.createElement('p');
    const name = doc.createElement('input');
    const clear = doc.createElement('button');
    const seriesHint = doc.createElement('p');
    seriesHint.textContent = '새 계열의 값은 표시된 범주 순서대로 입력합니다.';
    seriesPanel.dataset.role = 'chart-series-draft';
    seriesPanel.setAttribute('aria-label', '차트 계열 변경');
    seriesPanel.hidden = true;
    seriesStatus.setAttribute('role', 'status');
    name.type = 'text';
    name.setAttribute('aria-label', '새 계열 이름');
    clear.type = 'button';
    clear.textContent = '계열 변경 취소';
    seriesPanel.append(seriesHint, seriesActions, name, seriesValues, clear, seriesStatus);
    const dismiss = () => {
      if (!composing && !key229 && !disposed) callbacks.onDismiss();
    };
    const layer = createDialogLayer(root, {
      role: 'chart-data',
      title: '기존 차트 데이터 편집',
      mode: 'modal',
      onDismiss: dismiss,
    });
    const label = doc.createElement('label'),
      select = doc.createElement('select');
    label.textContent = '기존 차트 ';
    select.setAttribute('aria-label', '편집할 기존 차트');
    const targetKey = (target: { section: number; wrapper: number }) =>
      `${target.section}:${target.wrapper}`;
    const targetIndices = new Map<string, number | null>();
    targets.forEach((target, i) => {
      const id = targetKey(target);
      targetIndices.set(id, targetIndices.has(id) ? null : i);
      const option = doc.createElement('option');
      option.value = String(i);
      option.textContent = `차트 ${i + 1} (${target.section + 1}구역)`;
      select.append(option);
    });
    label.append(select);
    const hint = doc.createElement('p'),
      rows = doc.createElement('div'),
      status = doc.createElement('p');
    hint.textContent = '기존 차트의 값과 범주를 수정합니다.';
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    rows.style.maxHeight = '45vh';
    rows.style.overflow = 'auto';
    const apply = doc.createElement('button'),
      cancel = doc.createElement('button');
    apply.type = cancel.type = 'button';
    apply.textContent = '변경 일괄 적용';
    cancel.textContent = '취소';
    layer.body.append(label, hint, rows, status);
    const plotLabel = doc.createElement('label');
    const plotSelect = doc.createElement('select');
    plotLabel.textContent = '계열을 변경할 플롯 ';
    plotSelect.setAttribute('aria-label', '계열을 변경할 플롯');
    plotLabel.append(plotSelect);
    plotLabel.hidden = true;
    let discovery: HwpxChartSeriesPlotDiscovery | null = null;
    if (callbacks.onPlotSelect) layer.body.append(plotLabel);
    if (callbacks.onSeriesDraft) layer.body.append(seriesPanel);
    layer.footer.append(apply, cancel);
    const update = () => {
      select.disabled = busy || composing || key229;
      plotSelect.disabled = !valid || busy || composing || key229;
      apply.disabled =
        busy ||
        !valid ||
        (!draft && !fields.some((input) => input.dataset.editable === 'true')) ||
        composing ||
        key229;
      for (const button of seriesButtons) button.disabled = busy || !valid || composing || key229;
      clear.disabled = busy || !valid || composing || key229;
      name.disabled = busy || !valid;
      for (const { input } of categoryFields) input.disabled = busy || !valid;
      for (const input of fields)
        input.disabled = busy || !valid || input.dataset.editable !== 'true';
    };
    const removals: (() => void)[] = [];
    const listen = (node: EventTarget, kind: string, fn: (event: any) => void) => {
      node.addEventListener(kind, fn);
      removals.push(() => node.removeEventListener(kind, fn));
    };
    listen(plotSelect, 'change', () => {
      if (disposed || plotSelect.disabled || !discovery) return;
      const offer = discovery.plots.find(({ plotNode }) => String(plotNode) === plotSelect.value);
      callbacks.onPlotSelect?.(discovery, offer ?? null);
    });
    function releaseSeriesActions() {
      for (const remove of seriesListeners.splice(0)) remove();
      seriesActions.replaceChildren();
      seriesValues.replaceChildren();
      seriesButtons = [];
      categoryFields = [];
    }
    function seriesButton(text: string, capture: ChartSeriesCapture, next: ChartSeriesDraft) {
      const button = doc.createElement('button');
      button.type = 'button';
      button.textContent = text;
      const stage = () => {
        if (disposed || button.disabled || series !== capture) return;
        callbacks.onSeriesDraft?.(capture, next);
        if (next.kind === 'add' && draft?.kind === 'add') name.focus();
      };
      button.addEventListener('click', stage);
      seriesListeners.push(() => button.removeEventListener('click', stage));
      seriesActions.append(button);
      seriesButtons.push(button);
    }
    function updateAddDraft() {
      if (!disposed && !name.disabled && series && draft?.kind === 'add') {
        callbacks.onSeriesDraft?.(series, {
          kind: 'add',
          name: name.value,
          values: categoryFields.map(({ categoryId, input }) => ({
            categoryId,
            value: input.value,
          })),
        });
      }
    }
    function focusOnEnter(event: KeyboardEvent, target: HTMLElement) {
      if (
        !disposed &&
        !busy &&
        !composing &&
        !key229 &&
        !event.isComposing &&
        event.keyCode !== 229 &&
        event.key === 'Enter' &&
        draft?.kind === 'add'
      ) {
        event.preventDefault();
        target.focus();
      }
    }
    if (callbacks.onSeriesDraft) {
      listen(name, 'input', updateAddDraft);
      listen(name, 'keydown', (event: KeyboardEvent) =>
        focusOnEnter(event, categoryFields[0]?.input ?? apply),
      );
      listen(clear, 'click', () => {
        if (!disposed && !clear.disabled && series && draft)
          callbacks.onSeriesDraft?.(series, null);
      });
    }
    function compositionChanged() {
      callbacks.onComposition?.(composing || key229);
      update();
    }
    listen(select, 'change', () => {
      if (!busy && !composing && !key229 && !disposed) {
        const target = targets[Number(select.value)];
        if (target) callbacks.onSelect(target);
      }
    });
    listen(apply, 'click', () => {
      if (!apply.disabled && !disposed) callbacks.onApply(fields.map((input) => input.value));
    });
    listen(cancel, 'click', dismiss);
    listen(layer.element, 'compositionstart', () => {
      composing = true;
      compositionChanged();
    });
    listen(layer.element, 'compositionend', () => {
      composing = false;
      key229 = false;
      compositionChanged();
    });
    listen(layer.element, 'keydown', (event: KeyboardEvent) => {
      if (event.keyCode === 229 || event.isComposing) {
        key229 = true;
        compositionChanged();
      }
    });
    listen(layer.element, 'keyup', (event: KeyboardEvent) => {
      if (!event.isComposing && event.keyCode !== 229) {
        key229 = false;
        compositionChanged();
      }
    });
    update();
    layer.show(select);
    return {
      focus: () => select.focus(),
      setBusy(value) {
        busy = value;
        update();
      },
      setStatus(text) {
        status.textContent = text;
      },
      showCapture(capture: ChartCapture | null) {
        rows.replaceChildren();
        fields = [];
        const selected = capture ? targetIndices.get(targetKey(capture.target)) : undefined;
        const current = capture && typeof selected === 'number' ? capture : null;
        if (capture) select.value = current ? String(selected) : '';
        valid =
          current !== null &&
          (callbacks.onSeriesDraft !== undefined || current.points.some(editableChartPoint));
        const counts = { number: 0, text: 0, other: 0 };
        current?.points.forEach((point) => {
          const row = doc.createElement('label'),
            input = doc.createElement('input');
          row.style.display = 'block';
          const name = ['numeric_cache', 'numeric_literal'].includes(point.kind)
            ? `값 ${++counts.number}`
            : ['string_cache', 'string_literal', 'multilevel_cache'].includes(point.kind)
              ? `문자 항목 ${++counts.text}`
              : `기타 항목 ${++counts.other}`;
          row.textContent = `${name} `;
          input.type = 'text';
          input.value = point.value;
          input.setAttribute('aria-label', name);
          input.dataset.editable = String(editableChartPoint(point));
          fields.push(input);
          row.append(input);
          rows.append(row);
        });
        if (capture && !current) status.textContent = '선택한 차트를 확인할 수 없습니다.';
        else if (current && !valid) status.textContent = '지원되는 편집 값이 없습니다.';
        update();
      },
      showPlotChoices(next) {
        discovery = next;
        plotSelect.replaceChildren();
        plotLabel.hidden = !next;
        if (!next) return;
        const placeholder = doc.createElement('option');
        placeholder.value = '';
        placeholder.textContent = '플롯 선택';
        plotSelect.append(placeholder);
        for (const offer of next.plots) {
          const option = doc.createElement('option');
          option.value = String(offer.plotNode);
          option.textContent = offer.kind === 'barChart' ? '막대' : '꺾은선';
          option.disabled = !offer.canAdd && !offer.canRemove;
          plotSelect.append(option);
        }
        plotSelect.value = '';
        update();
      },
      showSeriesDraft(capture, next) {
        if (!callbacks.onSeriesDraft) return;
        if (capture !== series) {
          releaseSeriesActions();
          const plot = editableChartSeriesPlot(capture);
          if (capture && plot) {
            if (plot.canAdd && plot.categories.length && !chartSeriesAddBudgetError(plot)) {
              seriesButton('계열 추가', capture, {
                kind: 'add',
                name: '',
                values: plot.categories.map(({ id }) => ({ categoryId: id, value: '' })),
              });
              const names = chartSeriesDisplayNames(plot.categories, '범주');
              categoryFields = plot.categories.map(({ id }, index) => {
                const row = doc.createElement('label');
                const input = doc.createElement('input');
                const text = `${names[index]} 값`;
                row.textContent = text + ' ';
                row.style.display = 'block';
                input.type = 'text';
                input.inputMode = 'decimal';
                input.setAttribute('aria-label', text);
                const advance = (event: KeyboardEvent) =>
                  focusOnEnter(event, categoryFields[index + 1]?.input ?? apply);
                input.addEventListener('input', updateAddDraft);
                input.addEventListener('keydown', advance);
                seriesListeners.push(() => {
                  input.removeEventListener('input', updateAddDraft);
                  input.removeEventListener('keydown', advance);
                });
                row.append(input);
                seriesValues.append(row);
                return { categoryId: id, input };
              });
            }
            const names = chartSeriesDisplayNames(plot.series, '계열');
            plot.series.forEach((row, index) => {
              if (row.canRemove)
                seriesButton(`${names[index]} 삭제`, capture, { kind: 'remove', seriesId: row.id });
            });
          }
        }
        series = capture;
        draft = next;
        const plot = editableChartSeriesPlot(capture);
        const addBudgetError = plot?.canAdd ? chartSeriesAddBudgetError(plot) : undefined;
        seriesPanel.hidden = seriesButtons.length === 0 && !addBudgetError;
        name.hidden = seriesValues.hidden = draft?.kind !== 'add';
        clear.hidden = !draft;
        if (draft?.kind === 'add') {
          if (name.value !== draft.name) name.value = draft.name;
          for (const [index, { input }] of categoryFields.entries()) {
            const value = draft.values[index].value;
            if (input.value !== value) input.value = value;
          }
        }
        const removedId = draft?.kind === 'remove' ? draft.seriesId : undefined;
        const removedIndex =
          removedId === undefined
            ? -1
            : (plot?.series.findIndex(({ id }) => id === removedId) ?? -1);
        seriesStatus.textContent =
          plot && removedIndex >= 0
            ? `삭제 예정 · ${chartSeriesDisplayNames(plot.series, '계열')[removedIndex]}`
            : (addBudgetError ?? '');
        update();
      },
      invalidate() {
        valid = false;
        status.textContent =
          '문서 상태가 바뀌었습니다. 차트를 다시 선택하거나 창을 다시 열어주세요.';
        update();
      },
      destroy() {
        if (disposed) return;
        disposed = true;
        for (const remove of removals) remove();
        if (callbacks.onSeriesDraft) releaseSeriesActions();
        layer.destroy();
      },
    };
  };
}
