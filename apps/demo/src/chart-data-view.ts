import { createChartSeriesRenameView } from './chart-series-rename-view.ts';
import type {
  RenameCapture,
  RenameDiscovery,
  RenameDraft,
  RenameChoice,
} from './hwpx-chart-series-rename-port.ts';
import type { HwpxChartSeriesPlotDiscovery } from '@hwpjs/core';
import { createDialogLayer } from './dialog-layer.ts';
import { editableChartPoint, type ChartCapture } from './chart-data-port.ts';
import { createChartDataTable } from './chart-data-grid.ts';
import type { ChartDataViewFactory } from './chart-data-controller.ts';
import {
  chartSeriesAddBudgetError,
  chartSeriesDisplayNames,
  type ChartSeriesEditDraft,
} from './chart-series-draft.ts';
import { createChartSeriesView } from './chart-series-view.ts';
import { createChartPointStructureView } from './chart-point-structure-view.ts';
import { createChartCategoryStructureView } from './chart-category-structure-view.ts';

import { createChartRightValueAxisBoundsView } from './chart-right-value-axis-bounds-view.ts';
import {
  checkedRightAxisBoundsDraft,
  invalidRightAxisBounds,
} from './hwpx-chart-right-axis-ui-port.ts';

import {
  createChartBarDirectionChangeView,
  createChartBarGroupingChangeView,
  createChartLineAreaGroupingChangeView,
  createChartKindChangeView,
  createChart3DKindChangeView,
} from './chart-kind-change-view.ts';

