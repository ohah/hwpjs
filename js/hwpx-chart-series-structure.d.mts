import type { NativeEditMemory, NativeEditOutcome } from './native-edit-outcome.mjs';

import type {
  ChartSeriesStructureCapture,
  ChartSeriesStructureChange,
  ChartSeriesStructureTarget,
} from '../packages/core/src/commands/hwpx-chart-series-structure-dto.ts';
export type {
  ChartSeriesStructureCapture,
  ChartSeriesStructureChange,
  ChartSeriesStructureTarget,
} from '../packages/core/src/commands/hwpx-chart-series-structure-dto.ts';
export function checkedChartSeriesStructureTarget(input: unknown): ChartSeriesStructureTarget;
export function checkedChartSeriesStructureChange(input: unknown): ChartSeriesStructureChange;
export function checkedChartSeriesStructureCapture(input: unknown): ChartSeriesStructureCapture;

export function createHwpxChartSeriesStructureApi(options: {
  wasm: unknown;
  memory: NativeEditMemory & { copy(pointer: number, length: number): Uint8Array };
  check(): void;
}): {
  chartSeriesStructureVersion(): 0 | 1;
  captureChartSeriesStructure(target: ChartSeriesStructureTarget): ChartSeriesStructureCapture;
  applyChartSeriesStructure(key: string, change: ChartSeriesStructureChange): NativeEditOutcome;
  releaseChartSeriesStructure(key: string): true;
};
