import type { CommandResult, HeadlessEditor } from '../editor/create-editor.ts';
import type { EditorState } from '../state/editor-state.ts';

type SourceChart = Readonly<{
  state: EditorState;
  target: Readonly<{ section: number; wrapper: number }>;
}>;
export type HwpxChartSeriesRenameOffer = Readonly<{
  seriesNode: number;
  name: string;
  canRename: boolean;
}>;
export type HwpxChartSeriesRenamePlot = Readonly<{
  plotNode: number;
  kind: string;
  series: readonly HwpxChartSeriesRenameOffer[];
}>;
export type HwpxChartSeriesRenameDiscovery = Readonly<{
  plots: readonly HwpxChartSeriesRenamePlot[];
}>;
export type HwpxChartSeriesRenameCapture = Readonly<{
  name: string;
  seriesRenameAvailable: true;
}>;
export type HwpxChartSeriesRenameChange = Readonly<{ expected: string; value: string }>;

const uint = (value: unknown): value is number =>
  typeof value === 'number' &&
  Number.isInteger(value) &&
  value >= 0 &&
  value <= 0xffffffff &&
  !Object.is(value, -0);

function chartOffers(data: unknown): readonly HwpxChartSeriesRenamePlot[] {
  if (!data || typeof data !== 'object' || !('plots' in data) || !('series_text' in data))
    throw Error('InvalidChartSeriesRenameDiscovery');
  if (!Array.isArray(data.plots) || !Array.isArray(data.series_text))
    throw Error('InvalidChartSeriesRenameDiscovery');
  const names = new Map<number, string | null>();
  for (const item of data.series_text) {
    if (!item || !uint(item.series_node) || typeof item.text !== 'string')
      throw Error('InvalidChartSeriesRenameDiscovery');
    names.set(item.series_node, names.has(item.series_node) ? null : item.text);
  }
  const seen = new Set<number>();
  return Object.freeze(
    data.plots.flatMap((plot) => {
      if (
        !plot ||
        !uint(plot.node) ||
        typeof plot.kind !== 'string' ||
        !Array.isArray(plot.series_nodes)
      )
        throw Error('InvalidChartSeriesRenameDiscovery');
      const series: HwpxChartSeriesRenameOffer[] = [];
      for (const node of plot.series_nodes) {
        if (!uint(node) || seen.has(node)) throw Error('InvalidChartSeriesRenameDiscovery');
        seen.add(node);
        const name = names.get(node);
        // Display rows establish offers. Native separately proves the direct label and its owner.
        if (typeof name === 'string')
          series.push(Object.freeze({ seriesNode: node, name, canRename: true }));
      }
      return series.length
        ? [Object.freeze({ plotNode: plot.node, kind: plot.kind, series: Object.freeze(series) })]
        : [];
    }),
  );
}

