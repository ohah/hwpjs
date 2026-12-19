export type Hwp5ChartLiteralProfile =
  | typeof HWP5_CHART_LITERAL_COMBO_PROFILE
  | 'spec24_clustered_column_literals_v1'
  | 'spec24_clustered_column_3d_literals_v1'
  | 'spec24_clustered_bar_3d_literals_v1'
  | 'spec24_stacked_column_3d_literals_v1'
  | 'spec24_stacked_bar_3d_literals_v1'
  | 'spec24_percent_stacked_column_3d_literals_v1'
  | 'spec24_percent_stacked_bar_3d_literals_v1'
  | 'spec24_standard_line_literals_v1'
  | `spec24_${'stacked' | 'percent_stacked'}_${'line' | 'area' | 'line_3d' | 'area_3d'}_literals_v1`
  | 'spec24_wireframe_surface_literals_v1'
  | 'spec24_percent_stacked_column_literals_v1'
  | 'spec24_percent_stacked_bar_literals_v1'
  | 'spec24_stacked_column_literals_v1'
  | 'spec24_stacked_bar_literals_v1'
  | 'spec24_filled_surface_literals_v1'
  | 'spec24_filled_surface_3d_literals_v1'
  | 'spec24_wireframe_surface_3d_literals_v1'
  | 'spec24_standard_line_3d_literals_v1'
  | 'spec24_standard_area_3d_literals_v1'
  | 'spec24_clustered_horizontal_bar_literals_v1'
  | 'spec24_standard_pie_literals_v1'
  | 'spec24_pie_of_pie_literals_v1'
  | 'spec24_bar_of_pie_literals_v1'
  | 'spec24_standard_pie_3d_literals_v1'
  | 'spec24_standard_doughnut_literals_v1'
  | 'spec24_standard_area_literals_v1'
  | 'spec24_marker_scatter_literals_v1'
  | 'spec24_standard_radar_literals_v1'
  | 'spec24_marker_radar_literals_v1'
  | 'spec24_filled_radar_literals_v1'
  | 'spec24_line_scatter_literals_v1'
  | 'spec24_line_marker_scatter_literals_v1'
  | 'spec24_smooth_scatter_literals_v1'
  | 'spec24_smooth_marker_scatter_literals_v1'
  | 'spec24_standard_bubble_literals_v1'
  | 'spec24_stock_hlc_literals_v1'
  | 'spec24_stock_ohlc_literals_v1';
export const HWP5_CHART_LITERAL_BAR_PROFILE: 'spec24_clustered_column_literals_v1';
export const HWP5_CHART_LITERAL_COMBO_PROFILE: 'spec24_column_line_combo_literals_v1';
export const HWP5_CHART_LITERAL_LINE_PROFILE: 'spec24_standard_line_literals_v1';
export const HWP5_CHART_LITERAL_HORIZONTAL_BAR_PROFILE: 'spec24_clustered_horizontal_bar_literals_v1';
export const HWP5_CHART_LITERAL_PIE_PROFILE: 'spec24_standard_pie_literals_v1';
export const HWP5_CHART_LITERAL_DOUGHNUT_PROFILE: 'spec24_standard_doughnut_literals_v1';
export const HWP5_CHART_LITERAL_AREA_PROFILE: 'spec24_standard_area_literals_v1';
export const HWP5_CHART_LITERAL_SCATTER_PROFILE: 'spec24_marker_scatter_literals_v1';
export const HWP5_CHART_LITERAL_BUBBLE_PROFILE: 'spec24_standard_bubble_literals_v1';
export const HWP5_CHART_LITERAL_STOCK_HLC_PROFILE: 'spec24_stock_hlc_literals_v1';
export const HWP5_CHART_LITERAL_STOCK_OHLC_PROFILE: 'spec24_stock_ohlc_literals_v1';
export function hwp5StockLiteralRoles(
  profile: unknown,
): readonly ('open' | 'high' | 'low' | 'close')[] | null;
export const HWP5_CHART_LITERAL_SCATTER_LINE_PROFILE: 'spec24_line_scatter_literals_v1';
export const HWP5_CHART_LITERAL_SCATTER_LINE_MARKER_PROFILE: 'spec24_line_marker_scatter_literals_v1';
export const HWP5_CHART_LITERAL_SCATTER_SMOOTH_PROFILE: 'spec24_smooth_scatter_literals_v1';
export const HWP5_CHART_LITERAL_SCATTER_SMOOTH_MARKER_PROFILE: 'spec24_smooth_marker_scatter_literals_v1';

