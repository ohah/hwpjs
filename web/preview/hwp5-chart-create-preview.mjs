import { compareChartDecimals } from '../../js/chart-create-decimal.mjs';
import { checkedHwpxChartCreateTitle } from '../../js/hwpx-inline-object-insert.mjs';
import { checkedHwp5PiePreviewData } from '../../js/hwp5-chart-pie-create.mjs';
import { validateChartDisplayData } from '../../js/chart-display-data.mjs';
import { chartPreviewPrimitives } from './chart-preview-primitives.mjs';
import { paintChartPreview } from './chart-preview-paint.mjs';
import { chartPreviewTitle } from './chart-preview-title.mjs';
import {
  HWP5_CHART_CREATE_PROFILE,
  HWP5_COMBO_CHART_CREATE_PROFILE,
  hwp5ChartCreateKind,
  hwp5ChartCreateSurfaceProfile,
  hwp5ChartCreateGroupedProfile,
  hwp5ChartCreateStackedBarProfile,
  hwp5ChartCreateScatterStyle,
  hwp5ChartCreateRadarStyle,
  hwp5ChartCreateOfPieType,
  HWP5_HORIZONTAL_BAR_CHART_CREATE_PROFILE,
  HWP5_BAR_3D_CHART_CREATE_PROFILE,
} from '../../js/hwp5-chart-create-profiles.mjs';

import {
  HWP5_CHART_LITERAL_BAR_PROFILE,
  HWP5_CHART_LITERAL_COMBO_PROFILE,
  hwp5ChartSeriesSingletonKind,
  hwp5ChartLiteralLineAreaProfile,
  HWP5_CHART_LITERAL_HORIZONTAL_BAR_PROFILE,
  HWP5_CHART_LITERAL_BAR_3D_PROFILE,
  hwp5ChartLiteralKind,
  hwp5ChartLiteralSurfaceProfile,
  hwp5ChartLiteralStackedBarProfile,
  hwp5ChartLiteralBar3DProfile,
  hwp5ChartLiteralScatterStyle,
  hwp5ChartLiteralRadarStyle,
  hwp5ChartLiteralOfPieType,
} from '../../js/hwp5-chart-literal-profiles.mjs';

const fail = (name) => {
  throw Error(name);
};
const live = (current) => {
  if (current() !== true) fail('StaleChartCreatePreview');
};
const validSize = (n) => Number.isSafeInteger(n) && n >= 64 && n <= 2048;
const signature = [137, 80, 78, 71, 13, 10, 26, 10];

function validAuthoredRightAngleView(view) {
  return (
    view?.rotation_x?.value === 15 &&
    view.rotation_y?.value === 20 &&
    view.height_percent?.value === 100 &&
    view.depth_percent?.value === 100 &&
    view.right_angle_axes?.value === true &&
    view.perspective === null &&
    view.unparsed_children === false
  );
}

/** Render authored Native preview values. Existing resource previewValue caches
 * and test fixture images are never accepted as inputs or used as a fallback.
 * This remains an approximate own preview, not a promise of source-style fidelity.
 */
