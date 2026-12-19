/** Lease profile names differ from creation profiles; never infer from editable UI data. */
export const HWP5_CHART_LITERAL_BAR_PROFILE = 'spec24_clustered_column_literals_v1';
export const HWP5_CHART_LITERAL_COMBO_PROFILE = 'spec24_column_line_combo_literals_v1';
export const HWP5_CHART_LITERAL_LINE_PROFILE = 'spec24_standard_line_literals_v1';
export const HWP5_CHART_LITERAL_HORIZONTAL_BAR_PROFILE =
  'spec24_clustered_horizontal_bar_literals_v1';
export const HWP5_CHART_LITERAL_PIE_3D_PROFILE = 'spec24_standard_pie_3d_literals_v1';
export const HWP5_CHART_LITERAL_PIE_PROFILE = 'spec24_standard_pie_literals_v1';
export const HWP5_CHART_LITERAL_DOUGHNUT_PROFILE = 'spec24_standard_doughnut_literals_v1';

export const HWP5_CHART_LITERAL_AREA_PROFILE = 'spec24_standard_area_literals_v1';

export const HWP5_CHART_LITERAL_SCATTER_PROFILE = 'spec24_marker_scatter_literals_v1';

export const HWP5_CHART_LITERAL_BUBBLE_PROFILE = 'spec24_standard_bubble_literals_v1';

export const HWP5_CHART_LITERAL_STOCK_HLC_PROFILE = 'spec24_stock_hlc_literals_v1';
export const HWP5_CHART_LITERAL_STOCK_OHLC_PROFILE = 'spec24_stock_ohlc_literals_v1';

export function hwp5ChartSeriesSingletonKind(profile) {
  if (hwp5ChartLiteralBar3DProfile(profile)) return 'bar3DChart';
  const lineArea = hwp5ChartLiteralLineAreaProfile(profile);
  if (lineArea) return lineArea.kind;
  if (hwp5ChartLiteralStackedBarProfile(profile)) return 'barChart';
  if (hwp5ChartLiteralRadarStyle(profile)) return 'radarChart';
  if (isHwp5CoordinateLiteralProfile(profile)) return hwp5ChartLiteralKind(profile);
  const surface = hwp5ChartLiteralSurfaceProfile(profile);
  if (surface) return surface.kind;
  switch (profile) {
    case HWP5_CHART_LITERAL_BAR_PROFILE:
    case HWP5_CHART_LITERAL_HORIZONTAL_BAR_PROFILE:
    case HWP5_CHART_LITERAL_DOUGHNUT_PROFILE:
      return hwp5ChartLiteralKind(profile);
    default:
      return null;
  }
}

const hlcRoles = Object.freeze(['high', 'low', 'close']);
const ohlcRoles = Object.freeze(['open', ...hlcRoles]);

export function hwp5StockLiteralRoles(profile) {
  if (profile === HWP5_CHART_LITERAL_STOCK_HLC_PROFILE) return hlcRoles;
  if (profile === HWP5_CHART_LITERAL_STOCK_OHLC_PROFILE) return ohlcRoles;
  return null;
}

export const HWP5_CHART_LITERAL_SCATTER_LINE_PROFILE = 'spec24_line_scatter_literals_v1';
export const HWP5_CHART_LITERAL_SCATTER_LINE_MARKER_PROFILE =
  'spec24_line_marker_scatter_literals_v1';
export const HWP5_CHART_LITERAL_SCATTER_SMOOTH_PROFILE = 'spec24_smooth_scatter_literals_v1';
export const HWP5_CHART_LITERAL_SCATTER_SMOOTH_MARKER_PROFILE =
  'spec24_smooth_marker_scatter_literals_v1';

const scatterStyles = new Map([
  [HWP5_CHART_LITERAL_SCATTER_PROFILE, 'marker'],
  [HWP5_CHART_LITERAL_SCATTER_LINE_PROFILE, 'line'],
  [HWP5_CHART_LITERAL_SCATTER_LINE_MARKER_PROFILE, 'lineMarker'],
  [HWP5_CHART_LITERAL_SCATTER_SMOOTH_PROFILE, 'smooth'],
  [HWP5_CHART_LITERAL_SCATTER_SMOOTH_MARKER_PROFILE, 'smoothMarker'],
]);

