import type {
  HwpxChartBarGroupingCapture,
  HwpxChartBarGroupingChange,
  HwpxChartBarGroupingTarget,
} from '../packages/core/src/commands/hwpx-chart-bar-grouping-dto.ts';
import type { NativeEditMemory, NativeEditOutcome } from './native-edit-outcome.mjs';

type Capture = Omit<HwpxChartBarGroupingCapture, 'target'> & { readonly leaseKey: string };

export function checkedChartBarGroupingCapture(input: unknown): Capture;
export function checkedChartBarGroupingChange(
  input: unknown,
  capture: Pick<Capture, 'grouping' | 'schemaVersion'>,
): HwpxChartBarGroupingChange;

export function createHwpxChartBarGroupingApi(options: {
  wasm: unknown;
  memory: NativeEditMemory & { copy(pointer: number, length: number): Uint8Array };
  check(): void;
}): {
  chartBarGroupingVersion(): 0 | 1;
  captureChartBarGrouping(target: HwpxChartBarGroupingTarget): Capture;
  applyChartBarGrouping(key: string, change: HwpxChartBarGroupingChange): NativeEditOutcome;
  releaseChartBarGrouping(key: string): true;
};
