// Display margins and offsets; line-alignment owns spacing distribution.
import { hwpUnitPixels } from './hwp-units.mjs';
import { paragraphAlignmentKey } from './paragraph-alignments.mjs';
import { hwp5LineSpacing } from './hwp5-line-spacing.mjs';
import { currentParagraphSpacing } from './paragraph-spacing-source.mjs';
export const paragraphSpacing = (shape) =>
  currentParagraphSpacing(shape) ?? { kind: undefined, value: undefined };
// Raw paragraph margins use twice the coordinate scale.
export const paragraphMarginPixels = (value) =>
  Number.isInteger(value) ? hwpUnitPixels(value) / 2 : 0;
export const paragraphSpacePixels = (value) => Math.max(0, paragraphMarginPixels(value));
/** The space of a percentage counts in steps of 4 units, in HWPX as in HWP: 14 points at 145% keep 632. */
function percentSpacing(basisHeight, value) {
  const spacing = hwp5LineSpacing(0, value, Math.round(basisHeight * 75));
  return spacing ? hwpUnitPixels(spacing.extra) : (basisHeight * (value - 100)) / 100;
}
export function paragraphLineAdvance(
  shape,
  textHeight,
  baselineHeight,
  { spacingBasisHeight = textHeight } = {},
) {
  if (!shape) return baselineHeight;
  const { kind, value } = paragraphSpacing(shape);
  if (!Number.isInteger(value) || value < 0) return baselineHeight;
  if (!Number.isFinite(textHeight) || textHeight < 0) return baselineHeight;
  if (shape.spacingFormat === 'hwpx') {
    if (kind === 0) return Math.max(0, textHeight + percentSpacing(spacingBasisHeight, value));
    // 거리로 정한 줄 간격은 문단 여백처럼 두 배로 저장된다. 홀수는 글자 비율이라 거리로 쓰지 않는다.
    if (kind > 3 || value % 2) return baselineHeight;
    const distance = hwpUnitPixels(value) / 2;
    return kind === 1
      ? distance
      : kind === 2
        ? textHeight + distance
        : Math.max(textHeight, distance);
  }
  if (!Number.isFinite(spacingBasisHeight) || spacingBasisHeight < 0) return baselineHeight;
  const result = hwp5LineSpacing(kind, value, Math.round(textHeight * 75), {
    basisHeight: Math.round(spacingBasisHeight * 75),
  });
  // Relative units require a document font basis; never invent one from row ink.
  // A short inline object can be smaller than the space subtracted at 0%.
  // Keep its ink without advancing the next line backwards.
  return result ? hwpUnitPixels(Math.max(0, result.advance)) : baselineHeight;
}
/**
 * Text fills this much before it breaks, however little room its line has. No line of 65,000 saved
 * ones is narrower, not even in a cell of 284 units with wide margins.
 */
export const MINIMUM_LINE_ROOM = hwpUnitPixels(1440);
const LINE_ROOM_STEP = hwpUnitPixels(4);
/** The room of a line is counted in steps of 4 units: 169,732 of 171,714 saved lines are so wide. */
export const lineRoom = (width) =>
  Math.max(MINIMUM_LINE_ROOM, Math.floor(width / LINE_ROOM_STEP + 1e-6) * LINE_ROOM_STEP);
export function paragraphLineGeometry(shape, width, measuredWidth, firstLine) {
  const pixels = paragraphMarginPixels;
  const left = pixels(shape?.left),
    right = pixels(shape?.right);
  const declaredIndent = pixels(shape?.indent);
  const indent =
    declaredIndent < 0 ? (firstLine ? 0 : -declaredIndent) : firstLine ? declaredIndent : 0;
  const start = Math.min(Math.max(0, width - 1), Math.max(0, left + indent));
  const available = Math.max(1, width - start - Math.max(0, right));
  const slack = Math.max(0, available - Math.max(1, measuredWidth));
  const alignment = paragraphAlignmentKey(shape?.alignment);
  const offset = alignment === 'RIGHT' ? slack : alignment === 'CENTER' ? slack / 2 : 0;
  return { x: start + offset, width: available };
}

// Match the ordinary picture-paragraph producer: paragraph margins define
// its frame, while first-line and hanging offsets belong only to text layout.
export function paragraphReferenceGeometry(shape, width) {
  return paragraphLineGeometry({ ...shape, alignment: 0, indent: 0 }, width, 0, false);
}
