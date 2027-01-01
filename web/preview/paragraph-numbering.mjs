import { DISPLAY_BOUNDS } from './display-bounds.mjs';
import { formatNumber, hwp5NumberFormat } from './number-format.mjs';
import { observedMarkerPlacement } from './paragraph-marker.mjs';

const uint = (value) => Number.isInteger(value) && value >= 0 && value <= 0xffffffff;
const positive = (value) => uint(value) && value > 0;
const keyOf = (p) => `${p.section}:${p.paragraph}`;
const kinds = ['none', 'outline', 'number', 'bullet'];

// A section can explicitly select the built-in outline. Only its first
// level is confirmed in both body text and cells. Never add it to DocInfo.
const defaultOutline = {
  start: 1,
  levels: [
    {
      start: 1,
      format: 'DIGIT',
      template: '^1.',
      markerPlacement: Object.freeze({
        alignment: 'LEFT',
        autoIndent: true,
        useInstanceWidth: false,
        oneEmSlot: true,
        widthAdjust: 0,
        offsetType: 'PERCENT',
        textOffset: 50,
        charShapeId: null,
      }),
    },
  ],
};

function headingOf(format, paragraph) {
  const shape = paragraph.paragraphShape;
  if (format === 'hwpx') return shape?.heading;
  if (!uint(shape?.headingKind)) return null;
  return { kind: kinds[shape.headingKind], id: shape.headingId, level: shape.headingLevel };
}

function definitionsFor(format, raw) {
  const definitions = new Map();
  if (!Array.isArray(raw) || raw.length > 4096) return null;
  for (const entry of raw) {
    if (
      !uint(entry?.id) ||
      definitions.has(entry.id) ||
      !(entry.start === null || uint(entry.start)) ||
      !Array.isArray(entry.levels) ||
      entry.levels.length > 10
    )
      return null;
    const levels = [];
    for (const [i, level] of entry.levels.entries()) {
      const ordinal = format === 'hwp5' ? i : level?.level - 1;
      if (
        !uint(ordinal) ||
        ordinal > 9 ||
        levels[ordinal] ||
        !level ||
        !(level.start === null || uint(level.start)) ||
        !(
          level.template === null ||
          (typeof level.template === 'string' && level.template.length <= 512)
        )
      )
        return null;
      // 표 40의 배치 비트 다음 네 비트가 번호 모양이다. 같은 문서의 HWP·HWPX 짝에서 확인했다.
      let numberFormat = null;
      if (format === 'hwp5') {
        if (uint(level.attributes) && level.attributes <= 0x1ff)
          numberFormat = hwp5NumberFormat(level.attributes >>> 5);
      } else if (typeof level.format === 'string') numberFormat = level.format;
      levels[ordinal] = {
        start: level.start,
        format: numberFormat,
        template: level.template,
        markerPlacement: observedMarkerPlacement(format, level.placement),
      };
    }
    definitions.set(entry.id, { start: entry.start, levels });
  }
  return definitions;
}

function sectionEvidence(content, source) {
  if (content.format === 'hwpx') return source?.sections;
  if (
    !Array.isArray(content.sectionSources) ||
    !Array.isArray(content.pageControlSources) ||
    !Array.isArray(content.pageControlSourceErrors) ||
    content.pageControlSourceErrors.length ||
    content.sectionSourceErrors?.length
  )
    return null;
  const unknownRestarts = new Set(
    content.pageControlSources
      .filter(
        (control) =>
          control.kind === 'restart' &&
          (!uint(control.attributes) || control.attributes > 5 || control.extra_nonzero),
      )
      .map((control) => control.section),
  );
  return content.sectionSources.map((row) => ({
    section: row.section,
    outline: row.numbering_id,
    controls_complete: !unknownRestarts.has(row.section),
  }));
}

function seed(definition, depth) {
  const start = definition.levels[depth]?.start;
  // 0은 시작 번호를 따로 정하지 않았다는 뜻이다. 한글의 기본 번호 정의가 이렇게 저장된다.
  const overall = depth === 0 ? definition.start : null;
  if (positive(start) && positive(overall) && start !== overall) return null;
  return positive(start) ? start : positive(overall) ? overall : null;
}