export function createHwpxChartSeriesRenameEditor(
  editor: Pick<HeadlessEditor, 'getEditorState' | 'readResource' | 'requestExperimental'>,
) {
  const discoveries = new WeakMap<HwpxChartSeriesRenameDiscovery, SourceChart>();
  let active:
    | { capture: HwpxChartSeriesRenameCapture; key: string; state: EditorState }
    | undefined;
  let busy = false;
  const available = (state: EditorState) => {
    const content = state.content as
      | {
          format?: string;
          readOnly?: boolean;
          limited?: boolean;
          chartSeriesRenameAvailable?: boolean;
        }
      | undefined;
    return (
      state.status === 'ready' &&
      !state.historyRecoveryRequired &&
      state.nativeHistoryStats?.protocolVersion === 2 &&
      state.nativeHistoryStats.poisoned !== true &&
      content?.format === 'hwpx' &&
      content.limited !== true &&
      content.readOnly !== true &&
      content.chartSeriesRenameAvailable === true
    );
  };
  const fresh = (state?: EditorState) =>
    !!state && state === editor.getEditorState() && available(state);
  const discoveryCurrent = (discovery: HwpxChartSeriesRenameDiscovery) =>
    fresh(discoveries.get(discovery)?.state);
  const current = (capture: HwpxChartSeriesRenameCapture) =>
    !busy && active?.capture === capture && fresh(active.state);
  return {
    async discover(chart: SourceChart): Promise<HwpxChartSeriesRenameDiscovery | null> {
      const {
        state,
        target: { section, wrapper },
      } = chart;
      if (!fresh(state) || !uint(section) || !uint(wrapper)) return null;
      const reply = await editor.readResource(
        { kind: 'chart-display', section, wrapper },
        { token: state.token },
      );
      if (
        !fresh(state) ||
        reply.error ||
        reply.kind !== 'chart-display' ||
        reply.section !== section ||
        reply.wrapper !== wrapper
      )
        return null;
      const plots = chartOffers(reply.chart);
      if (!plots.length) return null;
      const discovery = Object.freeze({ plots });
      discoveries.set(discovery, { state, target: Object.freeze({ section, wrapper }) });
      return discovery;
    },
    discoveryCurrent,
    async capture(
      discovery: HwpxChartSeriesRenameDiscovery,
      plot: HwpxChartSeriesRenamePlot,
      series: HwpxChartSeriesRenameOffer,
    ): Promise<HwpxChartSeriesRenameCapture | null> {
      const source = discoveries.get(discovery);
      if (
        !source ||
        busy ||
        !discoveryCurrent(discovery) ||
        !discovery.plots.includes(plot) ||
        !plot.series.includes(series)
      )
        return null;
      const target = { ...source.target, plotNode: plot.plotNode, seriesNode: series.seriesNode };
      active = undefined;
      busy = true;
      try {
        const reply = await editor.readResource(
          { kind: 'hwpx-chart-series-rename-capture', target },
          { token: source.state.token },
        );
        if (
          !fresh(source.state) ||
          reply.error ||
          reply.kind !== 'hwpx-chart-series-rename-capture'
        )
          return null;
        const value = reply.capture as (typeof target & { name?: unknown }) | undefined;
        if (
          !value ||
          value.name !== series.name ||
          value.plotNode !== plot.plotNode ||
          value.seriesNode !== series.seriesNode ||
          value.section !== target.section ||
          value.wrapper !== target.wrapper ||
          reply.historyRevision !== source.state.nativeHistoryRevision ||
          typeof reply.key !== 'string' ||
          !/^[1-9][0-9]{0,19}$/u.test(reply.key) ||
          /\s/u.test(reply.key)
        )
          throw Error('InvalidChartSeriesRenameCapture');
        const capture = Object.freeze({ name: series.name, seriesRenameAvailable: true as const });
        active = { capture, key: reply.key, state: source.state };
        return capture;
      } finally {
        busy = false;
      }
    },
    current,
    async apply(
      capture: HwpxChartSeriesRenameCapture,
      change: HwpxChartSeriesRenameChange,
    ): Promise<CommandResult> {
      const owned = active;
      if (!owned || !current(capture)) throw Error('StaleChartSeriesRename');
      if (
        change.expected !== capture.name ||
        typeof change.value !== 'string' ||
        /[\uD800-\uDFFF]/u.test(change.value)
      )
        throw Error('InvalidChartSeriesAddress');
      active = undefined;
      busy = true;
      try {
        const reply = await editor.requestExperimental(
          { kind: 'hwpx-chart-series-rename-apply', key: owned.key, change },
          { mutation: true, token: owned.state.token },
        );
        if (!('status' in reply) || !('state' in reply))
          throw Error('InvalidChartSeriesRenameResult');
        return reply as CommandResult;
      } finally {
        busy = false;
      }
    },
    async release(capture: HwpxChartSeriesRenameCapture) {
      const owned = active;
      if (!owned || owned.capture !== capture) return;
      active = undefined;
      if (!fresh(owned.state)) return;
      await editor.readResource(
        { kind: 'hwpx-chart-series-rename-release', key: owned.key },
        { token: owned.state.token },
      );
    },
  };
}
