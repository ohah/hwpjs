import { caretGeometry, selectableText } from './text-geometry.mjs';

// An edit numbers the nodes again, but a table keeps its order: what is inside it comes after it.
const sectionTables = (content, section) =>
  (content.tables ?? [])
    .filter((table) => table.section === section)
    .sort((a, b) => a.tableNode - b.tableNode);

/** The cell of a point by its place in the grid, which outlives a change of rows and columns. */
export function tableCellPlace(content, point) {
  if (point?.createdCell)
    return { section: point.section, ...point.createdCell, rowSpan: 1, columnSpan: 1 };
  const current = content.paragraphs.find(
    (p) => p.section === point?.section && p.paragraph === point.paragraph,
  );
  if (!current?.tableCell) return null;
  const tables = sectionTables(content, current.section);
  const table = tables.findIndex((table) => table.tableNode === current.tableCell.tableNode);
  const cell = tables[table]?.cells.find((cell) => cell.listNode === current.tableCell.listNode);
  if (!cell) return null;
  const { row, column, rowSpan = 1, columnSpan = 1 } = cell;
  return { section: current.section, table, row, column, rowSpan, columnSpan };
}

/** The start of the cell at a place, or of the last one before it when the table ends sooner. */
export function tableCellPoint(content, layout, place) {
  const created = place.identity !== undefined;
  const table = created
    ? content.createdTables?.find(
        (table) => table.section === place.section && table.identity === place.identity,
      )
    : sectionTables(content, place.section)[place.table];
  if (!table) return null;
  const row = Math.min(place.row, table.rows - 1),
    column = Math.min(place.column, table.columns - 1);
  const covers = (start, span = 1, at) => start <= at && at < start + span;
  const cell = table.cells.find(
    (cell) => covers(cell.row, cell.rowSpan, row) && covers(cell.column, cell.columnSpan, column),
  );
  if (!cell) return null;
  const points = created
    ? [
        {
          section: table.section,
          createdCell: { identity: table.identity, row: cell.row, column: cell.column },
        },
      ]
    : cell.paragraphs.map((paragraph) => ({ section: table.section, paragraph }));
  const target = points
    .filter(
      (point) =>
        created ||
        content.paragraphs.some(
          (p) =>
            p.section === point.section &&
            p.paragraph === point.paragraph &&
            !p.clipped &&
            selectableText(p),
        ),
    )
    .map((point) => ({ ...point, unit: 0, affinity: 'forward' }))
    .find((point) => caretGeometry(layout, point));
  return target ?? null;
}

// Navigation changes only the interaction target, never the native table.
export function adjacentCell(content, layout, point, backward = false) {
  if (point.createdCell) {
    const table = content.createdTables?.find(
      (table) => table.section === point.section && table.identity === point.createdCell.identity,
    );
    if (!table) return null;
    const index = table.cells.findIndex(
      (cell) => cell.row === point.createdCell.row && cell.column === point.createdCell.column,
    );
    if (index < 0) return null;
    const cell = table.cells[index + (backward ? -1 : 1)];
    if (!cell) return null;
    const target = {
      section: point.section,
      createdCell: { identity: table.identity, row: cell.row, column: cell.column },
      unit: 0,
      affinity: 'forward',
    };
    return caretGeometry(layout, target) ? target : null;
  }
  const current = content.paragraphs.find(
    (p) => p.section === point.section && p.paragraph === point.paragraph,
  );
  if (!current?.tableCell) return null;
  const table = content.tables?.find(
    (t) => t.section === point.section && t.tableNode === current.tableCell.tableNode,
  );
  if (!table || table.partial) return null;
  const cells = [...table.cells].sort((a, b) => a.row - b.row || a.column - b.column);
  const index = cells.findIndex((cell) => cell.listNode === current.tableCell.listNode);
  if (index < 0) return null;
  const step = backward ? -1 : 1;
  for (let next = index + step; next >= 0 && next < cells.length; next += step) {
    const paragraphs = backward ? [...cells[next].paragraphs].reverse() : cells[next].paragraphs;
    for (const ordinal of paragraphs) {
      const p = content.paragraphs.find(
        (p) => p.section === point.section && p.paragraph === ordinal,
      );
      if (!p || p.clipped || !selectableText(p)) continue;
      const target = { section: p.section, paragraph: p.paragraph, unit: 0, affinity: 'forward' };
      if (caretGeometry(layout, target)) return target;
    }
  }
  return null;
}
