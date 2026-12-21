import type {
  Hwp5ChartLiterals,
  Hwp5ChartLiteralEdit,
  Hwp5ChartEditableKind,
  Hwp5ChartBarDirection,
  Hwp5ChartBarGrouping,
  Hwp5ChartLineAreaGrouping,
  Hwp5ChartRightValueAxisBounds,
} from '../packages/core/src/commands/hwp5-chart-data.ts';
import type { NativeEditOutcome } from './native-edit-outcome.mjs';
export interface Hwp5ChartLiteralSourceCapture {
  readonly section: number;
  readonly controlNode: number;
  readonly literals: Hwp5ChartLiterals;
  readonly historyRevision: number;
  readonly seriesRenameAvailable?: boolean;
  readonly chartTitle?: string | null;
  readonly chartTitleCanChangePresence?: true;
  readonly chartKind?: Hwp5ChartEditableKind;
  readonly barDirection?: Hwp5ChartBarDirection;
  readonly barGrouping?: Hwp5ChartBarGrouping;
  readonly lineAreaGrouping?: Hwp5ChartLineAreaGrouping;
  readonly rightValueAxisBounds?: Hwp5ChartRightValueAxisBounds | null;
  readonly profile: import('./hwp5-chart-literal-profiles.mjs').Hwp5ChartLiteralProfile;
}
export function hwp5LineAreaGroupingForProfile(
  profile: unknown,
): Hwp5ChartLineAreaGrouping | undefined;
export function hwp5BarGroupingForProfile(
  profile: unknown,
  version?: number,
): Hwp5ChartBarGrouping | undefined;
export function hwp5BarDirectionForProfile(profile: unknown): Hwp5ChartBarDirection | undefined;
export function hwp5ChartKindForProfile(
  profile: unknown,
  version?: number,
): Hwp5ChartEditableKind | undefined;
export function checkedHwp5CoordinateLiterals(input: unknown, profile: unknown): Hwp5ChartLiterals;
type LegacyLiteralEdit = Exclude<
  Hwp5ChartLiteralEdit,
  | { chart_title: unknown }
  | { right_value_axis_bounds: unknown }
  | { chart_kind: unknown }
  | { bar_direction: unknown }
  | { bar_grouping: unknown }
  | { line_area_grouping: unknown }
>;
export function captureHwp5LiteralEdits(input: unknown): LegacyLiteralEdit[];
export function checkedHwp5LiteralEdits(
  input: unknown,
  profile?: string,
  literals?: Hwp5ChartLiterals,
  seriesRenameAvailable?: boolean,
): LegacyLiteralEdit[];
export function checkedHwp5LiteralEdits(
  input: unknown,
  profile: string | undefined,
  literals: Hwp5ChartLiterals | undefined,
  seriesRenameAvailable: boolean | undefined,
  chartTitle: string | null | undefined,
  chartTitleCanChangePresence?: true,
  rightValueAxisBounds?: Hwp5ChartRightValueAxisBounds | null,
  chartKind?: Hwp5ChartEditableKind,
  barDirection?: Hwp5ChartBarDirection,
  barGrouping?: Hwp5ChartBarGrouping,
  lineAreaGrouping?: Hwp5ChartLineAreaGrouping,
): Hwp5ChartLiteralEdit[];
export function createHwp5ChartLiteralEditApi(options: unknown): {
  supportsHwp5ChartLiteralEditAbi(): boolean;
  supportsHwp5CellChartDataAbi(): boolean;
  supportsHwp5CellChartTitleAbi(): boolean;
  supportsHwp5CellChartDirectionAbi(): boolean;
  supportsHwp5CellChartBarGroupingAbi(): boolean;
  supportsHwp5CellChartSizeAbi(): boolean;
  supportsHwp5CellChartStructureAbi(): boolean;
  supportsHwp5CellChartRightAxisAbi(): boolean;
  supportsHwp5CellChartLineAreaAbi(): boolean;
  captureHwp5ChartData(section: number, controlNode: number): Hwp5ChartLiteralSourceCapture;
  isHwp5ChartDataCurrent(capture: Hwp5ChartLiteralSourceCapture): boolean;
  editHwp5ChartData(
    capture: Hwp5ChartLiteralSourceCapture,
    edits: readonly Hwp5ChartLiteralEdit[],
  ): Promise<NativeEditOutcome>;
};
