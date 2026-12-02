import type {
  Hwp5ChartSeriesChange,
  Hwp5ChartSeriesCapture,
  Hwp5ChartSeriesDiscovery,
} from '../packages/core/src/commands/hwp5-chart-series-structure.ts';
export function checkedHwp5ChartSeriesChange(value: unknown): Hwp5ChartSeriesChange;
export function checkedHwp5ChartSeriesDiscovery(value: unknown): Hwp5ChartSeriesDiscovery;
export function checkedHwp5ChartSeriesChangeForCapture(
  value: unknown,
  capture: Hwp5ChartSeriesCapture,
): Hwp5ChartSeriesChange;
