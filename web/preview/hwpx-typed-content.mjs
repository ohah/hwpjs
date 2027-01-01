import { attachCreatedTableAbilities } from './created-table-content.mjs';

/** Tabs, line breaks, objects and other controls have places of their own in a display. */
const ordinary = (text) => text.length > 0 && !/[\p{Cc}\ufffc]/u.test(text);
/** Fixed spaces and hyphens may be elements of the document; without one its parts count anew. */
const fixed = /[^\S ]|[\u00ad\u200b-\u2015\u2060-\u206f\ufeff-]/;
const none = (list) => list === null || list === undefined || list.length === 0;

/** Whether anything but the paragraph itself is kept for it: a break, a page number, a table. */
function named(content, section, paragraph) {
  const names = (value, depth) => {
    if (value === null || typeof value !== 'object' || ArrayBuffer.isView(value)) return false;
    if (Array.isArray(value)) return value.some((item) => names(item, depth));
    if (
      value.section === section &&
      (value.paragraph === paragraph || value.position?.paragraph === paragraph)
    )
      return true;
    return depth > 0 && Object.values(value).some((item) => names(item, depth - 1));
  };
  for (const [key, value] of Object.entries(content)) {
    if (key === 'paragraphs' || key === 'paragraphFlows') continue;
    if (Array.isArray(value) && names(value, 0)) return true;
  }
  // Its places name the section once, above them.
  const numbers = content.hwpxPageNumberSource?.sections?.[section];
  return JSON.stringify(numbers ?? null).includes(`"paragraph":${paragraph}`);
}

/**
 * The display after letters were typed into a paragraph of plain text. Only its own text and the
 * ends of its character shapes differ, so everything else is the very same objects as before.
 * Null when more could have changed; the caller then reads the whole display.
 */
export function typedContent(editor, before, { section, paragraph, startUnit, endUnit, text }) {
  if (
    before.format !== 'hwpx' ||
    before.window ||
    before.viewKind ||
    before.limited ||
    !none(before.createdTables) ||
    !none(before.formulas)
  )
    return null;
  const index = before.paragraphs.findIndex(
    (row) => row.section === section && row.paragraph === paragraph,
  );
  const row = before.paragraphs[index];
  if (
    !row?.plainEditable ||
    row.clipped ||
    row.anchorEditable ||
    row.anchoredSplitAvailable ||
    row.characterRangesError !== undefined ||
    row.tabSourcesError !== undefined ||
    !none(row.tabSources) ||
    !none(row.hyphenControls) ||
    !none(row.fieldLabels) ||
    !none(row.manualFormulaResults) ||
    !ordinary(row.text)
  )
    return null;
  if (fixed.test(row.text.slice(startUnit, endUnit))) return null;
  const flow = before.paragraphFlows?.find(
    (item) => item.section === section && item.paragraph === paragraph,
  );
  if (!none(flow?.column_changes)) return null;
  const expected = row.text.slice(0, startUnit) + text + row.text.slice(endUnit);
  if (!ordinary(expected) || named(before, section, paragraph)) return null;
  if (
    !editor.canEdit(section, paragraph + 1) ||
    editor.anchorText(section, paragraph + 1) !== expected
  )
    return null;
  const characterRanges = editor.characterRanges(section, paragraph + 1);
  if (characterRanges.at(-1)?.end !== expected.length) return null;
  const paragraphs = before.paragraphs.slice();
  paragraphs[index] = { ...row, text: expected, characterRanges };
  return attachCreatedTableAbilities(
    editor,
    { ...before, paragraphs },
    before.tableCreationAvailable,
  );
}
