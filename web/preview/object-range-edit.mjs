/** One command replaces a range that holds objects, notes or whole fields. */
const REPLACE = {
  hwp5: 'hwp5_edit_replace_object_ranges',
  hwpx: 'hwpx_edit_replace_object_ranges',
};

export function objectRangesAvailable(module, format) {
  return WebAssembly.Module.exports(module).some(
    (entry) => entry.name === REPLACE[format] && entry.kind === 'function',
  );
}

/** Whether the text went in with its look. Without it, the ordinary edit puts in the text alone. */
export function replaceStyledRanges(editor, request) {
  if (!request.look || typeof editor.replaceStyledRanges !== 'function') return false;
  try {
    editor.replaceStyledRanges(request);
    return true;
  } catch {
    // A refused edit leaves the document as it was.
    return false;
  }
}

const REASONS = {
  ProtectedAnchorRange: '각주 번호와 설정 표식은 지울 수 없습니다.',
  RangeCrossesField: '누름틀이나 하이퍼링크의 한쪽 끝만 걸친 범위는 바꿀 수 없습니다.',
  RangeHoldsLockedObject: '보호된 개체가 들어 있어 지울 수 없습니다.',
  ReferencedDrawingDeleteOwner: '연결선이 가리키는 도형이 들어 있어 지울 수 없습니다.',
  UnsupportedColumnAnchorRelocation: '단 설정이 시작되는 문단은 앞 문단과 합칠 수 없습니다.',
  UnsupportedSectionAnchorRelocation: '구역이 시작되는 문단은 앞 문단과 합칠 수 없습니다.',
  StaleTarget: '앞의 작업이 끝나기 전이라 반영하지 못했습니다. 다시 하세요.',
  UnsupportedObjectRangePendingTable: '저장하지 않은 표가 있는 구역의 개체는 지울 수 없습니다.',
};

/** What a person can do about a refused edit. Null: no better words than its name. */
export const replacementRefusal = (error) => REASONS[String(error).replace(/^Error: /, '')] ?? null;
