import { usesDocumentFontMetrics } from './font-layout-policy.mjs';
import { currentParagraphSpacing } from './paragraph-spacing-source.mjs';

// Document-metric text advances include trailing line spacing. At a page edge only what the line
// shows must fit, text or an object in it; placement still consumes the full advance.
/**
 * The mark of a floating object or of a control takes no width, and no height either. The number of
 * a note is a letter.
 */
function hasOnlyZeroWidthMarks(row) {
  const points = row.boundaries;
  if (!Array.isArray(points)) return false;
  for (let index = 1; index < points.length; index++) {
    const { unit, x } = points[index - 1],
      next = points[index];
    const text = row.text.slice(unit - row.startUnit, next?.unit - row.startUnit);
    if (
      text.includes('\ufffc') &&
      !(Number.isFinite(x) && next.x === x) &&
      !row.numberMarks?.includes(unit)
    )
      return false;
  }
  return points.at(-1)?.unit === row.startUnit + row.text.length;
}

function hasOnlyHwp5SectionPrefix(row) {
  if (
    row.paragraph !== 0 ||
    row.startUnit !== 0 ||
    !row.text.startsWith('￼￼') ||
    row.text.indexOf('￼', 2) !== -1
  )
    return false;
  const [start, section, column] = row.boundaries ?? [];
  return (
    start?.unit === 0 &&
    section?.unit === 1 &&
    column?.unit === 2 &&
    Number.isFinite(start.x) &&
    start.x === section.x &&
    section.x === column.x
  );
}

function textInkHeight(row, allowZeroAdvance) {
  // A line with objects keeps their height apart from the height of its text.
  const objects =
    row?.inlineObjectInkHeight ?? (row?.spacingBasisHeight === undefined ? null : row.textHeight);
  const ink = Math.max(row?.textHeight, objects ?? 0);
  if (
    row?.kind !== 'text' ||
    row.textTop !== 0 ||
    typeof row.text !== 'string' ||
    (row.text.includes('\ufffc') &&
      objects === null &&
      !hasOnlyZeroWidthMarks(row) &&
      !(allowZeroAdvance && hasOnlyHwp5SectionPrefix(row))) ||
    row.inlineTables ||
    row.sourceObjectAnchor ||
    row.positionedFragments ||
    row.tableVerticalSource ||
    row.transform ||
    row.tableNode !== undefined ||
    row.splitInlineTableNode !== undefined ||
    row.atomicInlineTable !== undefined ||
    !Number.isFinite(ink) ||
    !(row.textHeight > 0) ||
    !Number.isFinite(row.height) ||
    (row.height < ink && !(allowZeroAdvance && row.height === 0))
  )
    return null;
  return ink;
}

export function plainDocumentTextInkHeight(row) {
  return textInkHeight(row, false);
}

// 빈 줄 다음에 더 큰 글자로 시작하는 문단의 첫 줄이 본문 아래 경계와
// 정확히 맞닿으면 다음 쪽에서 시작한다. 표와 개체의 맞춤에는 관여하지 않는다.
export function largerLineAtPageEdge(row, previous, column, cursor, bottom, required) {
  return (
    row.kind === 'text' &&
    row.startUnit === 0 &&
    row.textHeight === required &&
    row.height > required &&
    Math.abs(cursor + required - bottom) < 1e-7 &&
    previous?.kind === 'text' &&
    previous.referenceBoxes?.column === column &&
    previous.section === row.section &&
    previous.paragraph !== row.paragraph &&
    previous.text === '' &&
    previous.height > 0 &&
    previous.textHeight > 0 &&
    previous.textHeight < required &&
    Math.abs(previous.y + previous.height - cursor) < 1e-7 &&
    typeof row.text === 'string' &&
    row.text.trim().length > 0 &&
    !row.text.includes('\ufffc') &&
    !row.positionedFragments &&
    row.pageFitHeight === undefined &&
    documentTextPageFitHeight(row) === required
  );
}

export function hwp5ZeroAdvanceInkHeight(row) {
  if (row?.height !== 0 || row.paragraphShape?.spacingFormat !== 'hwp5' || !row.text) return null;
  const spacing = currentParagraphSpacing(row.paragraphShape);
  return spacing?.kind === 0 && spacing.value === 0 ? textInkHeight(row, true) : null;
}

/** Beside a floating object a line stands in pieces of the same height. */
function piecesInkHeight(pieces) {
  const inks = pieces.map(plainDocumentTextInkHeight);
  return inks.length && inks.every((ink) => ink !== null) ? Math.max(...inks) : null;
}

export function documentTextPageFitHeight(row) {
  if (!usesDocumentFontMetrics(row?.paragraphShape?.spacingFormat)) return null;
  return row.positionedFragments
    ? piecesInkHeight(row.positionedFragments)
    : (hwp5ZeroAdvanceInkHeight(row) ?? plainDocumentTextInkHeight(row));
}
