import type { ChartCapture, ChartDataPort } from './chart-data-port.ts';

export interface RenameSeriesOffer {
  readonly seriesNode: number;
  readonly name: string;
  readonly canRename: boolean;
}
export interface RenamePlotOffer {
  readonly plotNode: number;
  readonly kind: string;
  readonly series: readonly RenameSeriesOffer[];
}
export interface RenameDiscovery {
  readonly plots: readonly RenamePlotOffer[];
}
export interface RenameCapture {
  readonly name: string;
  readonly seriesRenameAvailable: true;
}
export interface RenameChoice {
  readonly plot: RenamePlotOffer;
  readonly series: RenameSeriesOffer;
}
export interface RenameDraft {
  readonly capture: RenameCapture;
  readonly value: string;
}

/** An adapter retains ownership by identity of its discovery, offers and capture. */
export interface HwpxChartSeriesRenamePort {
  discover(chart: ChartCapture): Promise<RenameDiscovery | null>;
  discoveryCurrent(discovery: RenameDiscovery): boolean;
  capture(
    discovery: RenameDiscovery,
    plot: RenamePlotOffer,
    series: RenameSeriesOffer,
  ): Promise<RenameCapture | null>;
  current(capture: RenameCapture): boolean;
  apply(
    capture: RenameCapture,
    change: { expected: string; value: string },
  ): ReturnType<ChartDataPort['apply']>;
  release?(capture: RenameCapture): void | Promise<void>;
}
