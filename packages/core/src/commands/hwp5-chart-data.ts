import { checkedHwp5RightValueAxisBounds } from '../../../../js/hwp5-chart-right-value-axis.mjs';
import { checkedHwpxChartCreateTitle } from '../../../../js/hwpx-inline-object-insert.mjs';
import type { HeadlessEditor } from '../editor/create-editor.ts';
import type { EditorState } from '../state/editor-state.ts';
import type { CommandResult } from '../editor/create-editor.ts';
import type { RuntimeReply } from '../contracts.ts';
import { readNativeReadSourceEvidence } from '../internal/native-read-source-evidence.ts';
// @ts-ignore Existing runtime-only current owner validator.
import {
  currentHwp5ChartDataTarget,
  currentHwp5ChartTarget,
} from '../../../../web/preview/hwp5-chart-resources.mjs';
import {
  hwp5ChartLiteralKind,
  HWP5_CHART_LITERAL_COMBO_PROFILE,
  HWP5_CHART_LITERAL_BAR_PROFILE,
  HWP5_CHART_LITERAL_HORIZONTAL_BAR_PROFILE,
  hwp5StockLiteralRoles,
  isHwp5CoordinateLiteralProfile,
  isHwp5CircularLiteralProfile,
  HWP5_CHART_LITERAL_DOUGHNUT_PROFILE,
} from '../../../../js/hwp5-chart-literal-profiles.mjs';
import { checkedHwp5PieLiteralEdits } from '../../../../js/hwp5-chart-pie-literal.mjs';
import {
  checkedHwp5LiteralEdits,
  hwp5ChartKindForProfile,
  hwp5BarDirectionForProfile,
  hwp5BarGroupingForProfile,
  hwp5LineAreaGroupingForProfile,
  checkedHwp5CoordinateLiterals,
} from '../../../../js/hwp5-chart-literal-edit.mjs';
export type Hwp5ChartDataTarget = Readonly<{ section: number; controlNode: number }>;
export type Hwp5ChartLiterals = Readonly<{
  categories: readonly string[];
  series: readonly {
    name: string;
    values: readonly string[];
    x_values?: readonly string[];
    bubble_sizes?: readonly string[];
  }[];
}>;
export type Hwp5ChartRightValueAxisBounds = Readonly<{ min: string; max: string }>;
export type Hwp5ChartEditableKind = 'lineChart' | 'areaChart' | 'line3DChart' | 'area3DChart';
export type Hwp5ChartBarDirection = 'col' | 'bar';
export type Hwp5ChartBarGrouping = 'clustered' | 'stacked' | 'percentStacked';
export type Hwp5ChartLineAreaGrouping = 'standard' | 'stacked' | 'percentStacked';
export type Hwp5ChartLiteralEdit =
  | Readonly<{
      line_area_grouping: Readonly<{
        expected: Hwp5ChartLineAreaGrouping;
        value: Hwp5ChartLineAreaGrouping;
      }>;
    }>
  | Readonly<{
      bar_grouping: Readonly<{ expected: Hwp5ChartBarGrouping; value: Hwp5ChartBarGrouping }>;
    }>
  | Readonly<{
      bar_direction: Readonly<{ expected: Hwp5ChartBarDirection; value: Hwp5ChartBarDirection }>;
    }>
  | Readonly<{
      chart_kind: Readonly<{ expected: Hwp5ChartEditableKind; value: Hwp5ChartEditableKind }>;
    }>
  | Readonly<{
      right_value_axis_bounds: Readonly<{
        expected: Hwp5ChartRightValueAxisBounds;
        value: Hwp5ChartRightValueAxisBounds;
      }>;
    }>
  | Readonly<{ chart_title: { expected: string | null; value: string | null } }>
  | Readonly<{ series_name: { series: number; expected: string; value: string } }>
  | Readonly<{ category: { category: number; expected: string; value: string } }>
  | Readonly<{ value: { series: number; category: number; expected: string; value: string } }>
  | Readonly<{
      coordinate: {
        axis: 'x' | 'y' | 'size';
        series: number;
        point: number;
        expected: string;
        value: string;
      };
    }>;
