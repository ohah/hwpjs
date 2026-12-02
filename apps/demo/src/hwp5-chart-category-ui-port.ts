import type { CommandResult, Hwp5ChartDataCapture } from '@hwpjs/core';
import type {
  ChartCategoryChange,
  ChartCategoryObservation,
} from './chart-category-structure-view.ts';

export interface Hwp5ChartCategoryUiCapture extends Pick<ChartCategoryObservation, 'categories'> {
  readonly profile: string;
  readonly minCategories: number;
  readonly maxCategories: number;
  readonly series: readonly {
    readonly seriesNode: number;
    readonly plotNode: number;
    readonly name: string;
  }[];
}

export interface Hwp5ChartCategoryUiPort {
  available(): boolean;
  capture(literal: Hwp5ChartDataCapture): Promise<Hwp5ChartCategoryUiCapture>;
  current(capture: Hwp5ChartCategoryUiCapture): boolean;
  apply(
    capture: Hwp5ChartCategoryUiCapture,
    change: ChartCategoryChange,
  ): Promise<Pick<CommandResult, 'status' | 'error'>>;
  release(capture: Hwp5ChartCategoryUiCapture): void | Promise<unknown>;
}
