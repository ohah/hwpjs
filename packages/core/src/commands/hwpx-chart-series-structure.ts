import type { CommandResult, HeadlessEditor } from '../editor/create-editor.ts';
import type { EditorState } from '../state/editor-state.ts';
import {
  checkedChartSeriesStructureCapture,
  checkedChartSeriesXYCapture,
  checkedChartSeriesXYChange,
  checkedChartSeriesPlotCapture,
  checkedChartSeriesPlotDiscovery,
  checkedChartSeriesStructureChangeForCapture,
  checkedChartSeriesStructureTarget,
} from '../../../../js/hwpx-chart-series-structure.mjs';
import type {
  ChartSeriesStructureCapture,
  ChartSeriesXYCapture,
  ChartSeriesXYChange,
  ChartSeriesPlotDiscovery,
  ChartSeriesPlotOffer,
  ChartSeriesStructureChange,
  ChartSeriesStructureTarget,
} from './hwpx-chart-series-structure-dto.ts';

export type {
  ChartSeriesStructureChange,
  ChartSeriesStructureTarget,
  ChartSeriesPlotOffer,
  ChartSeriesXYChange,
};
export type HwpxChartSeriesPlotDiscovery = Readonly<{
  target: ChartSeriesStructureTarget;
  plots: ChartSeriesPlotDiscovery['plots'];
}>;
export type HwpxChartSeriesStructureCapture = Readonly<
  Omit<ChartSeriesStructureCapture, 'leaseKey'> & {
    target: ChartSeriesStructureTarget;
    plot?: ChartSeriesPlotOffer;
  }
>;

export type HwpxChartSeriesXYCapture = Readonly<
  Omit<ChartSeriesXYCapture, 'leaseKey'> & { target: ChartSeriesStructureTarget; plot?: never }
>;
type Capture = HwpxChartSeriesStructureCapture | HwpxChartSeriesXYCapture;

