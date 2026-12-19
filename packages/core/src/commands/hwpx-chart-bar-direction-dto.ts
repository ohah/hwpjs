export type HwpxChartBarDirectionTarget = Readonly<{ section: number; wrapper: number }>;
export type HwpxChartBarDirection = 'col' | 'bar';
export type HwpxChartBarDirectionCapture = Readonly<{
  schemaVersion: 1 | 2;
  target: HwpxChartBarDirectionTarget;
  direction: HwpxChartBarDirection;
  plotKind: 'barChart' | 'bar3DChart';
  grouping: 'standard' | 'clustered' | 'stacked' | 'percentStacked';
}>;
export type HwpxChartBarDirectionChange = Readonly<{
  expected: HwpxChartBarDirection;
  value: HwpxChartBarDirection;
}>;
