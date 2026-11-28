/** Lease profile names differ from creation profiles; never infer from editable UI data. */
export const HWP5_CHART_LITERAL_BAR_PROFILE = 'spec24_clustered_column_literals_v1';
export const HWP5_CHART_LITERAL_LINE_PROFILE = 'spec24_standard_line_literals_v1';
export const HWP5_CHART_LITERAL_HORIZONTAL_BAR_PROFILE =
  'spec24_clustered_horizontal_bar_literals_v1';
export const HWP5_CHART_LITERAL_PIE_PROFILE = 'spec24_standard_pie_literals_v1';
export const HWP5_CHART_LITERAL_DOUGHNUT_PROFILE = 'spec24_standard_doughnut_literals_v1';

export const HWP5_CHART_LITERAL_AREA_PROFILE = 'spec24_standard_area_literals_v1';

export const HWP5_CHART_LITERAL_SCATTER_PROFILE = 'spec24_marker_scatter_literals_v1';

export const HWP5_CHART_LITERAL_BUBBLE_PROFILE = 'spec24_standard_bubble_literals_v1';

export function isHwp5CoordinateLiteralProfile(profile) {
  return (
    profile === HWP5_CHART_LITERAL_SCATTER_PROFILE || profile === HWP5_CHART_LITERAL_BUBBLE_PROFILE
  );
}

export function isHwp5CircularLiteralProfile(profile) {
  return (
    profile === HWP5_CHART_LITERAL_PIE_PROFILE || profile === HWP5_CHART_LITERAL_DOUGHNUT_PROFILE
  );
}

export function hwp5ChartLiteralKind(profile) {
  switch (profile) {
    case HWP5_CHART_LITERAL_BAR_PROFILE:
    case HWP5_CHART_LITERAL_HORIZONTAL_BAR_PROFILE:
      return 'barChart';
    case HWP5_CHART_LITERAL_PIE_PROFILE:
      return 'pieChart';
    case HWP5_CHART_LITERAL_DOUGHNUT_PROFILE:
      return 'doughnutChart';
    case HWP5_CHART_LITERAL_LINE_PROFILE:
      return 'lineChart';
    case HWP5_CHART_LITERAL_AREA_PROFILE:
      return 'areaChart';
    case HWP5_CHART_LITERAL_SCATTER_PROFILE:
      return 'scatterChart';
    case HWP5_CHART_LITERAL_BUBBLE_PROFILE:
      return 'bubbleChart';
    default:
      throw Error('UnsupportedChartLiteralEditProfile');
  }
}
export function supportsHwp5ChartLiteralProfile(version, profile) {
  const kind = hwp5ChartLiteralKind(profile);
  if (![1, 2, 3, 4, 5, 6, 7, 8].includes(version)) return false;
  if (profile === HWP5_CHART_LITERAL_BUBBLE_PROFILE) return version === 8;
  if (profile === HWP5_CHART_LITERAL_SCATTER_PROFILE) return version >= 7;
  if (profile === HWP5_CHART_LITERAL_AREA_PROFILE) return version >= 6;
  if (profile === HWP5_CHART_LITERAL_DOUGHNUT_PROFILE) return version >= 5;
  if (profile === HWP5_CHART_LITERAL_PIE_PROFILE) return version >= 4;
  if (profile === HWP5_CHART_LITERAL_HORIZONTAL_BAR_PROFILE) return version >= 3;
  return version !== 1 || kind === 'barChart';
}
