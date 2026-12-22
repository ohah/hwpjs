import { hwp5ObjectFlags } from './hwp5-object-flags.mjs';
import { hwpUnitPixels } from './hwp-units.mjs';
import { paragraphLineGeometry } from './paragraph-geometry.mjs';

// Native checks the current cell, its text and the frame again on every edit.
// These helpers only find the cell and the free width on the caret's line.

/** The physical table and cell that own a source paragraph of a table. */
export function hwp5SourceCell(content, row) {
  const address = row?.tableCell;
  if (
    !address ||
    row.createdCell ||
    row.drawingText ||
    row.drawingCaption ||
    row.currentReference?.section !== row.section ||
    !Array.isArray(content?.tables)
  )
    return null;
  const tables = content.tables.filter(
    (t) => t.section === row.section && t.tableNode === address.tableNode,
  );
  if (tables.length !== 1) return null;
  const [table] = tables;
  if (table.partial !== false || isLocked(table.layoutSource) || !Array.isArray(table.cells))
    return null;
  const cells = table.cells.filter((c) => c.listNode === address.listNode);
  const [cell] = cells;
  return cells.length === 1 &&
    ['row', 'column', 'rowSpan', 'columnSpan'].every((key) => cell[key] === address[key]) &&
    cell.layoutSource?.protected === false &&
    cell.sourceTextDirection === 0 &&
    Array.isArray(cell.paragraphs) &&
    cell.paragraphs.includes(row.paragraph)
    ? { table, cell }
    : null;
}

// The layout can ignore a table with unknown flags. Its cells still take objects.
function isLocked(source) {
  try {
    return hwp5ObjectFlags(source?.object_flags, { allowObservedLock: true }).locked;
  } catch {
    return true;
  }
}

/** The narrowest line of the paragraph. The object can wrap to a hanging line. */
function lineWidth(shape, width) {
  const pixel = hwpUnitPixels(1);
  const lines = [true, false].map(
    (first) => paragraphLineGeometry(shape, width * pixel, 0, first).width / pixel,
  );
  return Math.min(width, Math.round(Math.min(...lines)));
}

/** Width that the objects on the line at `unit` already use. */
function usedWidth(content, row, unit) {
  const start = unit === 0 ? 0 : row.text.lastIndexOf('\n', unit - 1) + 1;
  const next = row.text.indexOf('\n', unit);
  const end = next < 0 ? row.text.length : next;
  const own = (o) => o.section === row.section && o.paragraph === row.paragraph;
  // One object can be listed twice. Its position in the text is unique.
  const widths = new Map();
  for (const eq of row.cellPrintEquations ?? []) widths.set(eq.unit, eq.width);
  for (const pic of content.pictures ?? [])
    if (own(pic) && pic.geometry?.treatAsCharacter === true)
      widths.set(pic.anchorUnit, pic.geometry.width);
  for (const chart of content.hwp5ChartTargets ?? [])
    if (own(chart) && chart.frame?.geometry?.treat_as_character === true)
      widths.set(chart.anchorUnit, chart.frame.geometry.width);
  let total = 0;
  for (const [at, width] of widths) if (at >= start && at < end) total += width;
  return total;
}

/**
 * Suggested space for one more object at `unit`. The stored height of a cell is
 * a minimum, and the row grows with its content.
 */
export function hwp5CellSpace(content, row, unit) {
  const owner = hwp5SourceCell(content, row);
  if (!owner || typeof row.text !== 'string') return null;
  const own = owner.cell.sourceMargin;
  const margins = own?.has_margin ? own.margin : owner.table.layoutSource.inner_margins;
  const box = innerBox(owner.cell, margins);
  const width = box && lineWidth(row.paragraphShape, box.width) - usedWidth(content, row, unit);
  return width > 0 ? { width, height: box.height, insets: margins[2] + margins[3] } : null;
}

export function insertionBox(content, target, merged) {
  if (content?.format !== 'hwp5' || target?.format !== 'hwp5' || !Array.isArray(content.paragraphs))
    return null;
  const rows = content.paragraphs.filter(
    (r) => r.section === target.section && r.paragraph === target.paragraph,
  );
  const [row] = rows;
  const cell = row?.tableCell;
  if (
    rows.length !== 1 ||
    !cell ||
    target.owner !== `section:${row.section}:table:${cell.tableNode}:list:${cell.listNode}` ||
    (!merged && (cell.rowSpan !== 1 || cell.columnSpan !== 1))
  )
    return null;
  return hwp5CellSpace(content, row, target.startUnit);
}

// The freshly inserted table has no physical LIST yet. Resolve only the
// current logical cell. Native independently verifies the serialized table.
export function pendingBox(content, caret) {
  const selector = caret?.selector;
  const point = selector?.created_cell;
  if (!point || content?.format !== 'hwp5' || !Array.isArray(content.createdTables)) return null;
  const tables = content.createdTables.filter(
    (t) => t.section === selector.section && t.identity === point.identity,
  );
  if (tables.length !== 1 || !Array.isArray(tables[0].cells)) return null;
  const cells = tables[0].cells.filter((c) => c.row === point.row && c.column === point.column);
  const cell = cells[0];
  if (
    cells.length !== 1 ||
    typeof cell.text !== 'string' ||
    cell.text !== caret.expected_text ||
    !Number.isSafeInteger(caret.unit) ||
    caret.unit < 0 ||
    caret.unit > cell.text.length
  )
    return null;
  return innerBox(cell, cell.createdCellInsets?.effective);
}

function innerBox(cell, margins) {
  if (
    !Number.isSafeInteger(cell.width) ||
    !Number.isSafeInteger(cell.height) ||
    !Array.isArray(margins) ||
    margins.length !== 4 ||
    !margins.every((v) => Number.isSafeInteger(v) && v >= 0)
  )
    return null;
  const [left, right, top, bottom] = margins;
  const width = cell.width - left - right;
  return width > 0 ? { width, height: Math.max(0, cell.height - top - bottom) } : null;
}
