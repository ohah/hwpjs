import type { NativeEditMemory, NativeEditOutcome } from './native-edit-outcome.mjs';

import type {
  ChartSeriesPlotTarget,
  ChartSeriesPlotDiscovery,
  ChartSeriesPlotCapture,
  ChartSeriesStructureCapture,
  ChartSeriesStructureChange,
  ChartSeriesStructureTarget,
} from '../packages/core/src/commands/hwpx-chart-series-structure-dto.ts';
export type {
  ChartSeriesPlotTarget,
  ChartSeriesPlotDiscovery,
  ChartSeriesPlotCapture,
  ChartSeriesStructureCapture,
  ChartSeriesStructureChange,
  ChartSeriesStructureTarget,
} from '../packages/core/src/commands/hwpx-chart-series-structure-dto.ts';
export function checkedChartSeriesStructureTarget(input: unknown): ChartSeriesStructureTarget;
export function checkedChartSeriesStructureChange(input: unknown): ChartSeriesStructureChange;
export function checkedChartSeriesStructureCapture(input: unknown): ChartSeriesStructureCapture;

export function checkedChartSeriesPlotDiscovery(input: unknown): ChartSeriesPlotDiscovery;
export function checkedChartSeriesPlotTarget(input: unknown): ChartSeriesPlotTarget;
export function checkedChartSeriesPlotCapture(input: unknown): ChartSeriesPlotCapture;

export function createHwpxChartSeriesStructureApi(options: {
  wasm: unknown;
  memory: NativeEditMemory & { copy(pointer: number, length: number): Uint8Array };
  check(): void;
}): {
  chartSeriesPlotVersion(): 0 | 1;
  discoverChartSeriesPlots(target: ChartSeriesStructureTarget): ChartSeriesPlotDiscovery;
  captureChartSeriesPlot(target: ChartSeriesPlotTarget): ChartSeriesPlotCapture;
  chartSeriesStructureVersion(): 0 | 1;
  captureChartSeriesStructure(target: ChartSeriesStructureTarget): ChartSeriesStructureCapture;
  applyChartSeriesStructure(key: string, change: ChartSeriesStructureChange): NativeEditOutcome;
  releaseChartSeriesStructure(key: string): true;
};
