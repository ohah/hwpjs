/** Bookmarks of the document in the order of its text. Native counts HWPX paragraphs from one. */
export function decodeBookmarks(bytes, firstParagraph) {
  const rows = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  return checkedBookmarks(
    rows.map((row) => ({ ...row, paragraph: row.paragraph - firstParagraph })),
  );
}

const uint = (value) => Number.isSafeInteger(value) && value >= 0;
export function checkedBookmarks(rows) {
  if (!Array.isArray(rows)) throw Error('MalformedBookmarks');
  return rows.map((row) => {
    const { section, paragraph, unit, name } = row ?? {};
    if (![section, paragraph, unit].every(uint) || typeof name !== 'string')
      throw Error('MalformedBookmarks');
    return { section, paragraph, unit, name };
  });
}