async function renderPreview(
  wire,
  { width, height },
  { createCanvas, current },
  scope,
  payloadScope,
  expectedKind,
  horizontalBar,
  {
    scatterStyle,
    radarStyle,
    ofPieType,
    surfaceProfile,
    stackedBarProfile,
    expectedTitle,
    expectedSeriesProfile,
    expectedBar3D = hwp5ChartLiteralBar3DProfile(expectedSeriesProfile),
    expectedLineAreaGrouping = hwp5ChartLiteralLineAreaProfile(expectedSeriesProfile)?.grouping ??
      'standard',
    expectedRightValueAxisBounds,
  },
) {
  if (!(wire instanceof Uint8Array) || wire.byteLength === 0 || wire.byteLength > 16 * 1024 * 1024)
    fail('InvalidChartCreatePreview');
  if (!validSize(width) || !validSize(height) || width * height > 4 * 1024 * 1024)
    fail('ChartCreatePreviewPixelLimit');
  if (typeof createCanvas !== 'function' || typeof current !== 'function')
    fail('ChartCreatePreviewRendererUnavailable');
  live(current);
  const preview = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(wire.slice()));
  if (
    preview.schemaVersion !== 1 ||
    preview.scope !== scope ||
    preview.executionAuthority !== false ||
    !Array.isArray(preview.xml_sha256) ||
    preview.xml_sha256.length !== 32 ||
    !preview.xml_sha256.every((v) => Number.isInteger(v) && v >= 0 && v <= 255)
  )
    fail('InvalidChartCreatePreview');
  if (
    (scope === 'hwp5-chart-series-structure-preview' ||
      scope === 'hwp5-chart-category-structure-preview' ||
      scope === 'hwp5-chart-point-structure-preview') &&
    ((scope !== 'hwp5-chart-series-structure-preview' && preview.changed !== true) ||
      preview.pixel_width !== width ||
      preview.pixel_height !== height ||
      preview.profile !== expectedSeriesProfile)
  )
    fail('InvalidChartCreatePreview');
  const data = validateChartDisplayData(preview.data);
  if (expectedRightValueAxisBounds) {
    const right = data.axes.filter((axis) => axis.kind === 'valAx' && axis.position?.value === 'r');
    const min = right[0]?.scaling?.minimum?.value;
    const max = right[0]?.scaling?.maximum?.value;
    if (
      data.combo_distinct_value_axes !== true ||
      right.length !== 1 ||
      min?.kind !== 'finite' ||
      min.value !== Number(expectedRightValueAxisBounds.min) ||
      max?.kind !== 'finite' ||
      max.value !== Number(expectedRightValueAxisBounds.max)
    )
      fail('ChartRightValueAxisBoundsPreviewMismatch');
    const line = data.plots[1];
    for (const binding of data.bindings) {
      if (binding.plot_node !== line?.node || binding.role !== 'value') continue;
      const value = data.points[binding.point]?.value;
      if (
        typeof value !== 'string' ||
        compareChartDecimals(value, expectedRightValueAxisBounds.min) < 0 ||
        compareChartDecimals(value, expectedRightValueAxisBounds.max) > 0
      )
        fail('ChartRightValueAxisBoundsPreviewMismatch');
    }
  }
  const titled = data.rich_text.length !== 0;
  if (expectedTitle === null) {
    if (titled) fail('ChartCreatePreviewTitleMismatch');
  } else if (titled || expectedTitle !== undefined) {
    const { title } = chartPreviewTitle(data);
    if (
      data.rich_text.length !== 1 ||
      title?.shortened !== false ||
      title.lines.length !== 1 ||
      ((scope === 'hwp5-chart-create-preview' || expectedTitle !== undefined) &&
        title.lines[0] !== expectedTitle)
    )
      fail('ChartCreatePreviewTitleMismatch');
    checkedHwpxChartCreateTitle(title.lines[0]);
  }
  if (expectedKind === 'comboChart') {
    const shared = Object.hasOwn(data, 'combo_between_category_axes');
    const distinct = Object.hasOwn(data, 'combo_distinct_value_axes');
    if (
      data.plots.length !== 2 ||
      data.plots[0].kind !== 'barChart' ||
      data.plots[1].kind !== 'lineChart' ||
      shared === distinct ||
      (shared && data.combo_between_category_axes !== true) ||
      (distinct && data.combo_distinct_value_axes !== true)
    )
      fail('UnsupportedChartCreatePreviewKind');
  } else if (data.plots.length !== 1 || data.plots[0].kind !== expectedKind) {
    fail('UnsupportedChartCreatePreviewKind');
  }
  if (
    (scope === 'hwp5-chart-series-structure-preview' ||
      scope === 'hwp5-chart-category-structure-preview' ||
      scope === 'hwp5-chart-point-structure-preview') &&
    expectedKind !== 'comboChart' &&
    hwp5ChartSeriesSingletonKind(expectedSeriesProfile)
  ) {
    const settings = data.plot_settings[0];
    const bar = expectedKind === 'barChart' || expectedKind === 'bar3DChart';
    const spatial = ['bar3DChart', 'line3DChart', 'area3DChart', 'surface3DChart'].includes(
      expectedKind,
    );
    const grouping =
      surfaceProfile ||
      ['radarChart', 'scatterChart', 'bubbleChart', 'doughnutChart'].includes(expectedKind)
        ? null
        : (expectedBar3D?.grouping ??
          stackedBarProfile?.grouping ??
          (bar ? 'clustered' : expectedLineAreaGrouping));
    if (
      Object.hasOwn(data, 'combo_between_category_axes') ||
      Object.hasOwn(data, 'combo_distinct_value_axes') ||
      (grouping === null ? settings.grouping !== null : settings.grouping?.value !== grouping) ||
      (bar
        ? settings.direction?.value !==
          (expectedBar3D?.direction ??
            stackedBarProfile?.bar_direction ??
            (horizontalBar ? 'bar' : 'col'))
        : settings.direction !== null) ||
      (!spatial && (settings.spatial !== null || data.view_3d !== null))
    )
      fail('UnsupportedChartCreatePreviewKind');
  }
  if (
    expectedKind === 'scatterChart' &&
    data.plot_settings[0].scatter_style?.value !== scatterStyle
  )
    fail('UnsupportedChartCreatePreviewKind');
  if (expectedKind === 'radarChart' && data.plot_settings[0].radar_style?.value !== radarStyle)
    fail('UnsupportedChartCreatePreviewKind');
  if (expectedKind === 'bubbleChart') {
    const settings = data.plot_settings[0];
    if (
      settings.bubble_3d?.value !== false ||
      settings.bubble_scale?.value !== 100 ||
      settings.show_negative_bubbles?.value !== false ||
      settings.size_represents?.value !== 'area' ||
      data.view_3d !== null
    )
      fail('UnsupportedChartCreatePreviewKind');
  }
  if (
    expectedKind === 'areaChart' ||
    (scope === 'hwp5-chart-create-preview' && expectedKind === 'lineChart')
  ) {
    const settings = data.plot_settings[0];
    if (
      settings.grouping?.value !== expectedLineAreaGrouping ||
      settings.spatial !== null ||
      data.view_3d !== null
    )
      fail('UnsupportedChartCreatePreviewKind');
  }
  if (['bar3DChart', 'line3DChart', 'area3DChart'].includes(expectedKind)) {
    const settings = data.plot_settings[0];
    const view = data.view_3d;
    const bar = expectedKind === 'bar3DChart';
    if (
      (bar
        ? settings.direction?.value !==
            (expectedBar3D?.direction ?? (horizontalBar ? 'bar' : 'col')) ||
          settings.grouping?.value !== (expectedBar3D?.grouping ?? 'clustered') ||
          settings.spatial?.shape?.value !== 'box'
        : settings.direction !== null ||
          settings.grouping?.value !== expectedLineAreaGrouping ||
          settings.spatial?.shape !== null ||
          data.series_settings.some(
            (series) => series.marker !== null || series.smooth !== null,
          )) ||
      settings.spatial?.gap_depth?.value !== 150 ||
      !validAuthoredRightAngleView(view)
    )
      fail('UnsupportedChartCreatePreviewKind');
  }
  if (surfaceProfile) {
    const settings = data.plot_settings[0];
    const view = data.view_3d;
    if (
      settings.wireframe?.value !== surfaceProfile.wireframe ||
      settings.family_unparsed_children !== false ||
      settings.direction !== null ||
      settings.grouping !== null ||
      settings.spatial !== null ||
      (expectedKind === 'surface3DChart' ? !validAuthoredRightAngleView(view) : view !== null)
    )
      fail('UnsupportedChartCreatePreviewKind');
  }
  if (horizontalBar && expectedKind !== 'bar3DChart') {
    const settings = data.plot_settings[0];
    if (settings?.direction?.value !== 'bar' || settings.grouping?.value !== 'clustered')
      fail('UnsupportedChartCreatePreviewDirection');
  }
  // Canonical line and area literal edits require the witnessed grouping and default series styling.
  if (
    scope === 'hwp5-chart-literal-edit-preview' &&
    (expectedKind === 'lineChart' || expectedKind === 'areaChart')
  ) {
    const settings = data.plot_settings[0];
    if (
      settings?.grouping?.value !== expectedLineAreaGrouping ||
      settings.direction !== null ||
      settings.spatial !== null ||
      data.view_3d !== null ||
      data.point_settings.length !== 0 ||
      data.series_settings.some((s) => s.marker !== null || s.smooth !== null)
    )
      fail('UnsupportedChartLiteralEditProfile');
  }
  if (
    stackedBarProfile ||
    (scope === 'hwp5-chart-literal-edit-preview' && expectedKind === 'barChart')
  ) {
    const settings = data.plot_settings[0];
    if (
      settings?.direction?.value !==
        (stackedBarProfile?.bar_direction ?? (horizontalBar ? 'bar' : 'col')) ||
      settings.grouping?.value !== (stackedBarProfile?.grouping ?? 'clustered') ||
      settings.spatial !== null ||
      data.view_3d !== null ||
      data.point_settings.length !== 0
    )
      fail('UnsupportedChartLiteralEditProfile');
  }
  if (
    expectedKind === 'pieChart' ||
    expectedKind === 'pie3DChart' ||
    expectedKind === 'ofPieChart' ||
    expectedKind === 'doughnutChart'
  )
    checkedHwp5PiePreviewData(titled ? { ...data, rich_text: [] } : data, expectedKind, ofPieType);
  const primitives = chartPreviewPrimitives(data);
  if (primitives.state !== 'ready') fail(primitives.reason ?? 'ChartCreatePreviewUnavailable');
  if (expectedKind === 'bubbleChart' && primitives.missing_triples !== 0)
    fail('UnsupportedChartCreatePreviewKind');
  const canvas = createCanvas(width, height);
  if (!canvas) fail('ChartCreatePreviewRendererUnavailable');
  try {
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) fail('ChartCreatePreviewRendererUnavailable');
    context.clearRect(0, 0, width, height);
    if (!paintChartPreview(context, { x: 0, y: 0, width, height, primitives }, 0))
      fail('ChartCreatePreviewPaintFailed');
    live(current);
    const blob =
      typeof canvas.convertToBlob === 'function'
        ? await canvas.convertToBlob({ type: 'image/png' })
        : typeof canvas.toBlob === 'function'
          ? await new Promise((resolve, reject) =>
              canvas.toBlob(
                (value) =>
                  value ? resolve(value) : reject(Error('ChartCreatePreviewEncodeFailed')),
                'image/png',
              ),
            )
          : fail('ChartCreatePreviewEncoderUnavailable');
    live(current);
    if (!blob || blob.type !== 'image/png' || blob.size === 0 || blob.size > 8 * 1024 * 1024)
      fail('InvalidChartCreatePreviewPNG');
    const bytes = new Uint8Array(await blob.arrayBuffer());
    live(current);
    if (
      bytes.length < 33 ||
      bytes.length > 8 * 1024 * 1024 ||
      !signature.every((v, i) => bytes[i] === v)
    )
      fail('InvalidChartCreatePreviewPNG');
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (
      view.getUint32(8) !== 13 ||
      String.fromCharCode(...bytes.subarray(12, 16)) !== 'IHDR' ||
      view.getUint32(16) !== width ||
      view.getUint32(20) !== height
    )
      fail('InvalidChartCreatePreviewPNG');
    return Object.freeze({
      schemaVersion: 1,
      scope: payloadScope,
      executionAuthority: false,
      source_xml_sha256: Object.freeze([...preview.xml_sha256]),
      rendering: 'hwpjs-preview-approximation',
      warnings: Object.freeze([...(primitives.warnings ?? [])]),
      pixel_width: width,
      pixel_height: height,
      mime: 'image/png',
      bytes,
    });
  } finally {
    // Release the actual transient raster surface; never keep it in a document cache.
    canvas.width = canvas.height = 0;
  }
}

