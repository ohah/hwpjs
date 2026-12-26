import { hwpUnitPixels } from './hwp-units.mjs';

// The lengths of the line above the notes that have a name: 5 cm, 2 cm, a third of the column and
// the whole column.
const NAMED_LENGTHS = new Map([
  [-1, (50 * 96) / 25.4],
  [-2, (20 * 96) / 25.4],
  [-3, 'third'],
  [-4, 'full'],
]);

// 포맷 어댑터는 원값을 해석하고 이 계층은 공통 배치 단위만 소유합니다.
export function normalizedNotePagePolicy({
  section,
  kind,
  sourceNode,
  placement,
  beneathText,
  between,
  below,
  above,
  length,
  type,
  width,
  color,
}) {
  const uint = (value) => Number.isInteger(value) && value >= 0 && value <= 0xffffffff;
  const allowed =
    kind === 'footnote'
      ? ['EACH_COLUMN', 'MERGED_COLUMN', 'RIGHT_MOST_COLUMN']
      : kind === 'endnote'
        ? ['END_OF_DOCUMENT', 'END_OF_SECTION']
        : [];
  if (
    !Number.isSafeInteger(section) ||
    section < 0 ||
    !allowed.includes(placement) ||
    typeof beneathText !== 'boolean' ||
    ![between, below, above].every(uint) ||
    !Number.isInteger(length) ||
    length < -4 ||
    length > 2147483647
  )
    return { state: 'unavailable', error: 'UnsupportedNotePagePolicy' };
  return {
    state: 'selected',
    section,
    kind,
    sourceNode,
    placement,
    beneathText,
    betweenNotes: hwpUnitPixels(between),
    belowLine: hwpUnitPixels(below),
    aboveLine: hwpUnitPixels(above),
    separator: { length: NAMED_LENGTHS.get(length) ?? hwpUnitPixels(length), type, width, color },
  };
}