export type Hwp5ChartDataCapture = Readonly<{
  state: EditorState;
  target: Hwp5ChartDataTarget;
  literals: Hwp5ChartLiterals;
  profile?: string;
  /** Fixed cell frame. Presentation and structure edits require native support. */
  cellDataOnly?: true;
  /** Each structure editor still validates its own profile and current resource. */
  cellStructureAvailable?: true;
  cellTitleEditable?: true;
  seriesRenameAvailable?: boolean;
  chartTitle?: string | null;
  chartTitleCanChangePresence?: true;
  chartKind?: Hwp5ChartEditableKind;
  barDirection?: Hwp5ChartBarDirection;
  barGrouping?: Hwp5ChartBarGrouping;
  lineAreaGrouping?: Hwp5ChartLineAreaGrouping;
  rightValueAxisBounds?: Hwp5ChartRightValueAxisBounds | null;
}>;
type Editor = Pick<
  HeadlessEditor,
  'getEditorState' | 'readResource' | 'requestExperimental' | 'registerStateListener'
>;
export interface Hwp5ChartDataEditor {
  presentation(): { enabled: boolean; reason?: string };
  targets(): readonly Hwp5ChartDataTarget[];
  current(capture: Hwp5ChartDataCapture): boolean;
  capture(target: Hwp5ChartDataTarget): Promise<Hwp5ChartDataCapture>;
  apply(
    capture: Hwp5ChartDataCapture,
    edits: readonly Hwp5ChartLiteralEdit[],
  ): Promise<CommandResult>;
}
function ownTarget(value: Hwp5ChartDataTarget): Hwp5ChartDataTarget {
  if (!value || ![Object.prototype, null].includes(Object.getPrototypeOf(value)))
    throw Error('InvalidChartTarget');
  const fields = Object.getOwnPropertyDescriptors(value);
  if (
    Reflect.ownKeys(fields).length !== 2 ||
    !['section', 'controlNode'].every(
      (k) =>
        fields[k] &&
        'value' in fields[k] &&
        Number.isSafeInteger(fields[k].value) &&
        fields[k].value >= 0 &&
        fields[k].value <= 0xffffffff &&
        !Object.is(fields[k].value, -0),
    )
  )
    throw Error('InvalidChartTarget');
  const section = fields.section.value,
    controlNode = fields.controlNode.value;
  if (typeof section !== 'number' || typeof controlNode !== 'number')
    throw Error('InvalidChartTarget');
  return Object.freeze({ section, controlNode });
}
function checkedLiterals(input: unknown): Hwp5ChartLiterals {
  if (
    !input ||
    typeof input !== 'object' ||
    !('categories' in input) ||
    !('series' in input) ||
    !Array.isArray(input.categories) ||
    !Array.isArray(input.series) ||
    !input.categories.length ||
    !input.series.length ||
    input.categories.length > 4096 ||
    input.series.length > 64 ||
    input.categories.length * input.series.length > 16384
  )
    throw Error('InvalidChartLiteralData');
  const text = (s: unknown): string => {
    if (typeof s !== 'string' || /[\uD800-\uDFFF]/u.test(s)) throw Error('InvalidChartLiteralData');
    return s;
  };
  const categories = Object.freeze(Array.from(input.categories, text));
  const series = Object.freeze(
    Array.from(input.series, (item) => {
      if (
        !item ||
        typeof item !== 'object' ||
        typeof item.name !== 'string' ||
        !Array.isArray(item.values) ||
        item.values.length !== categories.length
      )
        throw Error('InvalidChartLiteralData');
      return Object.freeze({
        name: text(item.name),
        values: Object.freeze(Array.from(item.values, text)),
      });
    }),
  );
  return Object.freeze({ categories, series });
}
function commandResult(value: CommandResult | RuntimeReply): value is CommandResult {
  return (
    [
      'rejected-unapplied',
      'committed-with-snapshot',
      'committed-refresh-required',
      'unknown-application',
      'known-no-op',
      'handled-without-runtime',
    ].includes(String(value.status)) &&
    value.context !== null &&
    typeof value.context === 'object' &&
    value.state !== null &&
    typeof value.state === 'object' &&
    (value.changed === null || typeof value.changed === 'boolean')
  );
}
/** Normal qualified Core only. Captures and Worker keys are not restored from JSON. */
export function createHwp5ChartDataEditor(editor: Editor): Hwp5ChartDataEditor {
  const captures = new WeakMap<Hwp5ChartDataCapture, string>();
  let busy = false;
  const inspect = () => {
    const state = editor.getEditorState(),
      c = state.content as Record<string, unknown> | undefined;
    if (
      state.status !== 'ready' ||
      !state.documentId ||
      state.historyRecoveryRequired ||
      state.nativeHistoryStats?.protocolVersion !== 2 ||
      !Number.isSafeInteger(state.nativeHistoryRevision) ||
      state.nativeHistoryRevision === 0xffffffff ||
      c?.format !== 'hwp5' ||
      c.readOnly ||
      c.limited ||
      c.window ||
      (state.capabilities as { readOnly?: boolean })?.readOnly ||
      c.hwp5ChartLiteralEditAvailable !== true ||
      readNativeReadSourceEvidence(state)?.format !== 'hwp5'
    )
      throw Error('Hwp5ChartLiteralEditUnavailable');
    return state;
  };
  const targets = () => {
    const state = inspect(),
      c = state.content as {
        hwp5ChartTargets?: readonly { section: number; controlNode: number }[];
      };
    return (c.hwp5ChartTargets ?? [])
      .filter((t) => currentHwp5ChartDataTarget(c, t))
      .map((t) => Object.freeze({ section: t.section, controlNode: t.controlNode }));
  };
  const current = (capture: Hwp5ChartDataCapture) => {
    try {
      return (
        captures.has(capture) &&
        inspect() === capture.state &&
        !!currentHwp5ChartDataTarget(capture.state.content, capture.target)
      );
    } catch {
      return false;
    }
  };
  return {
    presentation() {
      try {
        if (busy) throw Error('ChartDataBusy');
        inspect();
        if (!targets().length) throw Error('NoCurrentChart');
        return { enabled: true };
      } catch (e) {
        return { enabled: false, reason: (e as Error).message };
      }
    },
    targets,
    current,
    async capture(value) {
      const target = ownTarget(value);
      if (busy) throw Error('ChartDataBusy');
      const state = inspect();
      if (!currentHwp5ChartDataTarget(state.content, target))
        throw Error('StaleChartLiteralCapture');
      busy = true;
      try {
        const reply = await editor.readResource(
          {
            kind: 'hwp5-chart-data-capture',
            section: target.section,
            controlNode: target.controlNode,
          },
          { token: state.token },
        );
        if (
          inspect() !== state ||
          reply.error ||
          reply.kind !== 'hwp5-chart-data-capture' ||
          reply.section !== target.section ||
          reply.controlNode !== target.controlNode ||
          typeof reply.leaseKey !== 'string' ||
          !reply.leaseKey ||
          reply.historyRevision !== state.nativeHistoryRevision
        )
          throw Error('StaleChartLiteralCapture');
        const profile = reply.profile;
        if (profile !== undefined) {
          if (typeof profile !== 'string') throw Error('InvalidChartLiteralData');
          hwp5ChartLiteralKind(profile);
        }
        const literals = isHwp5CoordinateLiteralProfile(profile)
          ? checkedHwp5CoordinateLiterals(reply.literals, profile)
          : checkedLiterals(reply.literals);
        const stockRoles = hwp5StockLiteralRoles(profile);
        if (
          (isHwp5CircularLiteralProfile(profile) &&
            profile !== HWP5_CHART_LITERAL_DOUGHNUT_PROFILE &&
            literals.series.length !== 1) ||
          (stockRoles && literals.series.length !== stockRoles.length)
        )
          throw Error('InvalidChartLiteralData');
        const hasTitle = Object.hasOwn(reply, 'chartTitle');
        if (reply.chartTitleCanChangePresence === true && !hasTitle)
          throw Error('InvalidChartLiteralData');
        const hasBounds = Object.hasOwn(reply, 'rightValueAxisBounds');
        if (
          hasBounds &&
          reply.rightValueAxisBounds !== null &&
          profile !== HWP5_CHART_LITERAL_COMBO_PROFILE
        )
          throw Error('InvalidChartLiteralData');
        const chartKind = Object.hasOwn(reply, 'chartKind')
          ? hwp5ChartKindForProfile(profile)
          : undefined;
        if (Object.hasOwn(reply, 'chartKind') && (!chartKind || reply.chartKind !== chartKind))
          throw Error('InvalidChartLiteralData');
        const hasBarDirection = Object.hasOwn(reply, 'barDirection');
        const barDirection = hasBarDirection ? hwp5BarDirectionForProfile(profile) : undefined;
        if (hasBarDirection && (!barDirection || reply.barDirection !== barDirection))
          throw Error('InvalidChartLiteralData');
        const hasBarGrouping = Object.hasOwn(reply, 'barGrouping');
        const barGrouping = hasBarGrouping ? hwp5BarGroupingForProfile(profile) : undefined;
        if (hasBarGrouping && (!barGrouping || reply.barGrouping !== barGrouping))
          throw Error('InvalidChartLiteralData');
        const hasLineAreaGrouping = Object.hasOwn(reply, 'lineAreaGrouping');
        const lineAreaGrouping = hasLineAreaGrouping
          ? hwp5LineAreaGroupingForProfile(profile)
          : undefined;
        if (
          hasLineAreaGrouping &&
          (!lineAreaGrouping || reply.lineAreaGrouping !== lineAreaGrouping)
        )
          throw Error('InvalidChartLiteralData');
        const cellDataOnly = !currentHwp5ChartTarget(state.content, target);
        const cellRightAxisEditable =
          cellDataOnly &&
          (state.content as Record<string, unknown>).hwp5CellChartRightAxisAvailable === true &&
          profile === HWP5_CHART_LITERAL_COMBO_PROFILE &&
          reply.rightValueAxisBounds !== null;
        const cellLineAreaEditable =
          cellDataOnly &&
          (state.content as Record<string, unknown>).hwp5CellChartLineAreaAvailable === true &&
          chartKind !== undefined &&
          lineAreaGrouping !== undefined;
        const cellDirectionAvailable =
          cellDataOnly &&
          (state.content as Record<string, unknown>).hwp5CellChartDirectionAvailable === true;
        const cellBarGroupingEditable =
          cellDirectionAvailable &&
          (state.content as Record<string, unknown>).hwp5CellChartBarGroupingAvailable === true &&
          barDirection !== undefined &&
          barGrouping !== undefined;
        const cellDirectionEditable =
          cellDirectionAvailable &&
          (cellBarGroupingEditable ||
            profile === HWP5_CHART_LITERAL_BAR_PROFILE ||
            profile === HWP5_CHART_LITERAL_HORIZONTAL_BAR_PROFILE);
        const cellTitleEditable =
          cellDataOnly &&
          (state.content as Record<string, unknown>).hwp5CellChartTitleAvailable === true &&
          hasTitle &&
          reply.chartTitleCanChangePresence === true;
        const capture: Hwp5ChartDataCapture = Object.freeze({
          state,
          target: Object.freeze({ ...target }),
          literals,
          ...(cellDataOnly ? { cellDataOnly: true as const } : {}),
          ...(cellDataOnly &&
          (state.content as Record<string, unknown>).hwp5CellChartStructureAvailable === true
            ? { cellStructureAvailable: true as const }
            : {}),
          ...((!cellDataOnly || cellLineAreaEditable) && chartKind !== undefined
            ? { chartKind }
            : {}),
          ...((!cellDataOnly || cellLineAreaEditable) && lineAreaGrouping !== undefined
            ? { lineAreaGrouping }
            : {}),
          ...((!cellDataOnly || cellRightAxisEditable) && hasBounds
            ? {
                rightValueAxisBounds:
                  reply.rightValueAxisBounds === null
                    ? null
                    : checkedHwp5RightValueAxisBounds(reply.rightValueAxisBounds),
              }
            : {}),
          ...((!cellDataOnly || cellBarGroupingEditable) && barGrouping !== undefined
            ? { barGrouping }
            : {}),
          ...((!cellDataOnly || cellDirectionEditable) && barDirection !== undefined
            ? { barDirection }
            : {}),
          ...(cellTitleEditable ? { cellTitleEditable: true as const } : {}),
          ...((!cellDataOnly || cellTitleEditable) && hasTitle
            ? {
                chartTitle:
                  reply.chartTitle === null ? null : checkedHwpxChartCreateTitle(reply.chartTitle),
              }
            : {}),
          ...((!cellDataOnly || cellTitleEditable) && reply.chartTitleCanChangePresence === true
            ? { chartTitleCanChangePresence: true }
            : {}),
          ...(reply.seriesRenameAvailable === true ? { seriesRenameAvailable: true } : {}),
          ...(profile === undefined ? {} : { profile }),
        });
        captures.set(capture, reply.leaseKey);
        return capture;
      } finally {
        busy = false;
      }
    },
    async apply(capture, edits) {
      if (busy || !current(capture)) throw Error('StaleChartLiteralCapture');
      const changes = checkedHwp5LiteralEdits(
        edits,
        capture.profile,
        capture.literals,
        capture.seriesRenameAvailable,
        capture.chartTitle,
        capture.chartTitleCanChangePresence,
        capture.rightValueAxisBounds,
        capture.chartKind,
        capture.barDirection,
        capture.barGrouping,
        capture.lineAreaGrouping,
      );
      if (
        !(changes[0] && 'chart_title' in changes[0]) &&
        isHwp5CircularLiteralProfile(capture.profile)
      )
        checkedHwp5PieLiteralEdits(capture.literals, changes, capture.profile);
      if (
        capture.cellDataOnly &&
        changes.some(
          (edit) =>
            !(
              'value' in edit ||
              'category' in edit ||
              'series_name' in edit ||
              'coordinate' in edit ||
              (capture.barDirection !== undefined && 'bar_direction' in edit) ||
              (capture.barGrouping !== undefined && 'bar_grouping' in edit) ||
              (capture.rightValueAxisBounds != null && 'right_value_axis_bounds' in edit) ||
              (capture.chartKind !== undefined && 'chart_kind' in edit) ||
              (capture.lineAreaGrouping !== undefined && 'line_area_grouping' in edit) ||
              (capture.cellTitleEditable === true && 'chart_title' in edit)
            ),
        )
      )
        throw Error('UnsupportedChartHost');
      const leaseKey = captures.get(capture)!;
      captures.delete(capture);
      busy = true;
      try {
        const result = await editor.requestExperimental(
          { kind: 'hwp5-chart-data-apply', leaseKey, edits: changes },
          { mutation: true, token: capture.state.token },
        );
        if (!commandResult(result)) throw Error('InvalidChartLiteralCommandResult');
        return result;
      } finally {
        busy = false;
      }
    },
  };
}