export function renderHwp5ChartCreatePreview(
  wire,
  size,
  host,
  profile = HWP5_CHART_CREATE_PROFILE,
  expectedTitle,
) {
  const grouped = hwp5ChartCreateGroupedProfile(profile);
  return renderPreview(
    wire,
    size,
    host,
    'hwp5-chart-create-preview',
    'hwp5-chart-create-preview-payload',
    profile === HWP5_COMBO_CHART_CREATE_PROFILE ? 'comboChart' : hwp5ChartCreateKind(profile),
    profile === HWP5_HORIZONTAL_BAR_CHART_CREATE_PROFILE ||
      profile === HWP5_BAR_3D_CHART_CREATE_PROFILE,
    {
      scatterStyle: hwp5ChartCreateScatterStyle(profile),
      radarStyle: hwp5ChartCreateRadarStyle(profile),
      ofPieType: hwp5ChartCreateOfPieType(profile),
      surfaceProfile: hwp5ChartCreateSurfaceProfile(profile),
      stackedBarProfile: hwp5ChartCreateStackedBarProfile(profile),
      expectedBar3D:
        grouped?.kind === 'bar3DChart'
          ? { direction: grouped.bar_direction, grouping: grouped.grouping }
          : undefined,
      expectedLineAreaGrouping: grouped?.kind !== 'bar3DChart' ? grouped?.grouping : undefined,
      expectedTitle,
    },
  );
}
export function renderHwp5ChartLiteralEditPreview(
  wire,
  host,
  profile = HWP5_CHART_LITERAL_BAR_PROFILE,
  expectedTitle,
  expectedRightValueAxisBounds,
) {
  if (!(wire instanceof Uint8Array) || !wire.byteLength || wire.byteLength > 16 * 1024 * 1024)
    throw Error('InvalidChartLiteralPreview');
  const p = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(wire));
  if (p.changed !== true || (p.profile ?? HWP5_CHART_LITERAL_BAR_PROFILE) !== profile)
    throw Error('InvalidChartLiteralPreview');
  return renderPreview(
    wire,
    { width: p.pixel_width, height: p.pixel_height },
    host,
    'hwp5-chart-literal-edit-preview',
    'hwp5-chart-literal-edit-preview-payload',
    hwp5ChartLiteralKind(profile),
    profile === HWP5_CHART_LITERAL_HORIZONTAL_BAR_PROFILE ||
      profile === HWP5_CHART_LITERAL_BAR_3D_PROFILE,
    {
      scatterStyle: hwp5ChartLiteralScatterStyle(profile),
      radarStyle: hwp5ChartLiteralRadarStyle(profile),
      ofPieType: hwp5ChartLiteralOfPieType(profile),
      surfaceProfile: hwp5ChartLiteralSurfaceProfile(profile),
      stackedBarProfile: hwp5ChartLiteralStackedBarProfile(profile),
      expectedTitle,
      expectedBar3D: hwp5ChartLiteralBar3DProfile(profile),
      expectedLineAreaGrouping: hwp5ChartLiteralLineAreaProfile(profile)?.grouping,
      expectedRightValueAxisBounds,
    },
  );
}

