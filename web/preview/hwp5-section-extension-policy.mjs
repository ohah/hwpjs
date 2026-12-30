import { hwp5MasterPageProfile } from './hwp5-master-page-policy.mjs';

// 표시 전용 관측 프로필입니다. 미지 확장 바이트의 의미를 추정하지 않습니다.
const observedZeroEightVersions = new Set([
  0x05000204, 0x05000205, 0x05000302, 0x05000303, 0x05000304, 0x05010000,
]);

export function hwp5SectionExtensionUnverified(source) {
  return (
    source?.extra_bytes === 8 &&
    observedZeroEightVersions.has(source.fileVersion) &&
    hwp5SectionExtensionSupported(source)
  );
}

export function hwp5SectionExtensionSupported(source, retainedMemoLists = 0, original) {
  if (source?.extra_nonzero === true && retainedMemoLists === 0 && countedMaster(source, original))
    return true;
  if (source?.extra_nonzero === true && memoStyleOnly(source, retainedMemoLists)) return true;
  if (source?.extra_nonzero !== false) return false;
  if (
    Object.hasOwn(source, 'extra_raw') &&
    (!Array.isArray(source.extra_raw) ||
      source.extra_raw.length !== source.extra_bytes ||
      !Array.from(source.extra_raw).every((byte) => byte === 0))
  )
    return false;
  if ([0, 6, 17].includes(source.extra_bytes)) return true;
  return (
    source.extra_bytes === 8 &&
    (source.fileVersion === 0x05000300 || observedZeroEightVersions.has(source.fileVersion)) &&
    Array.isArray(source.extra_raw) &&
    source.extra_raw.length === 8 &&
    Array.from(source.extra_raw).every((byte) => byte === 0)
  );
}

// The native reader verifies the level-one list and its last/numbered page
// selector. The leading word alone does not prove the presence of that list.
function countedMaster(source, original) {
  const uint = (n) => Number.isInteger(n) && n >= 0 && n <= 0xffffffff;
  const extra = source.observed_extension;
  if (
    !original ||
    source.fileVersion !== 0x05010001 ||
    !uint(source.language) ||
    source.language > 65535 ||
    source.memo_shape_count !== 0 ||
    source.memo_list_count !== 0 ||
    source.extra_bytes !== 17 ||
    !Array.isArray(source.extra_raw) ||
    source.extra_raw.length !== 17 ||
    !Array.from(source.extra_raw).every((v, i) => v === (i === 0 ? 1 : 0)) ||
    extra?.leading_count_raw !== 1 ||
    extra.memo_shape_id_ref !== 0 ||
    !plainSectionFields(extra) ||
    !uint(source.section) ||
    !uint(source.source_node)
  )
    return false;
  const same = (r) => r.section === source.section;
  const sections = original.sectionSources?.filter(same);
  const lists = original.masterPageSources?.filter(same);
  const ranges = original.masterPageRanges?.filter(same);
  if (
    sections?.length !== 1 ||
    !lists?.length ||
    ranges?.length !== 2 ||
    original.masterPageSourceErrors?.some(same)
  )
    return false;
  const [section] = sections;
  const [first, last] = ranges;
  const flags = section.flags;
  if (
    !uint(flags) ||
    section.source_node !== source.source_node ||
    (flags & 0x1fffffff) !== source.flags ||
    last.trailingFlags !== flags ||
    last.objects !== true ||
    ![first.first, first.end, last.first, last.end].every(uint) ||
    !(
      source.source_node < first.first &&
      first.first === lists[0].list_node &&
      first.first < first.end &&
      first.end <= last.first &&
      last.first < last.end
    )
  )
    return false;
  const count = ((flags >>> 29) & 1) + ((flags >>> 30) & 1) + (flags >>> 31);
  return (
    count === lists.length &&
    lists.every(
      (row, i) =>
        row.owner_node === source.source_node &&
        uint(row.list_node) &&
        row.list_node < first.end &&
        (!i || row.list_node > lists[i - 1].list_node),
    )
  );
}

// The caller may isolate fully validated memo lists in the editor annotation
// pane. Counts remain unchanged in the stored source; other bytes stay strict.
function memoStyleOnly(source, retainedMemoLists, leading = 0) {
  const uint = (value, max = 0xffffffff) => Number.isInteger(value) && value >= 0 && value <= max;
  if (
    !uint(source.fileVersion) ||
    source.fileVersion < 0x05000105 ||
    !uint(source.language, 65535) ||
    source.extra_bytes !== 17 ||
    !Array.isArray(source.extra_raw) ||
    source.extra_raw.length !== 17 ||
    !Array.from(source.extra_raw).every(
      (byte, index) =>
        uint(byte, 255) && (index === 4 || index === 5 || byte === (index === 0 ? leading : 0)),
    ) ||
    !uint(retainedMemoLists) ||
    source.memo_list_count !== retainedMemoLists ||
    !uint(source.memo_shape_count)
  )
    return false;
  const extension = source.observed_extension,
    id = source.extra_raw[4] | (source.extra_raw[5] << 8);
  return (
    id > 0 &&
    id <= source.memo_shape_count &&
    extension?.memo_shape_id_ref === id &&
    extension.leading_count_raw === leading &&
    plainSectionFields(extension)
  );
}

function plainSectionFields(extension) {
  return (
    [
      'flags_raw',
      'unknown_flags',
      'text_direction_raw',
      'line_number_restart_raw',
      'line_number_count_by',
      'line_number_distance_raw',
      'line_number_start',
    ].every((key) => extension[key] === 0) &&
    extension.text_direction === 'HORIZONTAL' &&
    extension.text_vertical_width_head === false
  );
}

// Screen preview only. Keep the strict section policy for printing and grid layout.
export function observedSectionWithMemoStyle(source, retained, original) {
  if (
    source?.extra_nonzero !== true ||
    source.memo_shape_count !== 1 ||
    source.language !== 0 ||
    !Number.isInteger(retained) ||
    retained < 0 ||
    retained > 0xffffffff ||
    source.memo_list_count !== retained
  )
    return false;
  if (source.extra_bytes === 8)
    return (
      ((source.fileVersion === 0x05000300 && retained > 0) ||
        (source.fileVersion === 0x05000304 && retained === 0)) &&
      source.observed_extension === null &&
      Array.isArray(source.extra_raw) &&
      source.extra_raw.length === 8 &&
      Array.from(source.extra_raw).every((byte, index) => byte === (index === 4 ? 1 : 0))
    );
  // A projected master page can have been separated from the body already.
  if (source.fileVersion !== 0x05010001 || !memoStyleOnly(source, retained, 1)) return false;
  const section = original?.sectionSources?.find((s) => s.section === source.section);
  const masters = original?.masterPageSources?.filter((m) => m.section === source.section);
  if (!masters || masters.length !== 1 || section?.source_node !== source.source_node) return false;
  try {
    const profile = hwp5MasterPageProfile(section, masters);
    return (
      profile.apply === 'both' &&
      original.masterPageRanges?.some(
        (r) => r.section === source.section && r.first === profile.list_node && r.end > r.first,
      ) === true
    );
  } catch {
    return false;
  }
}
