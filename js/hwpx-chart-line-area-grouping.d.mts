import type {
  HwpxChartLineAreaGroupingCapture,
  HwpxChartLineAreaGroupingChange,
  HwpxChartLineAreaGroupingTarget,
} from '../packages/core/src/commands/hwpx-chart-line-area-grouping-dto.ts';
import type { NativeEditMemory, NativeEditOutcome } from './native-edit-outcome.mjs';

type Capture = Omit<HwpxChartLineAreaGroupingCapture, 'target'> & { readonly leaseKey: string };

export function checkedChartLineAreaGroupingCapture(input: unknown): Capture;
export function checkedChartLineAreaGroupingChange(
  input: unknown,
  capture: Pick<Capture, 'grouping'>,
): HwpxChartLineAreaGroupingChange;

export function createHwpxChartLineAreaGroupingApi(options: {
  wasm: unknown;
  memory: NativeEditMemory & { copy(pointer: number, length: number): Uint8Array };
  check(): void;
}): {
  chartLineAreaGroupingVersion(): 0 | 1;
  captureChartLineAreaGrouping(target: HwpxChartLineAreaGroupingTarget): Capture;
  applyChartLineAreaGrouping(
    key: string,
    change: HwpxChartLineAreaGroupingChange,
  ): NativeEditOutcome;
  releaseChartLineAreaGrouping(key: string): true;
};
