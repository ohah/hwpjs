export type ChartSeriesStructureTarget = Readonly<{ section: number; wrapper: number }>;
export type ChartSeriesStructureChange =
  | Readonly<{ add: Readonly<{ name: string; values: readonly string[] }> }>
  | Readonly<{ remove: number }>;
export type ChartSeriesStructureCapture = Readonly<{
  schemaVersion: 1;
  leaseKey: string;
  plotKind:
    | 'barChart'
    | 'lineChart'
    | 'areaChart'
    | 'doughnutChart'
    | 'radarChart'
    | 'surfaceChart'
    | 'surface3DChart'
    | 'bar3DChart'
    | 'line3DChart'
    | 'area3DChart';
  categories: readonly string[];
  series: readonly Readonly<{ idx: number; name: string }>[];
}>;

export type ChartSeriesPlotKind = 'barChart' | 'lineChart';
export type ChartSeriesPlotOffer = Readonly<{
  plotNode: number;
  kind: ChartSeriesPlotKind;
  canAdd: boolean;
  canRemove: boolean;
}>;
export type ChartSeriesPlotDiscovery = Readonly<{
  schemaVersion: 1;
  chartSha256: readonly number[];
  plots: readonly ChartSeriesPlotOffer[];
}>;
export type ChartSeriesPlotTarget = ChartSeriesStructureTarget &
  Readonly<{
    plotNode: number;
    chartSha256: readonly number[];
  }>;
export type ChartSeriesPlotCapture = ChartSeriesStructureCapture &
  Readonly<{
    plotNode: number;
    plotKind: ChartSeriesPlotKind;
  }>;

export type ChartSeriesXYPoint = Readonly<{ x: string; y: string; size?: string }>;
export type ChartSeriesXYChange =
  | Readonly<{ add: Readonly<{ name: string; points: readonly ChartSeriesXYPoint[] }> }>
  | Readonly<{ remove: number }>;
export type ChartSeriesXYCapture = Readonly<{
  schemaVersion: 1;
  leaseKey: string;
  plotKind: 'scatterChart' | 'bubbleChart';
  scatterStyle: 'none' | 'marker' | 'line' | 'lineMarker' | 'smooth' | 'smoothMarker' | null;
  series: readonly Readonly<{ idx: number; name: string; pointCount: number }>[];
  maxAdditionalPoints: number;
}>;
