import type { CommandResult } from '@hwpjs/core';
import type { ChartTarget } from './chart-data-port.ts';
import type { ChartKindChange, ConvertibleKind } from './chart-kind-change-view.ts';

export interface HwpxChartKindUiCapture {
  readonly schemaVersion: 1;
  readonly target: ChartTarget;
  readonly kind: ConvertibleKind;
  readonly grouping: 'standard' | 'stacked' | 'percentStacked';
}

export interface HwpxChartKindUiPort {
  available(): boolean;
  capture(target: ChartTarget): Promise<HwpxChartKindUiCapture>;
  current(capture: HwpxChartKindUiCapture): boolean;
  apply(
    capture: HwpxChartKindUiCapture,
    change: ChartKindChange,
  ): Promise<Pick<CommandResult, 'status' | 'error'>>;
  release(capture: HwpxChartKindUiCapture): void | Promise<unknown>;
}
