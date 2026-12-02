export type HwpxChartLineAreaGroupingTarget = Readonly<{ section: number; wrapper: number }>;
export type HwpxChartLineAreaGrouping = 'standard' | 'stacked' | 'percentStacked';
export type HwpxChartLineAreaGroupingCapture = Readonly<{
  schemaVersion: 1;
  target: HwpxChartLineAreaGroupingTarget;
  plotKind: 'lineChart' | 'areaChart' | 'line3DChart' | 'area3DChart';
  grouping: HwpxChartLineAreaGrouping;
}>;
export type HwpxChartLineAreaGroupingChange = Readonly<{
  expected: HwpxChartLineAreaGrouping;
  value: HwpxChartLineAreaGrouping;
}>;
