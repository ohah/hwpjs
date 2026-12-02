import {
  checkedChartKind3DCapture,
  checkedChartKind3DChange,
} from '../../../../js/hwpx-chart-kind-3d.mjs';
import { checkedChartSeriesStructureTarget } from '../../../../js/hwpx-chart-series-structure.mjs';
import type { CommandResult, HeadlessEditor } from '../editor/create-editor.ts';
import type { EditorState } from '../state/editor-state.ts';
import type {
  HwpxChartKind3DCapture,
  HwpxChartKind3DChange,
  HwpxChartKind3DTarget,
} from './hwpx-chart-kind-3d-dto.ts';

export function createHwpxChartKind3DEditor(
  editor: Pick<HeadlessEditor, 'getEditorState' | 'readResource' | 'requestExperimental'>,
) {
  let active: { capture: HwpxChartKind3DCapture; key: string; state: EditorState } | undefined;
  let busy = false;

  function available(state = editor.getEditorState()) {
    const content = state.content as
      | { format?: unknown; readOnly?: unknown; chartKind3DVersion?: unknown }
      | undefined;
    return (
      state.status === 'ready' &&
      !state.historyRecoveryRequired &&
      state.nativeHistoryStats?.protocolVersion === 2 &&
      state.nativeHistoryStats?.poisoned !== true &&
      state.nativeHistoryRevision !== undefined &&
      content?.format === 'hwpx' &&
      content.readOnly !== true &&
      content.chartKind3DVersion === 1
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
  function current(capture: HwpxChartKind3DCapture) {
    return !busy && active?.capture === capture && matches(active.state);
  }
  const captureKind = 'hwpx-chart-kind-3d-capture';
  const releaseKind = 'hwpx-chart-kind-3d-release';
  function releaseKey(leaseKey: string, state: EditorState) {
    return editor.readResource({ kind: releaseKind, leaseKey }, { token: state.token });
  }
  return {
    available: () => !busy && available(),
    current,
    async capture(input: HwpxChartKind3DTarget): Promise<HwpxChartKind3DCapture> {
      const target = checkedChartSeriesStructureTarget(input);
      const state = editor.getEditorState();
      if (busy || !available(state)) throw Error('ChartKind3DUnavailable');
      active = undefined;
      busy = true;
      try {
        const reply = await editor.readResource(
          { kind: captureKind, target },
          { token: state.token },
        );
        if (reply.error || reply.kind !== captureKind)
          throw Error(reply.error || 'MismatchedRuntimeReply');
        const { leaseKey, ...observed } = checkedChartKind3DCapture(reply.capture);
        if (
          !matches(state) ||
          reply.captureRevision !== state.nativeHistoryRevision ||
          reply.historyRevision !== state.nativeHistoryRevision
        ) {
          if (matches(state)) await releaseKey(leaseKey, state).catch(() => {});
          throw Error('StaleChartKind3DCapture');
        }
        const capture = Object.freeze({ ...observed, target });
        active = { capture, key: leaseKey, state };
        return capture;
      } finally {
        busy = false;
      }
    },
    async apply(
      capture: HwpxChartKind3DCapture,
      input: HwpxChartKind3DChange,
    ): Promise<CommandResult> {
      const lease = active;
      if (!lease || !current(capture)) throw Error('StaleChartKind3DCapture');
      const change = checkedChartKind3DChange(input, capture);
      active = undefined;
      busy = true;
      try {
        const result = await editor.requestExperimental(
          { kind: 'hwpx-chart-kind-3d-apply', leaseKey: lease.key, change },
          { mutation: true, token: lease.state.token },
        );
        if (!('status' in result) || !('state' in result))
          throw Error('InvalidChartKind3DCommandResult');
        return result as CommandResult;
      } catch (error) {
        if (matches(lease.state)) await releaseKey(lease.key, lease.state).catch(() => {});
        throw error;
      } finally {
        busy = false;
      }
    },
    async release(capture: HwpxChartKind3DCapture): Promise<boolean> {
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
