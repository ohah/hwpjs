import { projectFloatingObjectPage } from './ole-page-projection.mjs';
import { tableCellInsets } from './table-insets.mjs';
import { resolveTablePadding } from './table-source-insets.mjs';
import { shownRowHeight } from './page-row-extents.mjs';
import { hwpUnitPixels } from './hwp-units.mjs';

const unitsOf = (pixels) => Math.ceil(pixels / hwpUnitPixels(1));
const cellKey = (section, tableNode, listNode) => `${section}:${tableNode}:${listNode}`;

/**
 * Cells whose text shares its place with objects that were taken out of the layout. A cell grows
 * to hold what hangs from its lines, and it centres or lowers both together. Seen in the first
 * pages Hancom Office stored for three press releases with a logo in front of an empty line.
 */
function cellsWithObjects(content, objects, layout) {
  const cells = new Map();
  for (const object of objects) {
    if (!object.inCell || object.source?.geometry?.treat_as_character !== false) continue;
    const [vertical, , alignment] = object.source.position?.relations ?? [];
    if (vertical !== 2 || alignment !== 0 || object.source.position.flags?.[1] !== true) continue;
    const owner = content.paragraphs.find(
      (row) => row.section === object.section && row.paragraph === object.paragraph,
    )?.tableCell;
    const placed =
      owner &&
      projectFloatingObjectPage({ ...object, state: 'located' }, content.paragraphs, layout);
    if (!placed?.rectangle) continue;
    const id = cellKey(object.section, owner.tableNode, owner.listNode),
      known = cells.get(id) ?? { section: object.section, ...owner, bottom: -Infinity };
    known.bottom = Math.max(known.bottom, placed.rectangle.y + placed.rectangle.height);
    cells.set(id, known);
  }
  const result = [];
  for (const [id, { section, tableNode, listNode, bottom }] of cells) {
    const table = content.tables?.find(
        (item) => item.section === section && item.tableNode === tableNode,
      ),
      cell = table?.cells.find((item) => item.listNode === listNode),
      padding = table && resolveTablePadding(table, 'source'),
      insets = cell && padding && tableCellInsets(padding, cell);
    const owns = (item) =>
      item.section === section && item.tableNode === tableNode && item.listNode === listNode;
    const boxes = layout.boxes.filter(owns),
      rows = layout.rows.filter((row) => owns(row) && row.captionNode === undefined);
    if (!insets || boxes.length !== 1 || !rows.length) continue;
    const top = Math.min(...rows.map((row) => row.y));
    result.push({
      id,
      insets,
      box: boxes[0],
      top,
      text: Math.max(...rows.map((row) => row.y + shownRowHeight(row))) - top,
      whole: bottom - top,
      alignment: cell.sourceVerticalAlignment ?? 0,
    });
  }
  return result;
}

/** The tables with such cells as high as they need, or null when all have the room. */
export function tablesWithObjectRoom(content, objects, layout) {
  const heights = new Map();
  for (const { id, insets, box, whole } of cellsWithObjects(content, objects, layout)) {
    const height = whole + insets.top + insets.bottom;
    if (height > box.height + 1e-6) heights.set(id, height);
  }
  if (!heights.size) return null;
  return content.tables.map((table) => ({
    ...table,
    cells: table.cells.map((cell) => {
      const height = heights.get(cellKey(table.section, table.tableNode, cell.listNode));
      return height ? { ...cell, height: Math.max(cell.height, unitsOf(height)) } : cell;
    }),
  }));
}

export function alignCellsToObjects(content, objects, layout) {
  const moves = new Map();
  for (const cell of cellsWithObjects(content, objects, layout)) {
    const move = Math.min(
      (Math.max(0, cell.whole - cell.text) * cell.alignment) / 2,
      Math.max(0, cell.top - cell.box.y - cell.insets.top),
    );
    if (move > 0) moves.set(cell.id, move);
  }
  if (!moves.size) return layout;
  return {
    ...layout,
    rows: layout.rows.map((row) => {
      const move =
        row.captionNode === undefined &&
        moves.get(cellKey(row.section, row.tableNode, row.listNode));
      return move ? { ...row, y: row.y - move } : row;
    }),
  };
}