export function chartDataViewFactory(root: HTMLElement): ChartDataViewFactory {
  return (targets, callbacks) => {
    const doc = root.ownerDocument;
    let disposed = false,
      busy = false,
      valid = false,
      composing = false,
      key229 = false;
    let fields: HTMLInputElement[] = [];
    let draft: ChartSeriesEditDraft | null = null;
    let lineAreaGroupingView: ReturnType<typeof createChartLineAreaGroupingChangeView> | undefined;
    let groupingView: ReturnType<typeof createChartBarGroupingChangeView> | undefined;
    let directionView: ReturnType<typeof createChartBarDirectionChangeView> | undefined;
    let kindView:
      | ReturnType<typeof createChartKindChangeView | typeof createChart3DKindChangeView>
      | undefined;
    let rightAxisView: ReturnType<typeof createChartRightValueAxisBoundsView> | undefined;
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
    hint.textContent =
      '값과 이름을 고친 뒤 한 번에 적용합니다. 위아래 화살표로 칸을 옮기고, 스프레드시트에서 복사한 칸을 붙여 넣을 수 있습니다.';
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
    const seriesView = createChartSeriesView<HwpxChartSeriesPlotDiscovery>({
      body: layer.body,
      apply,
      inputDisabled: () => busy || !valid,
      actionsDisabled: () => busy || !valid || composing || key229,
      onPlotSelect: callbacks.onPlotSelect,
      onSeriesDraft: callbacks.onSeriesDraft,
      onXySeriesDraft: callbacks.onSeriesDraft,
      addBudgetError: chartSeriesAddBudgetError,
    });
    let chartShown = false;
    let renameCapture: RenameCapture | null = null;
    let renameDraft: RenameDraft | undefined;
    let renameDiscovery: RenameDiscovery | null = null;
    const renameView = callbacks.onRenameSelect
      ? createChartSeriesRenameView<RenameChoice>({
          body: layer.body,
          onSelect(choice) {
            if (renameDiscovery) callbacks.onRenameSelect?.(renameDiscovery, choice);
          },
          onInput(value) {
            if (!renameCapture || busy || !chartShown) return;
            renameDraft =
              value === renameCapture.name ? undefined : { capture: renameCapture, value };
            update();
          },
        })
      : null;
    const categoryView = callbacks.onCategoryOpen
      ? createChartCategoryStructureView({
          body: layer.body,
          onOpen: callbacks.onCategoryOpen,
          onChange: () => update(),
        })
      : null;
    const pointView = callbacks.onPointOpen
      ? createChartPointStructureView({
          body: layer.body,
          apply,
          bubble: false,
          onOpen: callbacks.onPointOpen,
          onSelect: callbacks.onPointSelect,
          onChange: () => update(),
        })
      : null;
    categoryView?.setAvailable(false);
    layer.footer.append(apply, cancel);
    const update = () => {
      select.disabled = busy || composing || key229;
      const bounds = rightAxisView?.change();
      let boundsError: string | undefined;
      if (bounds) {
        try {
          checkedRightAxisBoundsDraft(bounds.value);
        } catch {
          boundsError = invalidRightAxisBounds;
        }
      }
      const structuralDraft =
        !!draft ||
        categoryView?.hasDraft() ||
        !!pointView?.change() ||
        !!bounds ||
        !!kindView?.change() ||
        !!directionView?.change() ||
        !!groupingView?.change() ||
        !!lineAreaGroupingView?.change();
      rightAxisView?.refresh(busy || !chartShown, boundsError);
      kindView?.refresh(busy || !chartShown || composing || key229);
      directionView?.refresh(busy || !chartShown || composing || key229);
      lineAreaGroupingView?.refresh(busy || !chartShown || composing || key229);
      groupingView?.refresh(busy || !chartShown || composing || key229);
      apply.disabled =
        busy ||
        !!boundsError ||
        (!valid && !renameDraft && !structuralDraft) ||
        (!structuralDraft &&
          !renameDraft &&
          !fields.some((input) => input.dataset.editable === 'true')) ||
        composing ||
        key229;
      seriesView.refresh();
      categoryView?.refresh(busy || !chartShown, busy || !chartShown || composing || key229);
      pointView?.refresh(busy || !chartShown, busy || !chartShown || composing || key229);
      renameView?.refresh(busy || !chartShown || composing || key229, busy || !chartShown);
      for (const input of fields)
        input.disabled = busy || !valid || input.dataset.editable !== 'true';
    };
    const removals: (() => void)[] = [];
    const listen = (node: EventTarget, kind: string, fn: (event: any) => void) => {
      node.addEventListener(kind, fn);
      removals.push(() => node.removeEventListener(kind, fn));
    };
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
      if (apply.disabled || disposed) return;
      const values = fields.map((input) => input.value);
      const category = categoryView?.change();
      const point = pointView?.change();
      const bounds = rightAxisView?.change();
      const kind = kindView?.change();
      const direction = directionView?.change();
      const grouping = groupingView?.change();
      const lineAreaGrouping = lineAreaGroupingView?.change();
      if (point || category || bounds || kind || direction || grouping || lineAreaGrouping)
        callbacks.onApply(
          values,
          renameDraft,
          category ?? undefined,
          point ?? undefined,
          bounds?.value,
          kind ?? undefined,
          direction ?? undefined,
          grouping ?? undefined,
          lineAreaGrouping ?? undefined,
        );
      else if (renameDraft) callbacks.onApply(values, renameDraft);
      else callbacks.onApply(values);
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
        chartShown = current !== null;
        valid =
          current !== null &&
          (callbacks.onSeriesDraft !== undefined || current.points.some(editableChartPoint));
        const table = current && createChartDataTable(doc, current.points, editableChartPoint);
        if (table) {
          fields = table.fields;
          rows.append(table.element);
        }
        const counts = { number: 0, text: 0, other: 0 };
        (table ? [] : (current?.points ?? [])).forEach((point) => {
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
      showRenameChoices(discovery) {
        renameDiscovery = discovery;
        renameView?.showChoices(
          discovery?.plots.flatMap((plot, i) => {
            const label =
              plot.kind === 'barChart' ? '막대' : plot.kind === 'lineChart' ? '꺾은선' : '플롯';
            const names = chartSeriesDisplayNames(plot.series, '계열');
            return plot.series.flatMap((series, index) =>
              series.canRename
                ? [{ label: `${label} ${i + 1} · ${names[index]}`, choice: { plot, series } }]
                : [],
            );
          }) ?? [],
        );
        update();
      },
      showRenameCapture(capture) {
        renameCapture = capture;
        renameDraft = undefined;
        renameView?.showName(capture?.name ?? null);
        update();
      },
      setCategoryAvailable: categoryView?.setAvailable,
      showCategoryCapture(capture) {
        categoryView?.show(capture);
        update();
        if (capture) categoryView?.focusAction();
      },
      setPointAvailable: pointView?.setAvailable,
      showPointChoices(choices) {
        pointView?.showChoices(choices);
        update();
        if (choices) pointView?.focusAction();
      },
      showPointCapture(capture, bubble) {
        if (bubble !== undefined) pointView?.setBubble(bubble);
        pointView?.showSelected(capture);
        update();
      },
      showBarGrouping(grouping, standardAvailable = false) {
        groupingView?.destroy();
        groupingView = grouping
          ? createChartBarGroupingChangeView({
              body: layer.body,
              standardAvailable,
              grouping,
              onChange: () => update(),
            })
          : undefined;
        update();
      },
      showLineAreaGrouping(grouping) {
        lineAreaGroupingView?.destroy();
        lineAreaGroupingView = grouping
          ? createChartLineAreaGroupingChangeView({
              body: layer.body,
              grouping,
              onChange: () => update(),
            })
          : undefined;
        update();
      },
      showBarDirection(direction) {
        directionView?.destroy();
        directionView = direction
          ? createChartBarDirectionChangeView({
              body: layer.body,
              direction,
              onChange: () => update(),
            })
          : undefined;
        update();
      },
      showChartKind(kind) {
        kindView?.destroy();
        kindView = kind
          ? kind === 'line3DChart' || kind === 'area3DChart'
            ? createChart3DKindChangeView({ body: layer.body, kind, onChange: () => update() })
            : createChartKindChangeView({ body: layer.body, kind, onChange: () => update() })
          : undefined;
        update();
      },
      showRightAxisBounds(bounds) {
        rightAxisView?.destroy();
        rightAxisView = bounds
          ? createChartRightValueAxisBoundsView({
              body: layer.body,
              bounds,
              onInput: () => update(),
            })
          : undefined;
        update();
      },
      showPlotChoices: seriesView.showPlotChoices,
      showSeriesDraft(capture, next) {
        if (!callbacks.onSeriesDraft) return;
        draft = next;
        seriesView.showSeriesDraft(capture, next);
        update();
      },
      invalidate() {
        chartShown = valid = false;
        status.textContent =
          '문서 상태가 바뀌었습니다. 차트를 다시 선택하거나 창을 다시 열어주세요.';
        update();
      },
      destroy() {
        if (disposed) return;
        disposed = true;
        for (const remove of removals) remove();
        renameView?.destroy();
        seriesView.destroy();
        categoryView?.destroy();
        pointView?.destroy();
        rightAxisView?.destroy();
        kindView?.destroy();
        directionView?.destroy();
        groupingView?.destroy();
        lineAreaGroupingView?.destroy();
        layer.destroy();
      },
    };
  };
}
