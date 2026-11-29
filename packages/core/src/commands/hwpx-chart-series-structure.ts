import type { CommandResult, HeadlessEditor } from '../editor/create-editor.ts';
import type { EditorState } from '../state/editor-state.ts';
import {
  checkedChartSeriesStructureCapture,
  checkedChartSeriesStructureChange,
  checkedChartSeriesStructureTarget,
} from '../../../../js/hwpx-chart-series-structure.mjs';
import type {
  ChartSeriesStructureCapture,
  ChartSeriesStructureChange,
  ChartSeriesStructureTarget,
} from './hwpx-chart-series-structure-dto.ts';

export type { ChartSeriesStructureChange, ChartSeriesStructureTarget };
export type HwpxChartSeriesStructureCapture = Readonly<
  Omit<ChartSeriesStructureCapture, 'leaseKey'> & { target: ChartSeriesStructureTarget }
>;

export function createHwpxChartSeriesStructureEditor(
  editor: Pick<HeadlessEditor, 'getEditorState' | 'readResource' | 'requestExperimental'>,
) {
  let active:
    | { capture: HwpxChartSeriesStructureCapture; key: string; state: EditorState }
    | undefined;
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
  function current(capture: HwpxChartSeriesStructureCapture) {
    return active?.capture === capture && matches(active.state);
  }
  function take(capture: HwpxChartSeriesStructureCapture) {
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
  return {
    available: () => !busy && available(),
    current,
    async capture(input: ChartSeriesStructureTarget): Promise<HwpxChartSeriesStructureCapture> {
      const target = checkedChartSeriesStructureTarget(input);
      const state = editor.getEditorState();
      if (busy || !available(state)) throw Error('ChartSeriesStructureUnavailable');
      active = undefined;
      busy = true;
      try {
        const reply = await editor.readResource(
          { kind: 'hwpx-chart-series-structure-capture', target },
          { token: state.token },
        );
        if (reply.error || reply.kind !== 'hwpx-chart-series-structure-capture')
          throw Error(reply.error || 'MismatchedRuntimeReply');
        const { leaseKey, ...display } = checkedChartSeriesStructureCapture(reply.capture);
        if (
          !matches(state) ||
          reply.captureRevision !== state.nativeHistoryRevision ||
          reply.historyRevision !== state.nativeHistoryRevision
        ) {
          if (matches(state)) await releaseKey(leaseKey, state).catch(() => {});
          throw Error('StaleChartSeriesCapture');
        }
        const capture = Object.freeze({ ...display, target });
        active = { capture, key: leaseKey, state };
        return capture;
      } finally {
        busy = false;
      }
    },
    async apply(
      capture: HwpxChartSeriesStructureCapture,
      input: ChartSeriesStructureChange,
    ): Promise<CommandResult> {
      const change = checkedChartSeriesStructureChange(input);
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
    async release(capture: HwpxChartSeriesStructureCapture): Promise<boolean> {
      if (busy || !current(capture)) return false;
      const lease = take(capture);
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
