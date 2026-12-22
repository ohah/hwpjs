import type {
  ChartDataEditAvailability,
  ChartPropertiesCapture,
  ChartPropertiesObservation,
  ChartPropertiesPort,
  ChartPropertiesTarget,
} from './chart-properties-port.ts';

import {
  isChartTitleChangeValue,
  isChartTitleValue,
  type ChartTitleCapture,
  type HwpxChartTitlePort,
} from './hwpx-chart-title-port.ts';

export interface ChartPropertiesView {
  /** An edit started from this view has not settled yet. */
  applying?(): boolean;
  focus(): void;
  destroy(): void;
  showTitle?(capture: ChartTitleCapture): void;
  showCapture(
    capture: ChartPropertiesCapture | null,
    availability: ChartDataEditAvailability,
  ): void;
}
export type ChartPropertiesViewFactory = (callbacks: {
  onDismiss(): void;
  onEditData(): void;
  onApplyTitle?(value: string | null): Promise<void>;
  /** An edit from the view ended, applied or not. */
  onSettled?(): void;
}) => ChartPropertiesView;

export function createChartPropertiesController(options: {
  port: ChartPropertiesPort;
  titlePort?: HwpxChartTitlePort;
  createView: ChartPropertiesViewFactory;
  onStatus(text: string): void;
  onClose(): void;
  onEditData(target: ChartPropertiesTarget): void;
  getDataEditAvailability?(): ChartDataEditAvailability;
}) {
  type Session = {
    observation: ChartPropertiesObservation;
    view: ChartPropertiesView | null;
    capture: ChartPropertiesCapture | null;
    title: ChartTitleCapture | null;
  };
  let session: Session | null = null,
    pending = false,
    applyingTitle: Session | null = null,
    disposed = false;
  const notify = (callback: () => void) => {
    try {
      callback();
    } catch {
      /* Host UI callbacks are not resource authority. */
    }
  };
  function availability(capture: ChartPropertiesCapture): ChartDataEditAvailability {
    const unavailable = { enabled: false, reason: '현재 차트 데이터를 편집할 수 없습니다.' };
    if (!options.port.isCaptureCurrent(capture)) return unavailable;
    try {
      const value = options.getDataEditAvailability?.();
      const enabled = value?.enabled === true;
      const reason = typeof value?.reason === 'string' ? value.reason : unavailable.reason;
      return options.port.isCaptureCurrent(capture)
        ? { enabled, reason: enabled ? undefined : reason }
        : unavailable;
    } catch {
      return unavailable;
    }
  }
  const titlePort = options.titlePort;
  async function releaseTitle(capture: ChartTitleCapture) {
    try {
      await titlePort?.release?.(capture);
    } catch {
      /* Release does not change the persisted outcome. */
    }
  }
  function sameDocument(observation: ChartPropertiesObservation) {
    const state = options.port.getState();
    return (
      state.status === 'ready' &&
      state.editorId === observation.state.editorId &&
      state.documentId === observation.state.documentId &&
      state.generation === observation.state.generation
    );
  }
  /** The view's own edit moves the document past the observation; that is not an invalidation. */
  const applying = (value: Session) =>
    (applyingTitle === value || value.view?.applying?.() === true) &&
    sameDocument(value.observation);
  async function loadTitle(current: Session, chart: ChartPropertiesCapture) {
    if (!titlePort) return;
    let title: ChartTitleCapture | null = null;
    try {
      title = await titlePort.capture(chart);
      if (
        !title ||
        disposed ||
        session !== current ||
        !options.port.isCaptureCurrent(chart) ||
        (title.title === null
          ? title.titleCanChangePresence !== true || !isChartTitleValue('', title.maxBytes)
          : !isChartTitleValue(title.title, title.maxBytes)) ||
        !titlePort.current(title)
      )
        return;
      if (disposed || session !== current || !options.port.isCaptureCurrent(chart)) return;
      current.view?.showTitle?.(title);
      current.title = title;
      title = null;
    } catch {
      /* Keep the existing plain-title observation available. */
    } finally {
      if (title) void releaseTitle(title);
    }
  }
  async function applyTitle(current: Session, value: string | null) {
    const { capture: chart, title } = current;
    if (
      !titlePort ||
      !title ||
      !chart ||
      disposed ||
      session !== current ||
      applyingTitle ||
      value === title.title ||
      !isChartTitleChangeValue(title, value) ||
      !options.port.isCaptureCurrent(chart)
    )
      return;
    try {
      if (!titlePort.current(title)) {
        close(true);
        return;
      }
    } catch {
      close(true);
      return;
    }
    if (disposed || session !== current || !options.port.isCaptureCurrent(chart)) return;
    current.title = null;
    applyingTitle = current;
    try {
      const result = await titlePort.apply(title, { expected: title.title, value });
      if (disposed || session !== current || !sameDocument(chart)) return;
      close(
        result.status === 'committed-with-snapshot' ||
          result.status === 'known-no-op' ||
          result.status === 'rejected-unapplied',
      );
      notify(() =>
        options.onStatus(
          result.status === 'committed-with-snapshot'
            ? value === null
              ? '차트 제목을 지웠습니다.'
              : title.title === null
                ? '차트 제목을 추가했습니다.'
                : '차트 제목을 변경했습니다.'
            : result.status === 'known-no-op'
              ? (result.error ?? '차트 제목이 같습니다. 변경하지 않았습니다.')
              : result.status === 'rejected-unapplied'
                ? (result.error ?? '차트 제목을 변경할 수 없습니다. 개체 속성을 다시 열어주세요.')
                : '차트 제목이 반영됐을 수 있습니다. 문서와 표시를 확인하세요.',
        ),
      );
    } catch {
      if (!disposed && session === current) {
        close();
        notify(() =>
          options.onStatus('차트 제목 변경 결과를 확인할 수 없습니다. 문서를 확인하세요.'),
        );
      }
    } finally {
      applyingTitle = null;
      if (session === current && !options.port.isCaptureCurrent(chart)) close();
      void releaseTitle(title);
    }
  }
  function close(restore = false) {
    const old = session;
    const applied = old !== null && applying(old);
    session = null;
    old?.view?.destroy();
    if (old?.title) void releaseTitle(old.title);
    if (
      restore &&
      old &&
      !session &&
      !disposed &&
      (applied || options.port.current(old.observation))
    )
      notify(options.onClose);
  }
  function handoff(current: Session) {
    if (disposed || session !== current || pending || applyingTitle || !current.capture) return;
    const capture = current.capture;
    const allowed = availability(capture);
    if (disposed || session !== current || !options.port.isCaptureCurrent(capture)) return;
    if (!allowed.enabled) {
      current.view?.showCapture(capture, allowed);
      return;
    }
    close();
    // Destroying a modal may reenter the host or replace the document.
    const afterClose = availability(capture);
    if (
      !disposed &&
      !session &&
      !pending &&
      afterClose.enabled &&
      options.port.isCaptureCurrent(capture)
    )
      notify(() => options.onEditData(capture.target));
  }
  const unsubscribe = options.port.subscribe(() => {
    if (session && !options.port.current(session.observation) && !applying(session)) close();
  });
  return {
    open(target: ChartPropertiesTarget): void {
      if (disposed || applyingTitle) return;
      let observation: ChartPropertiesObservation;
      try {
        observation = options.port.observe(target);
      } catch (error) {
        notify(() => options.onStatus((error as Error).message));
        return;
      }
      if (
        session &&
        options.port.current(session.observation) &&
        session.observation.target.section === observation.target.section &&
        session.observation.target.wrapper === observation.target.wrapper
      ) {
        session.view?.focus();
        return;
      }
      if (pending) {
        notify(() => options.onStatus('차트 속성을 읽고 있습니다.'));
        return;
      }
      close();
      const current: Session = {
        observation,
        view: null,
        capture: null,
        title: null,
      };
      session = current;
      pending = true;
      try {
        const view = options.createView({
          onDismiss: () => {
            if (session === current && applyingTitle !== current) close(true);
          },
          onEditData: () => handoff(current),
          onApplyTitle: (value) => applyTitle(current, value),
          onSettled: () => {
            if (session === current && !options.port.current(observation)) close();
          },
        });
        if (disposed || session !== current || !options.port.current(observation)) {
          view.destroy();
          pending = false;
          if (session === current) close();
          return;
        }
        current.view = view;
        view.showCapture(null, { enabled: false });
      } catch (error) {
        pending = false;
        if (session === current) close();
        notify(() => options.onStatus((error as Error).message));
        return;
      }
      void (async () => {
        try {
          const capture = await options.port.capture(observation);
          if (disposed || session !== current || !options.port.current(capture)) return;
          const allowed = availability(capture);
          if (disposed || session !== current || !options.port.isCaptureCurrent(capture)) return;
          current.capture = capture;
          current.view!.showCapture(capture, allowed);
          void loadTitle(current, capture);
        } catch (error) {
          if (!disposed && session === current) {
            close();
            notify(() => options.onStatus((error as Error).message));
          }
        } finally {
          pending = false;
        }
      })();
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      unsubscribe();
      close();
    },
  };
}
