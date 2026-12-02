import type {
  HwpxChartCategoryStructureCapture,
  HwpxChartCategoryStructureChange,
  HwpxChartCategoryTarget,
} from '../packages/core/src/commands/hwpx-chart-category-structure-dto.ts';
import type { NativeEditMemory, NativeEditOutcome } from './native-edit-outcome.mjs';

type Capture = Omit<HwpxChartCategoryStructureCapture, 'target'> & { readonly leaseKey: string };

export function checkedChartCategoryCapture(input: unknown): Capture;
export function checkedChartCategoryChange(
  input: unknown,
  capture: Pick<Capture, 'canAdd' | 'canRemove' | 'series' | 'categories'>,
): HwpxChartCategoryStructureChange;

export function createHwpxChartCategoryStructureApi(options: {
  wasm: unknown;
  memory: NativeEditMemory & { copy(pointer: number, length: number): Uint8Array };
  check(): void;
}): {
  chartCategoryStructureVersion(): 0 | 1;
  captureChartCategoryStructure(target: HwpxChartCategoryTarget): Capture;
  applyChartCategoryStructure(
    key: string,
    change: HwpxChartCategoryStructureChange,
  ): NativeEditOutcome;
  releaseChartCategoryStructure(key: string): true;
};
