import type {
  HwpxChartXYPointCapture,
  HwpxChartXYPointChange,
  HwpxChartXYPointTarget,
} from '../packages/core/src/commands/hwpx-chart-xy-point-dto.ts';
import type { NativeEditMemory, NativeEditOutcome } from './native-edit-outcome.mjs';

type Capture = Omit<HwpxChartXYPointCapture, 'target'> & { readonly leaseKey: string };

export function checkedChartXYPointCapture(input: unknown): Capture;
export function checkedChartXYPointChange(
  input: unknown,
  capture: Pick<Capture, 'canAdd' | 'canRemove' | 'plotKind' | 'points'>,
): HwpxChartXYPointChange;

export function createHwpxChartXYPointApi(options: {
  wasm: unknown;
  memory: NativeEditMemory & { copy(pointer: number, length: number): Uint8Array };
  check(): void;
}): {
  chartXYPointVersion(): 0 | 1;
  captureChartXYPoint(target: HwpxChartXYPointTarget): Capture;
  applyChartXYPoint(key: string, change: HwpxChartXYPointChange): NativeEditOutcome;
  releaseChartXYPoint(key: string): true;
};

export function checkedChartXYPointTarget(input: unknown): HwpxChartXYPointTarget;
