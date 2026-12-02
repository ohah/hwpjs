export type HwpxChartXYPointTarget = Readonly<{
  section: number;
  wrapper: number;
  seriesIdx: number;
}>;
export type HwpxChartXYPoint = Readonly<{ x: string; y: string; size?: string }>;
export type HwpxChartXYPointCapture = Readonly<{
  schemaVersion: 1;
  target: HwpxChartXYPointTarget;
  plotKind: 'scatterChart' | 'bubbleChart';
  scatterStyle: 'none' | 'marker' | 'line' | 'lineMarker' | 'smooth' | 'smoothMarker' | null;
  series: Readonly<{ idx: number; name: string }>;
  points: readonly HwpxChartXYPoint[];
  canAdd: boolean;
  canRemove: boolean;
}>;
export type HwpxChartXYPointChange =
  | Readonly<{ add: HwpxChartXYPoint }>
  | Readonly<{ remove: Readonly<{ ordinal: number; expected: HwpxChartXYPoint }> }>;
