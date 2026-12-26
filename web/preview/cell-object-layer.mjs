/**
 * The place of the table under the text that a line of its cells belongs to, or null. A shape that
 * stands in such a line like a letter is painted with the table, not with the shapes of the page.
 */
export const underTextTableOrder = (row) =>
  row?.tablePaintLayer === 'behind' && Number.isInteger(row.tablePaintZOrder)
    ? row.tablePaintZOrder
    : null;
