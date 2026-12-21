import { checkedHwpxChartCreateTitle } from './hwpx-inline-object-insert.mjs';
import { checkedHwp5RightValueAxisBounds } from './hwp5-chart-right-value-axis.mjs';
import { parseChartDecimal } from './chart-create-decimal.mjs';
import { checkedHwp5PieLiteralEdits } from './hwp5-chart-pie-literal.mjs';
import { HWP5_CHART_LITERAL_EDIT_ABI } from './abi-schema.mjs';
import { inlineInsertRecord } from './hwpx-inline-object-record.mjs';
import { applyNativeEdit } from './native-edit-outcome.mjs';
import { renderHwp5ChartLiteralEditPreview } from '../web/preview/hwp5-chart-create-preview.mjs';
import {
  supportsHwp5ChartLiteralProfile,
  hwp5ChartSeriesRenameVersion,
  hwp5ChartTitleReplaceVersion,
  hwp5ChartTitlePresenceVersion,
  hwp5ChartRightValueAxisBoundsVersion,
  hwp5ChartKindEditVersion,
  hwp5ChartKind3DEditVersion,
  hwp5ChartGroupedKindEditVersion,
  hwp5ChartDoughnutRingsEditVersion,
  HWP5_CHART_LITERAL_DOUGHNUT_PROFILE,
  HWP5_CHART_LITERAL_LINE_3D_PROFILE,
  HWP5_CHART_LITERAL_AREA_3D_PROFILE,
  hwp5ChartBarDirectionEditVersion,
  hwp5ChartBarGroupingEditVersion,
  hwp5ChartLineAreaGroupingEditVersion,
  hwp5ChartLiteralLineAreaProfile,
  HWP5_CHART_LITERAL_HORIZONTAL_BAR_PROFILE,
  hwp5ChartLiteralBar3DProfile,
  hwp5ChartBar3DGroupingEditVersion,
  HWP5_CHART_LITERAL_STACKED_COLUMN_PROFILE,
  HWP5_CHART_LITERAL_STACKED_BAR_PROFILE,
  HWP5_CHART_LITERAL_PERCENT_STACKED_COLUMN_PROFILE,
  HWP5_CHART_LITERAL_PERCENT_STACKED_BAR_PROFILE,
  HWP5_CHART_LITERAL_LINE_PROFILE,
  HWP5_CHART_LITERAL_AREA_PROFILE,
  HWP5_CHART_LITERAL_BAR_PROFILE,
  HWP5_CHART_LITERAL_COMBO_PROFILE,
  HWP5_CHART_LITERAL_BUBBLE_PROFILE,
  isHwp5CoordinateLiteralProfile,
  isHwp5CircularLiteralProfile,
} from './hwp5-chart-literal-profiles.mjs';
const encoder = new TextEncoder();
const maxWire = 16 * 1024 * 1024;
const jsonBytes = (value) => {
  const bytes = encoder.encode(JSON.stringify(value));
  if (!bytes.length || bytes.length > maxWire) throw Error('ChartLiteralEditWireLimit');
  return bytes;
};
const parse = (bytes) => {
  if (!(bytes instanceof Uint8Array) || !bytes.length || bytes.length > maxWire)
    throw Error('InvalidChartLiteralReply');
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
};
const freeze = (v) => {
  if (v && typeof v === 'object') {
    for (const x of Object.values(v)) freeze(x);
    Object.freeze(v);
  }
  return v;
};
function coordinateText(value, nonnegative = false) {
  const parsed = parseChartDecimal(value);
  if ((nonnegative && parsed.negative) || !Number.isFinite(Number(value)))
    throw Error('InvalidChartNumber');
  return value;
}
export function checkedHwp5CoordinateLiterals(input, profile) {
  const bubble = profile === HWP5_CHART_LITERAL_BUBBLE_PROFILE;
  const literals = inlineInsertRecord(input, ['categories', 'series']);
  if (
    !Array.isArray(literals.categories) ||
    literals.categories.length !== 0 ||
    !Array.isArray(literals.series) ||
    !literals.series.length ||
    literals.series.length > 64
  )
    throw Error('InvalidChartLiteralData');
  let points = 0;
  const series = Array.from(literals.series, (item) => {
    // Native Series also serializes the unused fields as null.
    const fields = ['name', 'values', 'x_values'];
    const nativeSeries =
      item != null && Object.hasOwn(item, bubble ? 'stock_role' : 'bubble_sizes');
    if (bubble || nativeSeries) fields.push('bubble_sizes');
    if (nativeSeries) fields.push('stock_role');
    const row = inlineInsertRecord(item, fields);
    if (nativeSeries && (row.stock_role !== null || (!bubble && row.bubble_sizes !== null)))
      throw Error('InvalidChartLiteralData');
    if (
      typeof row.name !== 'string' ||
      /[\uD800-\uDFFF]/u.test(row.name) ||
      !Array.isArray(row.values) ||
      !Array.isArray(row.x_values) ||
      !row.values.length ||
      row.values.length > 4096 ||
      row.values.length !== row.x_values.length ||
      (bubble &&
        (!Array.isArray(row.bubble_sizes) || row.bubble_sizes.length !== row.values.length))
    )
      throw Error('InvalidChartLiteralData');
    points += row.values.length * (bubble ? 3 : 2);
    if (points > 16384) throw Error('InvalidChartLiteralData');
    return Object.freeze({
      name: row.name,
      values: Object.freeze(Array.from(row.values, (value) => coordinateText(value))),
      x_values: Object.freeze(Array.from(row.x_values, (value) => coordinateText(value))),
      ...(bubble
        ? {
            bubble_sizes: Object.freeze(
              Array.from(row.bubble_sizes, (value) => coordinateText(value, true)),
            ),
          }
        : {}),
    });
  });
  return Object.freeze({ categories: Object.freeze([]), series: Object.freeze(series) });
}
const chartKindProfiles = Object.freeze({
  lineChart: {
    profile: HWP5_CHART_LITERAL_LINE_PROFILE,
    version: hwp5ChartKindEditVersion,
    dimension: 2,
  },
  areaChart: {
    profile: HWP5_CHART_LITERAL_AREA_PROFILE,
    version: hwp5ChartKindEditVersion,
    dimension: 2,
  },
  line3DChart: {
    profile: HWP5_CHART_LITERAL_LINE_3D_PROFILE,
    version: hwp5ChartKind3DEditVersion,
    dimension: 3,
  },
  area3DChart: {
    profile: HWP5_CHART_LITERAL_AREA_3D_PROFILE,
    version: hwp5ChartKind3DEditVersion,
    dimension: 3,
  },
});
export function hwp5ChartKindForProfile(profile, version = hwp5ChartGroupedKindEditVersion) {
  const lineArea = hwp5ChartLiteralLineAreaProfile(profile);
  if (!lineArea) return undefined;
  const minimum =
    lineArea.grouping === 'standard'
      ? chartKindProfiles[lineArea.kind].version
      : hwp5ChartGroupedKindEditVersion;
  return version >= minimum ? lineArea.kind : undefined;
}
const barGroupingProfiles = Object.freeze({
  clustered: {
    col: HWP5_CHART_LITERAL_BAR_PROFILE,
    bar: HWP5_CHART_LITERAL_HORIZONTAL_BAR_PROFILE,
  },
  stacked: {
    col: HWP5_CHART_LITERAL_STACKED_COLUMN_PROFILE,
    bar: HWP5_CHART_LITERAL_STACKED_BAR_PROFILE,
  },
  percentStacked: {
    col: HWP5_CHART_LITERAL_PERCENT_STACKED_COLUMN_PROFILE,
    bar: HWP5_CHART_LITERAL_PERCENT_STACKED_BAR_PROFILE,
  },
});
const barGroupings = new Map();
const barDirectionProfiles = new Map();
for (const [grouping, pair] of Object.entries(barGroupingProfiles)) {
  barGroupings.set(pair.col, grouping);
  barGroupings.set(pair.bar, grouping);
  barDirectionProfiles.set(pair.col, pair);
  barDirectionProfiles.set(pair.bar, pair);
}
export function hwp5BarGroupingForProfile(profile, version = hwp5ChartBar3DGroupingEditVersion) {
  if (version < hwp5ChartBarGroupingEditVersion) return undefined;
  return (
    barGroupings.get(profile) ??
    (version >= hwp5ChartBar3DGroupingEditVersion
      ? hwp5ChartLiteralBar3DProfile(profile)?.grouping
      : undefined)
  );
}
export function hwp5BarDirectionForProfile(profile) {
  const bar3D = hwp5ChartLiteralBar3DProfile(profile);
  if (bar3D) return bar3D.direction;
  const pair = barDirectionProfiles.get(profile);
  return pair && (profile === pair.col ? 'col' : 'bar');
}

