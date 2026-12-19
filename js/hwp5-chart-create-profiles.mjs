export const HWP5_COMBO_CHART_CREATE_PROFILE =
  'spec24-registered-png-presentation-column-line-combo-v1';
export const HWP5_CHART_CREATE_PROFILE = 'spec24-registered-png-presentation-v1';
export const HWP5_LINE_CHART_CREATE_PROFILE = 'spec24-registered-png-presentation-line-v1';
export const HWP5_HORIZONTAL_BAR_CHART_CREATE_PROFILE =
  'spec24-registered-png-presentation-horizontal-bar-v1';

export const HWP5_PIE_3D_CHART_CREATE_PROFILE = 'spec24-registered-png-presentation-pie-3d-v1';
export const HWP5_PIE_CHART_CREATE_PROFILE = 'spec24-registered-png-presentation-pie-v1';

export const HWP5_DOUGHNUT_CHART_CREATE_PROFILE = 'spec24-registered-png-presentation-doughnut-v1';

export const HWP5_AREA_CHART_CREATE_PROFILE = 'spec24-registered-png-presentation-area-v1';

export const HWP5_SCATTER_CHART_CREATE_PROFILE = 'spec24-registered-png-presentation-scatter-v1';

export const HWP5_BUBBLE_CHART_CREATE_PROFILE = 'spec24-registered-png-presentation-bubble-v1';

export const HWP5_STOCK_HLC_CHART_CREATE_PROFILE =
  'spec24-registered-png-presentation-stock-hlc-v1';
export const HWP5_STOCK_OHLC_CHART_CREATE_PROFILE =
  'spec24-registered-png-presentation-stock-ohlc-v1';

export const HWP5_SCATTER_LINE_CHART_CREATE_PROFILE =
  'spec24-registered-png-presentation-scatter-line-v1';
export const HWP5_SCATTER_LINE_MARKER_CHART_CREATE_PROFILE =
  'spec24-registered-png-presentation-scatter-line-marker-v1';
export const HWP5_SCATTER_SMOOTH_CHART_CREATE_PROFILE =
  'spec24-registered-png-presentation-scatter-smooth-v1';
export const HWP5_SCATTER_SMOOTH_MARKER_CHART_CREATE_PROFILE =
  'spec24-registered-png-presentation-scatter-smooth-marker-v1';

const scatterStyles = new Map([
  [HWP5_SCATTER_CHART_CREATE_PROFILE, 'marker'],
  [HWP5_SCATTER_LINE_CHART_CREATE_PROFILE, 'line'],
  [HWP5_SCATTER_LINE_MARKER_CHART_CREATE_PROFILE, 'lineMarker'],
  [HWP5_SCATTER_SMOOTH_CHART_CREATE_PROFILE, 'smooth'],
  [HWP5_SCATTER_SMOOTH_MARKER_CHART_CREATE_PROFILE, 'smoothMarker'],
]);

export function hwp5ChartCreateScatterStyle(profile) {
  return scatterStyles.get(profile) ?? null;
}

export const HWP5_RADAR_STANDARD_CHART_CREATE_PROFILE =
  'spec24-registered-png-presentation-radar-standard-v1';
export const HWP5_RADAR_MARKER_CHART_CREATE_PROFILE =
  'spec24-registered-png-presentation-radar-marker-v1';
export const HWP5_RADAR_FILLED_CHART_CREATE_PROFILE =
  'spec24-registered-png-presentation-radar-filled-v1';

const radarStyles = new Map([
  [HWP5_RADAR_STANDARD_CHART_CREATE_PROFILE, 'standard'],
  [HWP5_RADAR_MARKER_CHART_CREATE_PROFILE, 'marker'],
  [HWP5_RADAR_FILLED_CHART_CREATE_PROFILE, 'filled'],
]);

export function hwp5ChartCreateRadarStyle(profile) {
  return radarStyles.get(profile) ?? null;
}

export const HWP5_COLUMN_3D_CHART_CREATE_PROFILE =
  'spec24-registered-png-presentation-column-3d-v1';
export const HWP5_BAR_3D_CHART_CREATE_PROFILE = 'spec24-registered-png-presentation-bar-3d-v1';

export function isHwp5ChartCreateProfileVersion(version) {
  return (
    version === 1 ||
    version === 2 ||
    version === 3 ||
    version === 4 ||
    version === 5 ||
    version === 6 ||
    version === 7 ||
    version === 8 ||
    version === 9 ||
    version === 10 ||
    version === 11 ||
    version === 12 ||
    version === 13 ||
    version === 14 ||
    version === 15 ||
    version === 16 ||
    version === 17 ||
    version === 18 ||
    version === 19 ||
    version === 20 ||
    version === 21
  );
}

