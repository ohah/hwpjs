import { checkedHwpxChartCreateTitle } from '../../../../js/hwpx-inline-object-insert.mjs';
import { utf8ByteLength } from '../internal/utf8-byte-length.ts';
import type { CommandResult, HeadlessEditor } from '../editor/create-editor.ts';
import type { EditorState } from '../state/editor-state.ts';

type SourceChart = Readonly<{
  state: EditorState;
  target: Readonly<{ section: number; wrapper: number }>;
}>;
export type HwpxChartTitleCapture = Readonly<{ maxBytes: number }> &
  (
    | Readonly<{ title: string; titleCanChangePresence?: true }>
    | Readonly<{ title: null; titleCanChangePresence: true }>
  );
export type HwpxChartTitleChange = Readonly<{ expected: string | null; value: string | null }>;

const uint = (value: unknown): value is number =>
  typeof value === 'number' &&
  Number.isInteger(value) &&
  value >= 0 &&
  value <= 0xffffffff &&
  !Object.is(value, -0);
const scalarText = (value: unknown): value is string =>
  typeof value === 'string' && !/[\uD800-\uDFFF]/u.test(value);

export function createHwpxChartTitleEditor(
  editor: Pick<HeadlessEditor, 'getEditorState' | 'readResource' | 'requestExperimental'>,
) {
  let active: { capture: HwpxChartTitleCapture; key: string; state: EditorState } | undefined;
  let busy = false;
  function fresh(state: EditorState) {
    const content = state.content as
      | {
          format?: string;
          readOnly?: boolean;
          limited?: boolean;
          chartTitleEditAvailable?: boolean;
        }
      | undefined;
    return (
      state === editor.getEditorState() &&
      state.status === 'ready' &&
      !state.historyRecoveryRequired &&
      state.nativeHistoryStats?.protocolVersion === 2 &&
      state.nativeHistoryStats.poisoned !== true &&
      uint(state.nativeHistoryRevision) &&
      content?.format === 'hwpx' &&
      content.limited !== true &&
      content.readOnly !== true &&
      content.chartTitleEditAvailable === true
    );
  }
  const current = (capture: HwpxChartTitleCapture) =>
    !busy && active?.capture === capture && fresh(active.state);
  return {
    async capture(chart: SourceChart): Promise<HwpxChartTitleCapture | null> {
      const {
        state,
        target: { section, wrapper },
      } = chart;
      if (busy || !fresh(state) || !uint(section) || !uint(wrapper)) return null;
      active = undefined;
      busy = true;
      try {
        const reply = await editor.readResource(
          { kind: 'hwpx-chart-title-capture', target: { section, wrapper } },
          { token: state.token },
        );
        if (!fresh(state) || reply.error || reply.kind !== 'hwpx-chart-title-capture') return null;
        const value = reply.capture as
          | {
              section: unknown;
              wrapper: unknown;
              title: unknown;
              maxBytes: unknown;
              titleCanChangePresence?: unknown;
            }
          | undefined;
        if (
          !value ||
          value.section !== section ||
          value.wrapper !== wrapper ||
          (!scalarText(value.title) &&
            !(value.title === null && value.titleCanChangePresence === true)) ||
          (Object.hasOwn(value, 'titleCanChangePresence') &&
            value.titleCanChangePresence !== true) ||
          !uint(value.maxBytes) ||
          value.maxBytes === 0 ||
          reply.historyRevision !== state.nativeHistoryRevision ||
          typeof reply.key !== 'string' ||
          !/^[1-9][0-9]{0,19}$/u.test(reply.key) ||
          /\s/u.test(reply.key)
        )
          throw Error('InvalidChartTitleCapture');
        const capture: HwpxChartTitleCapture = Object.freeze(
          value.titleCanChangePresence === true
            ? {
                title: value.title,
                maxBytes: value.maxBytes,
                titleCanChangePresence: true as const,
              }
            : { title: value.title as string, maxBytes: value.maxBytes },
        );
        active = { capture, key: reply.key, state };
        return capture;
      } finally {
        busy = false;
      }
    },
    current,
    async apply(
      capture: HwpxChartTitleCapture,
      change: HwpxChartTitleChange,
    ): Promise<CommandResult> {
      const owned = active;
      if (!owned || !current(capture)) throw Error('StaleChartTitle');
      const fields = Object.getOwnPropertyDescriptors(change);
      const expected = fields.expected?.value;
      const value = fields.value?.value;
      if (
        Reflect.ownKeys(fields).length !== 2 ||
        expected !== capture.title ||
        (value === null
          ? capture.titleCanChangePresence !== true
          : !scalarText(value) ||
            value.length > capture.maxBytes ||
            utf8ByteLength(value) > capture.maxBytes)
      )
        throw Error('InvalidChartTitleChange');
      if (expected === null && value !== null) checkedHwpxChartCreateTitle(value);
      active = undefined;
      busy = true;
      try {
        const reply = await editor.requestExperimental(
          { kind: 'hwpx-chart-title-apply', key: owned.key, change: { expected, value } },
          { mutation: true, token: owned.state.token },
        );
        if (!('status' in reply) || !('state' in reply)) throw Error('InvalidChartTitleResult');
        return reply as CommandResult;
      } finally {
        busy = false;
      }
    },
    async release(capture: HwpxChartTitleCapture) {
      const owned = active;
      if (owned?.capture !== capture) return;
      active = undefined;
      if (!fresh(owned.state)) return;
      await editor.readResource(
        { kind: 'hwpx-chart-title-release', key: owned.key },
        { token: owned.state.token },
      );
    },
  };
}
