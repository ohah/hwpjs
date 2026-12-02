import type { CommandResult } from '@hwpjs/core';
import type { ChartTarget } from './chart-data-port.ts';
import type { LineAreaGrouping, ChartChoiceChange } from './chart-kind-change-view.ts';

export interface HwpxChartLineAreaGroupingUiCapture {
  readonly schemaVersion: 1;
  readonly target: ChartTarget;
  readonly grouping: LineAreaGrouping;
  readonly plotKind: 'lineChart' | 'areaChart' | 'line3DChart' | 'area3DChart';
}

export interface HwpxChartLineAreaGroupingUiPort {
  available(): boolean;
  capture(target: ChartTarget): Promise<HwpxChartLineAreaGroupingUiCapture>;
  current(capture: HwpxChartLineAreaGroupingUiCapture): boolean;
  apply(
    capture: HwpxChartLineAreaGroupingUiCapture,
    change: ChartChoiceChange<LineAreaGrouping>,
  ): Promise<Pick<CommandResult, 'status' | 'error'>>;
  release(capture: HwpxChartLineAreaGroupingUiCapture): void | Promise<unknown>;
}
