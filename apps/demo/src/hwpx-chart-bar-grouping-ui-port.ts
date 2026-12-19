import type { CommandResult } from '@hwpjs/core';
import type { ChartTarget } from './chart-data-port.ts';
import type { BarDirection, BarGrouping, ChartChoiceChange } from './chart-kind-change-view.ts';

export interface HwpxChartBarGroupingUiCapture {
  readonly schemaVersion: 1 | 2;
  readonly target: ChartTarget;
  readonly direction: BarDirection;
  readonly grouping: BarGrouping;
  readonly plotKind: 'barChart' | 'bar3DChart';
}

export interface HwpxChartBarGroupingUiPort {
  available(): boolean;
  capture(target: ChartTarget): Promise<HwpxChartBarGroupingUiCapture>;
  current(capture: HwpxChartBarGroupingUiCapture): boolean;
  apply(
    capture: HwpxChartBarGroupingUiCapture,
    change: ChartChoiceChange<BarGrouping>,
  ): Promise<Pick<CommandResult, 'status' | 'error'>>;
  release(capture: HwpxChartBarGroupingUiCapture): void | Promise<unknown>;
}
