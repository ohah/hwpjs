import {
  createChartBarDirectionChangeView,
  createChartBarGroupingChangeView,
  createChartLineAreaGroupingChangeView,
  createChartKindChangeView,
  createChart3DKindChangeView,
} from './chart-kind-change-view.ts';
import { createChartSeriesRenameView } from './chart-series-rename-view.ts';
import {
  createHwp5ChartDataEditor,
  type HeadlessEditor,
  type Hwp5ChartDataTarget,
  type Hwp5ChartDataCapture,
  type Hwp5ChartLiteralEdit,
} from '@hwpjs/core';
import {
  isHwp5CircularLiteralProfile,
  HWP5_CHART_LITERAL_BUBBLE_PROFILE,
  HWP5_CHART_LITERAL_AREA_PROFILE,
  HWP5_CHART_LITERAL_AREA_3D_PROFILE,
  HWP5_CHART_LITERAL_LINE_PROFILE,
  HWP5_CHART_LITERAL_LINE_3D_PROFILE,
  HWP5_CHART_LITERAL_COMBO_PROFILE,
  hwp5ChartLiteralScatterStyle,
  hwp5ChartSeriesSingletonKind,
  isHwp5CoordinateLiteralProfile,
} from '../../../js/hwp5-chart-literal-profiles.mjs';
// @ts-ignore Raw decimal validation shared with the private JS transport.
import { checkedHwp5PieLiteralEdits } from '../../../js/hwp5-chart-pie-literal.mjs';
import { checkedHwp5LiteralEdits } from '../../../js/hwp5-chart-literal-edit.mjs';
import { createDialogLayer } from './dialog-layer.ts';
// @ts-ignore Shared display-only projection, not an edit lease.
import { createHwp5LiteralGridProjection } from '../../../web/preview/hwp5-literal-grid-projection.mjs';
// @ts-ignore Existing shared DOM grid keeps its HWPX defaults.
import { createChartPointGrid } from '../../../web/preview/chart-point-grid.mjs';
import {
  chartCategoryChangeError,
  createChartCategoryStructureView,
} from './chart-category-structure-view.ts';
import type {
  Hwp5ChartCategoryUiCapture,
  Hwp5ChartCategoryUiPort,
} from './hwp5-chart-category-ui-port.ts';
import { createChartPointStructureView } from './chart-point-structure-view.ts';
import type { Hwp5ChartPointUiCapture, Hwp5ChartPointUiPort } from './hwp5-chart-point-ui-port.ts';
import { createChartRightValueAxisBoundsView } from './chart-right-value-axis-bounds-view.ts';
import { checkedHwp5RightValueAxisBounds } from '../../../js/hwp5-chart-right-value-axis.mjs';
import { createChartSeriesView } from './chart-series-view.ts';
import {
  chartSeriesAddInputError,
  chartSeriesXyInputError,
  chartSeriesXyPointError,
  chartSeriesDisplayNames,
  editableChartSeriesPlot,
  matchesChartSeriesCategories,
  matchesChartSeriesXy,
  type ChartSeriesCapture,
  type ChartSeriesDraft,
  type ChartSeriesXyDraft,
} from './chart-series-draft.ts';
import type {
  Hwp5ChartSeriesUiPort,
  Hwp5SeriesCapture,
  Hwp5SeriesChange,
  Hwp5SeriesDiscovery,
  Hwp5SeriesPlotOffer,
} from './hwp5-chart-series-ui-port.ts';

