import type {
  HwpxChartRightAxisBounds,
  HwpxChartRightAxisBoundsCapture,
  HwpxChartRightAxisBoundsChange,
  HwpxChartRightAxisBoundsTarget,
} from '../packages/core/src/commands/hwpx-chart-right-axis-bounds-dto.ts';
import type { NativeEditMemory, NativeEditOutcome } from './native-edit-outcome.mjs';

type Capture = Omit<HwpxChartRightAxisBoundsCapture, 'target'> & { readonly leaseKey: string };

export function checkedHwpxChartRightAxisBounds(input: unknown): HwpxChartRightAxisBounds;
export function checkedChartRightAxisBoundsCapture(input: unknown): Capture;
export function checkedChartRightAxisBoundsChange(
  input: unknown,
  capture: HwpxChartRightAxisBounds,
): HwpxChartRightAxisBoundsChange;

export function createHwpxChartRightAxisBoundsApi(options: {
  wasm: unknown;
  memory: NativeEditMemory & { copy(pointer: number, length: number): Uint8Array };
  check(): void;
}): {
  chartRightAxisBoundsVersion(): 0 | 1;
  captureChartRightAxisBounds(target: HwpxChartRightAxisBoundsTarget): Capture;
  applyChartRightAxisBounds(key: string, change: HwpxChartRightAxisBoundsChange): NativeEditOutcome;
  releaseChartRightAxisBounds(key: string): true;
};
