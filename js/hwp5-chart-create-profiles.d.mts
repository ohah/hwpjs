export const HWP5_CHART_CREATE_PROFILE: 'spec24-registered-png-presentation-v1';
export const HWP5_LINE_CHART_CREATE_PROFILE: 'spec24-registered-png-presentation-line-v1';
export const HWP5_HORIZONTAL_BAR_CHART_CREATE_PROFILE: 'spec24-registered-png-presentation-horizontal-bar-v1';
export const HWP5_PIE_CHART_CREATE_PROFILE: 'spec24-registered-png-presentation-pie-v1';
export const HWP5_DOUGHNUT_CHART_CREATE_PROFILE: 'spec24-registered-png-presentation-doughnut-v1';
export const HWP5_AREA_CHART_CREATE_PROFILE: 'spec24-registered-png-presentation-area-v1';
export const HWP5_SCATTER_CHART_CREATE_PROFILE: 'spec24-registered-png-presentation-scatter-v1';
export const HWP5_BUBBLE_CHART_CREATE_PROFILE: 'spec24-registered-png-presentation-bubble-v1';
export const HWP5_STOCK_HLC_CHART_CREATE_PROFILE: 'spec24-registered-png-presentation-stock-hlc-v1';
export const HWP5_STOCK_OHLC_CHART_CREATE_PROFILE: 'spec24-registered-png-presentation-stock-ohlc-v1';
export const HWP5_SCATTER_LINE_CHART_CREATE_PROFILE: 'spec24-registered-png-presentation-scatter-line-v1';
export const HWP5_SCATTER_LINE_MARKER_CHART_CREATE_PROFILE: 'spec24-registered-png-presentation-scatter-line-marker-v1';
export const HWP5_SCATTER_SMOOTH_CHART_CREATE_PROFILE: 'spec24-registered-png-presentation-scatter-smooth-v1';
export const HWP5_SCATTER_SMOOTH_MARKER_CHART_CREATE_PROFILE: 'spec24-registered-png-presentation-scatter-smooth-marker-v1';

type Hwp5ScatterStyle = 'marker' | 'line' | 'lineMarker' | 'smooth' | 'smoothMarker';
export function hwp5ChartCreateScatterStyle(profile: unknown): Hwp5ScatterStyle | null;
export function isHwp5ChartCreateProfileVersion(
  version: unknown,
): version is 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;
export function hwp5ChartCreateKind(
  profile: unknown,
):
  | 'barChart'
  | 'lineChart'
  | 'pieChart'
  | 'doughnutChart'
  | 'areaChart'
  | 'scatterChart'
  | 'bubbleChart'
  | 'stockChart';
export function supportsHwp5ChartCreateProfile(
  version: unknown,
  profile:
    | typeof HWP5_CHART_CREATE_PROFILE
    | typeof HWP5_LINE_CHART_CREATE_PROFILE
    | typeof HWP5_HORIZONTAL_BAR_CHART_CREATE_PROFILE
    | typeof HWP5_PIE_CHART_CREATE_PROFILE
    | typeof HWP5_DOUGHNUT_CHART_CREATE_PROFILE
    | typeof HWP5_AREA_CHART_CREATE_PROFILE
    | typeof HWP5_SCATTER_CHART_CREATE_PROFILE
    | typeof HWP5_SCATTER_LINE_CHART_CREATE_PROFILE
    | typeof HWP5_SCATTER_LINE_MARKER_CHART_CREATE_PROFILE
    | typeof HWP5_SCATTER_SMOOTH_CHART_CREATE_PROFILE
    | typeof HWP5_SCATTER_SMOOTH_MARKER_CHART_CREATE_PROFILE
    | typeof HWP5_BUBBLE_CHART_CREATE_PROFILE
    | typeof HWP5_STOCK_HLC_CHART_CREATE_PROFILE
    | typeof HWP5_STOCK_OHLC_CHART_CREATE_PROFILE,
): boolean;
