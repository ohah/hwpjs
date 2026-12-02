import type {
  Hwp5ChartCategoryCapture,
  Hwp5ChartCategoryChange,
} from '../packages/core/src/commands/hwp5-chart-category-structure-dto.ts';
import type { NativeEditOutcome } from './native-edit-outcome.mjs';

export function checkedHwp5ChartCategoryCapture(input: unknown): Hwp5ChartCategoryCapture;
export function checkedHwp5ChartCategoryChange(
  input: unknown,
  capture: Hwp5ChartCategoryCapture,
): Hwp5ChartCategoryChange;
export function createHwp5ChartCategoryStructureApi(options: unknown): {
  hwp5ChartCategoryStructureVersion(): 0 | 1;
  captureHwp5ChartCategories(section: number, controlNode: number): Hwp5ChartCategoryCapture;
  isHwp5ChartCategoriesCurrent(capture: Hwp5ChartCategoryCapture): boolean;
  editHwp5ChartCategories(
    capture: Hwp5ChartCategoryCapture,
    input: Hwp5ChartCategoryChange,
  ): Promise<NativeEditOutcome>;
  releaseHwp5ChartCategories(capture: Hwp5ChartCategoryCapture): boolean;
};
