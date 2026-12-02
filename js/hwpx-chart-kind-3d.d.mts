import type {
  HwpxChartKind3DCapture,
  HwpxChartKind3DChange,
  HwpxChartKind3DTarget,
} from '../packages/core/src/commands/hwpx-chart-kind-3d-dto.ts';
import type { NativeEditMemory, NativeEditOutcome } from './native-edit-outcome.mjs';

type Capture = Omit<HwpxChartKind3DCapture, 'target'> & { readonly leaseKey: string };

export function checkedChartKind3DCapture(input: unknown): Capture;
export function checkedChartKind3DChange(
  input: unknown,
  capture: Pick<Capture, 'kind'>,
): HwpxChartKind3DChange;

export function createHwpxChartKind3DApi(options: {
  wasm: unknown;
  memory: NativeEditMemory & { copy(pointer: number, length: number): Uint8Array };
  check(): void;
}): {
  chartKind3DVersion(): 0 | 1;
  captureChartKind3D(target: HwpxChartKind3DTarget): Capture;
  applyChartKind3D(key: string, change: HwpxChartKind3DChange): NativeEditOutcome;
  releaseChartKind3D(key: string): true;
};
