/** Portable Core-owned chart transport. The current reference remains opaque. */
export type Hwp5ChartCreateProfile =
  | 'spec24-registered-png-presentation-column-line-combo-v1'
  | 'spec24-registered-png-presentation-v1'
  | 'spec24-registered-png-presentation-line-v1'
  | 'spec24-registered-png-presentation-percent-stacked-column-v1'
  | 'spec24-registered-png-presentation-percent-stacked-bar-v1'
  | 'spec24-registered-png-presentation-stacked-column-v1'
  | 'spec24-registered-png-presentation-stacked-bar-v1'
  | 'spec24-registered-png-presentation-stacked-column-3d-v1'
  | 'spec24-registered-png-presentation-stacked-bar-3d-v1'
  | 'spec24-registered-png-presentation-stacked-line-v1'
  | 'spec24-registered-png-presentation-stacked-area-v1'
  | 'spec24-registered-png-presentation-stacked-line-3d-v1'
  | 'spec24-registered-png-presentation-stacked-area-3d-v1'
  | 'spec24-registered-png-presentation-percent-stacked-column-3d-v1'
  | 'spec24-registered-png-presentation-percent-stacked-bar-3d-v1'
  | 'spec24-registered-png-presentation-percent-stacked-line-v1'
  | 'spec24-registered-png-presentation-percent-stacked-area-v1'
  | 'spec24-registered-png-presentation-percent-stacked-line-3d-v1'
  | 'spec24-registered-png-presentation-percent-stacked-area-3d-v1'
  | 'spec24-registered-png-presentation-surface-wireframe-v1'
  | 'spec24-registered-png-presentation-surface-v1'
  | 'spec24-registered-png-presentation-surface-3d-v1'
  | 'spec24-registered-png-presentation-surface-3d-wireframe-v1'
  | 'spec24-registered-png-presentation-line-3d-v1'
  | 'spec24-registered-png-presentation-area-3d-v1'
  | 'spec24-registered-png-presentation-column-3d-v1'
  | 'spec24-registered-png-presentation-bar-3d-v1'
  | 'spec24-registered-png-presentation-horizontal-bar-v1'
  | 'spec24-registered-png-presentation-pie-v1'
  | 'spec24-registered-png-presentation-pie-3d-v1'
  | 'spec24-registered-png-presentation-pie-of-pie-v1'
  | 'spec24-registered-png-presentation-bar-of-pie-v1'
  | 'spec24-registered-png-presentation-doughnut-v1'
  | 'spec24-registered-png-presentation-area-v1'
  | 'spec24-registered-png-presentation-scatter-v1'
  | 'spec24-registered-png-presentation-radar-standard-v1'
  | 'spec24-registered-png-presentation-radar-marker-v1'
  | 'spec24-registered-png-presentation-radar-filled-v1'
  | 'spec24-registered-png-presentation-scatter-line-v1'
  | 'spec24-registered-png-presentation-scatter-line-marker-v1'
  | 'spec24-registered-png-presentation-scatter-smooth-v1'
  | 'spec24-registered-png-presentation-scatter-smooth-marker-v1'
  | 'spec24-registered-png-presentation-bubble-v1'
  | 'spec24-registered-png-presentation-stock-hlc-v1'
  | 'spec24-registered-png-presentation-stock-ohlc-v1';
export interface Hwp5ChartCreateOptions {
  readonly profile: Hwp5ChartCreateProfile;
  readonly title?: string;
  readonly width: number;
  readonly height: number;
  readonly categories: readonly string[];
  readonly combo?: {
    readonly secondary_axis?: { readonly minimum: number; readonly maximum: number };
  };
  readonly series: readonly {
    readonly name: string;
    readonly values: readonly number[];
    readonly family?: 'column' | 'line';
    readonly value_axis?: 'primary' | 'secondary';
    /** Explicit X coordinates for scatter and bubble, aligned with the Y coordinates in values. */
    readonly x_values?: readonly number[];
    /** Nonnegative bubble sizes, aligned with the X/Y coordinates. */
    readonly bubble_sizes?: readonly number[];
    /** Explicit series role for stock charts, in HLC or OHLC order. */
    readonly stock_role?: 'open' | 'high' | 'low' | 'close';
  }[];
  readonly preview: { readonly width: number; readonly height: number };
}
export type Hwp5ChartCreateRequest = Hwp5ChartCreateOptions & {
  readonly reference: unknown;
  readonly start: number;
};
