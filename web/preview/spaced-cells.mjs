import { sourceTableCellInsetUnits } from './table-source-insets.mjs';
import { hwpUnitPixels } from './hwp-units.mjs';

const isSpaced = (table) => table.pagination?.cell_spacing > 0;
const wider = (margins, by) =>
  Array.isArray(margins) ? margins.map((margin) => margin + by) : margins;

/**
 * Cells with space between them take the place of cells that touch, each with half of the space
 * around it inside. The other half of the space at the edge of the table goes outside.
 */
function touchingTable(table) {
  const spacing = table.pagination.cell_spacing,
    half = spacing / 2,
    source = table.sourceGeometry;
  if (spacing % 2) return touchingTable(evenSpacing(table, spacing));
  return {
    ...table,
    pagination: { ...table.pagination, cell_spacing: 0 },
    cells: table.cells.map((cell) => ({
      ...cell,
      width: cell.width + spacing,
      height: cell.height + spacing,
      ...(cell.sourceMargin && {
        sourceMargin: {
          ...cell.sourceMargin,
          margin: wider(
            cell.sourceMargin.has_margin === true
              ? sourceTableCellInsetUnits(table, cell)
              : cell.sourceMargin.margin,
            half,
          ),
        },
      }),
    })),
    sourceGeometry: {
      ...source,
      in_margin: wider(source.in_margin, half),
      out_margin: wider(source.out_margin, half),
      geometry: {
        ...source.geometry,
        width: Math.max(1, source.geometry.width - spacing),
        height: Math.max(1, source.geometry.height - spacing),
      },
    },
  };
}

// The layout counts in whole units, so half of an odd space is rounded.
const evenSpacing = (table, spacing) => ({
  ...table,
  pagination: { ...table.pagination, cell_spacing: spacing + 1 },
});

/**
 * The document with every table of spaced cells as one that the layout knows, and a function that
 * takes the space out of the boxes again.
 */
export function withTouchingCells(content) {
  const spaced = (content.tables ?? []).filter((table) => isSpaced(table) && table.sourceGeometry);
  if (!spaced.length) return { content, separate: (layout) => layout };
  const spaces = new Map(
    spaced.map((table) => [
      `${table.section}:${table.tableNode}`,
      hwpUnitPixels(table.pagination.cell_spacing) / 2,
    ]),
  );
  const apart = (box) => {
    const half = spaces.get(`${box.section}:${box.tableNode}`);
    if (!half || !(box.width > 2 * half) || !(box.height > 2 * half)) return box;
    return {
      ...box,
      x: box.x + half,
      y: box.y + half,
      width: box.width - 2 * half,
      height: box.height - 2 * half,
    };
  };
  return {
    content: {
      ...content,
      tables: content.tables.map((table) =>
        spaced.includes(table) ? touchingTable(table) : table,
      ),
    },
    separate: (layout) =>
      layout.boxes?.length ? { ...layout, boxes: layout.boxes.map(apart) } : layout,
  };
}
