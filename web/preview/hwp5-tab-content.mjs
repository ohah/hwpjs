import { hwpUnitPixels } from './hwp-units.mjs';

const kinds = ['LEFT', 'RIGHT', 'CENTER', 'DECIMAL'];
// 같은 문서의 HWP와 HWPX에서 확인한 채움 종류. 다른 값은 자리만 쓰고 채움은 그리지 않는다.
const fills = new Map([
  [0, 'NONE'],
  [1, 'SOLID'],
  [3, 'DASH'],
]);

/**
 * HWP5의 탭 정의를 HWPX의 탭 정의와 같은 모양으로 바꾼다. HWP5의 위치는 HWPX에서 단위를 적지 않은
 * 값과 같아서 실제 거리의 두 배다.
 */
const tabDefinition = ({ id, attributes, items }) => ({
  id,
  auto_left: attributes & 1 ? '1' : '0',
  auto_right: attributes & 2 ? '1' : '0',
  items: items.map(({ position, kind, fill }) => ({
    pos: String(position),
    kind: kinds[kind] ?? `UNKNOWN_${kind}`,
    leader: fills.get(fill) ?? `UNKNOWN_${fill}`,
    unit: null,
  })),
});

const sectionInterval = ({ section, source_node: node, tab_spacing: spacing }) =>
  Number.isInteger(spacing) && spacing > 0
    ? { state: 'resolved', section, node, pixels: hwpUnitPixels(spacing) / 2, basis: 'tab_spacing' }
    : { state: 'unavailable', error: 'InvalidSectionTabInterval' };

/** 문단마다 탭 정의와 구역의 기본 간격을 잇는다. 아직 탭이 없는 문단도 첫 탭을 칠 때 바로 쓴다. */
export function attachHwp5Tabs(editor, content) {
  let definitions = null;
  try {
    definitions = editor?.tabDefinitions?.() ?? null;
  } catch {
    // 탭 정의를 읽지 못해도 문서는 연다. 탭은 공백 폭으로 보인다.
  }
  if (!definitions) return content;
  const byId = new Map(definitions.map((row) => [row.id, tabDefinition(row)]));
  const intervals = new Map(
    (content.sectionSources ?? []).map((row) => [row.section, sectionInterval(row)]),
  );
  for (const paragraph of content.paragraphs) {
    const id = paragraph.paragraphShape?.tabDefinitionId;
    if (!byId.has(id)) continue;
    paragraph.tabDefinitionId = id;
    paragraph.tabDefinition = byId.get(id);
    paragraph.sectionTabInterval = intervals.get(paragraph.section) ?? null;
  }
  return content;
}
