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

export const HWP5_CHART_LITERAL_STOCK_HLC_PROFILE = 'spec24_stock_hlc_literals_v1';
export const HWP5_CHART_LITERAL_STOCK_OHLC_PROFILE = 'spec24_stock_ohlc_literals_v1';

const hlcRoles = Object.freeze(['high', 'low', 'close']);
const ohlcRoles = Object.freeze(['open', ...hlcRoles]);

export function hwp5StockLiteralRoles(profile) {
  if (profile === HWP5_CHART_LITERAL_STOCK_HLC_PROFILE) return hlcRoles;
  if (profile === HWP5_CHART_LITERAL_STOCK_OHLC_PROFILE) return ohlcRoles;
  return null;
}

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
    case HWP5_CHART_LITERAL_STOCK_HLC_PROFILE:
    case HWP5_CHART_LITERAL_STOCK_OHLC_PROFILE:
      return 'stockChart';
    default:
      throw Error('UnsupportedChartLiteralEditProfile');
  }
}
export function supportsHwp5ChartLiteralProfile(version, profile) {
  const kind = hwp5ChartLiteralKind(profile);
  if (![1, 2, 3, 4, 5, 6, 7, 8, 9].includes(version)) return false;
  if (kind === 'stockChart') return version >= 9;
  if (profile === HWP5_CHART_LITERAL_BUBBLE_PROFILE) return version >= 8;
  if (profile === HWP5_CHART_LITERAL_SCATTER_PROFILE) return version >= 7;
  if (profile === HWP5_CHART_LITERAL_AREA_PROFILE) return version >= 6;
  if (profile === HWP5_CHART_LITERAL_DOUGHNUT_PROFILE) return version >= 5;
  if (profile === HWP5_CHART_LITERAL_PIE_PROFILE) return version >= 4;
  if (profile === HWP5_CHART_LITERAL_HORIZONTAL_BAR_PROFILE) return version >= 3;
  return version !== 1 || kind === 'barChart';
}
