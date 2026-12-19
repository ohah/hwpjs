import type { Hwp5ChartDataCapture } from '@hwpjs/core';

interface SeriesRow {
  readonly seriesNode: number;
  readonly index: number;
  readonly order: number;
  readonly name: string | null;
  readonly canRemove: boolean;
}
export interface Hwp5SeriesPlotOffer {
  readonly plotNode: number;
  readonly kind:
    | 'barChart'
    | 'lineChart'
    | 'areaChart'
    | 'bar3DChart'
    | 'doughnutChart'
    | 'line3DChart'
    | 'area3DChart'
    | 'radarChart'
    | 'surfaceChart'
    | 'surface3DChart'
    | 'scatterChart'
    | 'bubbleChart';
  readonly maxAppendPoints?: number;
  readonly canAdd: boolean;
  readonly series: readonly SeriesRow[];
}
export interface Hwp5SeriesDiscovery {
  readonly categories: readonly (string | null)[];
  readonly plots: readonly Hwp5SeriesPlotOffer[];
}
export interface Hwp5SeriesCapture {
  readonly categories: readonly (string | null)[];
  readonly plot: Hwp5SeriesPlotOffer;
}
export type Hwp5SeriesChange =
  | { readonly kind: 'append'; readonly name: string; readonly values: readonly string[] }
  | {
      readonly kind: 'append_xy';
      readonly name: string;
      readonly x_values: readonly string[];
      readonly values: readonly string[];
      readonly bubble_sizes?: readonly string[];
    }
  | {
      readonly kind: 'remove';
      readonly seriesNode: number;
      readonly index: number;
      readonly order: number;
    };

/** Optional UI adapter. The injected backend owns capabilities, leases, preview and history. */
export interface Hwp5ChartSeriesUiPort {
  discover(literal: Hwp5ChartDataCapture): Promise<Hwp5SeriesDiscovery | null>;
  discoveryCurrent(discovery: Hwp5SeriesDiscovery): boolean;
  capturePlot(
    discovery: Hwp5SeriesDiscovery,
    offer: Hwp5SeriesPlotOffer,
  ): Promise<Hwp5SeriesCapture>;
  current(capture: Hwp5SeriesCapture): boolean;
  apply(
    capture: Hwp5SeriesCapture,
    change: Hwp5SeriesChange,
  ): Promise<{
    readonly status:
      | 'committed-with-snapshot'
      | 'known-no-op'
      | 'rejected-unapplied'
      | 'committed-refresh-required'
      | 'outcome-unknown';
    readonly error?: string;
  }>;
  release(capture: Hwp5SeriesCapture): void | Promise<void>;
}
