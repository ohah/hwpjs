import type { CommandResult } from '@hwpjs/core';
import type { ChartTarget } from './chart-data-port.ts';
import type { ChartSeriesXyPoint } from './chart-series-draft.ts';

type PointTarget = ChartTarget & { readonly seriesIdx: number };
export interface HwpxChartPointUiCapture {
  readonly schemaVersion: 1;
  readonly target: PointTarget;
  readonly plotKind: 'scatterChart' | 'bubbleChart';
  readonly scatterStyle: string | null;
  readonly series: { readonly idx: number; readonly name: string | null };
  readonly points: readonly ChartSeriesXyPoint[];
  readonly canAdd: boolean;
  readonly canRemove: boolean;
}

export type HwpxChartPointUiChange =
  | { readonly add: ChartSeriesXyPoint }
  | { readonly remove: { readonly ordinal: number; readonly expected: ChartSeriesXyPoint } };

export interface HwpxChartPointUiPort {
  available(): boolean;
  capture(target: PointTarget): Promise<HwpxChartPointUiCapture>;
  current(capture: HwpxChartPointUiCapture): boolean;
  apply(
    capture: HwpxChartPointUiCapture,
    change: HwpxChartPointUiChange,
  ): Promise<Pick<CommandResult, 'status' | 'error'>>;
  release(capture: HwpxChartPointUiCapture): void | Promise<unknown>;
}