export function hwp5ChartLiteralScatterStyle(profile) {
  return scatterStyles.get(profile) ?? null;
}

export const HWP5_CHART_LITERAL_RADAR_STANDARD_PROFILE = 'spec24_standard_radar_literals_v1';
export const HWP5_CHART_LITERAL_RADAR_MARKER_PROFILE = 'spec24_marker_radar_literals_v1';
export const HWP5_CHART_LITERAL_RADAR_FILLED_PROFILE = 'spec24_filled_radar_literals_v1';

const radarStyles = new Map([
  [HWP5_CHART_LITERAL_RADAR_STANDARD_PROFILE, 'standard'],
  [HWP5_CHART_LITERAL_RADAR_MARKER_PROFILE, 'marker'],
  [HWP5_CHART_LITERAL_RADAR_FILLED_PROFILE, 'filled'],
]);

export function hwp5ChartLiteralRadarStyle(profile) {
  return radarStyles.get(profile) ?? null;
}

export const HWP5_CHART_LITERAL_COLUMN_3D_PROFILE = 'spec24_clustered_column_3d_literals_v1';
export const HWP5_CHART_LITERAL_BAR_3D_PROFILE = 'spec24_clustered_bar_3d_literals_v1';

const bar3DByGrouping = Object.freeze({
  clustered: Object.freeze({
    col: HWP5_CHART_LITERAL_COLUMN_3D_PROFILE,
    bar: HWP5_CHART_LITERAL_BAR_3D_PROFILE,
  }),
  stacked: Object.freeze({
    col: 'spec24_stacked_column_3d_literals_v1',
    bar: 'spec24_stacked_bar_3d_literals_v1',
  }),
  percentStacked: Object.freeze({
    col: 'spec24_percent_stacked_column_3d_literals_v1',
    bar: 'spec24_percent_stacked_bar_3d_literals_v1',
  }),
});
const bar3DProfiles = new Map();
for (const [grouping, pair] of Object.entries(bar3DByGrouping))
  for (const [direction, profile] of Object.entries(pair))
    bar3DProfiles.set(
      profile,
      Object.freeze({ grouping, direction, pair, profiles: bar3DByGrouping }),
    );

export function hwp5ChartLiteralBar3DProfile(profile) {
  return bar3DProfiles.get(profile) ?? null;
}

export function isHwp5CoordinateLiteralProfile(profile) {
  return (
    hwp5ChartLiteralScatterStyle(profile) !== null || profile === HWP5_CHART_LITERAL_BUBBLE_PROFILE
  );
}

export function isHwp5CircularLiteralProfile(profile) {
  return (
    hwp5ChartLiteralOfPieType(profile) !== null ||
    profile === HWP5_CHART_LITERAL_PIE_3D_PROFILE ||
    profile === HWP5_CHART_LITERAL_PIE_PROFILE ||
    profile === HWP5_CHART_LITERAL_DOUGHNUT_PROFILE
  );
}

export const HWP5_CHART_LITERAL_PIE_OF_PIE_PROFILE = 'spec24_pie_of_pie_literals_v1';
export const HWP5_CHART_LITERAL_BAR_OF_PIE_PROFILE = 'spec24_bar_of_pie_literals_v1';

export function hwp5ChartLiteralOfPieType(profile) {
  if (profile === HWP5_CHART_LITERAL_PIE_OF_PIE_PROFILE) return 'pie';
  if (profile === HWP5_CHART_LITERAL_BAR_OF_PIE_PROFILE) return 'bar';
  return null;
}

export const HWP5_CHART_LITERAL_LINE_3D_PROFILE = 'spec24_standard_line_3d_literals_v1';
export const HWP5_CHART_LITERAL_AREA_3D_PROFILE = 'spec24_standard_area_3d_literals_v1';

