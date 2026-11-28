export const HWP5_CHART_CREATE_PROFILE = 'spec24-registered-png-presentation-v1';
export const HWP5_LINE_CHART_CREATE_PROFILE = 'spec24-registered-png-presentation-line-v1';
export const HWP5_HORIZONTAL_BAR_CHART_CREATE_PROFILE =
  'spec24-registered-png-presentation-horizontal-bar-v1';

export const HWP5_PIE_CHART_CREATE_PROFILE = 'spec24-registered-png-presentation-pie-v1';

export const HWP5_DOUGHNUT_CHART_CREATE_PROFILE = 'spec24-registered-png-presentation-doughnut-v1';

export const HWP5_AREA_CHART_CREATE_PROFILE = 'spec24-registered-png-presentation-area-v1';

export const HWP5_SCATTER_CHART_CREATE_PROFILE = 'spec24-registered-png-presentation-scatter-v1';

export const HWP5_BUBBLE_CHART_CREATE_PROFILE = 'spec24-registered-png-presentation-bubble-v1';

export function isHwp5ChartCreateProfileVersion(version) {
  return (
    version === 1 ||
    version === 2 ||
    version === 3 ||
    version === 4 ||
    version === 5 ||
    version === 6 ||
    version === 7 ||
    version === 8
  );
}

export function hwp5ChartCreateKind(profile) {
  switch (profile) {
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
    case HWP5_SCATTER_CHART_CREATE_PROFILE:
      return 'scatterChart';
    case HWP5_BUBBLE_CHART_CREATE_PROFILE:
      return 'bubbleChart';
    default:
      throw Error('UnsupportedChartCreateProfile');
  }
}

export function supportsHwp5ChartCreateProfile(version, profile) {
  hwp5ChartCreateKind(profile);
  if (!isHwp5ChartCreateProfileVersion(version)) return false;
  if (profile === HWP5_HORIZONTAL_BAR_CHART_CREATE_PROFILE) return version >= 3;
  if (profile === HWP5_BUBBLE_CHART_CREATE_PROFILE) return version === 8;
  if (profile === HWP5_SCATTER_CHART_CREATE_PROFILE) return version >= 7;
  if (profile === HWP5_AREA_CHART_CREATE_PROFILE) return version >= 6;
  if (profile === HWP5_DOUGHNUT_CHART_CREATE_PROFILE) return version >= 5;
  if (profile === HWP5_PIE_CHART_CREATE_PROFILE) return version >= 4;
  if (profile === HWP5_LINE_CHART_CREATE_PROFILE) return version !== 1;
  return true;
}
