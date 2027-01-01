/**
 * HWP5 필드(링크·누름틀·계산식)의 시작·끝 표식입니다. 표시 글에서는 한 글자(`«`, `»`)지만
 * 원문에서는 8단위를 차지합니다. 사용자가 입력한 같은 글자는 한 단위라 표식이 아닙니다.
 */
export function isFieldMark(paragraph, unit) {
  // A slice after a table keeps the original paragraph's units and offsets.
  const mark = (paragraph?.wholeText ?? paragraph?.text)?.[unit];
  if (mark !== '«' && mark !== '»') return false;
  const offsets = paragraph.sourceOffsets;
  if (!Array.isArray(offsets)) return false;
  const after = offsets.findIndex((row) => row.at === unit + 1);
  if (after < 1) return false;
  const before = offsets[after - 1];
  return offsets[after].source - (before.source + unit - before.at) === 8;
}

/**
 * 선택 범위가 필드의 시작·끝 표식을 한쪽만 걸치면 경계를 표식 너머로 옮깁니다. 표식은 화면에
 * 폭이 없어 옮겨도 보이는 선택은 같습니다. 옮겨서 맞출 수 없으면(필드 중간에서 바깥까지 고른
 * 경우 등) 그대로 둡니다. `start`·`end`는 각 경계를 옮길 수 있는 방향이며 -1은 앞, 1은 뒤,
 * 0은 양쪽, null은 고정입니다.
 */
export function evenFieldMarks(paragraph, from, to, { start = 0, end = 0 } = {}) {
  if (from >= to || !/[«»]/.test(paragraph?.text ?? '')) return [from, to];
  const places = (unit, way) => {
    const out = [unit];
    if (way === null) return out;
    if (way <= 0)
      for (let at = unit; at > 0 && isFieldMark(paragraph, at - 1); at--) out.push(at - 1);
    if (way >= 0) for (let at = unit; isFieldMark(paragraph, at); at++) out.push(at + 1);
    return out;
  };
  const even = (first, last) => {
    let open = 0;
    for (let at = first; at < last; at++)
      if (isFieldMark(paragraph, at) && (open += paragraph.text[at] === '«' ? 1 : -1) < 0)
        return false;
    return open === 0;
  };
  let best = null;
  for (const first of places(from, start))
    for (const last of places(to, end)) {
      if (first > last || !even(first, last)) continue;
      const moved = Math.abs(first - from) + Math.abs(last - to);
      if (!best || moved < best.moved || (moved === best.moved && last - first < best.size))
        best = { first, last, moved, size: last - first };
    }
  return best ? [best.first, best.last] : [from, to];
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

/**
 * 표식을 뺀 글과, 그 글의 위치를 원래 위치로 되돌리는 함수입니다. 표식은 화면에 폭이 없으므로
 * 낱말은 표식을 뺀 글에서 찾아야 합니다. `from`은 표식 뒤, `to`는 표식 앞의 위치입니다.
 */
export function unmarkedText(paragraph) {
  const { text } = paragraph;
  if (!/[«»]/.test(text))
    return { text, at: (unit) => unit, from: (unit) => unit, to: (unit) => unit };
  const kept = [];
  for (let unit = 0; unit < text.length; unit++) if (!isFieldMark(paragraph, unit)) kept.push(unit);
  return {
    text: kept.map((unit) => text[unit]).join(''),
    at: (unit) => kept.filter((place) => place < unit).length,
    from: (unit) => kept[unit] ?? text.length,
    to: (unit) => (unit ? kept[unit - 1] + 1 : 0),
  };
}