const lineAreaProfiles = new Map();
for (const [kind, standard, suffix] of [
  ['lineChart', HWP5_CHART_LITERAL_LINE_PROFILE, 'line'],
  ['areaChart', HWP5_CHART_LITERAL_AREA_PROFILE, 'area'],
  ['line3DChart', HWP5_CHART_LITERAL_LINE_3D_PROFILE, 'line_3d'],
  ['area3DChart', HWP5_CHART_LITERAL_AREA_3D_PROFILE, 'area_3d'],
]) {
  const profiles = Object.freeze({
    standard,
    stacked: 'spec24_stacked_' + suffix + '_literals_v1',
    percentStacked: 'spec24_percent_stacked_' + suffix + '_literals_v1',
  });
  for (const [grouping, profile] of Object.entries(profiles))
    lineAreaProfiles.set(profile, Object.freeze({ kind, grouping, profiles }));
}
export function hwp5ChartLiteralLineAreaProfile(profile) {
  return lineAreaProfiles.get(profile) ?? null;
}

export const HWP5_CHART_LITERAL_SURFACE_PROFILE = 'spec24_filled_surface_literals_v1';
export const HWP5_CHART_LITERAL_SURFACE_3D_PROFILE = 'spec24_filled_surface_3d_literals_v1';
export const HWP5_CHART_LITERAL_SURFACE_3D_WIREFRAME_PROFILE =
  'spec24_wireframe_surface_3d_literals_v1';

export const HWP5_CHART_LITERAL_SURFACE_WIREFRAME_PROFILE = 'spec24_wireframe_surface_literals_v1';

export const HWP5_CHART_LITERAL_STACKED_COLUMN_PROFILE = 'spec24_stacked_column_literals_v1';
export const HWP5_CHART_LITERAL_STACKED_BAR_PROFILE = 'spec24_stacked_bar_literals_v1';

export const HWP5_CHART_LITERAL_PERCENT_STACKED_COLUMN_PROFILE =
  'spec24_percent_stacked_column_literals_v1';
export const HWP5_CHART_LITERAL_PERCENT_STACKED_BAR_PROFILE =
  'spec24_percent_stacked_bar_literals_v1';

const stackedBarProfiles = new Map([
  [
    HWP5_CHART_LITERAL_PERCENT_STACKED_COLUMN_PROFILE,
    Object.freeze({ kind: 'barChart', bar_direction: 'col', grouping: 'percentStacked' }),
  ],
  [
    HWP5_CHART_LITERAL_PERCENT_STACKED_BAR_PROFILE,
    Object.freeze({ kind: 'barChart', bar_direction: 'bar', grouping: 'percentStacked' }),
  ],
  [
    HWP5_CHART_LITERAL_STACKED_COLUMN_PROFILE,
    Object.freeze({ kind: 'barChart', bar_direction: 'col', grouping: 'stacked' }),
  ],
  [
    HWP5_CHART_LITERAL_STACKED_BAR_PROFILE,
    Object.freeze({ kind: 'barChart', bar_direction: 'bar', grouping: 'stacked' }),
  ],
]);
export function hwp5ChartLiteralStackedBarProfile(profile) {
  return stackedBarProfiles.get(profile) ?? null;
}

const surfaceProfiles = new Map([
  [
    HWP5_CHART_LITERAL_SURFACE_WIREFRAME_PROFILE,
    Object.freeze({ kind: 'surfaceChart', wireframe: true }),
  ],
  [HWP5_CHART_LITERAL_SURFACE_PROFILE, Object.freeze({ kind: 'surfaceChart', wireframe: false })],
  [
    HWP5_CHART_LITERAL_SURFACE_3D_PROFILE,
    Object.freeze({ kind: 'surface3DChart', wireframe: false }),
  ],
  [
    HWP5_CHART_LITERAL_SURFACE_3D_WIREFRAME_PROFILE,
    Object.freeze({ kind: 'surface3DChart', wireframe: true }),
  ],
]);

export function hwp5ChartLiteralSurfaceProfile(profile) {
  return surfaceProfiles.get(profile) ?? null;
}

