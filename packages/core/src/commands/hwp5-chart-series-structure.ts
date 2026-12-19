import {
  checkedHwp5ChartSeriesChangeForCapture,
  checkedHwp5ChartSeriesDiscovery,
} from '../../../../js/hwp5-chart-series-wire.mjs';
import type { HeadlessEditor } from '../editor/create-editor.ts';
import type { EditorState } from '../state/editor-state.ts';
import type { Hwp5ChartDataCapture } from './hwp5-chart-data.ts';

export type Hwp5ChartSeriesChange =
  | { readonly kind: 'append'; readonly name: string; readonly values: readonly string[] }
  | {
      readonly kind: 'append_xy';
      readonly name: string;
      readonly x_values: readonly string[];
      readonly values: readonly string[];
      readonly bubble_sizes?: readonly string[];
    }
  | {
      readonly kind: 'remove';
      readonly seriesNode: number;
      readonly index: number;
      readonly order: number;
    };
export type Hwp5ChartSeriesPlot = Readonly<{
  plotNode: number;
  kind:
    | 'barChart'
    | 'lineChart'
    | 'areaChart'
    | 'bar3DChart'
    | 'doughnutChart'
    | 'line3DChart'
    | 'area3DChart'
    | 'radarChart'
    | 'surfaceChart'
    | 'surface3DChart'
    | 'scatterChart'
    | 'bubbleChart';
  profile?: string;
  maxAppendPoints?: number;
  canAdd: boolean;
  series: readonly Readonly<{
    seriesNode: number;
    index: number;
    order: number;
    name: string;
    canRemove: boolean;
  }>[];
}>;
export type Hwp5ChartSeriesDiscovery = Readonly<{
  schemaVersion: 1;
  categories: readonly string[];
  plots: readonly Hwp5ChartSeriesPlot[];
}>;
export type Hwp5ChartSeriesCapture = Readonly<{
  categories: readonly string[];
  plot: Hwp5ChartSeriesPlot;
}>;

export function createHwp5ChartSeriesStructureEditor(
  editor: Pick<HeadlessEditor, 'getEditorState' | 'readResource' | 'requestExperimental'>,
) {
  const discoveries = new WeakMap<Hwp5ChartSeriesDiscovery, { state: EditorState; key: string }>();
  let active: { state: EditorState; key: string; value: Hwp5ChartSeriesCapture } | undefined;
  let busy = false;
  const key = (value: unknown) => {
    if (typeof value !== 'string' || !/^[1-9][0-9]{0,19}$/u.test(value) || /\s/u.test(value))
      throw Error('InvalidHwp5ChartSeriesReply');
    return value;
  };
  const available = (state: EditorState) => {
    const content = state.content as
      | { format?: string; hwp5ChartSeriesStructureAvailable?: boolean; readOnly?: boolean }
      | undefined;
    return (
      state.status === 'ready' &&
      !state.historyRecoveryRequired &&
      state.nativeHistoryStats?.protocolVersion === 2 &&
      state.nativeHistoryStats.poisoned !== true &&
      content?.format === 'hwp5' &&
      content.readOnly !== true &&
      content.hwp5ChartSeriesStructureAvailable === true
    );
  };
  const freshness = (state?: EditorState) =>
    !!state && state === editor.getEditorState() && available(state);
  return {
    async discover(literal: Hwp5ChartDataCapture): Promise<Hwp5ChartSeriesDiscovery | null> {
      const { state, target } = literal;
      if (!freshness(state)) return null;
      const reply = await editor.readResource(
        {
          kind: 'hwp5-chart-series-discover',
          section: target.section,
          controlNode: target.controlNode,
        },
        { token: state.token },
      );
      if (!freshness(state) || reply.error || reply.kind !== 'hwp5-chart-series-discover')
        return null;
      const discovery = checkedHwp5ChartSeriesDiscovery(reply.discovery);
      if (
        discovery.plots.length === 1 &&
        literal.profile !== undefined &&
        discovery.plots[0].profile !== literal.profile
      )
        throw Error('InvalidHwp5ChartSeriesReply');
      discoveries.set(discovery, { state, key: key(reply.key) });
      return discovery;
    },
    discoveryCurrent(discovery: Hwp5ChartSeriesDiscovery) {
      return freshness(discoveries.get(discovery)?.state);
    },
    async capturePlot(
      discovery: Hwp5ChartSeriesDiscovery,
      plot: Hwp5ChartSeriesPlot,
    ): Promise<Hwp5ChartSeriesCapture> {
      const source = discoveries.get(discovery);
      if (!source || busy || !freshness(source.state) || !discovery.plots.includes(plot))
        throw Error('StaleChartSeriesDiscovery');
      active = undefined;
      busy = true;
      try {
        const reply = await editor.readResource(
          { kind: 'hwp5-chart-series-capture', key: source.key, plotNode: plot.plotNode },
          { token: source.state.token },
        );
        if (reply.error || !freshness(source.state) || reply.kind !== 'hwp5-chart-series-capture')
          throw Error(reply.error ?? 'StaleChartSeriesDiscovery');
        const value = Object.freeze({ categories: discovery.categories, plot });
        active = { value, key: key(reply.key), state: source.state };
        return value;
      } finally {
        busy = false;
      }
    },
    current(capture: Hwp5ChartSeriesCapture) {
      return !busy && active?.value === capture && freshness(active.state);
    },
    async apply(
      capture: Hwp5ChartSeriesCapture,
      supplied: Hwp5ChartSeriesChange,
    ): Promise<{
      status:
        | 'committed-with-snapshot'
        | 'committed-refresh-required'
        | 'known-no-op'
        | 'rejected-unapplied'
        | 'outcome-unknown';
      error?: string;
    }> {
      const owned = active;
      if (busy || owned?.value !== capture || !freshness(owned.state))
        throw Error('StaleChartSeriesCapture');
      const change = checkedHwp5ChartSeriesChangeForCapture(supplied, capture);
      active = undefined;
      busy = true;
      try {
        const result = await editor.requestExperimental(
          { kind: 'hwp5-chart-series-apply', key: owned.key, change },
          { mutation: true, token: owned.state.token },
        );
        const status = result.status;
        if (
          status === 'committed-with-snapshot' ||
          status === 'known-no-op' ||
          status === 'rejected-unapplied' ||
          status === 'committed-refresh-required'
        )
          return { status, error: result.error };
        return { status: 'outcome-unknown' as const, error: result.error };
      } finally {
        busy = false;
      }
    },
    async release(capture: Hwp5ChartSeriesCapture) {
      const owned = active;
      if (!owned || owned.value !== capture) return;
      active = undefined;
      const state = editor.getEditorState();
      if (
        state.documentId !== owned.state.documentId ||
        state.generation !== owned.state.generation
      )
        return;
      await editor.readResource(
        { kind: 'hwp5-chart-series-release', key: owned.key },
        { token: state.token },
      );
    },
  };
}
