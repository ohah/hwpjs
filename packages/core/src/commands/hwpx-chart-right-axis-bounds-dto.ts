export type HwpxChartRightAxisBoundsTarget = Readonly<{ section: number; wrapper: number }>;
export type HwpxChartRightAxisBounds = Readonly<{ minimum: string; maximum: string }>;
export type HwpxChartRightAxisBoundsCapture = HwpxChartRightAxisBounds &
  Readonly<{
    schemaVersion: 1;
    target: HwpxChartRightAxisBoundsTarget;
  }>;
export type HwpxChartRightAxisBoundsChange = Readonly<{
  expected: HwpxChartRightAxisBounds;
  value: HwpxChartRightAxisBounds;
}>;
