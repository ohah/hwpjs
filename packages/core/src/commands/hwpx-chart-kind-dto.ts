export type HwpxChartKindTarget = Readonly<{ section: number; wrapper: number }>;
export type HwpxChartKind = 'lineChart' | 'areaChart';
export type HwpxChartKindCapture = Readonly<{
  schemaVersion: 1;
  target: HwpxChartKindTarget;
  kind: HwpxChartKind;
  grouping: 'standard' | 'stacked' | 'percentStacked';
}>;
export type HwpxChartKindChange = Readonly<{ expected: HwpxChartKind; value: HwpxChartKind }>;
