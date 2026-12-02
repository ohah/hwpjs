import {
  chartSeriesDisplayNames,
  editableChartSeriesPlot,
  type ChartSeriesCapture,
  type ChartSeriesDraft,
} from './chart-series-draft.ts';

const plotNames: Readonly<Record<string, string>> = Object.freeze({
  barChart: '막대',
  lineChart: '꺾은선',
  areaChart: '영역',
  bar3DChart: '3D 막대',
  line3DChart: '3D 꺾은선',
  area3DChart: '3D 영역',
  radarChart: '방사형',
  surfaceChart: '표면형',
  surface3DChart: '3D 표면형',
});

interface PlotChoice {
  readonly plotNode: number;
  readonly kind: string;
  readonly canAdd: boolean;
  readonly canRemove: boolean;
}
interface PlotDiscovery {
  readonly plots: readonly PlotChoice[];
}

export function createChartSeriesView<Discovery extends PlotDiscovery>(options: {
  body: HTMLElement;
  apply: HTMLButtonElement;
  inputDisabled(): boolean;
  actionsDisabled(): boolean;
  onPlotSelect?(discovery: Discovery, offer: Discovery['plots'][number] | null): void;
  onSeriesDraft?(capture: ChartSeriesCapture, draft: ChartSeriesDraft | null): void;
  addBudgetError?(
    plot: NonNullable<ReturnType<typeof editableChartSeriesPlot>>,
  ): string | undefined;
}) {
  const { body, apply } = options;
  const doc = body.ownerDocument;
  let disposed = false;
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
  const plotLabel = doc.createElement('label');
  const plotSelect = doc.createElement('select');
  plotLabel.textContent = '계열을 변경할 플롯 ';
  plotSelect.setAttribute('aria-label', '계열을 변경할 플롯');
  plotLabel.append(plotSelect);
  plotLabel.hidden = true;
  let discovery: Discovery | null = null;
  if (options.onPlotSelect) body.append(plotLabel);
  if (options.onSeriesDraft) body.append(seriesPanel);
  const refresh = () => {
    const actionsDisabled = disposed || options.actionsDisabled();
    plotSelect.disabled = actionsDisabled;
    for (const button of seriesButtons) button.disabled = actionsDisabled;
    clear.disabled = actionsDisabled;
    name.disabled = disposed || options.inputDisabled();
    for (const { input } of categoryFields) input.disabled = name.disabled;
  };
  const removals: (() => void)[] = [];
  const listen = (node: EventTarget, kind: string, fn: (event: any) => void) => {
    node.addEventListener(kind, fn);
    removals.push(() => node.removeEventListener(kind, fn));
  };
  listen(plotSelect, 'change', () => {
    if (disposed || plotSelect.disabled || !discovery) return;
    const offer = discovery.plots.find(({ plotNode }) => String(plotNode) === plotSelect.value);
    options.onPlotSelect?.(discovery, offer ?? null);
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
      options.onSeriesDraft?.(capture, next);
      if (next.kind === 'add' && draft?.kind === 'add') name.focus();
    };
    button.addEventListener('click', stage);
    seriesListeners.push(() => button.removeEventListener('click', stage));
    seriesActions.append(button);
    seriesButtons.push(button);
  }
  function updateAddDraft() {
    if (!disposed && !name.disabled && series && draft?.kind === 'add') {
      options.onSeriesDraft?.(series, {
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
      !options.actionsDisabled() &&
      !event.isComposing &&
      event.keyCode !== 229 &&
      event.key === 'Enter' &&
      draft?.kind === 'add'
    ) {
      event.preventDefault();
      target.focus();
    }
  }
  if (options.onSeriesDraft) {
    listen(name, 'input', updateAddDraft);
    listen(name, 'keydown', (event: KeyboardEvent) =>
      focusOnEnter(event, categoryFields[0]?.input ?? apply),
    );
    listen(clear, 'click', () => {
      if (!disposed && !clear.disabled && series && draft) options.onSeriesDraft?.(series, null);
    });
  }
  return {
    showPlotChoices(next: Discovery | null) {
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
        option.textContent = plotNames[offer.kind] ?? offer.kind;
        option.disabled = !offer.canAdd && !offer.canRemove;
        plotSelect.append(option);
      }
      plotSelect.value = '';
      refresh();
    },
    showSeriesDraft(capture: ChartSeriesCapture | null, next: ChartSeriesDraft | null) {
      if (!options.onSeriesDraft) return;
      if (capture !== series) {
        releaseSeriesActions();
        const plot = editableChartSeriesPlot(capture);
        if (capture && plot) {
          if (plot.canAdd && plot.categories.length && !options.addBudgetError?.(plot)) {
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
      const addBudgetError = plot?.canAdd ? options.addBudgetError?.(plot) : undefined;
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
        removedId === undefined ? -1 : (plot?.series.findIndex(({ id }) => id === removedId) ?? -1);
      seriesStatus.textContent =
        plot && removedIndex >= 0
          ? `삭제 예정 · ${chartSeriesDisplayNames(plot.series, '계열')[removedIndex]}`
          : (addBudgetError ?? '');
      refresh();
    },
    refresh,
    destroy() {
      disposed = true;
      for (const remove of removals.splice(0)) remove();
      releaseSeriesActions();
      plotLabel.remove();
      seriesPanel.remove();
    },
  };
}
