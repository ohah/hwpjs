// The visible reference stays in the title. Only page reservation and
// projection follow the end of the table. An empty final paragraph has
// a measured line but no character to use as its anchor.
const emptyTableEnd = Symbol('emptyTableEnd');

export function tableHostFootnotes(content, notes) {
  if (!notes.length || !content.tables?.length) return notes;
  const key = (section, paragraph) => section + ':' + paragraph;
  const hosts = new Map();
  for (const table of content.tables) {
    const id = key(table.section, table.hostParagraph);
    hosts.set(id, hosts.has(id) ? null : table);
  }
  let paragraphs;
  return notes.map((note) => {
    const table = hosts.get(key(note.section, note.hostParagraph));
    const pos = table?.sourceGeometry;
    // Only a single column with an unmerged last cell has an unambiguous
    // final line. A repeated header must not name the note on each page.
    if (
      table?.columns !== 1 ||
      table.partial ||
      table.parentTableNode != null ||
      table.pagination?.page_break !== 'cell' ||
      pos?.geometry?.treat_as_character !== false ||
      pos.text_wrap !== 1 ||
      pos.vertical_relative !== 2 ||
      pos.flow_with_text !== true ||
      pos.allow_overlap !== false ||
      !Array.isArray(table.cells) ||
      !table.cells.length ||
      table.cells.length !== table.rows
    )
      return note;
    const cell = table.cells.at(-1);
    if (
      cell?.row !== table.rows - 1 ||
      cell.column !== 0 ||
      cell.rowSpan !== 1 ||
      cell.columnSpan !== 1 ||
      cell.sourceMargin?.header === true ||
      !Array.isArray(cell.paragraphs)
    )
      return note;
    const end = cell.paragraphs.at(-1);
    if (!Number.isSafeInteger(end) || end < 0) return note;
    paragraphs ??= new Map(content.paragraphs.map((p) => [key(p.section, p.paragraph), p]));
    const host = paragraphs.get(key(note.section, note.hostParagraph));
    const last = paragraphs.get(key(note.section, end));
    if (
      !host ||
      host.tableCell ||
      host.drawingText ||
      typeof host.text !== 'string' ||
      !Number.isSafeInteger(note.anchorUnit) ||
      note.anchorUnit < 0 ||
      note.anchorUnit >= host.text.length ||
      !last?.tableCell ||
      last?.tableCell?.tableNode !== table.tableNode ||
      last?.tableCell?.listNode !== cell.listNode ||
      typeof last?.text !== 'string'
    )
      return note;
    return {
      ...note,
      hostParagraph: end,
      anchorUnit: Math.max(0, last.text.length - 1),
      [emptyTableEnd]: last.text.length === 0,
    };
  });
}

// 일반 예약기와 plain continuation이 공유하는 기존 text-row 참조 판정입니다.
export const footnoteTextReference = (row, note) =>
  row?.kind === 'text' &&
  row.section === note.section &&
  row.paragraph === note.hostParagraph &&
  Number.isSafeInteger(row.startUnit) &&
  Number.isSafeInteger(row.endUnit) &&
  row.startUnit <= note.anchorUnit &&
  (note[emptyTableEnd] ? row.startUnit === 0 && row.endUnit === 0 : note.anchorUnit < row.endUnit);
