export const EMPHASIS_MARKS = Object.freeze([
  'dot_above',
  'ring_above',
  'caron',
  'tilde',
  'side',
  'colon',
  'grave_accent',
  'acute_accent',
  'circumflex',
  'macron',
  'hook_above',
  'dot_below',
]);

/** The character shapes with a mark at every letter, as `{ id, mark }`. */
export function decodeCharacterEmphasisMarks(bytes) {
  const rows = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  if (
    !Array.isArray(rows) ||
    rows.some((row) => !Number.isInteger(row?.id) || !EMPHASIS_MARKS.includes(row.mark))
  )
    throw new Error('InvalidCharacterEmphasisMarks');
  return rows;
}