function displayLabel(format, definition, counters, depth) {
  const template = definition.levels[depth]?.template;
  if (typeof template !== 'string' || template.length === 0) return null;
  // 번호 자리(^n) 없이 기호만 적은 서식은 그 기호를 그대로 쓴다.
  let text = '';
  for (let i = 0; i < template.length; i++) {
    const unit = template.charCodeAt(i);
    if (unit <= 0x1f || (unit >= 0x7f && unit <= 0x9f)) return null;
    if (template[i] !== '^') {
      text += template[i];
      continue;
    }
    const token = template[++i];
    if (format === 'hwp5' && (token === 'n' || token === 'N')) {
      const path = Array.from({ length: depth + 1 }, (_, j) => counters[j]);
      if (!path.every(positive) || path.some((_, j) => definition.levels[j]?.format !== 'DIGIT'))
        return null;
      text += path.join('.') + (token === 'N' ? '.' : '');
      continue;
    }
    if (!token || !/^[1-9]$/.test(token) || /\d/.test(template[i + 1] ?? '')) return null;
    const referenced = Number(token) - 1;
    const value = counters[referenced];
    // 앞 수준의 번호는 그 수준의 번호 모양으로 쓴다.
    const kind = definition.levels[referenced]?.format;
    if (
      referenced > depth ||
      !positive(value) ||
      (value > 26 && ['LATIN_CAPITAL', 'LATIN_SMALL'].includes(kind))
    )
      return null;
    const formatted = formatNumber(value, kind);
    if (formatted === null) return null;
    text += formatted;
  }
  return text;
}

// 앞 수준이 아직 나오지 않았어도 이 수준은 센다. 앞 번호를 쓰는 서식이면 표시할 때 거른다.
function advance(counters, depth, definition) {
  if (counters.length > depth + 1) counters.length = depth + 1;
  const current = counters[depth];
  if (current === null) return false;
  counters[depth] =
    current === undefined ? seed(definition, depth) : positive(current + 1) ? current + 1 : null;
  return positive(counters[depth]);
}
/** 본문과 표 셀은 문서 순서대로 함께 센다. 머리말·주석·글상자 같은 다른 목록은 저마다 센다. */
const countedWithBody = new Set(['body', 'table_cell']);
function listKey(format, flow, paragraph) {
  if (countedWithBody.has(flow.host)) return '';
  // HWPX의 셀은 흐름에서 other로 분류되며 attachTables가 소속을 따로 붙인다.
  if (
    format === 'hwpx' &&
    flow.host === 'other' &&
    flow.top_level === false &&
    !flow.page_area &&
    !flow.note_context &&
    !flow.memo_context &&
    uint(paragraph.tableCell?.tableNode) &&
    uint(paragraph.tableCell?.listNode)
  )
    return '';
  return `${flow.host}:${flow.list_node ?? ''}`;
}

