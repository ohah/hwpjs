export type ChartSeriesStructureTarget = Readonly<{ section: number; wrapper: number }>;
export type ChartSeriesStructureChange =
  | Readonly<{ add: Readonly<{ name: string; values: readonly string[] }> }>
  | Readonly<{ remove: number }>;
export type ChartSeriesStructureCapture = Readonly<{
  schemaVersion: 1;
  leaseKey: string;
  plotKind: 'barChart' | 'lineChart' | 'doughnutChart';
  categories: readonly string[];
  series: readonly Readonly<{ idx: number; name: string }>[];
}>;