type Hwp5ScatterStyle = 'marker' | 'line' | 'lineMarker' | 'smooth' | 'smoothMarker';
export function hwp5ChartLiteralScatterStyle(profile: unknown): Hwp5ScatterStyle | null;
export const HWP5_CHART_LITERAL_RADAR_STANDARD_PROFILE: 'spec24_standard_radar_literals_v1';
export const HWP5_CHART_LITERAL_RADAR_MARKER_PROFILE: 'spec24_marker_radar_literals_v1';
export const HWP5_CHART_LITERAL_RADAR_FILLED_PROFILE: 'spec24_filled_radar_literals_v1';
export function hwp5ChartLiteralRadarStyle(
  profile: unknown,
): 'standard' | 'marker' | 'filled' | null;
export const HWP5_CHART_LITERAL_COLUMN_3D_PROFILE: 'spec24_clustered_column_3d_literals_v1';
export const HWP5_CHART_LITERAL_BAR_3D_PROFILE: 'spec24_clustered_bar_3d_literals_v1';

export function isHwp5CoordinateLiteralProfile(profile: unknown): boolean;
export function isHwp5CircularLiteralProfile(profile: unknown): boolean;
export const HWP5_CHART_LITERAL_PIE_3D_PROFILE: 'spec24_standard_pie_3d_literals_v1';
export const HWP5_CHART_LITERAL_PIE_OF_PIE_PROFILE: 'spec24_pie_of_pie_literals_v1';
export const HWP5_CHART_LITERAL_BAR_OF_PIE_PROFILE: 'spec24_bar_of_pie_literals_v1';
export function hwp5ChartLiteralOfPieType(profile: unknown): 'pie' | 'bar' | null;
export const HWP5_CHART_LITERAL_LINE_3D_PROFILE: 'spec24_standard_line_3d_literals_v1';
export const HWP5_CHART_LITERAL_AREA_3D_PROFILE: 'spec24_standard_area_3d_literals_v1';

export const HWP5_CHART_LITERAL_SURFACE_WIREFRAME_PROFILE: 'spec24_wireframe_surface_literals_v1';
export const HWP5_CHART_LITERAL_SURFACE_PROFILE: 'spec24_filled_surface_literals_v1';
export const HWP5_CHART_LITERAL_SURFACE_3D_PROFILE: 'spec24_filled_surface_3d_literals_v1';
export const HWP5_CHART_LITERAL_SURFACE_3D_WIREFRAME_PROFILE: 'spec24_wireframe_surface_3d_literals_v1';
export const HWP5_CHART_LITERAL_STACKED_COLUMN_PROFILE: 'spec24_stacked_column_literals_v1';
export const HWP5_CHART_LITERAL_STACKED_BAR_PROFILE: 'spec24_stacked_bar_literals_v1';
export const HWP5_CHART_LITERAL_PERCENT_STACKED_COLUMN_PROFILE: 'spec24_percent_stacked_column_literals_v1';
export const HWP5_CHART_LITERAL_PERCENT_STACKED_BAR_PROFILE: 'spec24_percent_stacked_bar_literals_v1';
export function hwp5ChartLiteralStackedBarProfile(profile: unknown): Readonly<{
  kind: 'barChart';
  bar_direction: 'bar' | 'col';
  grouping: 'stacked' | 'percentStacked';
}> | null;
export function hwp5ChartLiteralSurfaceProfile(
  profile: unknown,
): Readonly<{ kind: 'surfaceChart' | 'surface3DChart'; wireframe: boolean }> | null;
export function hwp5ChartLiteralKind(
  profile: unknown,
):
  | 'comboChart'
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
export function supportsHwp5ChartLiteralProfile(version: number, profile: unknown): boolean;

export function hwp5ChartSeriesSingletonKind(
  profile: unknown,
):
  | 'doughnutChart'
  | 'barChart'
  | 'lineChart'
  | 'areaChart'
  | 'bar3DChart'
  | 'line3DChart'
  | 'area3DChart'
  | 'radarChart'
  | 'surfaceChart'
  | 'surface3DChart'
  | 'scatterChart'
  | 'bubbleChart'
  | null;
