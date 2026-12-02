import {
  checkedHwp5ChartPointCapture,
  checkedHwp5ChartPointChange,
} from '../../../../js/hwp5-chart-point-structure.mjs';
import type { CommandResult, HeadlessEditor } from '../editor/create-editor.ts';
import type { EditorState } from '../state/editor-state.ts';
import type { Hwp5ChartDataCapture } from './hwp5-chart-data.ts';
import type {
  Hwp5ChartPointCapture,
  Hwp5ChartPointChange,
} from './hwp5-chart-point-structure-dto.ts';

export type { Hwp5ChartPointCapture, Hwp5ChartPointChange };

export function createHwp5ChartPointStructureEditor(
  editor: Pick<HeadlessEditor, 'getEditorState' | 'readResource' | 'requestExperimental'>,
) {
  let active: { capture: Hwp5ChartPointCapture; state: EditorState; key: string } | undefined;
  let busy = false;
  function fresh(state: EditorState) {
    const content = state.content as
      | {
          format?: string;
          limited?: boolean;
          readOnly?: boolean;
          window?: unknown;
          viewKind?: unknown;
          hwp5ChartPointStructureAvailable?: boolean;
        }
      | undefined;
    return (
      state === editor.getEditorState() &&
      state.status === 'ready' &&
      !state.historyRecoveryRequired &&
      state.nativeHistoryStats?.protocolVersion === 2 &&
      state.nativeHistoryStats.poisoned !== true &&
      Number.isInteger(state.nativeHistoryRevision) &&
      content?.format === 'hwp5' &&
      content.limited !== true &&
      content.readOnly !== true &&
      !content.window &&
      !content.viewKind &&
      content.hwp5ChartPointStructureAvailable === true
    );
  }
  const current = (capture: Hwp5ChartPointCapture) =>
    !busy && active?.capture === capture && fresh(active.state);
  function releaseKey(key: string, state: EditorState) {
    return editor.readResource({ kind: 'hwp5-chart-point-release', key }, { token: state.token });
  }
  return {
    available: () => !busy && fresh(editor.getEditorState()),
    async capture(literal: Hwp5ChartDataCapture): Promise<Hwp5ChartPointCapture> {
      const { state, target } = literal;
      if (busy || !fresh(state)) throw Error('Hwp5ChartPointStructureUnavailable');
      active = undefined;
      busy = true;
      try {
        const reply = await editor.readResource(
          {
            kind: 'hwp5-chart-point-capture',
            section: target.section,
            controlNode: target.controlNode,
          },
          { token: state.token },
        );
        if (reply.error || reply.kind !== 'hwp5-chart-point-capture')
          throw Error(reply.error ?? 'InvalidHwp5ChartPointReply');
        const key = reply.key;
        if (typeof key !== 'string' || !/^[1-9][0-9]{0,19}$/u.test(key))
          throw Error('InvalidHwp5ChartPointReply');
        try {
          const capture = checkedHwp5ChartPointCapture(reply.capture);
          if (
            !fresh(state) ||
            target.section !== reply.section ||
            target.controlNode !== reply.controlNode ||
            reply.historyRevision !== state.nativeHistoryRevision ||
            capture.profile !== literal.profile ||
            literal.literals.categories.length !== 0 ||
            literal.literals.series.length !== capture.series.length ||
            !literal.literals.series.every((series, index) => {
              const observed = capture.series[index];
              return (
                series.name === observed.name &&
                series.values.length === observed.points.length &&
                observed.points.every(
                  ({ x, y, size }, point) =>
                    series.x_values?.[point] === x &&
                    series.values[point] === y &&
                    series.bubble_sizes?.[point] === size,
                )
              );
            })
          )
            throw Error('StaleChartPointCapture');
          active = { capture, state, key };
          return capture;
        } catch (error) {
          if (fresh(state)) await releaseKey(key, state).catch(() => {});
          throw error;
        }
      } finally {
        busy = false;
      }
    },
    current,
    async apply(
      capture: Hwp5ChartPointCapture,
      input: Hwp5ChartPointChange,
    ): Promise<CommandResult> {
      const owned = active;
      if (!owned || !current(capture)) throw Error('StaleChartPointCapture');
      const change = checkedHwp5ChartPointChange(input, capture);
      active = undefined;
      busy = true;
      try {
        const reply = await editor.requestExperimental(
          { kind: 'hwp5-chart-point-apply', key: owned.key, change },
          { mutation: true, token: owned.state.token },
        );
        if (!('status' in reply) || !('state' in reply)) throw Error('InvalidHwp5ChartPointReply');
        return reply as CommandResult;
      } catch (error) {
        if (fresh(owned.state)) await releaseKey(owned.key, owned.state).catch(() => {});
        throw error;
      } finally {
        busy = false;
      }
    },
    async release(capture: Hwp5ChartPointCapture) {
      const owned = active;
      if (busy || owned?.capture !== capture) return;
      active = undefined;
      const state = editor.getEditorState();
      if (
        state.documentId !== owned.state.documentId ||
        state.generation !== owned.state.generation
      )
        return;
      await releaseKey(owned.key, state);
    },
  };
}