export function hwp5LineAreaGroupingForProfile(profile) {
  return hwp5ChartLiteralLineAreaProfile(profile)?.grouping;
}
const editIndices = {
  line_area_grouping: [],
  bar_direction: [],
  bar_grouping: [],
  chart_kind: [],
  category: ['category'],
  value: ['series', 'category'],
  series_name: ['series'],
  coordinate: ['series', 'point'],
  chart_title: [],
  right_value_axis_bounds: [],
};
export function captureHwp5LiteralEdits(input) {
  return captureLiteralEdits(input);
}
export function checkedHwp5LiteralEdits(
  input,
  profile,
  literals,
  seriesRenameAvailable = false,
  chartTitle,
  chartTitleCanChangePresence = false,
  rightValueAxisBounds,
  chartKind,
  barDirection,
  barGrouping,
  lineAreaGrouping,
) {
  return captureLiteralEdits(input, {
    profile,
    literals,
    seriesRenameAvailable,
    chartTitle,
    chartTitleCanChangePresence,
    rightValueAxisBounds,
    chartKind,
    barDirection,
    barGrouping,
    lineAreaGrouping,
  });
}
function captureLiteralEdits(input, target) {
  if (!Array.isArray(input) || input.length > 20480) throw Error('InvalidChartLiteralEdits');
  const keys = new Set();
  let budget = 4 * 1024 * 1024;
  return Array.from(input, (edit) => {
    const e = inlineInsertRecord(edit, Object.keys(edit));
    const [kind] = Object.keys(e);
    const coordinate = kind === 'coordinate';
    const rename = kind === 'series_name';
    const title = kind === 'chart_title';
    const kindChange = kind === 'chart_kind';
    const directionChange = kind === 'bar_direction';
    const groupingChange = kind === 'bar_grouping';
    const lineAreaGroupingChange = kind === 'line_area_grouping';
    const axisBounds = kind === 'right_value_axis_bounds';
    const { profile, literals } = target ?? {};
    if (
      Object.keys(e).length !== 1 ||
      !Object.hasOwn(editIndices, kind) ||
      (title ||
      axisBounds ||
      kindChange ||
      directionChange ||
      groupingChange ||
      lineAreaGroupingChange
        ? !target || input.length !== 1
        : rename
          ? input.length !== 1 || (target && !target.seriesRenameAvailable)
          : target && coordinate !== isHwp5CoordinateLiteralProfile(profile))
    )
      throw Error('InvalidChartLiteralEdits');
    const indices = editIndices[kind];
    const raw = inlineInsertRecord(e[kind], [
      ...indices,
      'expected',
      'value',
      ...(coordinate ? ['axis'] : []),
    ]);
    if (lineAreaGroupingChange) {
      const lineArea = hwp5ChartLiteralLineAreaProfile(profile);
      if (!lineArea || target.lineAreaGrouping !== lineArea.grouping)
        throw Error('UnsupportedChartLineAreaGroupingEdit');
      if (raw.expected !== lineArea.grouping) throw Error('ChartLineAreaGroupingExpectedMismatch');
      if (typeof raw.value !== 'string' || !Object.hasOwn(lineArea.profiles, raw.value))
        throw Error('InvalidChartLineAreaGroupingEdit');
      return { line_area_grouping: raw };
    }
    if (groupingChange) {
      if (!target.barGrouping || target.barGrouping !== hwp5BarGroupingForProfile(profile))
        throw Error('UnsupportedChartBarGroupingEdit');
      if (raw.expected !== target.barGrouping) throw Error('ChartBarGroupingExpectedMismatch');
      if (typeof raw.value !== 'string' || !Object.hasOwn(barGroupingProfiles, raw.value))
        throw Error('InvalidChartBarGroupingEdit');
      return { bar_grouping: raw };
    }
    if (directionChange) {
      if (!target.barDirection || target.barDirection !== hwp5BarDirectionForProfile(profile))
        throw Error('UnsupportedChartBarDirectionEdit');
      if (raw.expected !== target.barDirection) throw Error('ChartBarDirectionExpectedMismatch');
      if (raw.value !== 'col' && raw.value !== 'bar') throw Error('InvalidChartBarDirectionEdit');
      return { bar_direction: raw };
    }
    if (kindChange) {
      if (!target.chartKind || target.chartKind !== hwp5ChartKindForProfile(profile))
        throw Error('UnsupportedChartKindEdit');
      if (raw.expected !== target.chartKind) throw Error('ChartKindExpectedMismatch');
      if (typeof raw.value !== 'string' || !Object.hasOwn(chartKindProfiles, raw.value))
        throw Error('InvalidChartKindEdit');
      if (chartKindProfiles[raw.value].dimension !== chartKindProfiles[raw.expected].dimension)
        throw Error('InvalidChartKindDimension');
      return { chart_kind: raw };
    }
    if (axisBounds) {
      const before = target.rightValueAxisBounds;
      if (!before || profile !== HWP5_CHART_LITERAL_COMBO_PROFILE)
        throw Error('UnsupportedChartRightValueAxisBounds');
      const expected = checkedHwp5RightValueAxisBounds(raw.expected);
      const value = checkedHwp5RightValueAxisBounds(raw.value);
      if (expected.min !== before.min || expected.max !== before.max)
        throw Error('ChartRightValueAxisBoundsExpectedMismatch');
      return { right_value_axis_bounds: { expected, value } };
    }
    if (title) {
      const supportsPresence = target.chartTitleCanChangePresence === true;
      if (raw.expected !== null || !supportsPresence) checkedHwpxChartCreateTitle(raw.expected);
      if (raw.value !== null || !supportsPresence) checkedHwpxChartCreateTitle(raw.value);
      if (
        typeof target.chartTitle !== 'string' &&
        !(supportsPresence && target.chartTitle === null)
      )
        throw Error('ChartTitleReplacementUnavailable');
      if (raw.expected !== target.chartTitle) throw Error('ChartTitleExpectedMismatch');
      return { chart_title: raw };
    }
    for (const key of indices)
      if (!Number.isSafeInteger(raw[key]) || raw[key] < 0 || Object.is(raw[key], -0))
        throw Error('InvalidChartLiteralEdits');
    for (const key of ['expected', 'value']) {
      if (typeof raw[key] !== 'string' || /[\uD800-\uDFFF]/u.test(raw[key]))
        throw Error('InvalidChartLiteralEdits');
      // eslint-disable-next-line no-control-regex -- XML 1.0 excludes these characters.
      if (rename && /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/u.test(raw[key]))
        throw Error('InvalidChartSeriesName');
      const bytes = encoder.encode(raw[key]).length;
      if (bytes > (kind === 'category' || rename ? 4096 : 128) || bytes > budget)
        throw Error('ChartLiteralEditValueLimit');
      budget -= bytes;
    }
    if (rename) {
      if (raw.series > 0xffffffff) throw Error('InvalidChartSeriesAddress');
      if (target && literals?.series?.[raw.series]?.name !== raw.expected)
        throw Error('InvalidChartSeriesAddress');
    }
    if (coordinate) {
      const size = raw.axis === 'size';
      if (
        raw.axis !== 'x' &&
        raw.axis !== 'y' &&
        !(size && (!target || profile === HWP5_CHART_LITERAL_BUBBLE_PROFILE))
      )
        throw Error('InvalidChartLiteralEdits');
      const series = literals?.series?.[raw.series];
      const values = size
        ? series?.bubble_sizes
        : raw.axis === 'x'
          ? series?.x_values
          : series?.values;
      if (target && (!values || raw.point >= values.length || values[raw.point] !== raw.expected))
        throw Error('InvalidChartCoordinateAddress');
      coordinateText(raw.value, size);
    }
    const id = JSON.stringify([kind, raw.axis, ...indices.map((key) => raw[key])]);
    if (keys.has(id)) throw Error('DuplicateChartLiteralEdit');
    keys.add(id);
    return { [kind]: raw };
  });
}
/** Private captures only. No caller PNG, rendered metadata, painter callback or trusted flag. */
export function createHwp5ChartLiteralEditApi({
  wasm,
  memory,
  check,
  output,
  u32,
  canvasProvider,
}) {
  const captures = new WeakMap();
  const supported = () => {
    check();
    return (
      Object.entries(HWP5_CHART_LITERAL_EDIT_ABI).every(
        ([name, sig]) =>
          typeof wasm[name] === 'function' && wasm[name].length === sig.params.length,
      ) &&
      supportsHwp5ChartLiteralProfile(
        wasm.hwp5_edit_chart_literal_edit_profile_version(),
        HWP5_CHART_LITERAL_BAR_PROFILE,
        HWP5_CHART_LITERAL_COMBO_PROFILE,
      )
    );
  };
  const cellDataSupported = () => {
    if (!supported()) return false;
    try {
      const version = wasm.hwp5_edit_cell_chart_data_version;
      return typeof version === 'function' && version.length === 0 && version() === 1;
    } catch {
      return false;
    }
  };
  function supportsCellEdit(name, requiredProfile) {
    if (!cellDataSupported()) return false;
    try {
      const version = wasm[name];
      return (
        typeof version === 'function' &&
        version.length === 0 &&
        version() === 1 &&
        wasm.hwp5_edit_chart_literal_edit_profile_version() >= requiredProfile
      );
    } catch {
      return false;
    }
  }
  const query = (section, controlNode) => {
    if (!supported()) throw Error('Hwp5ChartLiteralEditUnavailable');
    const lease = parse(
      output(() =>
        wasm.hwp5_edit_chart_literal_edit_lease(
          u32(section, 'section'),
          u32(controlNode, 'controlNode'),
        ),
      ).bytes,
    );
    if (
      lease.schemaVersion !== 1 ||
      lease.scope !== 'hwp5-chart-literal-edit-lease' ||
      lease.executionAuthority !== false ||
      !supportsHwp5ChartLiteralProfile(
        wasm.hwp5_edit_chart_literal_edit_profile_version(),
        lease.witness?.profile,
      ) ||
      !lease.literals ||
      (isHwp5CircularLiteralProfile(lease.witness.profile) &&
        (!Array.isArray(lease.literals.series) ||
          !lease.literals.series.length ||
          lease.literals.series.length > 64 ||
          (lease.literals.series.length > 1 &&
            (lease.witness.profile !== HWP5_CHART_LITERAL_DOUGHNUT_PROFILE ||
              wasm.hwp5_edit_chart_literal_edit_profile_version() <
                hwp5ChartDoughnutRingsEditVersion)))) ||
      !lease.limits
    )
      throw Error('InvalidChartLiteralLease');
    if (isHwp5CoordinateLiteralProfile(lease.witness.profile))
      lease.literals = checkedHwp5CoordinateLiterals(lease.literals, lease.witness.profile);
    if (
      wasm.hwp5_edit_chart_literal_edit_profile_version() >= hwp5ChartRightValueAxisBoundsVersion
    ) {
      if (!Object.hasOwn(lease, 'rightValueAxisBounds')) throw Error('InvalidChartLiteralLease');
      if (lease.rightValueAxisBounds !== null) {
        if (lease.witness.profile !== HWP5_CHART_LITERAL_COMBO_PROFILE)
          throw Error('InvalidChartLiteralLease');
        lease.rightValueAxisBounds = checkedHwp5RightValueAxisBounds(lease.rightValueAxisBounds);
      }
    }
    return lease;
  };
  const current = (capture) => {
    const own = captures.get(capture);
    if (!own) return false;
    try {
      const lease = query(capture.section, capture.controlNode);
      const version = wasm.hwp5_edit_chart_literal_edit_profile_version();
      const presence = version >= hwp5ChartTitlePresenceVersion;
      return (
        JSON.stringify(lease.witness) === own.stamp &&
        capture.lineAreaGrouping ===
          (version >= hwp5ChartLineAreaGroupingEditVersion
            ? hwp5LineAreaGroupingForProfile(lease.witness.profile)
            : undefined) &&
        capture.barGrouping === hwp5BarGroupingForProfile(lease.witness.profile, version) &&
        capture.barDirection ===
          (version >= hwp5ChartBarDirectionEditVersion
            ? hwp5BarDirectionForProfile(lease.witness.profile)
            : undefined) &&
        capture.chartKind === hwp5ChartKindForProfile(lease.witness.profile, version) &&
        (!Object.hasOwn(capture, 'chartTitle') ||
          (version >= hwp5ChartTitleReplaceVersion &&
            presence === (capture.chartTitleCanChangePresence === true) &&
            lease.chartTitle === capture.chartTitle)) &&
        (!Object.hasOwn(capture, 'rightValueAxisBounds') ||
          (version >= hwp5ChartRightValueAxisBoundsVersion &&
            (lease.rightValueAxisBounds === null || capture.rightValueAxisBounds === null
              ? lease.rightValueAxisBounds === capture.rightValueAxisBounds
              : lease.rightValueAxisBounds.min === capture.rightValueAxisBounds.min &&
                lease.rightValueAxisBounds.max === capture.rightValueAxisBounds.max)))
      );
    } catch {
      return false;
    }
  };
  return {
    supportsHwp5ChartLiteralEditAbi: supported,
    supportsHwp5CellChartDataAbi: cellDataSupported,
    supportsHwp5CellChartTitleAbi() {
      return supportsCellEdit('hwp5_edit_cell_chart_title_version', hwp5ChartTitlePresenceVersion);
    },
    supportsHwp5CellChartDirectionAbi() {
      return supportsCellEdit(
        'hwp5_edit_cell_chart_direction_version',
        hwp5ChartBarDirectionEditVersion,
      );
    },
    supportsHwp5CellChartBarGroupingAbi() {
      return supportsCellEdit(
        'hwp5_edit_cell_chart_bar_grouping_version',
        hwp5ChartBar3DGroupingEditVersion,
      );
    },
    supportsHwp5CellChartSizeAbi() {
      return supportsCellEdit('hwp5_edit_cell_chart_size_version', 1);
    },
    supportsHwp5CellChartStructureAbi() {
      return supportsCellEdit('hwp5_edit_cell_chart_structure_version', 1);
    },
    supportsHwp5CellChartRightAxisAbi() {
      return supportsCellEdit(
        'hwp5_edit_cell_chart_right_axis_version',
        hwp5ChartRightValueAxisBoundsVersion,
      );
    },
    supportsHwp5CellChartLineAreaAbi() {
      return supportsCellEdit(
        'hwp5_edit_cell_chart_line_area_version',
        hwp5ChartGroupedKindEditVersion,
      );
    },
    captureHwp5ChartData(section, controlNode) {
      const lease = query(section, controlNode);
      const version = wasm.hwp5_edit_chart_literal_edit_profile_version();
      const chartKind = hwp5ChartKindForProfile(lease.witness.profile, version);
      const barDirection =
        version >= hwp5ChartBarDirectionEditVersion
          ? hwp5BarDirectionForProfile(lease.witness.profile)
          : undefined;
      const barGrouping = hwp5BarGroupingForProfile(lease.witness.profile, version);
      const lineAreaGrouping =
        version >= hwp5ChartLineAreaGroupingEditVersion
          ? hwp5LineAreaGroupingForProfile(lease.witness.profile)
          : undefined;
      const titleSupported = version >= hwp5ChartTitleReplaceVersion;
      if (titleSupported && !Object.hasOwn(lease, 'chartTitle'))
        throw Error('InvalidChartLiteralLease');
      const chartTitle =
        titleSupported && lease.chartTitle !== null
          ? checkedHwpxChartCreateTitle(lease.chartTitle)
          : null;
      const capture = freeze({
        section,
        controlNode,
        literals: structuredClone(lease.literals),
        historyRevision: lease.witness.historyRevision,
        profile: lease.witness.profile,
        ...(chartKind === undefined ? {} : { chartKind }),
        ...(barDirection === undefined ? {} : { barDirection }),
        ...(barGrouping === undefined ? {} : { barGrouping }),
        ...(lineAreaGrouping === undefined ? {} : { lineAreaGrouping }),
        ...(titleSupported ? { chartTitle } : {}),
        ...(version >= hwp5ChartRightValueAxisBoundsVersion
          ? { rightValueAxisBounds: lease.rightValueAxisBounds }
          : {}),
        ...(version >= hwp5ChartTitlePresenceVersion ? { chartTitleCanChangePresence: true } : {}),
        ...(version >= hwp5ChartSeriesRenameVersion ? { seriesRenameAvailable: true } : {}),
      });
      captures.set(capture, {
        witness: structuredClone(lease.witness),
        stamp: JSON.stringify(lease.witness),
      });
      return capture;
    },
    isHwp5ChartDataCurrent: current,
    async editHwp5ChartData(capture, edits) {
      if (arguments.length !== 2) throw Error('InvalidChartLiteralEditArguments');
      const own = captures.get(capture);
      if (!own || !current(capture)) throw Error('StaleChartLiteralCapture');
      const changes = checkedHwp5LiteralEdits(
        edits,
        own.witness.profile,
        capture.literals,
        capture.seriesRenameAvailable,
        capture.chartTitle,
        capture.chartTitleCanChangePresence,
        capture.rightValueAxisBounds,
        capture.chartKind,
        capture.barDirection,
        capture.barGrouping,
        capture.lineAreaGrouping,
      );
      const titleChange = changes[0]?.chart_title;
      const kindChange = changes[0]?.chart_kind;
      const directionChange = changes[0]?.bar_direction;
      const groupingChange = changes[0]?.bar_grouping;
      const lineAreaGroupingChange = changes[0]?.line_area_grouping;
      const structuralChange =
        kindChange ?? directionChange ?? groupingChange ?? lineAreaGroupingChange;
      const sourceBar3D = hwp5ChartLiteralBar3DProfile(own.witness.profile);
      const targetProfile = kindChange
        ? hwp5ChartLiteralLineAreaProfile(chartKindProfiles[kindChange.value].profile).profiles[
            hwp5ChartLiteralLineAreaProfile(own.witness.profile).grouping
          ]
        : directionChange
          ? (sourceBar3D?.pair ?? barDirectionProfiles.get(own.witness.profile))[
              directionChange.value
            ]
          : groupingChange
            ? (sourceBar3D?.profiles ?? barGroupingProfiles)[groupingChange.value][
                hwp5BarDirectionForProfile(own.witness.profile)
              ]
            : lineAreaGroupingChange
              ? hwp5ChartLiteralLineAreaProfile(own.witness.profile).profiles[
                  lineAreaGroupingChange.value
                ]
              : own.witness.profile;
      if (!titleChange && isHwp5CircularLiteralProfile(own.witness.profile))
        checkedHwp5PieLiteralEdits(capture.literals, changes, capture.profile);
      if (!changes.length) return { application: 'unapplied', nativeCode: 2, changed: false };
      const request = { schemaVersion: 1, witness: own.witness, edits: changes };
      const wire = memory.withBytes(jsonBytes(request), (ptr, len) =>
        output(() => wasm.hwp5_edit_chart_literal_edit_preview(ptr, len)).bytes.slice(),
      );
      if (!current(capture)) throw Error('StaleChartLiteralCapture');
      const preview = parse(wire);
      if (
        preview.schemaVersion !== 1 ||
        preview.scope !== 'hwp5-chart-literal-edit-preview' ||
        preview.executionAuthority !== false ||
        typeof preview.changed !== 'boolean' ||
        (preview.profile ?? HWP5_CHART_LITERAL_BAR_PROFILE) !== targetProfile ||
        (structuralChange &&
          preview.changed !== (structuralChange.expected !== structuralChange.value))
      )
        throw Error('InvalidChartLiteralPreview');
      let painted = null;
      if (preview.changed) {
        if (!canvasProvider && typeof globalThis.OffscreenCanvas !== 'function')
          throw Error('ChartLiteralRendererUnavailable');
        painted = await renderHwp5ChartLiteralEditPreview(
          wire,
          {
            current: () => current(capture),
            createCanvas: (width, height) =>
              canvasProvider
                ? canvasProvider.createCanvas(width, height)
                : new globalThis.OffscreenCanvas(width, height),
          },
          targetProfile,
          titleChange?.value,
          changes[0]?.right_value_axis_bounds?.value,
        );
      }
      if (!current(capture)) throw Error('StaleChartLiteralCapture');
      const rendered = painted
        ? {
            source_xml_sha256: painted.source_xml_sha256,
            pixel_width: painted.pixel_width,
            pixel_height: painted.pixel_height,
          }
        : null;
      const body = jsonBytes({ ...request, rendered });
      // Consume before the one final call. Ambiguous completion cannot be retried.
      captures.delete(capture);
      let outcome;
      const commit = (imagePtr, imageSize) =>
        (outcome = applyNativeEdit(
          memory,
          body,
          (ptr, len) => wasm.hwp5_edit_chart_literal_edit_commit(ptr, len, imagePtr, imageSize),
          'InvalidChartLiteralEditResult',
        ));
      try {
        return painted ? memory.withBytes(painted.bytes, commit) : commit(0, 0);
      } catch (error) {
        if (!outcome) throw error;
        return { ...outcome, cleanupError: error?.message || String(error), refreshRequired: true };
      }
    },
  };
}
