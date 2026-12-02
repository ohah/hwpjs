import type {
  HwpxChartBarDirectionCapture,
  HwpxChartBarDirectionTarget,
} from './hwpx-chart-bar-direction-dto.ts';

export type HwpxChartBarGroupingTarget = HwpxChartBarDirectionTarget;
export type HwpxChartBarGroupingCapture = HwpxChartBarDirectionCapture;
export type HwpxChartBarGrouping = HwpxChartBarGroupingCapture['grouping'];
export type HwpxChartBarGroupingChange = Readonly<{
  expected: HwpxChartBarGrouping;
  value: HwpxChartBarGrouping;
}>;