export const HWP5_PIE_OF_PIE_CHART_CREATE_PROFILE =
  'spec24-registered-png-presentation-pie-of-pie-v1';
export const HWP5_BAR_OF_PIE_CHART_CREATE_PROFILE =
  'spec24-registered-png-presentation-bar-of-pie-v1';

export function hwp5ChartCreateOfPieType(profile) {
  if (profile === HWP5_PIE_OF_PIE_CHART_CREATE_PROFILE) return 'pie';
  if (profile === HWP5_BAR_OF_PIE_CHART_CREATE_PROFILE) return 'bar';
  return null;
}

export const HWP5_LINE_3D_CHART_CREATE_PROFILE = 'spec24-registered-png-presentation-line-3d-v1';
export const HWP5_AREA_3D_CHART_CREATE_PROFILE = 'spec24-registered-png-presentation-area-3d-v1';

export const HWP5_SURFACE_CHART_CREATE_PROFILE = 'spec24-registered-png-presentation-surface-v1';
export const HWP5_SURFACE_3D_CHART_CREATE_PROFILE =
  'spec24-registered-png-presentation-surface-3d-v1';
export const HWP5_SURFACE_3D_WIREFRAME_CHART_CREATE_PROFILE =
  'spec24-registered-png-presentation-surface-3d-wireframe-v1';

export const HWP5_SURFACE_WIREFRAME_CHART_CREATE_PROFILE =
  'spec24-registered-png-presentation-surface-wireframe-v1';

export const HWP5_STACKED_COLUMN_CHART_CREATE_PROFILE =
  'spec24-registered-png-presentation-stacked-column-v1';
export const HWP5_STACKED_BAR_CHART_CREATE_PROFILE =
  'spec24-registered-png-presentation-stacked-bar-v1';

export const HWP5_PERCENT_STACKED_COLUMN_CHART_CREATE_PROFILE =
  'spec24-registered-png-presentation-percent-stacked-column-v1';
export const HWP5_PERCENT_STACKED_BAR_CHART_CREATE_PROFILE =
  'spec24-registered-png-presentation-percent-stacked-bar-v1';

const stackedBarProfiles = new Map([
  [
    HWP5_PERCENT_STACKED_COLUMN_CHART_CREATE_PROFILE,
    Object.freeze({ kind: 'barChart', bar_direction: 'col', grouping: 'percentStacked' }),
  ],
  [
    HWP5_PERCENT_STACKED_BAR_CHART_CREATE_PROFILE,
    Object.freeze({ kind: 'barChart', bar_direction: 'bar', grouping: 'percentStacked' }),
  ],
  [
    HWP5_STACKED_COLUMN_CHART_CREATE_PROFILE,
    Object.freeze({ kind: 'barChart', bar_direction: 'col', grouping: 'stacked' }),
  ],
  [
    HWP5_STACKED_BAR_CHART_CREATE_PROFILE,
    Object.freeze({ kind: 'barChart', bar_direction: 'bar', grouping: 'stacked' }),
  ],
]);
export function hwp5ChartCreateStackedBarProfile(profile) {
  return stackedBarProfiles.get(profile) ?? null;
}

const surfaceProfiles = new Map([
  [
    HWP5_SURFACE_WIREFRAME_CHART_CREATE_PROFILE,
    Object.freeze({ kind: 'surfaceChart', wireframe: true }),
  ],
  [HWP5_SURFACE_CHART_CREATE_PROFILE, Object.freeze({ kind: 'surfaceChart', wireframe: false })],
  [
    HWP5_SURFACE_3D_CHART_CREATE_PROFILE,
    Object.freeze({ kind: 'surface3DChart', wireframe: false }),
  ],
  [
    HWP5_SURFACE_3D_WIREFRAME_CHART_CREATE_PROFILE,
    Object.freeze({ kind: 'surface3DChart', wireframe: true }),
  ],
]);

export function hwp5ChartCreateSurfaceProfile(profile) {
  return surfaceProfiles.get(profile) ?? null;
}

