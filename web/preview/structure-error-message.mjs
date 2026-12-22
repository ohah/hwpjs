// Explanations supplement native errors; they never change edit permissions.
export function structureErrorMessage(operation, code) {
  const explanations = {
    UnsupportedColumnBoundaryEdit: '이 단 설정 경계의 문단 구조 편집은 아직 지원하지 않습니다.',
    CrossParagraphOwner: '서로 다른 본문·셀·개체 소유권을 넘는 문단 구조 편집은 지원하지 않습니다.',
    InvalidParagraphAdjacency: '원본 구조에서 연속하지 않는 문단은 병합할 수 없습니다.',
    ParagraphOwnerMismatch: '같은 본문이나 같은 셀에서 이어지는 문단만 합칠 수 있습니다.',
    UnsupportedCrossParagraphField:
      '링크나 누름틀의 안쪽에서 나누거나, 여러 문단에 걸친 필드의 문단을 바꾸는 편집은 아직 지원하지 않습니다.',
    UnsupportedSectionAnchorRelocation: '구역 설정은 첫 문단의 맨 앞에 있어야 합니다.',
    UnsupportedColumnAnchorRelocation: '단 설정은 지금 있는 문단의 맨 앞에 있어야 합니다.',
    UnsupportedRangeSemantics: '형광펜 같은 범위 표시의 가운데에서는 문단을 나눌 수 없습니다.',
  };
  return `문단 ${operation} 실패: ${code}${Object.hasOwn(explanations, code) ? ` · ${explanations[code]}` : ''}`;
}
