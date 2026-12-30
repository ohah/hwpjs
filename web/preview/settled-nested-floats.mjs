import { innerTableHeader } from './nested-table-headers.mjs';
import { nestedParagraphReference } from './nested-paragraph-reference.mjs';
import { positionNestedFloatingTable } from './nested-floating-table-position.mjs';
import { projectNestedFloatingTable } from './nested-floating-table-projection.mjs';
import { validateNestedFloatingCellOwners } from './nested-floating-cell-owners.mjs';

// The real page is not known while a cell is measured, so nothing here may depend on it.
const OPEN = { x: -1e7, y: -1e7, width: 2e7, height: 2e7 };

/**
 * Places the floating tables of one cell inside that cell. A table that holds the cell can then
 * be measured, moved and cut like a table with inline children only. Returns null when a
 * position needs the page itself.
 */
export function settleNestedFloats(table, cell, flow, { maxRows }) {
  const parent = {
    section: table.section,
    tableNode: table.tableNode,
    listNode: cell.listNode,
    x: 0,
    y: 0,
    width: flow.width,
    height: Math.max(flow.height, 1),
  };
  if (validateNestedFloatingCellOwners(parent, flow.floatingTables).state !== 'verified')
    return null;
  const page = {
    pageOrdinal: 0,
    columnOrdinal: 0,
    referenceBoxes: {
      paper: OPEN,
      column: { x: 0, y: 0, width: flow.width, height: parent.height },
    },
  };
  const rows = [...flow.rows],
    boxes = [...flow.boxes],
    pictures = [...(flow.nestedPictures ?? [])],
    captions = [...(flow.carriedCaptions ?? [])];
  let header;
  let height = flow.height;
  for (const entry of flow.floatingTables) {
    const source = entry.table.sourceGeometry;
    if (source.vertical_relative !== 2 || ![2, 3].includes(source.horizontal_relative)) return null;
    const reference = nestedParagraphReference(entry.paragraph, flow, parent);
    if (reference.state !== 'referenced') return null;
    const position = positionNestedFloatingTable(
      entry.table,
      parent,
      reference.rectangle,
      page.referenceBoxes,
      { measured: entry.measured },
    );
    if (position.state !== 'positioned') return null;
    const rectangle = {
      ...position.rectangle,
      x: Math.max(0, position.rectangle.x),
      y: Math.max(0, position.rectangle.y),
      width: Math.max(position.rectangle.width, entry.measured.grid.width),
      height: Math.max(position.rectangle.height, entry.measured.grid.height),
    };
    const projected = projectNestedFloatingTable(
      entry.table,
      entry.measured,
      { ...position, rectangle },
      page,
      { maxRows: maxRows - rows.length },
    );
    if (projected.state !== 'placed') return null;
    if (flow.floatingTables.length === 1) header = innerTableHeader(entry, projected);
    const owned = {
      tablePaintLayer: position.paintLayer,
      positionOwnerTableNode: parent.tableNode,
    };
    rows.push(...projected.rows.map((row) => ({ ...row, ...owned })));
    boxes.push(...projected.boxes.map((box) => ({ ...box, ...owned })));
    pictures.push(...(projected.flowPictures ?? []));
    captions.push(...(projected.tableCaptionBounds ?? []));
    height = Math.max(height, rectangle.y + rectangle.height);
  }
  const { floatingTables: _, nestedPictures: __, ...rest } = flow;
  return {
    ...rest,
    ...(header && { innerTableHeader: header }),
    rows,
    boxes,
    height,
    ...(pictures.length ? { nestedPictures: pictures } : {}),
    ...(captions.length ? { carriedCaptions: captions } : {}),
  };
}
