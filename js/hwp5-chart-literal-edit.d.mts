import type {
  Hwp5ChartLiterals,
  Hwp5ChartLiteralEdit,
  Hwp5ChartEditableKind,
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
  readonly rightValueAxisBounds?: Hwp5ChartRightValueAxisBounds | null;
  readonly profile: import('./hwp5-chart-literal-profiles.mjs').Hwp5ChartLiteralProfile;
}
export function hwp5ChartKindForProfile(profile: unknown): Hwp5ChartEditableKind | undefined;
export function checkedHwp5CoordinateLiterals(input: unknown, profile: unknown): Hwp5ChartLiterals;
type LegacyLiteralEdit = Exclude<
  Hwp5ChartLiteralEdit,
  { chart_title: unknown } | { right_value_axis_bounds: unknown } | { chart_kind: unknown }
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
): Hwp5ChartLiteralEdit[];
export function createHwp5ChartLiteralEditApi(options: unknown): {
  supportsHwp5ChartLiteralEditAbi(): boolean;
  captureHwp5ChartData(section: number, controlNode: number): Hwp5ChartLiteralSourceCapture;
  isHwp5ChartDataCurrent(capture: Hwp5ChartLiteralSourceCapture): boolean;
  editHwp5ChartData(
    capture: Hwp5ChartLiteralSourceCapture,
    edits: readonly Hwp5ChartLiteralEdit[],
  ): Promise<NativeEditOutcome>;
};
