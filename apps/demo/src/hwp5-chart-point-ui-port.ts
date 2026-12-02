import type { CommandResult, Hwp5ChartDataCapture } from '@hwpjs/core';
import type { ChartSeriesXyPoint } from './chart-series-draft.ts';

export interface Hwp5ChartPointSeries {
  readonly seriesNode: number;
  readonly name: string;
  readonly points: readonly ChartSeriesXyPoint[];
  readonly minPoints: number;
  readonly maxPoints: number;
}

export interface Hwp5ChartPointUiCapture {
  readonly profile: string;
  readonly series: readonly Hwp5ChartPointSeries[];
}

export type Hwp5ChartPointUiChange =
  | {
      readonly kind: 'append_point';
      readonly seriesNode: number;
      readonly point: ChartSeriesXyPoint;
    }
  | {
      readonly kind: 'remove_point';
      readonly seriesNode: number;
      readonly pointIndex: number;
      readonly expected: ChartSeriesXyPoint;
    };

export interface Hwp5ChartPointUiPort {
  available(): boolean;
  capture(literal: Hwp5ChartDataCapture): Promise<Hwp5ChartPointUiCapture>;
  current(capture: Hwp5ChartPointUiCapture): boolean;
  apply(
    capture: Hwp5ChartPointUiCapture,
    change: Hwp5ChartPointUiChange,
  ): Promise<Pick<CommandResult, 'status' | 'error'>>;
  release(capture: Hwp5ChartPointUiCapture): void | Promise<unknown>;
}
