import type { CommandResult } from '@hwpjs/core';
import type { ChartTarget } from './chart-data-port.ts';
import type {
  ChartCategoryChange,
  ChartCategoryObservation,
} from './chart-category-structure-view.ts';

export interface HwpxChartCategoryUiCapture {
  readonly schemaVersion: 1;
  readonly target: ChartTarget;
  readonly categories: readonly string[];
  readonly series: readonly { readonly idx: number; readonly name: string }[];
  readonly canAdd: boolean;
  readonly canRemove: boolean;
}

type HwpxChartCategoryUiChange =
  | {
      readonly add: {
        readonly label: string;
        readonly values: readonly { readonly idx: number; readonly value: string }[];
      };
    }
  | { readonly remove: { readonly ordinal: number; readonly expectedLabel: string } };

export interface HwpxChartCategoryUiPort {
  available(): boolean;
  capture(target: ChartTarget): Promise<HwpxChartCategoryUiCapture>;
  current(capture: HwpxChartCategoryUiCapture): boolean;
  apply(
    capture: HwpxChartCategoryUiCapture,
    change: HwpxChartCategoryUiChange,
  ): Promise<Pick<CommandResult, 'status' | 'error'>>;
  release(capture: HwpxChartCategoryUiCapture): void | Promise<unknown>;
}

export function projectHwpxChartCategories(
  capture: HwpxChartCategoryUiCapture,
): ChartCategoryObservation {
  return {
    categories: capture.categories,
    series: capture.series.map(({ idx, name }) => ({ seriesNode: idx, name })),
    canAdd: capture.canAdd,
    canRemove: capture.canRemove,
  };
}

export function hwpxChartCategoryChange(
  capture: HwpxChartCategoryUiCapture,
  change: ChartCategoryChange,
): HwpxChartCategoryUiChange | null {
  if (change.kind === 'append_category') {
    if (
      !capture.canAdd ||
      change.values.length !== capture.series.length ||
      !capture.series.every(({ idx }, i) => change.values[i]?.seriesNode === idx)
    )
      return null;
    return {
      add: {
        label: change.label,
        values: change.values.map(({ seriesNode, value }) => ({ idx: seriesNode, value })),
      },
    };
  }
  const { categoryIndex: ordinal, expectedLabel } = change;
  return capture.canRemove &&
    Number.isSafeInteger(ordinal) &&
    ordinal >= 0 &&
    ordinal < capture.categories.length &&
    capture.categories[ordinal] === expectedLabel
    ? { remove: { ordinal, expectedLabel } }
    : null;
}