export function paragraphNumberingLabels(content, source) {
  const labels = new Map();
  const { format, paragraphs } = content;
  if (
    !['hwp5', 'hwpx'].includes(format) ||
    !Array.isArray(paragraphs) ||
    paragraphs.length > DISPLAY_BOUNDS.maxParagraphs ||
    paragraphs.length !== content.totalParagraphs ||
    content.window ||
    content.limited ||
    content.viewKind
  )
    return labels;
  const raw = format === 'hwp5' ? source : source?.definitions;
  const definitions = definitionsFor(format, raw);
  const sections = sectionEvidence(content, source);
  const flows = format === 'hwp5' ? content.currentParagraphFlows : content.paragraphFlows;
  if (
    !definitions ||
    !Array.isArray(sections) ||
    sections.some((section, i) => section.section !== i) ||
    !Array.isArray(flows) ||
    flows.length !== paragraphs.length ||
    content.paragraphFlowErrors?.length ||
    content.flowSourceErrors?.length
  )
    return labels;
  // In document order the ordinal checks below already establish a bijection.
  // Allocate an index only for projections with a different flow order.
  let owners;
  if (
    flows.some(
      (row, i) =>
        row.section !== paragraphs[i].section || row.paragraph !== paragraphs[i].paragraph,
    )
  ) {
    owners = new Map();
    for (const row of flows) owners.set(keyOf(row), row);
    if (owners.size !== paragraphs.length) return labels;
  }
  // 번호는 정의마다 센다. 번호 없는 문단이나 다른 번호가 끼어도 같은 정의는 이어 센다.
  const streams = new Map();
  let blocked = false;
  let priorSection = 0;
  let priorParagraph = -1;
  let labelUnits = 0;
  for (const [index, paragraph] of paragraphs.entries()) {
    const { section, paragraph: ordinal } = paragraph;
    const expected = format === 'hwpx' ? index : section === priorSection ? priorParagraph + 1 : 0;
    if (
      !uint(section) ||
      ordinal !== expected ||
      (owners && !owners.has(keyOf(paragraph))) ||
      section < priorSection ||
      section > priorSection + 1
    )
      return new Map();
    priorSection = section;
    priorParagraph = ordinal;
    const sectionSource = sections[section];
    const heading = headingOf(format, paragraph);
    // 모르는 재시작 조절 부호가 나오면 그 뒤의 번호는 확인할 수 없다.
    if (sectionSource?.controls_complete !== true) blocked = true;
    if (blocked || !['number', 'outline'].includes(heading?.kind)) continue;
    const outline = heading.kind === 'outline';
    const id = outline && heading.id === 0 ? sectionSource.outline : heading.id;
    const builtIn = outline && id === 0;
    const definition = builtIn ? defaultOutline : definitions.get(id);
    const depth = heading.level;
    if (!uint(id) || !definition || !uint(depth) || depth > 9 || (builtIn && depth !== 0)) continue;
    const key = keyOf(paragraph);
    const owner = listKey(format, owners ? owners.get(key) : flows[index], paragraph);
    // 개요와 일반 번호가 같은 정의를 쓰면 앞 수준 갱신과 하위 수준 재시작도 공유한다.
    const streamKey = `${owner}|${builtIn ? 'default-outline' : id}`;
    let counters = streams.get(streamKey);
    if (!counters) streams.set(streamKey, (counters = []));
    if (!advance(counters, depth, definition)) continue;
    const text = displayLabel(format, definition, counters, depth);
    if (text === null) continue;
    const markerPlacement = definition.levels[depth]?.markerPlacement;
    const widthText =
      markerPlacement && !markerPlacement.useInstanceWidth
        ? displayLabel(
            format,
            definition,
            Array.from(counters, () => 1),
            depth,
          )
        : text;
    // Limit the expanded labels themselves. Plain paragraphs need no label storage.
    labelUnits += text.length + (widthText === text ? 0 : (widthText?.length ?? 0));
    if (labelUnits > DISPLAY_BOUNDS.maxUnits) return new Map();
    labels.set(key, {
      kind: heading.kind,
      text,
      ...(markerPlacement ? { markerPlacement, widthText } : {}),
    });
  }
  return labels;
}

export function attachParagraphNumbering(editor, content) {
  const query = editor?.paragraphNumberingSource;
  if (
    typeof query !== 'function' ||
    content.window ||
    content.viewKind ||
    content.limited ||
    !content.paragraphs?.some((p) =>
      ['number', 'outline'].includes(headingOf(content.format, p)?.kind),
    )
  )
    return content;
  try {
    const source = query.call(editor);
    const definitions = definitionsFor(
      content.format,
      content.format === 'hwp5' ? source : source?.definitions,
    );
    // What the numbers of this document look like, for a view that changes them.
    if (definitions)
      content.numberingDefinitions = Array.from(definitions, ([id, { start, levels }]) => ({
        id,
        levels: levels.map((level, depth) => ({
          format: level.format,
          text: level.template,
          start: seed({ start, levels }, depth) ?? 1,
        })),
      }));
    const labels = paragraphNumberingLabels(content, source);
    for (const paragraph of content.paragraphs) {
      const label = labels.get(keyOf(paragraph));
      if (label) paragraph.numberingLabel = label;
    }
  } catch {
    // The optional source must not make the existing editor unreadable.
  }
  return content;
}
