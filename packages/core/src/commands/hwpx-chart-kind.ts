import {
  checkedChartKindCapture,
  checkedChartKindChange,
} from '../../../../js/hwpx-chart-kind.mjs';
import { checkedChartSeriesStructureTarget } from '../../../../js/hwpx-chart-series-structure.mjs';
import type { CommandResult, HeadlessEditor } from '../editor/create-editor.ts';
import type { EditorState } from '../state/editor-state.ts';
import type {
  HwpxChartKindCapture,
  HwpxChartKindChange,
  HwpxChartKindTarget,
} from './hwpx-chart-kind-dto.ts';

export function createHwpxChartKindEditor(
  editor: Pick<HeadlessEditor, 'getEditorState' | 'readResource' | 'requestExperimental'>,
) {
  let active: { capture: HwpxChartKindCapture; key: string; state: EditorState } | undefined;
  let busy = false;

  function available(state = editor.getEditorState()) {
    const content = state.content as
      | { format?: unknown; readOnly?: unknown; chartKindVersion?: unknown }
      | undefined;
    return (
      state.status === 'ready' &&
      !state.historyRecoveryRequired &&
      state.nativeHistoryStats?.protocolVersion === 2 &&
      state.nativeHistoryStats?.poisoned !== true &&
      state.nativeHistoryRevision !== undefined &&
      content?.format === 'hwpx' &&
      content.readOnly !== true &&
      content.chartKindVersion === 1
    );
  }
  function matches(before: EditorState, now = editor.getEditorState()) {
    return (
      available(now) &&
      before.editorId === now.editorId &&
      before.documentId === now.documentId &&
      before.generation === now.generation &&
      before.operationRevision === now.operationRevision &&
      before.viewRevision === now.viewRevision &&
      before.nativeHistoryRevision === now.nativeHistoryRevision
    );
  }
  function current(capture: HwpxChartKindCapture) {
    return !busy && active?.capture === capture && matches(active.state);
  }
  const captureKind = 'hwpx-chart-kind-capture';
  const releaseKind = 'hwpx-chart-kind-release';
  function releaseKey(leaseKey: string, state: EditorState) {
    return editor.readResource({ kind: releaseKind, leaseKey }, { token: state.token });
  }
  return {
    available: () => !busy && available(),
    current,
    async capture(input: HwpxChartKindTarget): Promise<HwpxChartKindCapture> {
      const target = checkedChartSeriesStructureTarget(input);
      const state = editor.getEditorState();
      if (busy || !available(state)) throw Error('ChartKindUnavailable');
      active = undefined;
      busy = true;
      try {
        const reply = await editor.readResource(
          { kind: captureKind, target },
          { token: state.token },
        );
        if (reply.error || reply.kind !== captureKind)
          throw Error(reply.error || 'MismatchedRuntimeReply');
        const { leaseKey, ...observed } = checkedChartKindCapture(reply.capture);
        if (
          !matches(state) ||
          reply.captureRevision !== state.nativeHistoryRevision ||
          reply.historyRevision !== state.nativeHistoryRevision
        ) {
          if (matches(state)) await releaseKey(leaseKey, state).catch(() => {});
          throw Error('StaleChartKindCapture');
        }
        const capture = Object.freeze({ ...observed, target });
        active = { capture, key: leaseKey, state };
        return capture;
      } finally {
        busy = false;
      }
    },
    async apply(capture: HwpxChartKindCapture, input: HwpxChartKindChange): Promise<CommandResult> {
      const lease = active;
      if (!lease || !current(capture)) throw Error('StaleChartKindCapture');
      const change = checkedChartKindChange(input, capture);
      active = undefined;
      busy = true;
      try {
        const result = await editor.requestExperimental(
          { kind: 'hwpx-chart-kind-apply', leaseKey: lease.key, change },
          { mutation: true, token: lease.state.token },
        );
        if (!('status' in result) || !('state' in result))
          throw Error('InvalidChartKindCommandResult');
        return result as CommandResult;
      } catch (error) {
        if (matches(lease.state)) await releaseKey(lease.key, lease.state).catch(() => {});
        throw error;
      } finally {
        busy = false;
      }
    },
    async release(capture: HwpxChartKindCapture): Promise<boolean> {
      const lease = active;
      if (!lease || !current(capture)) return false;
      active = undefined;
      busy = true;
      try {
        const reply = await releaseKey(lease.key, lease.state);
        if (reply.error || reply.kind !== releaseKind)
          throw Error(reply.error || 'MismatchedRuntimeReply');
        return true;
      } finally {
        busy = false;
      }
    },
  };
}
