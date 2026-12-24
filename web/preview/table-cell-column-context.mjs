import { rowsOfParagraph } from './paragraph-row-index.mjs';

// 본문 선언이 아니라 해당 셀 목록의 현재 문단 흐름만 선택합니다.
export function tableCellColumnContext(table, cell, paragraphs, flows) {
  const unavailable = (error) => ({ state: 'unavailable', error });
  if (
    !table ||
    !cell ||
    !Array.isArray(cell.paragraphs) ||
    !Array.isArray(paragraphs) ||
    !Array.isArray(flows)
  )
    return unavailable('InvalidTableCellColumnContext');
  let declaration, signature;
  const pageBreakParagraphs = [];
  for (const id of cell.paragraphs) {
    const owners = rowsOfParagraph(paragraphs, table.section, id);
    if (
      owners.length !== 1 ||
      owners[0].tableCell?.tableNode !== table.tableNode ||
      owners[0].tableCell?.listNode !== cell.listNode
    )
      return unavailable('AmbiguousTableCellColumnContext');
    const candidates = rowsOfParagraph(flows, table.section, id);
    if (
      candidates.length !== 1 ||
      candidates[0].top_level !== false ||
      candidates[0].column_declaration === undefined
    )
      return unavailable('AmbiguousTableCellColumnContext');
    if (candidates[0].page_break != null && typeof candidates[0].page_break !== 'boolean')
      return unavailable('InvalidTableCellPageBreak');
    if (candidates[0].page_break === true) pageBreakParagraphs.push(id);
    // Declarations of one column differ only in what one column does not use.
    const column = candidates[0].column_declaration;
    const current = column === null || column.count === 1 ? 'single' : JSON.stringify(column);
    if (signature !== undefined && signature !== current)
      return unavailable('UnsupportedTableCellColumnChange');
    signature = current;
    declaration = candidates[0].column_declaration;
  }
  if (declaration === undefined) return unavailable('MissingTableCellColumnContext');
  // Only a table that is divided within its cells can end a page inside one.
  const breaks =
    table.pagination?.page_break === 'cell' && (declaration === null || declaration.count === 1);
  return {
    state: 'selected',
    ...(breaks && pageBreakParagraphs.length ? { pageBreakParagraphs } : {}),
    declaration:
      declaration === null
        ? {
            count: 1,
            same_size: true,
            gap: 0,
            direction: 'left',
            kind: 'newspaper',
            ambiguous: false,
          }
        : structuredClone(declaration),
  };
}
