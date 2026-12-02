import type { CommandResult } from '@hwpjs/core';
import type { ChartTarget } from './chart-data-port.ts';
import type {
  ChartChoiceChange,
  Convertible3DKind,
  ConvertibleKind,
} from './chart-kind-change-view.ts';

export interface HwpxChartKindUiCapture<
  Kind extends ConvertibleKind | Convertible3DKind = ConvertibleKind,
> {
  readonly schemaVersion: 1;
  readonly target: ChartTarget;
  readonly kind: Kind;
  readonly grouping: 'standard' | 'stacked' | 'percentStacked';
}

export interface HwpxChartKindUiPort<
  Kind extends ConvertibleKind | Convertible3DKind = ConvertibleKind,
> {
  available(): boolean;
  capture(target: ChartTarget): Promise<HwpxChartKindUiCapture<Kind>>;
  current(capture: HwpxChartKindUiCapture<Kind>): boolean;
  apply(
    capture: HwpxChartKindUiCapture<Kind>,
    change: ChartChoiceChange<Kind>,
  ): Promise<Pick<CommandResult, 'status' | 'error'>>;
  release(capture: HwpxChartKindUiCapture<Kind>): void | Promise<unknown>;
}
