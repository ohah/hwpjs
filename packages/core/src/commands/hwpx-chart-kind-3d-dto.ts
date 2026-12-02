export type HwpxChartKind3DTarget = Readonly<{ section: number; wrapper: number }>;
export type HwpxChartKind3D = 'line3DChart' | 'area3DChart';
export type HwpxChartKind3DCapture = Readonly<{
  schemaVersion: 1;
  target: HwpxChartKind3DTarget;
  kind: HwpxChartKind3D;
  grouping: 'standard' | 'stacked' | 'percentStacked';
}>;
export type HwpxChartKind3DChange = Readonly<{ expected: HwpxChartKind3D; value: HwpxChartKind3D }>;
