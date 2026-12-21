import { checkedHwp5PieValues, checkedHwp5SplitPieValues } from './hwp5-chart-pie-create.mjs';
import { HWP5_CHART_CREATE_ABI, HWP5_CHART_CREATE_COMBO_ABI } from './abi-schema.mjs';
import { inlineInsertRecord } from './hwpx-inline-object-record.mjs';
import {
  checkedChartCreateOptions,
  chartCreateWireData,
  checkedHwpxChartCreateTitle,
} from './hwpx-inline-object-insert.mjs';
import { applyNativeEdit } from './native-edit-outcome.mjs';
import { renderHwp5ChartCreatePreview } from '../web/preview/hwp5-chart-create-preview.mjs';

import {
  hwp5ChartCreateKind,
  HWP5_COMBO_CHART_CREATE_PROFILE,
  hwp5ChartCreateSurfaceProfile,
  hwp5ChartCreateGroupedProfile,
  hwp5ChartCreateStackedBarProfile,
  hwp5ChartCreateOfPieType,
  HWP5_HORIZONTAL_BAR_CHART_CREATE_PROFILE,
  HWP5_COLUMN_3D_CHART_CREATE_PROFILE,
  HWP5_BAR_3D_CHART_CREATE_PROFILE,
  hwp5ChartCreateScatterStyle,
  hwp5ChartCreateRadarStyle,
  HWP5_BUBBLE_CHART_CREATE_PROFILE,
  HWP5_STOCK_HLC_CHART_CREATE_PROFILE,
  HWP5_STOCK_OHLC_CHART_CREATE_PROFILE,
  isHwp5ChartCreateProfileVersion,
  supportsHwp5ChartCreateProfile,
} from './hwp5-chart-create-profiles.mjs';

