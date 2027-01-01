import { shownRowHeight } from './page-row-extents.mjs';
import { paginateBodyRows } from './page-row-flow.mjs';
import { pageReferenceBoxes } from './page-reference-boxes.mjs';
import { pageSequenceReference } from './page-sequence-reference.mjs';
import { hwpUnitPixels } from './hwp-units.mjs';
import { planPageableCellCuts } from './pageable-cell-cuts.mjs';
import { paragraphCellOffset } from './paragraph-cell-offset-policy.mjs';
import { paragraphTableStart } from './paragraph-table-start.mjs';
import { frameMeasuredCellTable } from './table-cell-outer-frame.mjs';
import {
  isFootnoteColumnReservation,
  hasCellFootnoteReferences,
} from './footnote-column-reservation.mjs';
import { footnoteCellPageCapacities } from './footnote-cell-page-capacities.mjs';
import { createCellFootnoteFragmentCapacity } from './cell-footnote-fragment-capacity.mjs';
import { statedFirstPart, statedHeight } from './stated-table-height.mjs';

// Share the body cursor with CELL fragments; source float policy stays upstream.
export function planCellTableBodyPages(
  table,
  measured,
  setting,
  hostFlow,
  {
    beforeRows = [],
    afterRows = [],
    bodyFlows = [],
    origin,
    padding,
    frameInsets,
    protectAtomicRows = false,
    wholeLines = false,
    prefixHeight = 0,
    pageCapacities,
    paginateRows,
    repeatedMargins,
    spaceAbove = 0,
    ...pageOptions
  } = {},
) {
  const unavailable = (error) => ({ state: 'unavailable', error });
  if (paginateRows !== undefined && typeof paginateRows !== 'function')
    return unavailable('InvalidPageFlowBounds');
  const paginate = paginateRows ?? paginateBodyRows;
  if (!Number.isFinite(prefixHeight) || prefixHeight < 0)
    return unavailable('InvalidTableHeaderReservation');
  if (
    !table ||
    !hostFlow ||
    hostFlow.top_level !== true ||
    hostFlow.section !== table.section ||
    hostFlow.paragraph !== table.hostParagraph
  )
    return unavailable('UnsupportedTablePageHost');
  if (
    ![beforeRows, afterRows, bodyFlows].every(Array.isArray) ||
    bodyFlows.some((flow) => !flow) ||
    [...beforeRows, ...afterRows].some((row) => !row || row.cellFragment !== undefined)
  )
    return unavailable('InvalidTableBodyRows');
  if (
    pageOptions.columnDeclaration !== undefined ||
    pageOptions.columnZones ||
    pageOptions.measureRow !== undefined ||
    [hostFlow, ...bodyFlows].some(
      (flow) => flow?.single_column === false || flow?.column_break === true,
    )
  )
    return unavailable('UnsupportedCellTableColumns');
  const flows = [...bodyFlows],
    existing = flows.find(
      (flow) => flow.section === hostFlow.section && flow.paragraph === hostFlow.paragraph,
    );
  if (existing && JSON.stringify(existing) !== JSON.stringify(hostFlow))
    return unavailable('AmbiguousTablePageHost');
  if (!existing) flows.push(hostFlow);
  const prefix = paginate(beforeRows, setting, flows, pageOptions);
  if (!prefix || typeof prefix !== 'object') return unavailable('InvalidCellBodyPagination');
  if (prefix.state !== 'paginated') return prefix;
  if (!Array.isArray(prefix.rows) || !Array.isArray(prefix.pages))
    return unavailable('InvalidCellBodyPagination');
  if (prefix.limited) return unavailable('TablePagePlanLimit');
  const reference = pageReferenceBoxes(setting, { x: pageOptions.x ?? 20, y: pageOptions.y ?? 20 });
  if (reference.state !== 'placed') return unavailable(reference.state);
  // A table that waited for this page stands below the rows that were placed after it.
  const last = prefix.rows.reduce(
      (low, row) => (low && low.pageOrdinal > row.pageOrdinal ? low : row),
      undefined,
    ),
    body = last?.referenceBoxes.page ?? reference.boxes.page;
  const forceBreak =
    last &&
    hostFlow.page_break === true &&
    (last.section !== hostFlow.section || last.paragraph !== hostFlow.paragraph);
  const capacity = body.height - prefixHeight;
  if (capacity <= 0) return unavailable('RepeatedHeaderTooTall');
  const startPage = (prefix.pages.at(-1)?.ordinal ?? 0) + Number(Boolean(forceBreak));
  let occupiedBottom = last && !forceBreak ? last.y + last.height : undefined;
  let firstCapacity =
    occupiedBottom === undefined
      ? capacity
      : Math.max(0, Math.min(capacity, body.y + body.height - occupiedBottom - prefixHeight));
  if (pageOptions.rowY !== undefined && firstCapacity > 0) {
    if (typeof pageOptions.rowY !== 'function') return unavailable('InvalidPageRowPosition');
    const column =
      (!forceBreak && last?.referenceBoxes.column) ||
      pageSequenceReference(setting, startPage, pageOptions).boxes?.page;
    if (!column) return unavailable('InvalidCellBodyPagination');
    const y = occupiedBottom ?? column.y;
    // Check just the leading edge. A full-height probe would also pick up
    // objects further down, even when the table ends well above them.
    const clear = pageOptions.rowY(
      {
        kind: 'gap',
        section: table.section,
        paragraph: table.hostParagraph,
        height: Math.min(firstCapacity, hwpUnitPixels(1)),
        cellFragment: 0,
      },
      { y, column, pageOrdinal: startPage, columnOrdinal: 0 },
    );
    if (!Number.isFinite(clear) || clear < y) return unavailable('InvalidPageRowPosition');
    if (clear > y) {
      occupiedBottom = Math.min(clear, column.y + column.height);
      firstCapacity = Math.max(
        0,
        Math.min(firstCapacity, column.y + column.height - clear - prefixHeight),
      );
    }
  }
  if (pageCapacities === undefined && isFootnoteColumnReservation(pageOptions.columnBottom)) {
    // When only the final line's trailing space crosses the page edge,
    // firstCapacity is already zero. Keep that limit and still calculate
    // the footnote reservations for the following pages.
    const trailingSpace =
      last?.kind === 'text' &&
      last.y + last.height > body.y + body.height &&
      last.y + shownRowHeight(last) <= body.y + body.height;
    const reserved = footnoteCellPageCapacities(
      setting,
      hostFlow,
      prefix.rows,
      pageOptions.columnBottom,
      {
        firstPage: startPage,
        prefixHeight,
        occupiedBottom: trailingSpace ? undefined : occupiedBottom,
        maxPages: pageOptions.maxPages,
        x: pageOptions.x,
        y: pageOptions.y,
        gap: pageOptions.gap,
      },
    );
    if (reserved.state !== 'planned') return reserved;
    // A later page has the same height, but its sum with the pages before rounds differently.
    pageCapacities = reserved.pageCapacities.map((value) => Math.min(value, capacity));
    firstCapacity = Math.min(reserved.firstCapacity, firstCapacity);
  }
  const offset = paragraphCellOffset(table);
  const occupied = last && !forceBreak ? last.y + last.height : body.y;
  const anchor =
    last && !forceBreak
      ? (prefix.rows.find(
          (row) =>
            row.pageOrdinal === last.pageOrdinal &&
            row.section === table.section &&
            row.paragraph === table.hostParagraph,
        )?.y ?? occupied)
      : body.y;
  let leadingGap =
    offset === null ? 0 : paragraphTableStart(anchor - spaceAbove, occupied, body.y, offset).gap;
  const framed = (gap) => {
    const result = frameMeasuredCellTable(measured, { top: gap, bottom: 0 });
    return result.state !== 'framed'
      ? result
      : {
          ...result,
          frameInsets:
            gap === 0
              ? frameInsets
              : {
                  top: (frameInsets?.top ?? 0) + gap,
                  bottom: frameInsets?.bottom ?? 0,
                },
        };
  };
  let current = framed(leadingGap);
  if (current.state !== 'framed') return current;
  let cellNotes = null;
  const cut = (first) => {
    if (
      hasCellFootnoteReferences(
        pageOptions.columnBottom,
        table.section,
        new Set(table.cells.flatMap((cell) => cell.paragraphs)),
      )
    ) {
      cellNotes = createCellFootnoteFragmentCapacity(
        table,
        current.measured,
        setting,
        pageOptions.columnBottom,
        {
          origin,
          padding,
          prefixRows: prefix.rows,
          firstPage: startPage,
          x: pageOptions.x,
          y: pageOptions.y,
          gap: pageOptions.gap,
        },
      );
      if (cellNotes.state !== 'ready') return cellNotes;
    }
    return planPageableCellCuts(table, current.measured, capacity, {
      origin,
      padding,
      firstCapacity: first,
      frameInsets: current.frameInsets,
      protectAtomicRows,
      wholeLines,
      maxRows: pageOptions.maxRows,
      maxPages: pageOptions.maxPages,
      pageCapacities,
      fragmentCapacity: cellNotes?.fragmentCapacity,
      repeatedMargins,
      headerHeight: prefixHeight,
      repeatNestedHeaders: pageOptions.repeatNestedHeaders,
    });
  };
  let cuts = cut(firstCapacity);
  if (
    offset !== null &&
    cuts.state === 'planned' &&
    (cuts.firstPageSkipped || cuts.pageOffsets?.[0] > 0)
  ) {
    // A saved first fragment that fits a fresh page only without the offset
    // has already used the paragraph gap on the preceding page.
    const part = statedFirstPart(table, measured, prefixHeight);
    const extent = (part ?? 0) + (frameInsets?.top ?? 0) + (frameInsets?.bottom ?? 0);
    const spent = part !== null && extent <= capacity && extent + offset > capacity;
    const headerOnly =
      prefixHeight > 0 &&
      statedHeight(table) !== null &&
      Math.abs(statedHeight(table) - prefixHeight) < 1;
    leadingGap = spent || headerOnly ? 0 : paragraphTableStart(body.y, body.y, body.y, offset).gap;
    current = framed(leadingGap);
    if (current.state !== 'framed') return current;
    cuts = cut(0);
  }
  if (cuts.state !== 'planned') return cuts;
  const placeholders = [];
  for (const [cellFragment, fragment] of cuts.fragments.entries()) {
    if (fragment.end > fragment.start + capacity) return unavailable('InvalidTableCellCuts');
    // Endpoints are already bounded; subtract/add roundoff must not fabricate an oversized reservation.
    placeholders.push({
      kind: 'gap',
      section: table.section,
      paragraph: table.hostParagraph,
      height: Math.min(
        body.height,
        fragment.height +
          prefixHeight +
          (fragment.above?.outer ?? 0) +
          (fragment.above?.inner ?? 0),
      ),
      cellFragment,
      ...(cellNotes
        ? {
            cellTableNode: table.tableNode,
            cellReferenceRows: cellNotes.referencesFor(fragment.start, fragment.end),
          }
        : {}),
    });
  }
  const firstPage = startPage + Number(Boolean(cuts.firstPageSkipped));
  const minimumRowPage = (row) => {
    const supplied = pageOptions.minimumRowPage === undefined ? 0 : pageOptions.minimumRowPage(row);
    if (!Number.isSafeInteger(supplied) || supplied < 0) return NaN;
    return Math.max(
      supplied,
      row.cellFragment === undefined
        ? 0
        : firstPage + (cuts.pageOffsets?.[row.cellFragment] ?? row.cellFragment),
    );
  };
  const layout = paginate([...beforeRows, ...placeholders, ...afterRows], setting, flows, {
    ...pageOptions,
    minimumRowPage,
  });
  if (!layout || typeof layout !== 'object') return unavailable('InvalidCellBodyPagination');
  if (layout.state !== 'paginated') return layout;
  if (!Array.isArray(layout.rows) || !Array.isArray(layout.pages))
    return unavailable('InvalidCellBodyPagination');
  if (layout.limited) return unavailable('TablePagePlanLimit');
  const fragments = layout.rows.filter((row) => row.cellFragment !== undefined);
  if (
    fragments.length !== placeholders.length ||
    fragments.some(
      (row, index) =>
        row.cellFragment !== index ||
        row.height !== placeholders[index].height ||
        row.section !== table.section ||
        row.paragraph !== table.hostParagraph,
    )
  )
    return unavailable('InvalidCellBodyPagination');
  if (
    (cuts.pageOffsets || paginateRows) &&
    fragments.some(
      (row) =>
        row.pageOrdinal !== firstPage + (cuts.pageOffsets?.[row.cellFragment] ?? row.cellFragment),
    )
  )
    return unavailable('TablePageCapacityPlacementMismatch');
  return {
    state: 'planned',
    cuts,
    ...(fragments[0]?.pageOrdinal === startPage + 1 &&
      prefixHeight > 0 &&
      last &&
      !forceBreak &&
      last.pageOrdinal === startPage &&
      occupiedBottom !== undefined &&
      body.y + body.height - occupiedBottom <=
        prefixHeight + (repeatedMargins?.top ?? 0) + (repeatedMargins?.bottom ?? 0) && {
        roomBeforeHeading: body.y + body.height - occupiedBottom,
      }),
    measured: cuts.measured ?? current.measured,
    frameInsets: current.frameInsets,
    leadingGap,
    pages: layout.pages,
    height: layout.height,
    bodyRows: layout.rows.filter((row) => row.cellFragment === undefined),
    placements: layout.rows
      .filter((row) => row.cellFragment !== undefined)
      .map((row) => ({
        x: row.x,
        y: row.y,
        height: row.height,
        pageOrdinal: row.pageOrdinal,
        referenceBoxes: row.referenceBoxes,
        ...(cellNotes
          ? { cellTableNode: row.cellTableNode, cellReferenceRows: row.cellReferenceRows }
          : {}),
      })),
  };
}