export function renderHwp5ChartSeriesStructurePreview(
  wire,
  size,
  host,
  expectedSeriesProfile = HWP5_CHART_LITERAL_COMBO_PROFILE,
) {
  const expectedKind =
    expectedSeriesProfile === HWP5_CHART_LITERAL_COMBO_PROFILE
      ? 'comboChart'
      : hwp5ChartSeriesSingletonKind(expectedSeriesProfile);
  if (!expectedKind) fail('UnsupportedChartCreatePreviewKind');
  return renderPreview(
    wire,
    size,
    host,
    'hwp5-chart-series-structure-preview',
    'hwp5-chart-series-structure-preview-payload',
    expectedKind,
    expectedSeriesProfile === HWP5_CHART_LITERAL_HORIZONTAL_BAR_PROFILE ||
      expectedSeriesProfile === HWP5_CHART_LITERAL_BAR_3D_PROFILE,
    {
      expectedSeriesProfile,
      stackedBarProfile: hwp5ChartLiteralStackedBarProfile(expectedSeriesProfile),
      radarStyle: hwp5ChartLiteralRadarStyle(expectedSeriesProfile),
      scatterStyle: hwp5ChartLiteralScatterStyle(expectedSeriesProfile),
      surfaceProfile: hwp5ChartLiteralSurfaceProfile(expectedSeriesProfile),
    },
  );
}