export {
  HWP5_CHART_CREATE_PROFILE,
  HWP5_COMBO_CHART_CREATE_PROFILE,
} from './hwp5-chart-create-profiles.mjs';
const structuredChartProfiles = Object.freeze({
  [HWP5_COLUMN_3D_CHART_CREATE_PROFILE]: Object.freeze({
    kind: 'bar3DChart',
    bar_direction: 'col',
    grouping: 'clustered',
  }),
  [HWP5_BAR_3D_CHART_CREATE_PROFILE]: Object.freeze({
    kind: 'bar3DChart',
    bar_direction: 'bar',
    grouping: 'clustered',
  }),
  [HWP5_BUBBLE_CHART_CREATE_PROFILE]: Object.freeze({ kind: 'bubbleChart' }),
  [HWP5_STOCK_HLC_CHART_CREATE_PROFILE]: Object.freeze({
    kind: 'stockChart',
    stock_layout: 'highLowClose',
  }),
  [HWP5_STOCK_OHLC_CHART_CREATE_PROFILE]: Object.freeze({
    kind: 'stockChart',
    stock_layout: 'openHighLowClose',
  }),
});
function structuredChartProfile(profile) {
  const grouped = hwp5ChartCreateGroupedProfile(profile);
  if (grouped) return grouped;
  const stacked = hwp5ChartCreateStackedBarProfile(profile);
  if (stacked) return stacked;
  const surface = hwp5ChartCreateSurfaceProfile(profile);
  if (surface) return surface;
  const of_pie_type = hwp5ChartCreateOfPieType(profile);
  if (of_pie_type) return { kind: 'ofPieChart', of_pie_type };
  const radar_style = hwp5ChartCreateRadarStyle(profile);
  if (radar_style) return { kind: 'radarChart', radar_style };
  const scatter_style = hwp5ChartCreateScatterStyle(profile);
  return scatter_style ? { kind: 'scatterChart', scatter_style } : structuredChartProfiles[profile];
}
const encoder = new TextEncoder();
const integer = (value, min, max) => {
  if (!Number.isSafeInteger(value) || Object.is(value, -0) || value < min || value > max)
    throw Error('InvalidHwp5ChartCreateInteger');
  return value;
};
export function checkedHwp5ChartCreateOptions(input) {
  const p = inlineInsertRecord(input, [
    'profile',
    'width',
    'height',
    'categories',
    'series',
    'preview',
    ...(Object.getOwnPropertyDescriptor(input ?? {}, 'profile')?.value ===
    HWP5_COMBO_CHART_CREATE_PROFILE
      ? ['combo']
      : []),
    ...(Object.hasOwn(input ?? {}, 'title') ? ['title'] : []),
  ]);
  const combination = p.profile === HWP5_COMBO_CHART_CREATE_PROFILE;
  const kind = combination ? null : hwp5ChartCreateKind(p.profile);
  const chart = structuredChartProfile(p.profile);
  const xyChart = kind === 'scatterChart' || kind === 'bubbleChart';
  const circular =
    kind === 'pieChart' ||
    kind === 'pie3DChart' ||
    kind === 'doughnutChart' ||
    kind === 'ofPieChart';
  const standard =
    !chart && ['lineChart', 'areaChart', 'line3DChart', 'area3DChart'].includes(kind);
  const values = checkedChartCreateOptions({
    width: p.width,
    height: p.height,
    categories: p.categories,
    series: p.series,
    ...(combination ? { combo: p.combo } : {}),
    ...(standard ? { chart: { kind, grouping: 'standard' } } : {}),
    ...(circular ? { chart: { kind } } : {}),
    ...(chart ? { chart } : {}),
    ...(p.profile === HWP5_HORIZONTAL_BAR_CHART_CREATE_PROFILE
      ? { chart: { kind, bar_direction: 'bar', grouping: 'clustered' } }
      : {}),
  });
  if (
    (chart?.scatter_style === 'line' || chart?.scatter_style === 'smooth') &&
    values.series.some((series) => series.values.length < 2)
  )
    throw Error('InvalidChartScatterPointCount');
  if (combination && values.categories.length < 2) throw Error('InvalidChartLineCategoryCount');
  if (kind === 'radarChart' && values.categories.length < 3)
    throw Error('InvalidChartRadarCategoryCount');
  if (circular) {
    if (kind !== 'doughnutChart' && values.series.length !== 1)
      throw Error('InvalidChartCreateShape');
    if (kind === 'ofPieChart') checkedHwp5SplitPieValues(values.series[0].values);
    else for (const row of values.series) checkedHwp5PieValues(row.values);
  }
  if ((kind === 'lineChart' || kind === 'line3DChart') && values.categories.length < 2)
    throw Error('InvalidChartLineCategoryCount');
  if ((kind === 'areaChart' || kind === 'area3DChart') && values.categories.length < 2)
    throw Error('InvalidChartAreaCategoryCount');
  const preview = inlineInsertRecord(p.preview, ['width', 'height']);
  const width = integer(preview.width, 64, 2048),
    height = integer(preview.height, 64, 2048);
  if (width * height > 4 * 1024 * 1024) throw Error('ChartCreatePreviewPixelLimit');
  const aspectMatches =
    values.width >= values.height
      ? height === Math.floor((width * values.height + Math.floor(values.width / 2)) / values.width)
      : width ===
        Math.floor((height * values.width + Math.floor(values.height / 2)) / values.height);
  if (!aspectMatches) throw Error('InvalidHwp5ChartPreviewAspect');
  return Object.freeze({
    width: values.width,
    height: values.height,
    profile: p.profile,
    ...(Object.hasOwn(p, 'title') ? { title: checkedHwpxChartCreateTitle(p.title) } : {}),
    preview: Object.freeze({ width, height }),
    categories: Object.freeze([...values.categories]),
    ...(combination
      ? {
          combo: Object.freeze(
            values.combo.secondary_axis
              ? { secondary_axis: Object.freeze(values.combo.secondary_axis) }
              : {},
          ),
        }
      : {}),
    series: Object.freeze(
      values.series.map((s) =>
        Object.freeze({
          name: s.name,
          ...(combination ? { family: s.family, value_axis: s.value_axis } : {}),
          values: Object.freeze([...s.values]),
          ...(xyChart ? { x_values: Object.freeze([...s.x_values]) } : {}),
          ...(kind === 'bubbleChart' ? { bubble_sizes: Object.freeze([...s.bubble_sizes]) } : {}),
          ...(kind === 'stockChart' ? { stock_role: s.stock_role } : {}),
        }),
      ),
    ),
  });
}
const bytesFor = (value, limit) => {
  const bytes = encoder.encode(JSON.stringify(value));
  if (bytes.length === 0 || bytes.length > limit) throw Error('LimitExceeded');
  return bytes;
};
const equal = (left, right) => left.length === right.length && left.every((v, i) => v === right[i]);

