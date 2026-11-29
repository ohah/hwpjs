import { currentParagraphSpacing } from './paragraph-spacing-source.mjs';

// Document-metric text advances include trailing line spacing. At a page edge
// only its measured ink must fit; placement still consumes the full advance.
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
  if (
    row?.kind !== 'text' ||
    row.textTop !== 0 ||
    typeof row.text !== 'string' ||
    (row.text.includes('\ufffc') && !(allowZeroAdvance && hasOnlyHwp5SectionPrefix(row))) ||
    row.inlineTables ||
    row.sourceObjectAnchor ||
    row.positionedFragments ||
    row.tableVerticalSource ||
    row.transform ||
    row.tableNode !== undefined ||
    row.splitInlineTableNode !== undefined ||
    row.atomicInlineTable !== undefined ||
    !Number.isFinite(row.textHeight) ||
    row.textHeight <= 0 ||
    !Number.isFinite(row.height) ||
    (row.height < row.textHeight && !(allowZeroAdvance && row.height === 0))
  )
    return null;
  return row.textHeight;
}

export function plainDocumentTextInkHeight(row) {
  return textInkHeight(row, false);
}

export function hwp5ZeroAdvanceInkHeight(row) {
  if (row?.height !== 0 || row.paragraphShape?.spacingFormat !== 'hwp5' || !row.text) return null;
  const spacing = currentParagraphSpacing(row.paragraphShape);
  return spacing?.kind === 0 && spacing.value === 0 ? textInkHeight(row, true) : null;
}

// HWPX's general policy keeps the full advance. Explicit break context is
// derived separately by the body paginator.
export function documentTextPageFitHeight(row) {
  return row?.paragraphShape?.spacingFormat === 'hwp5'
    ? (hwp5ZeroAdvanceInkHeight(row) ?? plainDocumentTextInkHeight(row))
    : null;
}
