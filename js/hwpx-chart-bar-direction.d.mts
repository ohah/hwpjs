import type {
  HwpxChartBarDirectionCapture,
  HwpxChartBarDirectionChange,
  HwpxChartBarDirectionTarget,
} from '../packages/core/src/commands/hwpx-chart-bar-direction-dto.ts';
import type { NativeEditMemory, NativeEditOutcome } from './native-edit-outcome.mjs';

type Capture = Omit<HwpxChartBarDirectionCapture, 'target'> & { readonly leaseKey: string };

export function checkedChartBarDirectionCapture(input: unknown): Capture;
export function checkedChartBarDirectionChange(
  input: unknown,
  capture: Pick<Capture, 'direction'>,
): HwpxChartBarDirectionChange;

export function createHwpxChartBarDirectionApi(options: {
  wasm: unknown;
  memory: NativeEditMemory & { copy(pointer: number, length: number): Uint8Array };
  check(): void;
}): {
  chartBarDirectionVersion(): 0 | 1;
  captureChartBarDirection(target: HwpxChartBarDirectionTarget): Capture;
  applyChartBarDirection(key: string, change: HwpxChartBarDirectionChange): NativeEditOutcome;
  releaseChartBarDirection(key: string): true;
};
