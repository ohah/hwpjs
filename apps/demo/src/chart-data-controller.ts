import type { ChartSeriesPlotOffer, HwpxChartSeriesPlotDiscovery } from '@hwpjs/core';
import type { ChartCapture, ChartDataPort, ChartTarget } from './chart-data-port.ts';

import {
  editableChartSeriesPlot,
  chartSeriesAddBudgetError,
  chartSeriesAddInputError,
  matchesChartSeriesCategories,
  type ChartSeriesCapture,
  type ChartSeriesDraft,
} from './chart-series-draft.ts';
export interface ChartSeriesPort {
  capture(chart: ChartCapture): Promise<ChartSeriesCapture | null>;
  current(capture: ChartSeriesCapture): boolean;
  discoverPlots?(chart: ChartCapture): Promise<HwpxChartSeriesPlotDiscovery | null>;
  discoveryCurrent?(discovery: HwpxChartSeriesPlotDiscovery): boolean;
  capturePlot?(
    discovery: HwpxChartSeriesPlotDiscovery,
    offer: ChartSeriesPlotOffer,
  ): Promise<ChartSeriesCapture>;
  apply(capture: ChartSeriesCapture, draft: ChartSeriesDraft): ReturnType<ChartDataPort['apply']>;
  release?(capture: ChartSeriesCapture): Promise<void>;
}

export interface ChartDataView {
  focus(): void;
  destroy(): void;
  setBusy(busy: boolean): void;
  setStatus(text: string): void;
  showCapture(capture: ChartCapture | null): void;
  invalidate(): void;
  showPlotChoices?(discovery: HwpxChartSeriesPlotDiscovery | null): void;
  showSeriesDraft?(capture: ChartSeriesCapture | null, draft: ChartSeriesDraft | null): void;
}
export type ChartDataViewFactory = (
  targets: readonly ChartTarget[],
  callbacks: {
    onSelect(target: ChartTarget): void;
    onApply(values: readonly string[]): void;
    onDismiss(): void;
    onPlotSelect?(
      discovery: HwpxChartSeriesPlotDiscovery,
      offer: ChartSeriesPlotOffer | null,
    ): void;
    onSeriesDraft?(capture: ChartSeriesCapture, draft: ChartSeriesDraft | null): void;
    onComposition?(active: boolean): void;
  },
) => ChartDataView;

