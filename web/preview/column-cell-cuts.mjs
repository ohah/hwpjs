import { resolveTablePadding } from './table-source-insets.mjs';
import { paginateBodyRows } from './page-row-flow.mjs';
import { planMeasuredCellCuts } from './table-measured-cell-cuts.mjs';
import { projectCellPageCuts } from './table-cell-page-projection.mjs';
import { repeatedCellTableBody } from './repeated-cell-table-body.mjs';
import { projectCellTableHeaders } from './table-cell-header-projection.mjs';

// A row taller than an empty column cannot be advanced as an indivisible band.
// Reserve the title inside each fragment and use the same line bounds as for a
// single-column CELL table. The ordinary body cursor still owns their positions.
function columnCellBands(entry, bands, first, host, options) {
  const { table, measured, origin, padding } = entry;
  const declaration = host?.column_declaration;
  if (
    !options.columnZones ||
    options.rowY ||
    options.columnBottom ||
    options.paginateRows ||
    host?.single_column !== false ||
    declaration?.same_size !== true ||
    !Number.isSafeInteger(declaration.count) ||
    declaration.count < 2 ||
    declaration.ambiguous ||
    declaration.direction !== 'left' ||
    declaration.kind !== 'newspaper' ||
    entry.inline ||
    entry.inlineFlow ||
    entry.paperFlow ||
    entry.captionReservation ||
    entry.deferral ||
    entry.splitMode !== 'row-bands' ||
    table.pagination?.page_break !== 'cell' ||
    table.sourceGeometry?.vertical_relative !== 2 ||
    table.sourceGeometry.geometry?.vertical_offset !== 0 ||
    table.sourceGeometry.horizontal_relative !== 2 ||
    table.sourceGeometry.flow_with_text !== true ||
    bands.margins.top ||
    bands.margins.bottom ||
    measured?.state !== 'measured' ||
    !Array.isArray(measured.grid?.rows) ||
    !(measured.flows instanceof Map)
  )
    return bands;
  const column = first?.referenceBoxes?.column;
  const height = column?.height;
  if (!(height > 0) || !Number.isFinite(first.y)) return bands;
  if (
    !bands.rows.some((row) => row.height > height + 1e-8) &&
    !(bands.repeatedHeader && measured.grid?.height > height + 1e-8)
  )
    return bands;
  if (
    [...measured.flows.values()].some(
      (f) => f?.cellPageBreaks?.length || f?.floatingTables?.length || f?.flowPictures?.length,
    )
  )
    return bands;
  const split = repeatedCellTableBody(table, measured);
  if (split.state === 'unavailable') return bands;
  const body = split.state === 'prepared' ? split : { table, measured };
  const title = body.header?.height ?? 0;
  // Keep the existing band path for headers that cannot be replayed as text.
  if (
    body.header &&
    projectCellTableHeaders(table, measured, [first], {
      origin,
      padding: resolveTablePadding(table, padding),
      maxRows: options.maxRows,
    }).state !== 'placed'
  )
    return bands;
  const capacity = height - title;
  if (!(capacity > 0)) return bands;
  const firstCapacity = Math.min(capacity, Math.max(0, column.y + height - first.y - title));
  const cuts = planMeasuredCellCuts(body.table, body.measured, capacity, {
    origin,
    padding,
    maxRows: options.maxRows,
    protectAtomicRows: true,
    firstCapacity,
  });
  if (cuts.state !== 'planned' || cuts.fragments.length < 2) return bands;
  return {
    ...bands,
    columnCells: { body, cuts },
    selected: cuts.fragments,
    rows: cuts.fragments.map(({ height }, bandOrdinal) => ({
      kind: 'gap',
      section: table.section,
      paragraph: table.hostParagraph,
      height: height + title,
      bandOrdinal,
      continuingColumnCell: bandOrdinal > 0,
    })),
  };
}

// Use the first band of the ordinary layout to find the space remaining below
// the preceding text. Reflow once with all column reservations in source order.
export function paginateColumnCells(layout, rows, entries, prepared, setting, flows, options) {
  if (
    layout.state !== 'paginated' ||
    layout.limited ||
    options.paginateRows ||
    options.rowY ||
    options.columnBottom ||
    options.minimumRowPage
  )
    return layout;
  const first = new Map();
  for (const row of layout.rows)
    if (row.tableIndex !== undefined && row.bandOrdinal === 0) first.set(row.tableIndex, row);
  const hosts = new Map(flows.map((flow) => [flow.section + ':' + flow.paragraph, flow]));
  let count = rows.length,
    changed = false;
  for (const [index, row] of first) {
    const entry = entries[index],
      prior = prepared[index];
    const next = columnCellBands(
      entry,
      prior,
      row,
      hosts.get(entry.table.section + ':' + entry.table.hostParagraph),
      options,
    );
    if (next === prior) continue;
    count += next.rows.length - prior.rows.length;
    if (count > (options.maxRows ?? 20000))
      return { state: 'unavailable', error: 'TablePagePlanLimit' };
    prepared[index] = next;
    changed = true;
  }
  if (!changed) return layout;
  const reserved = rows.flatMap((row) => {
    const tableIndex = row.tableIndex,
      bands = prepared[tableIndex];
    if (!bands?.columnCells) return [row];
    return row.bandOrdinal === 0 ? bands.rows.map((r) => ({ ...r, tableIndex })) : [];
  });
  return paginateBodyRows(reserved, setting, flows, options);
}

export function projectColumnCells(entry, plan, options) {
  const { body, cuts } = plan.columnCells;
  const placements = plan.fragments;
  const title = body.header?.height ?? 0;
  const scoped = { ...options, columnFragments: true };
  const result = projectCellPageCuts(
    body.table,
    body.measured,
    cuts,
    placements.map((p) => ({ ...p, y: p.y + title })),
    scoped,
  );
  if (result.state !== 'placed' || !title) return result;
  const header = projectCellTableHeaders(entry.table, entry.measured, placements, {
    ...scoped,
    maxRows: options.maxRows - result.rows.length,
  });
  if (header.state !== 'placed') return header;
  return {
    ...result,
    rows: [...header.rows, ...result.rows],
    boxes: [...header.boxes, ...result.boxes],
    repeatedTableHeaderRows: header.repeatedTableHeaderRows,
    repeatedTableHeaderBoxes: header.repeatedTableHeaderBoxes,
  };
}