export function renderHwp5ChartCategoryStructurePreview(wire, size, host, profile) {
  return renderPreview(
    wire,
    size,
    host,
    'hwp5-chart-category-structure-preview',
    'hwp5-chart-category-structure-preview-payload',
    hwp5ChartLiteralKind(profile),
    profile === HWP5_CHART_LITERAL_HORIZONTAL_BAR_PROFILE ||
      profile === HWP5_CHART_LITERAL_BAR_3D_PROFILE,
    {
      expectedSeriesProfile: profile,
      radarStyle: hwp5ChartLiteralRadarStyle(profile),
      ofPieType: hwp5ChartLiteralOfPieType(profile),
      surfaceProfile: hwp5ChartLiteralSurfaceProfile(profile),
      stackedBarProfile: hwp5ChartLiteralStackedBarProfile(profile),
    },
  );
}

export function renderHwp5ChartPointStructurePreview(wire, size, host, profile) {
  return renderPreview(
    wire,
    size,
    host,
    'hwp5-chart-point-structure-preview',
    'hwp5-chart-point-structure-preview-payload',
    hwp5ChartLiteralKind(profile),
    false,
    {
      expectedSeriesProfile: profile,
      scatterStyle: hwp5ChartLiteralScatterStyle(profile),
    },
  );
}
