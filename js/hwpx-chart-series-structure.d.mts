import type { NativeEditMemory, NativeEditOutcome } from './native-edit-outcome.mjs';

import type {
  ChartSeriesXYCapture,
  ChartSeriesXYChange,
  ChartSeriesPlotTarget,
  ChartSeriesPlotDiscovery,
  ChartSeriesPlotCapture,
  ChartSeriesStructureCapture,
  ChartSeriesStructureChange,
  ChartSeriesStructureTarget,
} from '../packages/core/src/commands/hwpx-chart-series-structure-dto.ts';
export type {
  ChartSeriesXYCapture,
  ChartSeriesXYChange,
  ChartSeriesPlotTarget,
  ChartSeriesPlotDiscovery,
  ChartSeriesPlotCapture,
  ChartSeriesStructureCapture,
  ChartSeriesStructureChange,
  ChartSeriesStructureTarget,
} from '../packages/core/src/commands/hwpx-chart-series-structure-dto.ts';
export function checkedChartSeriesStructureTarget(input: unknown): ChartSeriesStructureTarget;
export function checkedChartSeriesStructureChange(input: unknown): ChartSeriesStructureChange;
export function checkedChartSeriesXYCapture(input: unknown): ChartSeriesXYCapture;
export function checkedChartSeriesXYChange(
  input: unknown,
  capture: Pick<ChartSeriesXYCapture, 'plotKind' | 'series' | 'maxAdditionalPoints'>,
): ChartSeriesXYChange;
export function checkedChartSeriesStructureChangeForCapture(
  input: unknown,
  capture: Pick<ChartSeriesStructureCapture, 'plotKind' | 'categories' | 'series'>,
): ChartSeriesStructureChange;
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
  chartSeriesStructureXYVersion(): 0 | 1;
  captureChartSeriesStructureXY(target: ChartSeriesStructureTarget): ChartSeriesXYCapture;
  captureChartSeriesStructure(target: ChartSeriesStructureTarget): ChartSeriesStructureCapture;
  applyChartSeriesStructure(
    key: string,
    change: ChartSeriesStructureChange | ChartSeriesXYChange,
  ): NativeEditOutcome;
  releaseChartSeriesStructure(key: string): true;
};
