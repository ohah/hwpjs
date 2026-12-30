import { isFieldMark } from './field-marks.mjs';

// HWP5의 쪽 나눔 방지는 공통 속성 비트가 아니라 인스턴스 ID 다음 INT32입니다.
// 값이 불분명한 경우에는 기준 줄을 따로 예약하지 않습니다.
export function tableAnchorHold(table) {
  const held = table?.sourceGeometry?.hold_anchor;
  if (held !== null) return held;
  const value = table.layoutSource?.prevent_page_break;
  return value === 1 ? true : value === 0 ? false : null;
}

export function heldPageTable(table) {
  const source = table?.sourceGeometry;
  return (
    tableAnchorHold(table) === true &&
    source.vertical_relative === 1 &&
    source.vertical_alignment === 2 &&
    source.text_wrap === 1 &&
    source.flow_with_text === true &&
    source.allow_overlap === false &&
    source.geometry?.treat_as_character === false
  );
}

// 앞 문단에서 시작한 필드가 표 직전에 끝날 때만 그 표식이 기준 줄을 공유합니다.
export function fieldEndAtHeldTable(host, table) {
  return (
    host?.text === '»\ufffc' &&
    table?.anchorUnit === 1 &&
    table.section === host.section &&
    table.hostParagraph === host.paragraph &&
    heldPageTable(table) &&
    isFieldMark(host, 0)
  );
}