/** A scoped current reference and trusted Canvas host are required. The actual
 * shared model painter always runs here; callers cannot substitute PNG payloads.
 * Native repeats owner/epoch/source/hash/image checks before atomic publication.
 */
export function createHwp5ChartCreateApi({
  wasm,
  memory,
  ready,
  check,
  encode,
  copyCurrentText,
  output,
  u32,
}) {
  const profileVersion = () => {
    check();
    try {
      ready();
    } catch {
      return 0;
    }
    for (const [name, signature] of Object.entries(HWP5_CHART_CREATE_ABI))
      if (typeof wasm[name] !== 'function' || wasm[name].length !== signature.params.length)
        return 0;
    const version = wasm.hwp5_edit_chart_create_profile_version();
    return isHwp5ChartCreateProfileVersion(version) ? version : 0;
  };
  const comboVersion = () => {
    if (!profileVersion()) return 0;
    const query = wasm.hwp5_edit_chart_create_combo_version;
    const signature = HWP5_CHART_CREATE_COMBO_ABI.hwp5_edit_chart_create_combo_version;
    return typeof query === 'function' && query.length === signature.params.length && query() === 1
      ? 1
      : 0;
  };
  const titleVersion = () => {
    if (!profileVersion()) return 0;
    const query = wasm.hwp5_edit_chart_create_title_version;
    try {
      return typeof query === 'function' && query.length === 0 && query() === 1 ? 1 : 0;
    } catch {
      return 0;
    }
  };
  const versionOne = (query) => {
    try {
      return typeof query === 'function' && query.length === 0 && query() === 1;
    } catch {
      return false;
    }
  };
  const supportsCellChartInsertionAbi = () => versionOne(wasm.hwp5_edit_cell_chart_insert_version);
  const supportsProfile = (version, { profile, series }) =>
    profile === HWP5_COMBO_CHART_CREATE_PROFILE
      ? comboVersion() === 1
      : supportsHwp5ChartCreateProfile(version, profile, series.length);
  const prepare = (input) => {
    ready();
    const version = profileVersion();
    if (!version) throw Error('InlineObjectInsertionUnavailable');
    const { reference, start, ...raw } = inlineInsertRecord(input, [
      'reference',
      'start',
      'profile',
      'width',
      'height',
      'categories',
      'series',
      'preview',
      ...(Object.getOwnPropertyDescriptor(input ?? {}, 'profile')?.value ===
      HWP5_COMBO_CHART_CREATE_PROFILE
        ? ['combo']
        : []),
      ...(Object.hasOwn(input ?? {}, 'title') ? ['title'] : []),
    ]);
    if (Object.hasOwn(raw, 'title') && titleVersion() !== 1)
      throw Error('ChartCreateTitleUnavailable');
    // encode owns the editor-scope fence; do not rebuild/strip the reference.
    const referenceBytes = encode(reference).slice();
    if (
      !['original', 'generated'].includes(reference.kind) &&
      !(reference.kind === 'cell' && supportsCellChartInsertionAbi())
    )
      throw Error('UnsupportedChartInsertOwner');
    const unit = u32(start, 'start');
    const options = checkedHwp5ChartCreateOptions(raw);
    if (!supportsProfile(version, options)) throw Error('UnsupportedChartCreateProfile');
    const expected = copyCurrentText(reference).slice();
    if (expected.length > 1024 * 1024) throw Error('ChartCreateExpectedTextLimit');
    const chart = structuredChartProfile(options.profile);
    const data = chartCreateWireData(chart ? { ...options, chart } : options);
    const request = bytesFor(
      {
        start: unit,
        profile: options.profile,
        data,
        ...(options.title === undefined ? {} : { title: options.title }),
      },
      4 * 1024 * 1024,
    );
    const wire = memory.withBytes(referenceBytes, (refPtr, refSize) =>
      memory.withBytes(request, (ptr, size) =>
        output(() => wasm.hwp5_edit_chart_create_preview(refPtr, refSize, ptr, size)).bytes.slice(),
      ),
    );
    return { reference, referenceBytes, unit, options, expected, data, wire };
  };
  return {
    supportsChartCreationAbi() {
      return profileVersion() !== 0;
    },
    supportsCellChartInsertionAbi,
    supportsMergedCellChartInsertionAbi() {
      return (
        supportsCellChartInsertionAbi() &&
        versionOne(wasm.hwp5_edit_merged_cell_chart_insert_version)
      );
    },
    chartCreateComboVersion: comboVersion,
    chartCreateTitleVersion: titleVersion,
    chartCreateProfileVersion() {
      return profileVersion();
    },
    chartCreatePreview(input) {
      return prepare(input).wire.slice();
    },
    async createChart(input, renderer) {
      ready();
      if (!profileVersion()) throw Error('InlineObjectInsertionUnavailable');
      if (!renderer || typeof renderer.createCanvas !== 'function')
        throw Error('ChartCreatePreviewRendererUnavailable');
      const { reference, referenceBytes, unit, options, expected, data, wire } = prepare(input);
      const current = () => {
        try {
          ready();
          return (
            supportsProfile(profileVersion(), options) &&
            (options.title === undefined || titleVersion() === 1) &&
            (!renderer.current || renderer.current() === true) &&
            equal(expected, copyCurrentText(reference))
          );
        } catch {
          return false;
        }
      };
      const painted = await renderHwp5ChartCreatePreview(
        wire,
        options.preview,
        {
          createCanvas: renderer.createCanvas,
          current,
        },
        options.profile,
        options.title,
      );
      if (!current()) throw Error('StaleChartCreatePreview');
      const body = bytesFor(
        {
          start: unit,
          profile: options.profile,
          width: options.width,
          height: options.height,
          expected_text_utf16le: [...expected],
          data,
          ...(options.title === undefined ? {} : { title: options.title }),
          source_xml_sha256: painted.source_xml_sha256,
          pixel_width: painted.pixel_width,
          pixel_height: painted.pixel_height,
        },
        16 * 1024 * 1024,
      );
      let outcome;
      try {
        return memory.withBytes(referenceBytes, (refPtr, refSize) =>
          memory.withBytes(painted.bytes, (imagePtr, imageSize) => {
            outcome = applyNativeEdit(
              memory,
              body,
              (ptr, size) =>
                wasm.hwp5_edit_create_chart_current(
                  refPtr,
                  refSize,
                  ptr,
                  size,
                  imagePtr,
                  imageSize,
                ),
              'InvalidHwp5ChartCreateResult',
            );
            return {
              ...outcome,
              chartPreviewWarnings: painted.warnings,
              chartPreviewRendering: painted.rendering,
            };
          }),
        );
      } catch (error) {
        if (!outcome) throw error;
        return { ...outcome, cleanupError: error?.message || String(error), refreshRequired: true };
      }
    },
  };
}
