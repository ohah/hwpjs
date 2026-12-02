import type {
  Hwp5ChartPointCapture,
  Hwp5ChartPointChange,
} from '../packages/core/src/commands/hwp5-chart-point-structure-dto.ts';
import type { NativeEditOutcome } from './native-edit-outcome.mjs';

export function checkedHwp5ChartPointCapture(input: unknown): Hwp5ChartPointCapture;
export function checkedHwp5ChartPointChange(
  input: unknown,
  capture: Hwp5ChartPointCapture,
): Hwp5ChartPointChange;
export function createHwp5ChartPointStructureApi(options: unknown): {
  hwp5ChartPointStructureVersion(): 0 | 1;
  captureHwp5ChartPoints(section: number, controlNode: number): Hwp5ChartPointCapture;
  isHwp5ChartPointsCurrent(capture: Hwp5ChartPointCapture): boolean;
  editHwp5ChartPoints(
    capture: Hwp5ChartPointCapture,
    input: Hwp5ChartPointChange,
  ): Promise<NativeEditOutcome>;
  releaseHwp5ChartPoints(capture: Hwp5ChartPointCapture): boolean;
};
