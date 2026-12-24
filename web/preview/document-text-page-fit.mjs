import { usesDocumentFontMetrics } from './font-layout-policy.mjs';
import { currentParagraphSpacing } from './paragraph-spacing-source.mjs';

// Document-metric text advances include trailing line spacing. At a page edge only what the line
// shows must fit, text or an object in it; placement still consumes the full advance.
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

export function hwp5ZeroAdvanceInkHeight(row) {
  if (row?.height !== 0 || row.paragraphShape?.spacingFormat !== 'hwp5' || !row.text) return null;
  const spacing = currentParagraphSpacing(row.paragraphShape);
  return spacing?.kind === 0 && spacing.value === 0 ? textInkHeight(row, true) : null;
}

export function documentTextPageFitHeight(row) {
  return usesDocumentFontMetrics(row?.paragraphShape?.spacingFormat)
    ? (hwp5ZeroAdvanceInkHeight(row) ?? plainDocumentTextInkHeight(row))
    : null;
}