export function createChartDataController(options: {
  port: ChartDataPort;
  seriesPort?: ChartSeriesPort;
  createView: ChartDataViewFactory;
  onStatus(text: string): void;
  onClose(): void;
  onPresentationChange?(): void;
}) {
  let disposed = false,
    pending = false,
    epoch = 0;
  type State = ReturnType<ChartDataPort['getState']>;
  type Session = {
    view: ChartDataView;
    capture: ChartCapture | null;
    state: State;
    series: ChartSeriesCapture | null;
    draft: ChartSeriesDraft | null;
    discovery: HwpxChartSeriesPlotDiscovery | null;
    plot: ChartSeriesPlotOffer | null;
    plotTicket: number;
    composing: boolean;
  };
  let session: Session | undefined;
  type DocumentIdentity = Pick<State, 'editorId' | 'documentId' | 'generation'>;
  let uncertainSeriesDocument: DocumentIdentity | undefined;
  const sameDocument = (a: DocumentIdentity, b: DocumentIdentity) =>
    a.editorId === b.editorId && a.documentId === b.documentId && a.generation === b.generation;
  function rememberUncertainSeries({ editorId, documentId, generation }: DocumentIdentity) {
    uncertainSeriesDocument = { editorId, documentId, generation };
  }
  const seriesPort = options.seriesPort;
  let releasing = Promise.resolve();
  function releaseSeries(capture: ChartSeriesCapture | null | undefined) {
    const release = seriesPort?.release;
    if (capture && release)
      releasing = releasing.then(() => release.call(seriesPort, capture)).catch(() => {});
    return releasing;
  }
  function sameSeriesAddresses(before: ChartSeriesCapture, after: ChartSeriesCapture) {
    const a = editableChartSeriesPlot(before);
    const b = editableChartSeriesPlot(after);
    return (
      !!a &&
      !!b &&
      a.kind === b.kind &&
      a.canAdd === b.canAdd &&
      a.categories.length === b.categories.length &&
      a.categories.every(
        ({ id, name }, i) => id === b.categories[i].id && name === b.categories[i].name,
      ) &&
      a.series.length === b.series.length &&
      a.series.every(
        ({ id, name, canRemove }, i) =>
          id === b.series[i].id && name === b.series[i].name && canRemove === b.series[i].canRemove,
      )
    );
  }
  function clearSeries(current: Session) {
    current.plotTicket++;
    void releaseSeries(current.series);
    current.series = current.draft = current.discovery = current.plot = null;
    current.view.showPlotChoices?.(null);
    current.view.showSeriesDraft?.(null, null);
  }
  function invalidate(current: Session) {
    clearSeries(current);
    current.capture = null;
    current.view.invalidate();
  }
  function blocked() {
    return (
      uncertainSeriesDocument !== undefined &&
      sameDocument(uncertainSeriesDocument, options.port.getState())
    );
  }
  const uncertainMessage =
    '차트 계열 편집 결과를 확인할 수 없습니다. 문서를 다시 열기 전에는 다시 적용하지 마세요.';
  const notify = (callback: () => void) => {
    try {
      callback();
    } catch {
      /* UI failure cannot undo a commit. */
    }
  };
  const changed = () => notify(() => options.onPresentationChange?.());
  function close(restore = false) {
    epoch++;
    const old = session;
    session = undefined;
    void releaseSeries(old?.series);
    old?.view.destroy();
    const latest = options.port.getState();
    if (
      restore &&
      old &&
      !disposed &&
      !pending &&
      latest.status === 'ready' &&
      sameDocument(old.state, latest)
    )
      notify(options.onClose);
  }
  async function select(target: ChartTarget) {
    const current = session;
    if (!current || disposed || pending || current.composing || blocked()) return;
    const ticket = ++epoch;
    pending = true;
    clearSeries(current);
    current.capture = null;
    current.view.showCapture(null);
    current.view.setBusy(true);
    changed();
    try {
      if (disposed || current !== session || ticket !== epoch) return;
      const capture = await options.port.capture(target);
      if (disposed || current !== session || ticket !== epoch) return;
      if (!options.port.current(capture)) throw Error('문서가 바뀌었습니다. 창을 다시 열어주세요.');
      current.capture = capture;
      current.view.showCapture(capture);
      current.view.setStatus('수정한 값을 한 번에 적용합니다.');
      if (seriesPort) {
        await releasing;
        if (disposed || current !== session || ticket !== epoch) return;
        if (!options.port.current(capture)) {
          invalidate(current);
          return;
        }
        const series = await seriesPort.capture(capture);
        if (disposed || current !== session || ticket !== epoch) {
          await releaseSeries(series);
          return;
        }
        if (!options.port.current(capture)) {
          invalidate(current);
          await releaseSeries(series);
          return;
        }
        if (series && editableChartSeriesPlot(series) && seriesPort.current(series)) {
          current.series = series;
          current.view.showSeriesDraft?.(series, null);
        } else {
          await releaseSeries(series);
          if (!series && seriesPort.discoverPlots && current === session && ticket === epoch) {
            const discovery = await seriesPort.discoverPlots(capture);
            if (
              discovery &&
              !disposed &&
              current === session &&
              ticket === epoch &&
              options.port.current(capture) &&
              seriesPort.discoveryCurrent?.(discovery) &&
              discovery.plots.some(({ canAdd, canRemove }) => canAdd || canRemove)
            ) {
              current.discovery = discovery;
              current.view.showPlotChoices?.(discovery);
            }
          }
        }
      }
    } catch (error) {
      if (!disposed && current === session && ticket === epoch)
        current.view.setStatus((error as Error).message);
    } finally {
      pending = false;
      if (!disposed && current === session) current.view.setBusy(false);
      if (!disposed) changed();
    }
  }
  let choosingPlot = Promise.resolve();
  function selectPlot(
    current: Session,
    discovery: HwpxChartSeriesPlotDiscovery,
    offer: ChartSeriesPlotOffer | null,
  ) {
    const capture = current.capture;
    if (
      !capture ||
      !seriesPort?.capturePlot ||
      current !== session ||
      disposed ||
      pending ||
      current.composing ||
      blocked() ||
      current.discovery !== discovery ||
      !options.port.current(capture) ||
      !seriesPort.discoveryCurrent?.(discovery) ||
      (offer && (!discovery.plots.includes(offer) || (!offer.canAdd && !offer.canRemove)))
    )
      return;
    const ticket = ++current.plotTicket;
    void releaseSeries(current.series);
    current.series = current.draft = null;
    current.plot = offer;
    current.view.showSeriesDraft?.(null, null);
    if (!offer) return;
    const live = () =>
      !disposed &&
      current === session &&
      !pending &&
      ticket === current.plotTicket &&
      current.discovery === discovery &&
      current.capture === capture &&
      options.port.current(capture) &&
      seriesPort.discoveryCurrent?.(discovery) === true;
    choosingPlot = choosingPlot
      .then(async () => {
        await releasing;
        if (!live()) return;
        try {
          const series = await seriesPort.capturePlot!(discovery, offer);
          if (!live() || !editableChartSeriesPlot(series) || !seriesPort.current(series)) {
            await releaseSeries(series);
            return;
          }
          current.series = series;
          current.view.showSeriesDraft?.(series, null);
          current.view.setStatus('수정한 값을 한 번에 적용합니다.');
        } catch (error) {
          if (live()) current.view.setStatus((error as Error).message);
        }
      })
      .catch(() => {});
  }
  function stageSeries(
    current: Session,
    capture: ChartSeriesCapture,
    draft: ChartSeriesDraft | null,
  ) {
    if (
      !seriesPort ||
      disposed ||
      pending ||
      blocked() ||
      current !== session ||
      !current.capture ||
      current.series !== capture ||
      !options.port.current(current.capture) ||
      !seriesPort.current(capture)
    )
      return;
    const plot = editableChartSeriesPlot(capture);
    if (!plot) return;
    // IME updates may update a staged field, but cannot start or replace a draft.
    if (current.composing && !(draft?.kind === 'add' && current.draft?.kind === 'add')) return;
    if (draft?.kind === 'add') {
      if (!plot.canAdd || !matchesChartSeriesCategories(plot, draft.values)) {
        current.view.setStatus('새 계열의 값은 현재 범주 순서와 일치해야 합니다.');
        return;
      }
      const budgetError = chartSeriesAddBudgetError(plot);
      if (budgetError) {
        current.view.setStatus(budgetError);
        return;
      }
      current.draft = Object.freeze({
        kind: 'add',
        name: draft.name,
        values: Object.freeze(
          draft.values.map(({ categoryId, value }) => Object.freeze({ categoryId, value })),
        ),
      });
    } else if (draft?.kind === 'remove') {
      if (!plot.series.some(({ id, canRemove }) => id === draft.seriesId && canRemove)) return;
      current.draft = Object.freeze({ kind: 'remove', seriesId: draft.seriesId });
    } else current.draft = null;
    current.view.showSeriesDraft?.(capture, current.draft);
  }
  async function recaptureRejectedSeries(
    current: Session,
    capture: ChartCapture,
    series: ChartSeriesCapture,
    draft: ChartSeriesDraft,
  ) {
    if (!seriesPort) return;
    let freshSeries: ChartSeriesCapture | null = null;
    try {
      const fresh = await options.port.capture(capture.target);
      if (disposed || current !== session) return;
      if (!options.port.sameSource(capture, fresh) || !options.port.current(fresh))
        throw Error('StaleChartValueCapture');
      freshSeries =
        current.plot && current.discovery
          ? ((await seriesPort.capturePlot?.(current.discovery, current.plot)) ?? null)
          : await seriesPort.capture(fresh);
      if (disposed || current !== session) return;
      if (
        !freshSeries ||
        !options.port.current(fresh) ||
        !seriesPort.current(freshSeries) ||
        !sameSeriesAddresses(series, freshSeries)
      )
        throw Error('StaleChartSeriesCapture');
      current.capture = fresh;
      current.series = freshSeries;
      freshSeries = null; // Dialog now owns this lease.
      current.view.showSeriesDraft?.(current.series, draft);
    } catch {
      if (!disposed && current === session) {
        if (current.plot && options.port.current(capture)) clearSeries(current);
        else invalidate(current);
      }
    } finally {
      await releaseSeries(freshSeries);
    }
  }
  async function apply(values: readonly string[]) {
    const current = session;
    if (!current?.capture || disposed || pending || current.composing || blocked()) return;
    const { capture, draft, series } = current;
    if (draft) {
      if (!options.port.current(capture)) {
        invalidate(current);
        return;
      }
      if (!seriesPort || !series || !seriesPort.current(series)) {
        clearSeries(current);
        return;
      }
      if (
        values.length !== capture.points.length ||
        values.some((value, i) => value !== capture.points[i].value)
      ) {
        current.view.setStatus('차트 값 변경과 계열 변경은 따로 적용하세요.');
        return;
      }
      const plot = editableChartSeriesPlot(series);
      if (draft.kind === 'add') {
        if (!plot?.canAdd || !matchesChartSeriesCategories(plot, draft.values)) {
          current.view.setStatus('새 계열의 값은 현재 범주 순서와 일치해야 합니다.');
          return;
        }
        const error = chartSeriesAddBudgetError(plot) ?? chartSeriesAddInputError(draft);
        if (error) {
          current.view.setStatus(error);
          return;
        }
      } else if (!plot?.series.some(({ id, canRemove }) => id === draft.seriesId && canRemove)) {
        current.view.setStatus('현재 계열을 삭제할 수 없습니다.');
        return;
      }
    }
    pending = true;
    current.view.setBusy(true);
    changed();
    try {
      if (disposed || current !== session) return;
      let result;
      if (draft && series && seriesPort) {
        if (!options.port.current(capture) || !seriesPort.current(series)) return;
        result = await seriesPort.apply(series, draft);
      } else {
        result = await options.port.apply(capture, values);
      }
      if (
        draft &&
        !['rejected-unapplied', 'known-no-op', 'committed-with-snapshot'].includes(result.status)
      )
        rememberUncertainSeries(capture.state);
      if (disposed || current !== session) return;
      const latest = options.port.getState();
      if (
        latest.editorId !== capture.state.editorId ||
        latest.documentId !== capture.state.documentId ||
        latest.generation !== capture.state.generation
      ) {
        close();
        return;
      }
      if (
        result.status === 'rejected-unapplied' ||
        (result.status === 'known-no-op' && result.error)
      ) {
        if (
          draft &&
          series &&
          seriesPort &&
          (!seriesPort.current(series) || !options.port.current(capture))
        )
          await recaptureRejectedSeries(current, capture, series, draft);
        if (!disposed && current === session && current.capture)
          current.view.setStatus(result.error ?? '변경을 적용하지 못했습니다.');
      } else {
        close();
        notify(() =>
          options.onStatus(
            result.status === 'known-no-op'
              ? '차트 값이 같습니다. 변경하지 않았습니다.'
              : result.status === 'committed-with-snapshot'
                ? draft
                  ? '차트 계열을 변경했습니다.'
                  : '기존 차트 데이터를 수정했습니다.'
                : '차트 편집이 반영됐을 수 있습니다. 문서와 표시를 확인하세요. 다시 적용하지 마세요.',
          ),
        );
      }
    } catch (error) {
      if (draft) rememberUncertainSeries(capture.state);
      if (!disposed && current === session) {
        close();
        notify(() =>
          options.onStatus(
            '차트 처리 결과를 확인할 수 없습니다. 다시 적용하지 말고 문서를 확인하세요. ' +
              String(error),
          ),
        );
      }
    } finally {
      pending = false;
      if (!disposed && current === session) {
        current.view.setBusy(false);
        reconcile(current);
      }
      if (!disposed) changed();
    }
  }
  async function rebindPoints(current: Session, capture: ChartCapture) {
    pending = true;
    current.view.setBusy(true);
    changed();
    try {
      const fresh = await options.port.capture(capture.target);
      if (disposed || current !== session) return;
      if (!options.port.current(fresh) || !options.port.sameSource(capture, fresh))
        throw Error('StaleChartValueCapture');
      // The visible point fields still belong to exactly the same source.
      current.capture = fresh;
    } catch {
      if (!disposed && current === session) invalidate(current);
    } finally {
      pending = false;
      if (!disposed && current === session) {
        if (current.capture && !options.port.current(current.capture)) invalidate(current);
        current.view.setBusy(false);
      }
      if (!disposed) changed();
    }
  }
  function reconcile(current: Session) {
    const capture = current.capture;
    const revoked =
      (current.discovery && !seriesPort?.discoveryCurrent?.(current.discovery)) ||
      (current.series && !seriesPort?.current(current.series));
    if (capture && !options.port.current(capture)) {
      const latest = options.port.getState();
      if (
        current.discovery &&
        revoked &&
        sameDocument(capture.state, latest) &&
        capture.state.operationRevision === latest.operationRevision &&
        capture.state.viewRevision === latest.viewRevision &&
        capture.state.nativeHistoryRevision === latest.nativeHistoryRevision
      ) {
        clearSeries(current);
        void rebindPoints(current, capture);
      } else invalidate(current);
    } else if (revoked) clearSeries(current);
  }
  const unsubscribe = options.port.subscribe(() => {
    const current = session;
    if (!current || disposed) return;
    const latest = options.port.getState();
    if (
      !sameDocument(current.state, latest) ||
      ['loading', 'empty', 'disposed'].includes(latest.status)
    ) {
      close();
      return;
    }
    if (pending) return;
    reconcile(current);
  });
  return {
    presentation() {
      if (blocked()) return { enabled: false, reason: uncertainMessage };
      if (disposed || pending)
        return {
          enabled: false,
          reason: disposed ? '편집기가 종료됐습니다.' : '차트 데이터를 처리하고 있습니다.',
        };
      return options.port.presentation();
    },
    open(initial?: ChartTarget) {
      if (disposed || pending) return;
      if (blocked()) {
        notify(() => options.onStatus(uncertainMessage));
        return;
      }
      if (session) {
        session.view.focus();
        return;
      }
      const available = options.port.presentation();
      if (!available.enabled) {
        notify(() => options.onStatus(available.reason ?? '차트를 편집할 수 없습니다.'));
        return;
      }
      try {
        const targets = options.port.targets();
        const selected = initial
          ? targets.find(
              (target) => target.section === initial.section && target.wrapper === initial.wrapper,
            )
          : targets[0];
        if (!selected) throw Error('선택한 차트를 확인할 수 없습니다. 다시 선택하세요.');
        const state = options.port.getState();
        let owner: Session | undefined;
        const active = () => owner !== undefined && session === owner;
        const view = options.createView(targets, {
          onSelect: (target) => {
            if (active()) void select(target);
          },
          onApply: (values) => {
            if (active()) void apply(values);
          },
          onDismiss: () => {
            if (active() && !owner?.composing) close(true);
          },
          ...(seriesPort
            ? {
                onPlotSelect: (
                  discovery: HwpxChartSeriesPlotDiscovery,
                  offer: ChartSeriesPlotOffer | null,
                ) => {
                  if (owner) selectPlot(owner, discovery, offer);
                },
                onSeriesDraft: (capture: ChartSeriesCapture, draft: ChartSeriesDraft | null) => {
                  if (owner) stageSeries(owner, capture, draft);
                },
                onComposition: (composing: boolean) => {
                  if (owner && active()) owner.composing = composing;
                },
              }
            : {}),
        });
        if (disposed || !sameDocument(state, options.port.getState())) {
          view.destroy();
          return;
        }
        session = owner = {
          view,
          capture: null,
          state,
          series: null,
          draft: null,
          discovery: null,
          plot: null,
          plotTicket: 0,
          composing: false,
        };
        void select(selected);
      } catch (error) {
        notify(() => options.onStatus(String(error)));
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      unsubscribe();
      close();
    },
  };
}
