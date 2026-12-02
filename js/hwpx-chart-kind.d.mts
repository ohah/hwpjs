import type {
  HwpxChartKindCapture,
  HwpxChartKindChange,
  HwpxChartKindTarget,
} from '../packages/core/src/commands/hwpx-chart-kind-dto.ts';
import type { NativeEditMemory, NativeEditOutcome } from './native-edit-outcome.mjs';

type Capture = Omit<HwpxChartKindCapture, 'target'> & { readonly leaseKey: string };

export function checkedChartKindCapture(input: unknown): Capture;
export function checkedChartKindChange(
  input: unknown,
  capture: Pick<Capture, 'kind'>,
): HwpxChartKindChange;

export function createHwpxChartKindApi(options: {
  wasm: unknown;
  memory: NativeEditMemory & { copy(pointer: number, length: number): Uint8Array };
  check(): void;
}): {
  chartKindVersion(): 0 | 1;
  captureChartKind(target: HwpxChartKindTarget): Capture;
  applyChartKind(key: string, change: HwpxChartKindChange): NativeEditOutcome;
  releaseChartKind(key: string): true;
};
