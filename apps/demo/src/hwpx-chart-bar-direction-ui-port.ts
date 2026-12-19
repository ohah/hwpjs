import type { CommandResult } from '@hwpjs/core';
import type { ChartTarget } from './chart-data-port.ts';
import type { BarDirection, ChartChoiceChange } from './chart-kind-change-view.ts';

export interface HwpxChartBarDirectionUiCapture {
  readonly schemaVersion: 1 | 2;
  readonly target: ChartTarget;
  readonly direction: BarDirection;
  readonly grouping: 'standard' | 'clustered' | 'stacked' | 'percentStacked';
  readonly plotKind: 'barChart' | 'bar3DChart';
}

export interface HwpxChartBarDirectionUiPort {
  available(): boolean;
  capture(target: ChartTarget): Promise<HwpxChartBarDirectionUiCapture>;
  current(capture: HwpxChartBarDirectionUiCapture): boolean;
  apply(
    capture: HwpxChartBarDirectionUiCapture,
    change: ChartChoiceChange<BarDirection>,
  ): Promise<Pick<CommandResult, 'status' | 'error'>>;
  release(capture: HwpxChartBarDirectionUiCapture): void | Promise<unknown>;
}