export function hwp5ChartLiteralKind(profile) {
  if (hwp5ChartLiteralBar3DProfile(profile)) return 'bar3DChart';
  const lineArea = hwp5ChartLiteralLineAreaProfile(profile);
  if (lineArea) return lineArea.kind;
  if (hwp5ChartLiteralStackedBarProfile(profile)) return 'barChart';
  const surface = hwp5ChartLiteralSurfaceProfile(profile);
  if (surface) return surface.kind;
  if (hwp5ChartLiteralOfPieType(profile)) return 'ofPieChart';
  if (hwp5ChartLiteralRadarStyle(profile)) return 'radarChart';
  if (hwp5ChartLiteralScatterStyle(profile)) return 'scatterChart';
  switch (profile) {
    case HWP5_CHART_LITERAL_COMBO_PROFILE:
      return 'comboChart';

    case HWP5_CHART_LITERAL_PIE_3D_PROFILE:
      return 'pie3DChart';
    case HWP5_CHART_LITERAL_BAR_PROFILE:
    case HWP5_CHART_LITERAL_HORIZONTAL_BAR_PROFILE:
      return 'barChart';
    case HWP5_CHART_LITERAL_PIE_PROFILE:
      return 'pieChart';
    case HWP5_CHART_LITERAL_DOUGHNUT_PROFILE:
      return 'doughnutChart';
    case HWP5_CHART_LITERAL_BUBBLE_PROFILE:
      return 'bubbleChart';
    case HWP5_CHART_LITERAL_STOCK_HLC_PROFILE:
    case HWP5_CHART_LITERAL_STOCK_OHLC_PROFILE:
      return 'stockChart';
    default:
      throw Error('UnsupportedChartLiteralEditProfile');
  }
}
export function supportsHwp5ChartLiteralProfile(version, profile) {
  const kind = hwp5ChartLiteralKind(profile);
  if (!Number.isInteger(version) || version < 1 || version > hwp5ChartDoughnutRingsEditVersion)
    return false;
  const bar3D = hwp5ChartLiteralBar3DProfile(profile);
  if (bar3D && bar3D.grouping !== 'clustered') return version >= hwp5ChartBar3DGroupingEditVersion;
  const lineArea = hwp5ChartLiteralLineAreaProfile(profile);
  if (lineArea && lineArea.grouping !== 'standard')
    return version >= hwp5ChartLineAreaGroupingEditVersion;
  if (kind === 'comboChart') return version >= 20;
  const stacked = hwp5ChartLiteralStackedBarProfile(profile);
  if (stacked) return version >= (stacked.grouping === 'percentStacked' ? 19 : 18);
  if (kind === 'stockChart') return version >= 9;
  if (profile === HWP5_CHART_LITERAL_BUBBLE_PROFILE) return version >= 8;
  if (profile === HWP5_CHART_LITERAL_SURFACE_WIREFRAME_PROFILE) return version >= 17;
  if (kind === 'surfaceChart' || kind === 'surface3DChart') return version >= 16;
  if (kind === 'line3DChart' || kind === 'area3DChart') return version >= 15;
  if (kind === 'ofPieChart') return version >= 14;
  if (kind === 'pie3DChart') return version >= 13;
  if (kind === 'bar3DChart') return version >= 12;
  if (kind === 'radarChart') return version >= 11;
  if (kind === 'scatterChart')
    return version >= (profile === HWP5_CHART_LITERAL_SCATTER_PROFILE ? 7 : 10);
  if (profile === HWP5_CHART_LITERAL_AREA_PROFILE) return version >= 6;
  if (profile === HWP5_CHART_LITERAL_DOUGHNUT_PROFILE) return version >= 5;
  if (profile === HWP5_CHART_LITERAL_PIE_PROFILE) return version >= 4;
  if (profile === HWP5_CHART_LITERAL_HORIZONTAL_BAR_PROFILE) return version >= 3;
  return version !== 1 || kind === 'barChart';
}

export const hwp5ChartSeriesRenameVersion = 21;

export const hwp5ChartTitleReplaceVersion = 22;

export const hwp5ChartTitlePresenceVersion = 23;

export const hwp5ChartRightValueAxisBoundsVersion = 24;

export const hwp5ChartKindEditVersion = 25;

export const hwp5ChartBarDirectionEditVersion = 26;

export const hwp5ChartBarGroupingEditVersion = 27;

export const hwp5ChartKind3DEditVersion = 28;

export const hwp5ChartLineAreaGroupingEditVersion = 29;

export const hwp5ChartBar3DGroupingEditVersion = 30;

export const hwp5ChartGroupedKindEditVersion = 31;
export const hwp5ChartDoughnutRingsEditVersion = 32;