export function createHwp5ChartDataTool(options: {
  root: HTMLElement;
  editor: HeadlessEditor;
  onStatus(text: string): void;
  onClose(): void;
  onPresentationChange?(): void;
  seriesPort?: Hwp5ChartSeriesUiPort;
  categoryPort?: Hwp5ChartCategoryUiPort;
  pointPort?: Hwp5ChartPointUiPort;
}) {
  const api = createHwp5ChartDataEditor(options.editor);
  let disposed = false,
    busy = false,
    epoch = 0;
  let seriesWork = Promise.resolve();
  let structureWork = Promise.resolve();
  type Session = {
    capture: Hwp5ChartDataCapture | null;
    layer: ReturnType<typeof createDialogLayer>;
    destroyGrid?: () => void;
  };
  let session: Session | null = null;
  const close = (restore = false) => {
    ++epoch;
    const old = session;
    session = null;
    old?.destroyGrid?.();
    old?.layer.destroy();
    if (restore && old?.capture && !disposed && !busy && api.current(old.capture))
      options.onClose();
  };
  const stop = options.editor.registerStateListener(() => {
    if (session && !busy && session.capture && !api.current(session.capture)) close();
  });
  return {
    presentation() {
      return disposed || busy
        ? { enabled: false, reason: '차트 데이터를 처리하고 있습니다.' }
        : api.presentation();
    },
    async open(target?: Hwp5ChartDataTarget) {
      if (disposed || busy) return;
      if (session) {
        session.layer.element.focus();
        return;
      }
      const openingState = options.editor.getEditorState();
      const ticket = ++epoch;
      busy = true;
      options.onPresentationChange?.();
      try {
        if (!target) {
          const targets = api.targets();
          if (targets.length !== 1) throw Error('편집할 차트를 먼저 선택하세요.');
          target = targets[0];
        }
        const capture = await api.capture(target);
        if (disposed || ticket !== epoch || !api.current(capture)) return;
        const coordinate = isHwp5CoordinateLiteralProfile(capture.profile);
        const seriesPort =
          coordinate ||
          capture.profile === HWP5_CHART_LITERAL_COMBO_PROFILE ||
          hwp5ChartSeriesSingletonKind(capture.profile)
            ? options.seriesPort
            : undefined;
        const bubble = capture.profile === HWP5_CHART_LITERAL_BUBBLE_PROFILE;
        const scatterStyle = hwp5ChartLiteralScatterStyle(capture.profile);
        const minXyPoints = scatterStyle === 'line' || scatterStyle === 'smooth' ? 2 : 1;
        const projection = createHwp5LiteralGridProjection(capture.literals, capture.profile);
        let composing = false,
          key229 = false,
          selected = 1;
        const drafts = new Map<number, string>();
        const doc = options.root.ownerDocument;
        const layer = createDialogLayer(options.root, {
          role: 'hwp5-chart-data',
          title: '기존 HWP5 차트 데이터 편집',
          mode: 'modal',
          onDismiss: () => {
            if (!busy && !composing && !key229) close(true);
          },
        });
        const current: Session = { capture, layer };
        session = current;
        const table = doc.createElement('table'),
          head = doc.createElement('thead'),
          body = doc.createElement('tbody');
        table.append(head, body);
        const input = doc.createElement('input'),
          status = doc.createElement('p'),
          note = doc.createElement('p'),
          apply = doc.createElement('button'),
          cancel = doc.createElement('button');
        input.type = 'text';
        input.setAttribute('aria-label', coordinate ? '선택한 차트 좌표' : '선택한 차트 값');
        status.setAttribute('role', 'status');
        apply.type = cancel.type = 'button';
        apply.textContent = '변경 일괄 적용';
        cancel.textContent = '취소';
        const pageButtons = Object.fromEntries(
          ['previousRows', 'nextRows', 'previousColumns', 'nextColumns'].map((key, i) => {
            const button = doc.createElement('button');
            button.type = 'button';
            button.textContent = (
              coordinate
                ? ['이전 점', '다음 점', '이전 좌표 열', '다음 좌표 열']
                : ['이전 범주', '다음 범주', '이전 계열', '다음 계열']
            )[i];
            return [key, button];
          }),
        ) as Record<
          'previousRows' | 'nextRows' | 'previousColumns' | 'nextColumns',
          HTMLButtonElement
        >;
        let structure: Hwp5SeriesCapture | null = null;
        let seriesDisplay: ChartSeriesCapture | null = null;
        let seriesDraft: ChartSeriesDraft | ChartSeriesXyDraft | null = null;
        let seriesTicket = 0;
        type Choices = {
          readonly owner: Hwp5SeriesDiscovery;
          readonly plots: readonly (Hwp5SeriesPlotOffer & {
            readonly canRemove: boolean;
            readonly owner: Hwp5SeriesPlotOffer;
          })[];
        };
        let choices: Choices | null = null;
        const releaseSeries = async (owner: Hwp5SeriesCapture) => {
          try {
            await seriesPort?.release(owner);
          } catch {
            // The port retires a released lease even if its cleanup reply fails.
          }
        };
        const clearSeries = () => {
          const owner = structure;
          if (owner) seriesWork = seriesWork.then(() => releaseSeries(owner));
          structure = seriesDisplay = seriesDraft = null;
          seriesView?.showSeriesDraft(null, null);
        };
        let structureLoading = false;
        const ready = () =>
          !disposed &&
          session === current &&
          !busy &&
          !structureLoading &&
          !composing &&
          !key229 &&
          api.current(capture);
        const grid = createChartPointGrid({
          head,
          body,
          ...pageButtons,
          note,
          getChart: () => projection.chart,
          projectModel: projection.projectModel,
          rowLabel: coordinate ? '점' : '범주',
          getSelected: () => selected,
          getDraft: (id: number) => drafts.get(id),
          accepts: (kind: string) =>
            (coordinate
              ? ['hwp5_literal_x', 'hwp5_literal_y', ...(bubble ? ['hwp5_literal_size'] : [])]
              : ['hwp5_literal_category', 'hwp5_literal_value']
            ).includes(kind),
          ready,
          select: (id: number) => {
            if (!ready()) return;
            selected = id;
            input.value = drafts.get(id) ?? projection.chart.values.points[id].value;
            grid.reveal();
          },
        });
        layer.body.append(table, ...Object.values(pageButtons), note, input);
        let rename: { series: number; expected: string; value: string } | null = null;
        const sourceSeries = capture.literals.series;
        let renameSeries = 0;
        const renameView =
          capture.seriesRenameAvailable === true
            ? createChartSeriesRenameView<number>({
                body: layer.body,
                onSelect(series) {
                  if (!ready() || series === null || !sourceSeries[series]) return;
                  renameSeries = series;
                  rename = null;
                  renameView?.showName(sourceSeries[series].name);
                  update();
                },
                onInput(value) {
                  if (disposed || session !== current || busy || !api.current(capture)) return;
                  const expected = sourceSeries[renameSeries].name;
                  rename = value === expected ? null : { series: renameSeries, expected, value };
                  update();
                },
              })
            : null;
        if (renameView) {
          renameView.showChoices(
            chartSeriesDisplayNames(sourceSeries, '계열').map((label, choice) => ({
              label,
              choice,
            })),
            true,
          );
          renameView.showName(sourceSeries[0].name);
        }
        layer.body.append(status);
        const stageSeriesDraft = (
          display: ChartSeriesCapture,
          draft: ChartSeriesDraft | ChartSeriesXyDraft | null,
        ) => {
          if (
            session !== current ||
            busy ||
            !api.current(capture) ||
            display !== seriesDisplay ||
            !structure ||
            !seriesPort?.current(structure)
          )
            return;
          if (!ready() && !(draft && draft.kind !== 'remove' && seriesDraft?.kind === draft.kind))
            return;
          const plot = editableChartSeriesPlot(display);
          if (!plot) return;
          if (
            (draft?.kind === 'add' &&
              (!plot.canAdd || !matchesChartSeriesCategories(plot, draft.values))) ||
            (draft?.kind === 'add-xy' && (!plot.canAdd || !matchesChartSeriesXy(plot, draft))) ||
            (draft?.kind === 'remove' &&
              !plot.series.some((row) => row.id === draft.seriesId && row.canRemove))
          )
            return;
          seriesDraft = draft;
          seriesView?.showSeriesDraft(display, draft);
          update();
        };
        const seriesView = seriesPort
          ? createChartSeriesView<Choices>({
              body: layer.body,
              apply,
              inputDisabled: () => busy || session !== current || !api.current(capture),
              actionsDisabled: () => !ready(),
              onPlotSelect(discovery, offer) {
                if (
                  !ready() ||
                  choices !== discovery ||
                  !seriesPort.discoveryCurrent(discovery.owner)
                )
                  return;
                const sequence = ++seriesTicket;
                clearSeries();
                update();
                if (!offer) return;
                const livePlot = () =>
                  session === current &&
                  sequence === seriesTicket &&
                  api.current(capture) &&
                  seriesPort.discoveryCurrent(discovery.owner);
                seriesWork = seriesWork.then(async () => {
                  try {
                    if (!livePlot()) return;
                    const owner = await seriesPort.capturePlot(discovery.owner, offer.owner);
                    if (
                      !livePlot() ||
                      !seriesPort.current(owner) ||
                      owner.plot.plotNode !== offer.plotNode ||
                      owner.plot.kind !== offer.kind ||
                      owner.plot.maxAppendPoints !== offer.maxAppendPoints
                    ) {
                      await releaseSeries(owner);
                      return;
                    }
                    if (
                      coordinate &&
                      owner.plot.kind !== (bubble ? 'bubbleChart' : 'scatterChart')
                    ) {
                      await releaseSeries(owner);
                      return;
                    }
                    const display = {
                      plots: [
                        {
                          kind: owner.plot.kind,
                          canAdd: owner.plot.canAdd,
                          ...(coordinate && owner.plot.maxAppendPoints !== undefined
                            ? {
                                xy: {
                                  bubble,
                                  minPoints: minXyPoints,
                                  maxPoints: owner.plot.maxAppendPoints,
                                },
                              }
                            : {}),
                          categories: owner.categories.map((name, index) => ({
                            id: String(index),
                            name,
                          })),
                          series: owner.plot.series.map((row) => ({
                            id: String(row.seriesNode),
                            name: row.name,
                            canRemove: row.canRemove,
                          })),
                        },
                      ],
                    };
                    if (!editableChartSeriesPlot(display)) {
                      await releaseSeries(owner);
                      return;
                    }
                    structure = owner;
                    seriesDisplay = display;
                    seriesView?.showSeriesDraft(display, null);
                  } catch {
                    if (session === current && sequence === seriesTicket)
                      status.textContent = '선택한 차트 플롯의 계열을 편집할 수 없습니다.';
                  }
                });
              },
              onSeriesDraft: stageSeriesDraft,
              onXySeriesDraft: stageSeriesDraft,
            })
          : null;
        const categoryPort =
          !coordinate && options.categoryPort?.available() ? options.categoryPort : undefined;
        let categoryOwner: Hwp5ChartCategoryUiCapture | null = null;
        const releaseCategory = async (owner: Hwp5ChartCategoryUiCapture) => {
          try {
            await categoryPort?.release(owner);
          } catch {
            // Closing the dialog retires the UI owner even if cleanup fails.
          }
        };
        const clearCategory = () => {
          const owner = categoryOwner;
          categoryOwner = null;
          if (owner) structureWork = structureWork.then(() => releaseCategory(owner));
        };
        const categoryView = categoryPort
          ? createChartCategoryStructureView({
              body: layer.body,
              onOpen() {
                if (!ready() || !categoryPort.available()) return;
                structureLoading = true;
                update();
                structureWork = structureWork.then(async () => {
                  let failed = false;
                  try {
                    if (disposed || session !== current || !api.current(capture)) return;
                    const owner = await categoryPort.capture(capture);
                    if (
                      disposed ||
                      session !== current ||
                      !api.current(capture) ||
                      !categoryPort.current(owner) ||
                      owner.profile !== capture.profile
                    ) {
                      await releaseCategory(owner);
                      return;
                    }
                    categoryOwner = owner;
                    categoryView?.show({
                      categories: owner.categories,
                      series: owner.series,
                      canAdd: owner.categories.length < owner.maxCategories,
                      canRemove: owner.categories.length > owner.minCategories,
                    });
                  } catch {
                    failed = true;
                  } finally {
                    structureLoading = false;
                    if (session === current) {
                      update();
                      if (failed)
                        status.textContent = '이 차트의 범주를 추가하거나 삭제할 수 없습니다.';
                      else if (categoryOwner) categoryView?.focusAction();
                    }
                  }
                });
              },
              onChange() {
                update();
              },
            })
          : null;
        const pointPort = coordinate ? options.pointPort : undefined;
        let pointOwner: Hwp5ChartPointUiCapture | null = null;
        const releasePoint = async (owner: Hwp5ChartPointUiCapture) => {
          try {
            await pointPort?.release(owner);
          } catch {
            // The dialog has retired this owner.
          }
        };
        const clearPoint = () => {
          const owner = pointOwner;
          pointOwner = null;
          if (owner) structureWork = structureWork.then(() => releasePoint(owner));
        };
        const pointView = pointPort
          ? createChartPointStructureView({
              body: layer.body,
              apply,
              bubble,
              onOpen() {
                if (!ready()) return;
                structureLoading = true;
                update();
                structureWork = structureWork.then(async () => {
                  let failed = false;
                  try {
                    if (disposed || session !== current || !api.current(capture)) return;
                    if (!pointPort.available()) return;
                    const owner = await pointPort.capture(capture);
                    if (
                      disposed ||
                      session !== current ||
                      !api.current(capture) ||
                      !pointPort.current(owner) ||
                      owner.profile !== capture.profile
                    ) {
                      await releasePoint(owner);
                      return;
                    }
                    pointOwner = owner;
                    pointView?.show(
                      owner.series.map((series) => ({
                        ...series,
                        canAdd: series.points.length < series.maxPoints,
                        canRemove: series.points.length > series.minPoints,
                      })),
                    );
                  } catch {
                    failed = true;
                  } finally {
                    structureLoading = false;
                    if (session === current) {
                      update();
                      if (failed)
                        status.textContent = '이 차트의 점을 추가하거나 삭제할 수 없습니다.';
                      else if (pointOwner) pointView?.focusAction();
                    }
                  }
                });
              },
              onChange() {
                update();
              },
            })
          : null;
        const rightBounds =
          capture.profile === HWP5_CHART_LITERAL_COMBO_PROFILE
            ? capture.rightValueAxisBounds
            : null;
        const rightBoundsView = rightBounds
          ? createChartRightValueAxisBoundsView({
              body: layer.body,
              bounds: rightBounds,
              onInput: () => update(),
            })
          : null;
        const kind = capture.chartKind;
        const kindView =
          (kind === 'lineChart' && capture.profile === HWP5_CHART_LITERAL_LINE_PROFILE) ||
          (kind === 'areaChart' && capture.profile === HWP5_CHART_LITERAL_AREA_PROFILE)
            ? createChartKindChangeView({ body: layer.body, kind, onChange: () => update() })
            : (kind === 'line3DChart' && capture.profile === HWP5_CHART_LITERAL_LINE_3D_PROFILE) ||
                (kind === 'area3DChart' && capture.profile === HWP5_CHART_LITERAL_AREA_3D_PROFILE)
              ? createChart3DKindChangeView({ body: layer.body, kind, onChange: () => update() })
              : null;
        const direction = capture.barDirection;
        const directionView =
          direction === 'col' || direction === 'bar'
            ? createChartBarDirectionChangeView({
                body: layer.body,
                direction,
                onChange: () => update(),
              })
            : null;
        const grouping = capture.barGrouping;
        const groupingView = grouping
          ? createChartBarGroupingChangeView({
              body: layer.body,
              grouping,
              onChange: () => update(),
            })
          : null;
        const lineAreaGrouping = capture.lineAreaGrouping;
        const lineAreaGroupingView = lineAreaGrouping
          ? createChartLineAreaGroupingChangeView({
              body: layer.body,
              grouping: lineAreaGrouping,
              onChange: () => update(),
            })
          : null;
        current.destroyGrid = () => {
          seriesTicket++;
          clearSeries();
          seriesView?.destroy();
          clearCategory();
          categoryView?.destroy();
          clearPoint();
          pointView?.destroy();
          rightBoundsView?.destroy();
          kindView?.destroy();
          directionView?.destroy();
          groupingView?.destroy();
          lineAreaGroupingView?.destroy();
          renameView?.destroy();
          grid.close();
        };
        const draftEdits = () => {
          const edits: Hwp5ChartLiteralEdit[] = [];
          for (const [id, value] of drafts) {
            const address = projection.cellAddress(id);
            if (!address) throw Error('InvalidChartCell');
            if (address.kind === 'coordinate') {
              const { axis, series, point, expected } = address;
              edits.push({ coordinate: { axis, series, point, expected, value } });
            } else if (address.kind === 'category') {
              edits.push({
                category: { category: address.category, expected: address.expected, value },
              });
            } else {
              const { series, category, expected } = address;
              edits.push({ value: { series, category, expected, value } });
            }
          }
          return edits;
        };
        const circular = isHwp5CircularLiteralProfile(capture.profile);
        const validateDraft = (edits: readonly Hwp5ChartLiteralEdit[]) => {
          if (coordinate) checkedHwp5LiteralEdits(edits, capture.profile, capture.literals);
          if (circular) checkedHwp5PieLiteralEdits(capture.literals, edits, capture.profile);
        };
        const renameError = () => {
          if (!rename) return undefined;
          if (drafts.size || seriesDraft)
            return '계열 이름 변경은 값·범주 또는 계열 구조 변경과 따로 적용하세요.';
          try {
            checkedHwp5LiteralEdits(
              [{ series_name: rename }],
              capture.profile,
              capture.literals,
              capture.seriesRenameAvailable,
            );
          } catch {
            return '계열 이름에 사용할 수 있는 문자와 UTF-8 4,096바이트 한도를 확인하세요.';
          }
        };
        const rightBoundsError = () => {
          const bounds = rightBoundsView?.change();
          if (!bounds) return undefined;
          if (
            drafts.size ||
            rename ||
            seriesDraft ||
            categoryView?.hasDraft() ||
            pointView?.change()
          )
            return '오른쪽 값 축 범위는 다른 차트 변경과 따로 적용하세요.';
          try {
            checkedHwp5RightValueAxisBounds(bounds.value);
          } catch {
            return '오른쪽 값 축의 최솟값과 최댓값을 오름차순의 유한한 숫자로 입력하세요.';
          }
        };
        const kindChangeError = () =>
          kindView?.change() &&
          (drafts.size ||
            rename ||
            seriesDraft ||
            categoryView?.hasDraft() ||
            pointView?.change() ||
            rightBoundsView?.change())
            ? '차트 종류는 다른 차트 변경과 따로 적용하세요.'
            : undefined;
        const directionChangeError = () =>
          directionView?.change() &&
          (drafts.size ||
            rename ||
            seriesDraft ||
            categoryView?.hasDraft() ||
            pointView?.change() ||
            rightBoundsView?.change() ||
            kindView?.change())
            ? '막대 방향은 다른 차트 변경과 따로 적용하세요.'
            : undefined;
        const groupingChangeError = () =>
          groupingView?.change() &&
          (drafts.size ||
            rename ||
            seriesDraft ||
            categoryView?.hasDraft() ||
            pointView?.change() ||
            rightBoundsView?.change() ||
            kindView?.change() ||
            directionView?.change())
            ? '막대 그룹 방식은 다른 차트 변경과 따로 적용하세요.'
            : undefined;
        const lineAreaGroupingChangeError = () =>
          lineAreaGroupingView?.change() &&
          (drafts.size ||
            rename ||
            seriesDraft ||
            categoryView?.hasDraft() ||
            pointView?.change() ||
            rightBoundsView?.change() ||
            kindView?.change() ||
            directionView?.change() ||
            groupingView?.change())
            ? '선·영역 그룹 방식은 다른 차트 변경과 따로 적용하세요.'
            : undefined;
        const update = () => {
          const live = ready();
          input.disabled =
            disposed || session !== current || busy || structureLoading || !api.current(capture);
          cancel.disabled = busy;
          let valid = true;
          if (circular || coordinate) {
            try {
              validateDraft(draftEdits());
              status.textContent = '';
            } catch (error) {
              valid = false;
              status.textContent =
                (coordinate
                  ? bubble
                    ? '버블 차트 좌표와 크기를 확인하세요. '
                    : '분산형 차트 좌표를 확인하세요. '
                  : '원형·도넛 차트 값을 확인하세요. ') + String(error);
            }
          }
          input.setAttribute('aria-invalid', String(!valid));
          const invalidRename = renameError();
          const invalidBounds = rightBoundsError();
          const invalidKind = kindChangeError();
          const invalidDirection = directionChangeError();
          const invalidGrouping = groupingChangeError();
          const invalidLineAreaGrouping = lineAreaGroupingChangeError();
          lineAreaGroupingView?.refresh(!live, invalidLineAreaGrouping);
          groupingView?.refresh(!live, invalidGrouping);
          directionView?.refresh(!live, invalidDirection);
          kindView?.refresh(!live, invalidKind);
          rightBoundsView?.refresh(input.disabled, invalidBounds);
          renameView?.refresh(!live, input.disabled, invalidRename);
          apply.disabled =
            !live ||
            !valid ||
            !!invalidRename ||
            !!invalidBounds ||
            !!invalidKind ||
            !!invalidDirection ||
            !!invalidGrouping ||
            !!invalidLineAreaGrouping ||
            (!drafts.size &&
              !seriesDraft &&
              !rename &&
              !categoryView?.hasDraft() &&
              !pointView?.change() &&
              !rightBoundsView?.change() &&
              !kindView?.change() &&
              !directionView?.change() &&
              !groupingView?.change() &&
              !lineAreaGroupingView?.change());
          grid.refresh();
          seriesView?.refresh();
          categoryView?.refresh(input.disabled, !live);
          pointView?.refresh(input.disabled, !live);
        };
        input.value = projection.chart.values.points[selected].value;
        input.addEventListener('input', () => {
          if (disposed || session !== current || busy || !api.current(capture)) return;
          const original = projection.chart.values.points[selected].value;
          if (input.value === original) drafts.delete(selected);
          else drafts.set(selected, input.value);
          update();
        });
        layer.element.addEventListener('compositionstart', () => {
          composing = true;
          update();
        });
        layer.element.addEventListener('compositionend', () => {
          composing = false;
          key229 = false;
          update();
        });
        layer.element.addEventListener('keydown', (event) => {
          if (event.isComposing || event.keyCode === 229) {
            key229 = true;
            update();
          }
        });
        layer.element.addEventListener('keyup', (event) => {
          if (!event.isComposing && event.keyCode !== 229) {
            key229 = false;
            update();
          }
        });
        cancel.addEventListener('click', () => {
          if (!busy && !composing && !key229) close(true);
        });
        apply.addEventListener('click', () => {
          void (async () => {
            if (!ready()) return;
            const lineAreaGroupingChange = lineAreaGroupingView?.change();
            if (lineAreaGroupingChange && lineAreaGroupingChangeError()) return;
            const groupingChange = groupingView?.change();
            if (groupingChange && groupingChangeError()) return;
            const directionChange = directionView?.change();
            if (directionChange && directionChangeError()) return;
            const kindChange = kindView?.change();
            if (kindChange && kindChangeError()) return;
            const boundsChange = rightBoundsView?.change();
            if (boundsChange && rightBoundsError()) return;
            const categoryChange = categoryView?.change();
            const categoryCapture = categoryOwner;
            const pointChange = pointView?.change();
            const pointCapture = pointOwner;
            if (pointChange) {
              if (drafts.size || seriesDraft || rename || categoryChange) {
                status.textContent =
                  '차트 점 구조 변경은 값·이름 또는 계열 변경과 따로 적용하세요.';
                return;
              }
              if (!pointPort || !pointCapture || !pointPort.current(pointCapture)) {
                clearPoint();
                pointView?.show(null);
                update();
                status.textContent = '차트 점이 바뀌었습니다. 다시 선택하세요.';
                return;
              }
              if (pointChange.kind === 'append_point') {
                const error = chartSeriesXyPointError(pointChange.point, '새 점');
                if (error) {
                  status.textContent = error;
                  return;
                }
              }
            } else if (categoryChange) {
              if (drafts.size || seriesDraft || rename) {
                status.textContent =
                  '차트 범주 구조 변경은 값·이름 또는 계열 변경과 따로 적용하세요.';
                return;
              }
              if (!categoryPort || !categoryCapture || !categoryPort.current(categoryCapture)) {
                clearCategory();
                categoryView?.show(null);
                update();
                status.textContent = '차트 범주가 바뀌었습니다. 다시 선택하세요.';
                return;
              }
              const error = chartCategoryChangeError(categoryChange);
              if (error) {
                status.textContent = error;
                return;
              }
            } else if (
              renameError() ||
              (!lineAreaGroupingChange &&
                !groupingChange &&
                !directionChange &&
                !kindChange &&
                !boundsChange &&
                !drafts.size &&
                !seriesDraft &&
                !rename)
            )
              return;
            const renameEdit = rename;
            let change: Hwp5SeriesChange | null = null;
            const owner = structure;
            if (seriesDraft) {
              if (drafts.size) {
                status.textContent = '차트 값 변경과 계열 변경은 따로 적용하세요.';
                return;
              }
              if (!seriesPort || !owner || !seriesPort.current(owner)) {
                clearSeries();
                update();
                status.textContent = '차트 계열이 바뀌었습니다. 다시 선택하세요.';
                return;
              }
              if (seriesDraft.kind === 'add') {
                const error = chartSeriesAddInputError(seriesDraft);
                if (error) {
                  status.textContent = error;
                  return;
                }
                change = {
                  kind: 'append',
                  name: seriesDraft.name,
                  values: seriesDraft.values.map(({ value }) => value),
                };
              } else if (seriesDraft.kind === 'add-xy') {
                const plot = editableChartSeriesPlot(seriesDisplay);
                if (!plot?.canAdd || !matchesChartSeriesXy(plot, seriesDraft)) return;
                const error = chartSeriesXyInputError(seriesDraft);
                if (error) {
                  status.textContent = error;
                  return;
                }
                const { name, points } = seriesDraft;
                change = {
                  kind: 'append_xy',
                  name,
                  x_values: points.map(({ x }) => x),
                  values: points.map(({ y }) => y),
                  ...(bubble ? { bubble_sizes: points.map(({ size }) => size!) } : {}),
                };
              } else {
                const id = seriesDraft.seriesId;
                const row = owner.plot.series.find(
                  (item) => String(item.seriesNode) === id && item.canRemove,
                );
                if (!row) return;
                change = {
                  kind: 'remove',
                  seriesNode: row.seriesNode,
                  index: row.index,
                  order: row.order,
                };
              }
            }
            const edits: Hwp5ChartLiteralEdit[] = lineAreaGroupingChange
              ? [{ line_area_grouping: lineAreaGroupingChange }]
              : groupingChange
                ? [{ bar_grouping: groupingChange }]
                : directionChange
                  ? [{ bar_direction: directionChange }]
                  : kindChange
                    ? [{ chart_kind: kindChange }]
                    : boundsChange
                      ? [{ right_value_axis_bounds: boundsChange }]
                      : renameEdit
                        ? [{ series_name: renameEdit }]
                        : draftEdits();
            if (!renameEdit && (circular || coordinate)) {
              try {
                validateDraft(edits);
              } catch {
                update();
                return;
              }
            }
            busy = true;
            update();
            options.onPresentationChange?.();
            try {
              const result =
                pointChange && pointCapture && pointPort
                  ? await pointPort.apply(pointCapture, pointChange)
                  : categoryChange && categoryCapture && categoryPort
                    ? await categoryPort.apply(categoryCapture, categoryChange)
                    : change && owner && seriesPort
                      ? await seriesPort.apply(owner, change)
                      : await api.apply(capture, edits);
              if (disposed || session !== current) return;
              close();
              options.onStatus(
                result.status === 'committed-with-snapshot'
                  ? lineAreaGroupingChange
                    ? '선·영역 그룹 방식을 변경했습니다.'
                    : groupingChange
                      ? '막대 그룹 방식을 변경했습니다.'
                      : directionChange
                        ? '막대 방향을 변경했습니다.'
                        : kindChange
                          ? '차트 종류를 변경했습니다.'
                          : boundsChange
                            ? '오른쪽 값 축 범위를 변경했습니다.'
                            : pointChange
                              ? '차트 점을 변경했습니다.'
                              : categoryChange
                                ? '차트 범주를 변경했습니다.'
                                : change
                                  ? '차트 계열을 변경했습니다.'
                                  : renameEdit
                                    ? '차트 계열 이름을 변경했습니다.'
                                    : '기존 HWP5 차트 데이터를 수정했습니다.'
                  : result.status === 'known-no-op'
                    ? '차트 값이 같습니다. 변경하지 않았습니다.'
                    : result.status === 'rejected-unapplied'
                      ? '차트 변경을 적용하지 못했습니다. ' + (result.error ?? '')
                      : '차트 편집 결과를 확인하세요. 다시 적용하지 마세요.',
              );
            } catch (error) {
              if (!disposed && session === current) {
                close();
                options.onStatus(
                  '차트 처리 결과를 확인할 수 없습니다. 다시 적용하지 마세요. ' + String(error),
                );
              }
            } finally {
              busy = false;
              options.onPresentationChange?.();
            }
          })();
        });
        layer.footer.append(apply, cancel);
        busy = false;
        update();
        layer.show(input);
        if (pointView && pointPort)
          void structureWork.then(() => {
            if (!disposed && session === current && api.current(capture))
              pointView.setAvailable(pointPort.available());
          });
        if (seriesPort && seriesView) {
          seriesWork = seriesWork.then(async () => {
            try {
              if (session !== current || !api.current(capture)) return;
              const discovery = await seriesPort.discover(capture);
              if (
                !discovery ||
                session !== current ||
                !api.current(capture) ||
                !seriesPort.discoveryCurrent(discovery)
              )
                return;
              const plots = discovery.plots.map((offer) => ({
                ...offer,
                owner: offer,
                canRemove: offer.series.some((row) => row.canRemove),
              }));
              if (!plots.some((offer) => offer.canAdd || offer.canRemove)) return;
              if (new Set(plots.map(({ plotNode }) => plotNode)).size !== plots.length) return;
              choices = { owner: discovery, plots };
              seriesView.showPlotChoices(choices);
            } catch {
              // A chart may allow literal edits without structural edits.
            }
          });
        }
      } catch {
        const latest = options.editor.getEditorState();
        if (
          !disposed &&
          ticket === epoch &&
          latest.editorId === openingState.editorId &&
          latest.documentId === openingState.documentId &&
          latest.generation === openingState.generation
        )
          options.onStatus('선택한 차트를 편집할 수 없습니다. 문서 상태와 지원 범위를 확인하세요.');
      } finally {
        busy = false;
        options.onPresentationChange?.();
      }
    },
    dispose() {
      disposed = true;
      stop();
      close();
    },
  };
}