export function createHwpxChartSeriesStructureEditor(
  editor: Pick<HeadlessEditor, 'getEditorState' | 'readResource' | 'requestExperimental'>,
) {
  let active: { capture: Capture; key: string; state: EditorState } | undefined;
  const discoveries = new WeakMap<
    HwpxChartSeriesPlotDiscovery,
    {
      state: EditorState;
      chartSha256: ChartSeriesPlotDiscovery['chartSha256'];
    }
  >();
  let busy = false;
  function available(state = editor.getEditorState()) {
    const content = state.content as
      | { format?: unknown; readOnly?: unknown; chartSeriesStructureVersion?: unknown }
      | undefined;
    return (
      state.status === 'ready' &&
      !state.historyRecoveryRequired &&
      state.nativeHistoryStats?.protocolVersion === 2 &&
      state.nativeHistoryStats?.poisoned !== true &&
      state.nativeHistoryRevision !== undefined &&
      content?.format === 'hwpx' &&
      content.readOnly !== true &&
      content.chartSeriesStructureVersion === 1
    );
  }
  function matches(before: EditorState, now = editor.getEditorState()) {
    return (
      before.editorId === now.editorId &&
      before.documentId === now.documentId &&
      before.generation === now.generation &&
      before.operationRevision === now.operationRevision &&
      before.viewRevision === now.viewRevision &&
      before.nativeHistoryRevision === now.nativeHistoryRevision &&
      available(now)
    );
  }
  function plotAvailable(state = editor.getEditorState()) {
    return (
      available(state) &&
      (state.content as { chartSeriesPlotVersion?: unknown })?.chartSeriesPlotVersion === 1
    );
  }
  function availableXY(state = editor.getEditorState()) {
    return (
      available(state) &&
      (state.content as { chartSeriesStructureXYVersion?: unknown })
        ?.chartSeriesStructureXYVersion === 1
    );
  }
  function discoveryCurrent(discovery: HwpxChartSeriesPlotDiscovery) {
    const receipt = discoveries.get(discovery);
    const state = editor.getEditorState();
    return receipt !== undefined && matches(receipt.state, state) && plotAvailable(state);
  }
  function current(capture: Capture) {
    return (
      active?.capture === capture &&
      matches(active.state) &&
      (!capture.plot || plotAvailable()) &&
      (!('maxAdditionalPoints' in capture) || availableXY())
    );
  }
  function take(capture: Capture) {
    const lease = active;
    if (busy || !lease || !current(capture)) throw Error('StaleChartSeriesCapture');
    active = undefined;
    busy = true;
    return lease;
  }
  function releaseKey(leaseKey: string, state: EditorState) {
    return editor.readResource(
      { kind: 'hwpx-chart-series-structure-release', leaseKey },
      { token: state.token },
    );
  }
  async function captureTarget(
    target: ChartSeriesStructureTarget,
    selection?: {
      offer: ChartSeriesPlotOffer;
      chartSha256: ChartSeriesPlotDiscovery['chartSha256'];
    },
  ): Promise<HwpxChartSeriesStructureCapture> {
    const state = editor.getEditorState();
    if (busy || !available(state)) throw Error('ChartSeriesStructureUnavailable');
    if (selection && !plotAvailable(state)) throw Error('ChartSeriesPlotUnavailable');
    active = undefined;
    busy = true;
    const kind = selection
      ? 'hwpx-chart-series-plot-capture'
      : 'hwpx-chart-series-structure-capture';
    try {
      const reply = await editor.readResource(
        {
          kind,
          target: selection
            ? { ...target, plotNode: selection.offer.plotNode, chartSha256: selection.chartSha256 }
            : target,
        },
        { token: state.token },
      );
      if (reply.error || reply.kind !== kind) throw Error(reply.error || 'MismatchedRuntimeReply');
      const result = selection
        ? checkedChartSeriesPlotCapture(reply.capture)
        : checkedChartSeriesStructureCapture(reply.capture);
      const { leaseKey, schemaVersion, plotKind, categories, series } = result;
      if (
        !matches(state) ||
        (selection &&
          (!plotAvailable() ||
            !('plotNode' in result) ||
            result.plotNode !== selection.offer.plotNode ||
            result.plotKind !== selection.offer.kind)) ||
        reply.captureRevision !== state.nativeHistoryRevision ||
        reply.historyRevision !== state.nativeHistoryRevision
      ) {
        if (matches(state)) await releaseKey(leaseKey, state).catch(() => {});
        throw Error('StaleChartSeriesCapture');
      }
      const capture = Object.freeze({
        schemaVersion,
        plotKind,
        categories,
        series,
        target,
        ...(selection ? { plot: selection.offer } : {}),
      });
      active = { capture, key: leaseKey, state };
      return capture;
    } finally {
      busy = false;
    }
  }
  return {
    available: () => !busy && available(),
    availableXY: () => !busy && availableXY(),
    async captureXY(input: ChartSeriesStructureTarget): Promise<HwpxChartSeriesXYCapture> {
      const target = checkedChartSeriesStructureTarget(input);
      const state = editor.getEditorState();
      if (busy || !availableXY(state)) throw Error('ChartSeriesStructureXYUnavailable');
      active = undefined;
      busy = true;
      const kind = 'hwpx-chart-series-structure-xy-capture';
      try {
        const reply = await editor.readResource({ kind, target }, { token: state.token });
        if (reply.error || reply.kind !== kind)
          throw Error(reply.error || 'MismatchedRuntimeReply');
        const { leaseKey, ...observed } = checkedChartSeriesXYCapture(reply.capture);
        if (
          !matches(state) ||
          !availableXY() ||
          reply.captureRevision !== state.nativeHistoryRevision ||
          reply.historyRevision !== state.nativeHistoryRevision
        ) {
          if (matches(state)) await releaseKey(leaseKey, state).catch(() => {});
          throw Error('StaleChartSeriesCapture');
        }
        const capture = Object.freeze({ ...observed, target });
        active = { capture, key: leaseKey, state };
        return capture;
      } finally {
        busy = false;
      }
    },
    plotAvailable: () => !busy && plotAvailable(),
    discoveryCurrent,
    current,
    capture(input: ChartSeriesStructureTarget) {
      return captureTarget(checkedChartSeriesStructureTarget(input));
    },
    async discoverPlots(input: ChartSeriesStructureTarget): Promise<HwpxChartSeriesPlotDiscovery> {
      const target = checkedChartSeriesStructureTarget(input);
      const state = editor.getEditorState();
      if (busy || !plotAvailable(state)) throw Error('ChartSeriesPlotUnavailable');
      const reply = await editor.readResource(
        { kind: 'hwpx-chart-series-plot-discover', target },
        { token: state.token },
      );
      if (reply.error || reply.kind !== 'hwpx-chart-series-plot-discover')
        throw Error(reply.error || 'MismatchedRuntimeReply');
      const { plots, chartSha256 } = checkedChartSeriesPlotDiscovery(reply.discovery);
      if (
        !matches(state) ||
        !plotAvailable() ||
        reply.historyRevision !== state.nativeHistoryRevision
      )
        throw Error('StaleChartPlotSelection');
      const discovery = Object.freeze({ target, plots });
      discoveries.set(discovery, { state, chartSha256 });
      return discovery;
    },
    async capturePlot(discovery: HwpxChartSeriesPlotDiscovery, offer: ChartSeriesPlotOffer) {
      const receipt = discoveries.get(discovery);
      if (!receipt || !discoveryCurrent(discovery) || !discovery.plots.includes(offer))
        throw Error('StaleChartPlotSelection');
      if (!offer.canAdd && !offer.canRemove) throw Error('UnsupportedChartSeriesOrderSeam');
      return captureTarget(discovery.target, { offer, chartSha256: receipt.chartSha256 });
    },
    async apply(
      capture: Capture,
      input: ChartSeriesStructureChange | ChartSeriesXYChange,
    ): Promise<CommandResult> {
      const change =
        'maxAdditionalPoints' in capture
          ? checkedChartSeriesXYChange(input, capture)
          : checkedChartSeriesStructureChangeForCapture(input, capture);
      if (
        capture.plot &&
        ('add' in change
          ? !capture.plot.canAdd
          : !capture.plot.canRemove ||
            capture.series.length < 2 ||
            !capture.series.some(({ idx }) => idx === change.remove))
      )
        throw Error('UnsupportedChartSeriesOrderSeam');
      const lease = take(capture);
      try {
        const result = await editor.requestExperimental(
          { kind: 'hwpx-chart-series-structure-apply', leaseKey: lease.key, change },
          { mutation: true, token: lease.state.token },
        );
        if (!('status' in result) || !('state' in result))
          throw Error('InvalidChartSeriesStructureCommandResult');
        return result as CommandResult;
      } catch (error) {
        if (matches(lease.state)) await releaseKey(lease.key, lease.state).catch(() => {});
        throw error;
      } finally {
        busy = false;
      }
    },
    async release(capture: Capture): Promise<boolean> {
      const lease = active;
      if (busy || lease?.capture !== capture || !matches(lease.state)) return false;
      active = undefined;
      busy = true;
      try {
        const reply = await releaseKey(lease.key, lease.state);
        if (reply.error || reply.kind !== 'hwpx-chart-series-structure-release')
          throw Error(reply.error || 'MismatchedRuntimeReply');
        return true;
      } finally {
        busy = false;
      }
    },
  };
}