// Version 21 adds the grouped linear charts and grouped 3D boxes.
// Resolve exact profile strings to the same typed chart options as HWPX.
const groupedProfiles = new Map();
for (const [prefix, grouping] of [
  ['stacked', 'stacked'],
  ['percent-stacked', 'percentStacked'],
]) {
  for (const [name, kind, direction] of [
    ['column-3d', 'bar3DChart', 'col'],
    ['bar-3d', 'bar3DChart', 'bar'],
    ['line', 'lineChart'],
    ['area', 'areaChart'],
    ['line-3d', 'line3DChart'],
    ['area-3d', 'area3DChart'],
  ]) {
    groupedProfiles.set(
      `spec24-registered-png-presentation-${prefix}-${name}-v1`,
      Object.freeze({ kind, grouping, ...(direction ? { bar_direction: direction } : {}) }),
    );
  }
}

export function hwp5ChartCreateGroupedProfile(profile) {
  return groupedProfiles.get(profile) ?? null;
}

export function hwp5ChartCreateKind(profile) {
  const grouped = hwp5ChartCreateGroupedProfile(profile);
  if (grouped) return grouped.kind;
  if (hwp5ChartCreateStackedBarProfile(profile)) return 'barChart';
  const surface = hwp5ChartCreateSurfaceProfile(profile);
  if (surface) return surface.kind;
  if (hwp5ChartCreateOfPieType(profile)) return 'ofPieChart';
  if (hwp5ChartCreateRadarStyle(profile)) return 'radarChart';
  if (hwp5ChartCreateScatterStyle(profile)) return 'scatterChart';
  switch (profile) {
    case HWP5_LINE_3D_CHART_CREATE_PROFILE:
      return 'line3DChart';
    case HWP5_AREA_3D_CHART_CREATE_PROFILE:
      return 'area3DChart';

    case HWP5_PIE_3D_CHART_CREATE_PROFILE:
      return 'pie3DChart';
    case HWP5_COLUMN_3D_CHART_CREATE_PROFILE:
    case HWP5_BAR_3D_CHART_CREATE_PROFILE:
      return 'bar3DChart';
    case HWP5_CHART_CREATE_PROFILE:
    case HWP5_HORIZONTAL_BAR_CHART_CREATE_PROFILE:
      return 'barChart';
    case HWP5_LINE_CHART_CREATE_PROFILE:
      return 'lineChart';
    case HWP5_PIE_CHART_CREATE_PROFILE:
      return 'pieChart';
    case HWP5_DOUGHNUT_CHART_CREATE_PROFILE:
      return 'doughnutChart';
    case HWP5_AREA_CHART_CREATE_PROFILE:
      return 'areaChart';
    case HWP5_BUBBLE_CHART_CREATE_PROFILE:
      return 'bubbleChart';
    case HWP5_STOCK_HLC_CHART_CREATE_PROFILE:
    case HWP5_STOCK_OHLC_CHART_CREATE_PROFILE:
      return 'stockChart';
    default:
      throw Error('UnsupportedChartCreateProfile');
  }
}

export function supportsHwp5ChartCreateProfile(version, profile, seriesCount = 1) {
  const kind = hwp5ChartCreateKind(profile);
  if (!isHwp5ChartCreateProfileVersion(version)) return false;
  if (groupedProfiles.has(profile)) return version >= 21;
  if (profile === HWP5_HORIZONTAL_BAR_CHART_CREATE_PROFILE) return version >= 3;
  const stacked = hwp5ChartCreateStackedBarProfile(profile);
  if (stacked) return version >= (stacked.grouping === 'percentStacked' ? 19 : 18);
  if (kind === 'stockChart') return version >= 9;
  if (profile === HWP5_BUBBLE_CHART_CREATE_PROFILE) return version >= 8;
  if (profile === HWP5_SURFACE_WIREFRAME_CHART_CREATE_PROFILE) return version >= 17;
  if (kind === 'surfaceChart' || kind === 'surface3DChart') return version >= 16;
  if (kind === 'line3DChart' || kind === 'area3DChart') return version >= 15;
  if (kind === 'ofPieChart') return version >= 14;
  if (kind === 'pie3DChart') return version >= 13;
  if (kind === 'bar3DChart') return version >= 12;
  if (kind === 'radarChart') return version >= 11;
  if (kind === 'scatterChart')
    return version >= (profile === HWP5_SCATTER_CHART_CREATE_PROFILE ? 7 : 10);
  if (profile === HWP5_AREA_CHART_CREATE_PROFILE) return version >= 6;
  if (profile === HWP5_DOUGHNUT_CHART_CREATE_PROFILE) return version >= (seriesCount > 1 ? 20 : 5);
  if (profile === HWP5_PIE_CHART_CREATE_PROFILE) return version >= 4;
  if (profile === HWP5_LINE_CHART_CREATE_PROFILE) return version !== 1;
  return true;
}
