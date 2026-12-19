export const HWP5_COMBO_CHART_CREATE_PROFILE: 'spec24-registered-png-presentation-column-line-combo-v1';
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
export const HWP5_RADAR_STANDARD_CHART_CREATE_PROFILE: 'spec24-registered-png-presentation-radar-standard-v1';
export const HWP5_RADAR_MARKER_CHART_CREATE_PROFILE: 'spec24-registered-png-presentation-radar-marker-v1';
export const HWP5_RADAR_FILLED_CHART_CREATE_PROFILE: 'spec24-registered-png-presentation-radar-filled-v1';
export function hwp5ChartCreateRadarStyle(
  profile: unknown,
): 'standard' | 'marker' | 'filled' | null;
export const HWP5_COLUMN_3D_CHART_CREATE_PROFILE: 'spec24-registered-png-presentation-column-3d-v1';
export const HWP5_BAR_3D_CHART_CREATE_PROFILE: 'spec24-registered-png-presentation-bar-3d-v1';

export function isHwp5ChartCreateProfileVersion(
  version: unknown,
): version is
  | 1
  | 2
  | 3
  | 4
  | 5
  | 6
  | 7
  | 8
  | 9
  | 10
  | 11
  | 12
  | 13
  | 14
  | 15
  | 16
  | 17
  | 18
  | 19
  | 20
  | 21;
export const HWP5_PIE_3D_CHART_CREATE_PROFILE: 'spec24-registered-png-presentation-pie-3d-v1';
export const HWP5_PIE_OF_PIE_CHART_CREATE_PROFILE: 'spec24-registered-png-presentation-pie-of-pie-v1';
export const HWP5_BAR_OF_PIE_CHART_CREATE_PROFILE: 'spec24-registered-png-presentation-bar-of-pie-v1';
export function hwp5ChartCreateOfPieType(profile: unknown): 'pie' | 'bar' | null;
export const HWP5_LINE_3D_CHART_CREATE_PROFILE: 'spec24-registered-png-presentation-line-3d-v1';
export const HWP5_AREA_3D_CHART_CREATE_PROFILE: 'spec24-registered-png-presentation-area-3d-v1';

export const HWP5_SURFACE_WIREFRAME_CHART_CREATE_PROFILE: 'spec24-registered-png-presentation-surface-wireframe-v1';
export const HWP5_SURFACE_CHART_CREATE_PROFILE: 'spec24-registered-png-presentation-surface-v1';
export const HWP5_SURFACE_3D_CHART_CREATE_PROFILE: 'spec24-registered-png-presentation-surface-3d-v1';
export const HWP5_SURFACE_3D_WIREFRAME_CHART_CREATE_PROFILE: 'spec24-registered-png-presentation-surface-3d-wireframe-v1';
export const HWP5_STACKED_COLUMN_CHART_CREATE_PROFILE: 'spec24-registered-png-presentation-stacked-column-v1';
export const HWP5_STACKED_BAR_CHART_CREATE_PROFILE: 'spec24-registered-png-presentation-stacked-bar-v1';
export const HWP5_PERCENT_STACKED_COLUMN_CHART_CREATE_PROFILE: 'spec24-registered-png-presentation-percent-stacked-column-v1';
export const HWP5_PERCENT_STACKED_BAR_CHART_CREATE_PROFILE: 'spec24-registered-png-presentation-percent-stacked-bar-v1';
export function hwp5ChartCreateGroupedProfile(profile: unknown):
  | Readonly<{
      kind: 'bar3DChart';
      bar_direction: 'col' | 'bar';
      grouping: 'stacked' | 'percentStacked';
    }>
  | Readonly<{
      kind: 'lineChart' | 'areaChart' | 'line3DChart' | 'area3DChart';
      grouping: 'stacked' | 'percentStacked';
    }>
  | null;
export function hwp5ChartCreateStackedBarProfile(profile: unknown): Readonly<{
  kind: 'barChart';
  bar_direction: 'bar' | 'col';
  grouping: 'stacked' | 'percentStacked';
}> | null;
export function hwp5ChartCreateSurfaceProfile(
  profile: unknown,
): Readonly<{ kind: 'surfaceChart' | 'surface3DChart'; wireframe: boolean }> | null;
export function hwp5ChartCreateKind(
  profile: unknown,
):
  | 'barChart'
  | 'bar3DChart'
  | 'lineChart'
  | 'line3DChart'
  | 'pieChart'
  | 'pie3DChart'
  | 'ofPieChart'
  | 'doughnutChart'
  | 'areaChart'
  | 'area3DChart'
  | 'surfaceChart'
  | 'surface3DChart'
  | 'scatterChart'
  | 'radarChart'
  | 'bubbleChart'
  | 'stockChart';
export function supportsHwp5ChartCreateProfile(
  version: unknown,
  profile:
    | typeof HWP5_CHART_CREATE_PROFILE
    | typeof HWP5_PERCENT_STACKED_COLUMN_CHART_CREATE_PROFILE
    | typeof HWP5_PERCENT_STACKED_BAR_CHART_CREATE_PROFILE
    | typeof HWP5_STACKED_COLUMN_CHART_CREATE_PROFILE
    | typeof HWP5_STACKED_BAR_CHART_CREATE_PROFILE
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
    | typeof HWP5_SURFACE_WIREFRAME_CHART_CREATE_PROFILE
    | typeof HWP5_SURFACE_CHART_CREATE_PROFILE
    | typeof HWP5_SURFACE_3D_CHART_CREATE_PROFILE
    | typeof HWP5_SURFACE_3D_WIREFRAME_CHART_CREATE_PROFILE
    | typeof HWP5_COLUMN_3D_CHART_CREATE_PROFILE
    | typeof HWP5_BAR_3D_CHART_CREATE_PROFILE
    | typeof HWP5_LINE_CHART_CREATE_PROFILE
    | typeof HWP5_LINE_3D_CHART_CREATE_PROFILE
    | typeof HWP5_AREA_3D_CHART_CREATE_PROFILE
    | typeof HWP5_HORIZONTAL_BAR_CHART_CREATE_PROFILE
    | typeof HWP5_PIE_CHART_CREATE_PROFILE
    | typeof HWP5_PIE_OF_PIE_CHART_CREATE_PROFILE
    | typeof HWP5_BAR_OF_PIE_CHART_CREATE_PROFILE
    | typeof HWP5_PIE_3D_CHART_CREATE_PROFILE
    | typeof HWP5_DOUGHNUT_CHART_CREATE_PROFILE
    | typeof HWP5_AREA_CHART_CREATE_PROFILE
    | typeof HWP5_SCATTER_CHART_CREATE_PROFILE
    | typeof HWP5_RADAR_STANDARD_CHART_CREATE_PROFILE
    | typeof HWP5_RADAR_MARKER_CHART_CREATE_PROFILE
    | typeof HWP5_RADAR_FILLED_CHART_CREATE_PROFILE
    | typeof HWP5_SCATTER_LINE_CHART_CREATE_PROFILE
    | typeof HWP5_SCATTER_LINE_MARKER_CHART_CREATE_PROFILE
    | typeof HWP5_SCATTER_SMOOTH_CHART_CREATE_PROFILE
    | typeof HWP5_SCATTER_SMOOTH_MARKER_CHART_CREATE_PROFILE
    | typeof HWP5_BUBBLE_CHART_CREATE_PROFILE
    | typeof HWP5_STOCK_HLC_CHART_CREATE_PROFILE
    | typeof HWP5_STOCK_OHLC_CHART_CREATE_PROFILE,
  seriesCount?: number,
): boolean;
