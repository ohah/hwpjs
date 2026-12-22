/**
 * HWP5 필드(링크·누름틀·계산식)의 시작·끝 표식입니다. 표시 글에서는 한 글자(`«`, `»`)지만
 * 원문에서는 8단위를 차지합니다. 사용자가 입력한 같은 글자는 한 단위라 표식이 아닙니다.
 */
export function isFieldMark(paragraph, unit) {
  const mark = paragraph?.text?.[unit];
  if (mark !== '«' && mark !== '»') return false;
  const offsets = paragraph.sourceOffsets;
  if (!Array.isArray(offsets)) return false;
  const after = offsets.findIndex((row) => row.at === unit + 1);
  if (after < 1) return false;
  const before = offsets[after - 1];
  return offsets[after].source - (before.source + unit - before.at) === 8;
}

/**
 * 커서 바로 앞(뒤)에 붙은 표식을 지나친 위치를 돌려줍니다. 화면에 보이지 않는 표식 대신 그 너머의
 * 글자를 지우기 위한 값입니다. `draft`는 아직 반영되지 않은 입력까지 담은 글입니다.
 */
export function pastFieldMarks(paragraph, draft, unit, backward) {
  const { text } = paragraph;
  let head = 0;
  while (head < text.length && head < draft.length && text[head] === draft[head]) head++;
  const shift = text.length - draft.length;
  let tail = draft.length;
  while (tail > head && tail + shift > head && text[tail + shift - 1] === draft[tail - 1]) tail--;
  const markAt = (index) => {
    if (index < head) return isFieldMark(paragraph, index);
    return index >= tail && isFieldMark(paragraph, index + shift);
  };
  let next = unit;
  if (backward) while (next > 0 && markAt(next - 1)) next--;
  else while (next < draft.length && markAt(next)) next++;
  return next;
}
