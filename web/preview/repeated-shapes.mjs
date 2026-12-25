/** Where the mark of a drawing stands. */
export const drawingPlace = ({ section, hostParagraph: paragraph, anchorUnit }) => ({
  section,
  paragraph,
  anchorUnit,
});

/**
 * Pairs every shape with the layout that shows it. The text of a header stands on each of its
 * pages, so a shape in its lines is there once for every page. A shape in a table keeps the whole
 * layout, because the table has already been repeated with what it holds.
 */
export function* eachPageInstance(shapes, layout, placeOf = (shape) => shape) {
  let marks;
  for (const shape of shapes) {
    // Only headers and footers repeat, and most pages have no shape in them.
    marks ??= repeatedParagraphs(layout.rows);
    const { section, paragraph, anchorUnit } = placeOf(shape);
    const pages = marks.get(`${section}:${paragraph}`);
    if (!pages) {
      yield [shape, layout];
      continue;
    }
    for (const rows of pages.values())
      if (rows.some((row) => row.startUnit <= anchorUnit && anchorUnit < row.endUnit))
        yield [shape, { ...layout, rows, repeated: true }];
  }
}

/** The rows of every paragraph that stands in a header or a footer of more than one page. */
function repeatedParagraphs(rows) {
  const paragraphs = new Map();
  for (const row of rows) {
    if (row.kind !== 'text' || !row.pageArea || row.tableNode !== undefined) continue;
    const key = `${row.section}:${row.paragraph}`;
    const pages = paragraphs.get(key) ?? new Map();
    paragraphs.set(key, pages);
    pages.set(row.pageOrdinal, [...(pages.get(row.pageOrdinal) ?? []), row]);
  }
  for (const [key, pages] of paragraphs) if (pages.size < 2) paragraphs.delete(key);
  return paragraphs;
}
