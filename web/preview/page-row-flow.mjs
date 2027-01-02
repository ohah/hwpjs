import { DISPLAY_BOUNDS } from './display-bounds.mjs';
import {
  fitsBesidePictureTable,
  pictureTableRemainder,
  emptyLineBesidePictures,
} from './picture-table-rows.mjs';
import { pageReferenceBoxes } from './page-reference-boxes.mjs';
import { columnReferenceBoxes } from './column-reference-boxes.mjs';
import { reserveTableVerticalFlow } from './table-vertical-flow-reservation.mjs';
import { pageSequenceReference } from './page-sequence-reference.mjs';
import { isHardLineBreak } from './hard-line-break.mjs';
import { pageFlowAnchorIdentity } from './page-flow-anchor-identity.mjs';
import { positionedRowFragments, positionedRowOwnerMatches } from './positioned-row-fragments.mjs';
import { isZeroAdvanceTextAnchor } from './row-geometry.mjs';
import { hwp5ZeroAdvanceInkHeight, largerLineAtPageEdge } from './document-text-page-fit.mjs';
import {
  pageRowFitHeight,
  pageRowRequiredHeight,
  runsPastPage,
  shownRowHeight,
} from './page-row-extents.mjs';
import { canHideOverflowEmptyLine, endsContinuedTableColumn } from './empty-line-page-policy.mjs';
import { hwpUnitPixels } from './hwp-units.mjs';

const tableFields = [
  'tableIndex',
  'tableNode',
  'tableVerticalSource',
  'bandOrdinal',
  'cellFragment',
  'mandatoryCellFragment',
];

/**
 * The space above a paragraph goes to the next page with its first line: 91 of 91 saved paragraphs
 * with such a space that begin a page begin it with the space.
 */
function lineBelowGap(gap, row) {
  return gap?.kind === 'gap' &&
    gap.keepNextHeight === undefined &&
    gap.height > 0 &&
    tableFields.every((field) => gap[field] === undefined) &&
    row?.kind === 'text' &&
    row.section === gap.section &&
    row.paragraph === gap.paragraph
    ? firstLineHeight(row)
    : 0;
}

function firstLineHeight(row) {
  const fit = row.firstLineFitHeight;
  if (
    row.paragraphSource &&
    row.startUnit === 0 &&
    !row.keepNextHeight &&
    Number.isFinite(fit) &&
    fit > 0 &&
    fit < row.height
  )
    return fit;
  return pageRowRequiredHeight(row, row.keepNextHeight ?? 0) ?? 0;
}

/**
 * The space below a paragraph ends with its page. In all 25 saved paragraphs whose space runs past
 * the end of the page, the next one begins at the top of the page as if there were none.
 */
const endsParagraph = (gap, previous, next) =>
  gap.kind === 'gap' &&
  // Endnote prefixes reserve text and tables on previous pages and columns.
  gap.endnoteBodyPrefix !== true &&
  gap.keepNextHeight === undefined &&
  gap.height > 0 &&
  tableFields.every((field) => gap[field] === undefined) &&
  previous === `${gap.section}:${gap.paragraph}` &&
  !(next && next.section === gap.section && next.paragraph === gap.paragraph);

/** Rows of a table that begin a page keep the outer margin above them. */
function belowCutMargin(source, row, cursor, column) {
  const { top } = source.cutMargins;
  return top > 0 &&
    cursor === column.y &&
    (source.bandOrdinal > 0 || source.repeatedTableHeader) &&
    row.height + top + (row.keepNextHeight ?? 0) <= column.height
    ? { ...row, height: row.height + top, cutMarginTop: top }
    : row;
}

/** Paginate measured body rows. Caller owns shaping, columns and section selection. */
export function paginateBodyRows(
  rows,
  setting,
  paragraphFlows,
  {
    x = 20,
    y = 20,
    gap = 20,
    zoneGap = hwpUnitPixels(
      (Array.isArray(paragraphFlows) &&
        paragraphFlows.find((flow) => flow?.column_zone_gap != null)?.column_zone_gap) ||
        0,
    ),
    maxPages = 2000,
    columnDeclaration,
    columnZones = false,
    measureRow,
    measurePositionedRow,
    maxRows = DISPLAY_BOUNDS.maxRows,
    rowY,
    columnBottom,
    minimumRowPage,
    rowFitsColumn,
    createRowFitRejection,
  } = {},
) {
  const unavailable = (error) => ({ state: 'unavailable', error });
  if (
    ![x, y, gap, zoneGap].every(Number.isFinite) ||
    gap < 0 ||
    zoneGap < 0 ||
    !Number.isSafeInteger(maxPages) ||
    maxPages < 1
  )
    return unavailable('InvalidPageFlowBounds');
  let initial = pageReferenceBoxes(setting, { x, y });
  if (initial.state !== 'placed') return unavailable(initial.state);
  // Binding parity moves the physical origin; all three retain body width.
  const horizontalFitInvariant = ['left_only', 'left_right', 'top_bottom'].includes(
    setting.gutter_type,
  );

  const validRow = (row) =>
    row &&
    fitHeight(row) !== null &&
    (row.kind === 'anchor'
      ? row.height === 0
      : isZeroAdvanceTextAnchor(row) ||
        ((row.height > 0 || hwp5ZeroAdvanceInkHeight(row) !== null) &&
          fitHeight(row) <= initial.boxes.page.height));
  const invalidRow = (row, stage) => ({
    ...unavailable('UnsupportedPageRow'),
    section: row?.section,
    paragraph: row?.paragraph,
    rowHeight: row?.height,
    pageHeight: initial.boxes.page.height,
    rowValidationStage: stage,
    tableNode: row?.splitInlineTableNode ?? row?.tableNode,
    tableIndex: row?.tableIndex,
    bandOrdinal: row?.bandOrdinal,
  });
  if (
    !Number.isSafeInteger(maxRows) ||
    maxRows < 1 ||
    (measureRow !== undefined && typeof measureRow !== 'function')
  )
    return unavailable('InvalidPageFlowBounds');
  if (rowY !== undefined && typeof rowY !== 'function') return unavailable('InvalidPageFlowBounds');
  if (columnBottom !== undefined && typeof columnBottom !== 'function')
    return unavailable('InvalidPageFlowBounds');
  if (minimumRowPage !== undefined && typeof minimumRowPage !== 'function')
    return unavailable('InvalidPageFlowBounds');
  if (rowFitsColumn !== undefined && typeof rowFitsColumn !== 'function')
    return unavailable('InvalidPageFlowBounds');
  if (createRowFitRejection !== undefined && typeof createRowFitRejection !== 'function')
    return unavailable('InvalidPageFlowBounds');
  if (measurePositionedRow !== undefined && typeof measurePositionedRow !== 'function')
    return unavailable('InvalidPageFlowBounds');
  if (typeof columnZones !== 'boolean' || (columnZones && columnDeclaration !== undefined))
    return unavailable('InvalidPageFlowBounds');
  if (columnZones)
    columnDeclaration =
      paragraphFlows[0]?.column_changes?.filter((change) => change.unit === 0).at(-1)
        ?.declaration ?? paragraphFlows[0]?.column_declaration;
  const columnsFor = (body) =>
    columnDeclaration === undefined
      ? { state: 'placed', boxes: [body] }
      : columnReferenceBoxes(body, columnDeclaration);
  const initialColumns = columnsFor(initial.boxes.page);
  if (initialColumns.state !== 'placed') return unavailable(initialColumns.error);
  const flows = new Map();
  let section;
  for (const flow of paragraphFlows) {
    section ??= flow.section;
    if (
      !Number.isSafeInteger(flow.section) ||
      flow.section < 0 ||
      flow.section !== section ||
      !Number.isSafeInteger(flow.paragraph) ||
      flow.paragraph < 0
    )
      return unavailable('UnsupportedPageFlow');
    const key = `${flow.section}:${flow.paragraph}`;
    if (
      flows.has(key) ||
      flow.top_level !== true ||
      ![true, false, null].includes(flow.column_break) ||
      ![true, false, null].includes(flow.page_break)
    )
      return unavailable('UnsupportedPageFlow');
    if (flow.column_break === true && columnDeclaration === undefined) {
      // A verified full-width single column advances to the next page. Do not
      // invent a declaration or infer the same for unknown/narrower columns.
      if (flow.single_column !== true || flow.column_declaration?.count !== 1)
        return unavailable('UnsupportedPageFlow');
      const proof = columnReferenceBoxes(initial.boxes.page, flow.column_declaration);
      if (
        proof.state !== 'placed' ||
        proof.boxes.length !== 1 ||
        ['x', 'y', 'width', 'height'].some(
          (name) => proof.boxes[0][name] !== initial.boxes.page[name],
        )
      )
        return unavailable('UnsupportedPageFlow');
    }
    if (columnZones) {
      const declarations = flow.column_changes?.length
        ? flow.column_changes.map((change) => change.declaration)
        : [flow.column_declaration];
      for (const declaration of declarations) {
        const columns = columnReferenceBoxes(initial.boxes.page, declaration);
        if (columns.state !== 'placed') return unavailable(columns.error);
      }
    }
    flows.set(key, flow);
  }
  const fitHeight = (row) =>
    runsPastPage(row, initial.boxes) ? initial.boxes.page.height : pageRowFitHeight(row);
  const requiredRowHeight = (row, keepNextHeight) =>
    runsPastPage(row, initial.boxes)
      ? initial.boxes.page.height
      : pageRowRequiredHeight(row, keepNextHeight);
  const pages = [],
    result = [],
    flowAnchors = [],
    anchorIds = new Set();
  const paragraphAnchors = new Map();
  let current,
    cursor,
    previous,
    columnOrdinal,
    zoneBottom,
    zoneOrdinal = 0;
  let hiddenEmptyLines = 0,
    pageHasContent = false,
    // The space above an empty line that is about to be hidden with it.
    hiddenSpace = 0;
  // Tables that did not fit where they stand. They begin the next page, and the text goes on here.
  const deferred = [];
  const placeDeferred = () => {
    const column = current.columns[0];
    while (
      deferred.length &&
      (cursor === column.y || cursor + deferred[0].height <= column.y + column.height)
    ) {
      const row = deferred.shift();
      const clear = rowY?.(row, {
        y: cursor,
        column,
        pageOrdinal: current.ordinal,
        columnOrdinal,
      });
      if (clear > cursor && clear + row.height <= column.y + column.height) cursor = clear;
      result.push({
        ...row,
        x: column.x,
        y: cursor,
        columnOrdinal,
        zoneOrdinal,
        pageOrdinal: current.ordinal,
        referenceBoxes: { paper: current.paper, page: current.page, column },
      });
      cursor += row.height;
      zoneBottom = cursor;
      pageHasContent = true;
    }
  };
  // The last column can carry a page-aligned table at its foot. Its
  // cells keep the original reference box while later lines use the space above.
  let columnFoot;
  const next = () => {
    if (pages.length >= maxPages) return false;
    const placed = pageSequenceReference(setting, pages.length, { x, y, gap });
    if (placed.state !== 'placed') return false;
    const columns = columnsFor(placed.boxes.page);
    if (columns.state !== 'placed') return false;
    current = {
      ordinal: pages.length,
      ...(setting.section_ordinal !== undefined && { section: setting.section_ordinal }),
      ...placed.boxes,
      columns: columns.boxes,
    };
    pages.push(current);
    columnOrdinal = 0;
    cursor = current.columns[0].y;
    zoneBottom = cursor;
    hiddenEmptyLines = 0;
    pageHasContent = false;
    placeDeferred();
    return true;
  };
  const nextColumn = () => {
    if (columnOrdinal + 1 >= current.columns.length) return next();
    columnOrdinal++;
    cursor = current.columns[columnOrdinal].y;
    hiddenEmptyLines = 0;
    return true;
  };
  const input = rows[Symbol.iterator]();
  let pending,
    ahead,
    limited = false,
    positioned = false;
  sources: while (true) {
    const source = pending ?? (ahead ? ahead.value : input.next().value);
    if (!pending) ahead = undefined;
    pending = undefined;
    if (source === undefined) break;
    if (source.kind === 'gap') ahead ??= { value: input.next().value };
    const belowHeight = ahead ? lineBelowGap(source, ahead.value) : 0;
    if (result.length + flowAnchors.length >= maxRows) {
      limited = true;
      if (source.kind === 'text')
        for (const row of result)
          if (row.section === source.section && row.paragraph === source.paragraph) {
            row.editable = false;
            row.selectable = false;
          }
      break;
    }
    let row = source;
    const logicalAnchor = source.kind === 'anchor';
    if (logicalAnchor) {
      const identity = pageFlowAnchorIdentity(source);
      if (
        identity === null ||
        !Number.isSafeInteger(source.anchorUnit) ||
        source.anchorUnit < 0 ||
        source.height !== 0 ||
        source.paragraphSource !== undefined ||
        source.tableVerticalSource !== undefined ||
        (source.keepNextHeight ?? 0) !== 0
      )
        return unavailable('InvalidPageFlowAnchor');
      if (anchorIds.has(identity)) return unavailable('AmbiguousPageFlowAnchor');
      anchorIds.add(identity);
    }
    const keepNextHeight = source.keepNextHeight ?? 0;
    if (!Number.isFinite(keepNextHeight) || keepNextHeight < 0)
      return unavailable('InvalidPageKeepTogether');
    const key = `${row.section}:${row.paragraph}`;
    const flow = flows.get(key);
    if (!flow || !['text', 'gap', 'anchor'].includes(row.kind))
      return invalidRow(row, 'flow-owner');
    // Only a remeasured column layout can safely change line widths here.
    if (columnZones && measureRow && key !== previous && flow.page_break && flow.pageBreakMargin) {
      setting = { ...setting, margin: flow.pageBreakMargin };
      initial = pageReferenceBoxes(setting, { x, y });
      if (initial.state !== 'placed') return unavailable(initial.state);
    }
    const rowDeclaration = source.columnDeclaration ?? flow.column_declaration;
    const changedZone =
      columnZones && JSON.stringify(rowDeclaration) !== JSON.stringify(columnDeclaration);
    if (changedZone) {
      columnDeclaration = rowDeclaration;
      zoneOrdinal++;
    }
    const firstColumns = columnsFor(initial.boxes.page);
    if (firstColumns.state !== 'placed') return unavailable(firstColumns.error);
    // Only the fit owner can prove page-invariant horizontal rejection. A generic
    // fit callback, or positioned remeasurement, may succeed on a later page.
    const observeFit =
      horizontalFitInvariant && !logicalAnchor && !measurePositionedRow && createRowFitRejection
        ? createRowFitRejection(source, { columns: firstColumns.boxes, paper: initial.boxes.paper })
        : null;
    if (observeFit !== null && typeof observeFit !== 'function')
      return unavailable('InvalidPageRowFitRejection');

    if (measureRow && !logicalAnchor)
      row = measureRow(
        source,
        changedZone || !current
          ? firstColumns.boxes[0].width
          : current.columns[columnOrdinal].width,
      );
    if (!validRow(row)) return invalidRow(row, 'initial-measure');
    if (!Number.isFinite(row.height + keepNextHeight))
      return unavailable('InvalidPageKeepTogether');
    if (
      !current ||
      (key !== previous && flow.page_break === true && result.length + flowAnchors.length > 0)
    ) {
      if (!next()) return unavailable('PageFlowLimit');
    } else if (changedZone) {
      const bottom = current.page.y + current.page.height;
      const zoneTop = zoneBottom + zoneGap;
      if (!Number.isFinite(zoneTop + row.height)) return unavailable('InvalidPageFlowBounds');
      if (zoneTop + requiredRowHeight(row, keepNextHeight) > bottom) {
        if (!next()) return unavailable('PageFlowLimit');
      } else {
        const columns = columnsFor({ ...current.page, y: zoneTop, height: bottom - zoneTop });
        if (columns.state !== 'placed') return unavailable(columns.error);
        current.columns = columns.boxes;
        columnOrdinal = 0;
        hiddenEmptyLines = 0;
        cursor = zoneTop;
      }
    } else if (
      (key !== previous && flow.column_break === true && result.length + flowAnchors.length > 0) ||
      (source.continuingColumnCell === true &&
        source.tableIndex !== undefined &&
        source.bandOrdinal > 0)
    ) {
      let endOfTable = false;
      if (
        setting.hide_first_empty_line === true &&
        endsContinuedTableColumn(row, flow, result.at(-1), current, columnOrdinal, cursor)
      ) {
        ahead ??= { value: input.next().value };
        const following = ahead.value;
        endOfTable =
          following?.section === row.section &&
          flows.get(`${following.section}:${following.paragraph}`)?.page_break === true;
      }
      if (!endOfTable && !nextColumn()) return unavailable('PageFlowLimit');
    }
    if (measureRow && !logicalAnchor)
      row = measureRow(source, current.columns[columnOrdinal].width);
    if (!validRow(row)) return invalidRow(row, 'current-column-measure');
    if (minimumRowPage) {
      const minimum = minimumRowPage(row);
      if (!Number.isSafeInteger(minimum) || minimum < 0)
        return unavailable('InvalidPageRowPosition');
      while (current.ordinal < minimum) if (!next()) return unavailable('PageFlowLimit');
      if (measureRow && !logicalAnchor)
        row = measureRow(source, current.columns[columnOrdinal].width);
      if (!validRow(row)) return invalidRow(row, 'minimum-page-measure');
    }
    let flowAnchorY,
      unframed = row,
      defers = false,
      hiddenAtBottom,
      endsPage = false;
    // 하단에 고정된 표 바로 뒤에서 문서가 빈 줄로 끝나면 그 줄은 표보다
    // 앞에 있는 기준 줄을 따라간다. 다음 글이나 다른 개체의 자리는 바꾸지 않는다.
    const band = result.at(-1);
    if (
      band?.heldAnchorAdvance > 0 &&
      band.pageOrdinal === current.ordinal &&
      band.columnOrdinal === columnOrdinal &&
      band.section === row.section &&
      band.paragraph !== row.paragraph &&
      band.heldAnchorAdvance + row.height <= band.verticalReservationGap &&
      row.kind === 'text' &&
      row.text === '' &&
      row.startUnit === 0 &&
      row.endUnit === 0 &&
      !row.numberPrefix &&
      !row.sourceObjectAnchor &&
      !row.positionedFragments &&
      !row.paragraphSource?.text &&
      !flow.page_break &&
      !flow.column_break &&
      !changedZone &&
      !keepNextHeight &&
      current.columns.length === 1
    ) {
      ahead ??= { value: input.next().value };
      if (ahead.value === undefined) cursor = band.y + band.heldAnchorAdvance;
    }
    const spaceBelow = endsParagraph(source, previous, ahead?.value);
    const deferrable = () => {
      const column = current.columns[columnOrdinal];
      return (
        source.deferral !== undefined &&
        current.columns.length === 1 &&
        cursor > column.y &&
        row.height <= column.height
      );
    };
    while (true) {
      // This gap separates adjacent notes in the same column. A separator
      // above the first note still belongs to the column where it is placed.
      if (
        row.kind === 'gap' &&
        row.noteOwnerNode !== undefined &&
        !row.noteSeparator &&
        !flow.column_break &&
        !flow.page_break &&
        current.columns.length > 1 &&
        cursor === current.columns[columnOrdinal].y
      )
        continue sources;
      flowAnchorY = cursor;
      if (source.cutMargins)
        row = belowCutMargin(source, unframed, cursor, current.columns[columnOrdinal]);
      if (rowY && !logicalAnchor) {
        const proposed = rowY(row, {
          y: cursor,
          column: current.columns[columnOrdinal],
          pageOrdinal: current.ordinal,
          columnOrdinal,
        });
        if (!Number.isFinite(proposed) || proposed < cursor)
          return unavailable('InvalidPageRowPosition');
        cursor = proposed;
      }
      if (measurePositionedRow && !logicalAnchor) {
        row = measurePositionedRow(source, row, {
          y: cursor,
          column: current.columns[columnOrdinal],
          pageOrdinal: current.ordinal,
          columnOrdinal,
        });
        if (!validRow(row) || !positionedRowOwnerMatches(source, row))
          return invalidRow(row, 'positioned-row-owner');
      }
      // Check both owners with their original sizes before sharing the band.
      // The right-hand cells are projected with their own measured grid.
      if (
        row.tableVerticalSource &&
        !keepNextHeight &&
        !changedZone &&
        current.columns.length === 1 &&
        band?.pageOrdinal === current.ordinal &&
        band.columnOrdinal === columnOrdinal &&
        fitsBesidePictureTable(band, row, current.columns[columnOrdinal], cursor)
      ) {
        cursor = band.y;
        flowAnchorY = band.flowAnchorY ?? band.y;
        row = {
          ...row,
          height: band.height,
          pictureTableRemainder: pictureTableRemainder(row.tableVerticalSource, band),
          verticalReservationGap: band.verticalReservationGap,
          tableVerticalSource: undefined,
        };
      }
      const column = current.columns[columnOrdinal],
        fullBottom = column.y + column.height;
      const availableBottom =
        columnBottom && !logicalAnchor
          ? columnBottom(row, {
              column,
              pageOrdinal: current.ordinal,
              columnOrdinal,
              columnCount: current.columns.length,
              placedRows: result,
            })
          : fullBottom;
      if (
        !Number.isFinite(availableBottom) ||
        availableBottom < column.y ||
        availableBottom > fullBottom
      )
        return unavailable('InvalidPageColumnBottom');
      const aboveFoot = columnFoot?.column === column;
      const bottom = aboveFoot ? Math.min(availableBottom, columnFoot.y) : availableBottom;
      const fitContext = {
        column,
        paper: current.paper,
        page: current.page,
        pageOrdinal: current.ordinal,
        columnOrdinal,
        columnCount: current.columns.length,
        columns: current.columns,
      };
      const fits = rowFitsColumn && !logicalAnchor ? rowFitsColumn(row, fitContext) : true;
      if (typeof fits !== 'boolean') return unavailable('InvalidPageRowFit');
      if (
        band?.pictureTableRemainder &&
        band.pageOrdinal === current.ordinal &&
        band.columnOrdinal === columnOrdinal &&
        flowAnchorY === cursor &&
        fits &&
        !changedZone &&
        !keepNextHeight &&
        !hiddenSpace &&
        cursor <= bottom + 1e-6
      ) {
        const empty =
          row.positionedFragments?.length === 1
            ? positionedRowFragments(source, row, 1).rows?.[0]
            : row;
        const side = empty && emptyLineBesidePictures(band, empty, flow, column, cursor);
        if (side) {
          result.push(side);
          previous = key;
          continue sources;
        }
      }
      let requiredHeight = requiredRowHeight(row, keepNextHeight);
      if (belowHeight > 0 && row.height + belowHeight <= bottom - column.y)
        requiredHeight = Math.max(requiredHeight, row.height + belowHeight);
      if (requiredHeight === null) return invalidRow(row, 'required-height');
      if (source.cutMargins && row.height + source.cutMargins.bottom <= bottom - column.y)
        requiredHeight = Math.max(requiredHeight, row.height + source.cutMargins.bottom);
      if (observeFit) {
        const rejection = observeFit(row, fitContext, fits);
        if (rejection !== null) {
          if (
            !rejection ||
            typeof rejection !== 'object' ||
            Array.isArray(rejection) ||
            typeof rejection.error !== 'string' ||
            rejection.error.length === 0
          )
            return unavailable('InvalidPageRowFitRejection');
          return {
            ...rejection,
            state: 'unavailable',
            section: row.section,
            paragraph: row.paragraph,
          };
        }
      }

      // Another positioned table needs its own vertical reservation.
      if (
        fits &&
        !(aboveFoot && row.tableVerticalSource) &&
        cursor + hiddenSpace + requiredHeight <= bottom &&
        !(
          current.columns.length === 1 &&
          bottom === fullBottom &&
          !hiddenSpace &&
          largerLineAtPageEdge(row, result.at(-1), column, cursor, bottom, requiredHeight)
        )
      )
        break;
      const hides = (candidate) =>
        flowAnchorY === cursor &&
        canHideOverflowEmptyLine(candidate, flow, setting, {
          singleColumn: current.columns.length === 1,
          columnOrdinal,
          hasContent: pageHasContent,
          hiddenCount: hiddenEmptyLines,
          fits,
          cursor,
          top: column.y,
          bottom,
          previousRow: result.at(-1),
          paper: current.paper,
          pageOrdinal: current.ordinal,
          allowAtomicOverflow: columnBottom === undefined,
        });
      if (
        belowHeight > 0 &&
        ahead.value.text === '' &&
        hides({ ...ahead.value, height: row.height + ahead.value.height })
      ) {
        hiddenSpace = row.height;
        endsPage = true;
        break;
      }
      if (spaceBelow) {
        cursor = Math.max(cursor, bottom);
        endsPage = true;
        break;
      }
      if (fits && deferrable()) {
        defers = true;
        break;
      }
      // Text flowing around an object is measured again as fragments, even
      // when this paragraph is empty. Validate the caret before hiding it.
      let candidate = row;
      if (
        flow.empty_line_eligible &&
        source.paragraphSource?.text === '' &&
        row.positionedFragments?.length === 1
      ) {
        const expanded = positionedRowFragments(source, row, 1);
        if (expanded.state !== 'expanded') return expanded;
        candidate = expanded.rows[0];
      }
      if (
        hides(
          hiddenSpace > 0 ? { ...candidate, height: candidate.height + hiddenSpace } : candidate,
        )
      ) {
        // The hidden line stands below its space, as its saved place says.
        cursor += hiddenSpace;
        flowAnchorY = cursor;
        hiddenSpace = 0;
        positioned ||= candidate !== row;
        row = { ...candidate, height: 0, hiddenEmptyLine: true };
        hiddenAtBottom = bottom;
        hiddenEmptyLines++;
        break;
      }
      if (
        (columnBottom || keepNextHeight > 0) &&
        cursor === column.y &&
        requiredHeight > bottom - column.y
      )
        return {
          ...unavailable('PageColumnReservationOverflow'),
          section: row.section,
          paragraph: row.paragraph,
          ...(row.noteOwnerNode !== undefined ? { noteNode: row.noteOwnerNode } : {}),
          rowHeight: row.height,
          keepNextHeight,
          availableHeight: bottom - column.y,
        };
      if (requiredHeight > initial.boxes.page.height) return invalidRow(row, 'next-page-height');
      if (!(requiredHeight > current.columns[columnOrdinal].height ? next() : nextColumn()))
        return unavailable('PageFlowLimit');
      if (measureRow && !logicalAnchor)
        row = measureRow(source, current.columns[columnOrdinal].width);
      if (!validRow(row)) return invalidRow(row, 'next-column-measure');
      unframed = row.cutMarginTop === undefined ? row : unframed;
    }
    if (endsPage) continue;
    if (row.tableVerticalSource && !defers) {
      let reservation;
      for (let attempt = 0; attempt < 2; attempt++) {
        const column = current.columns[columnOrdinal],
          anchorKey = `${current.ordinal}:${columnOrdinal}:${key}`;
        const anchorY = paragraphAnchors.get(anchorKey) ?? cursor;
        reservation = reserveTableVerticalFlow(row.tableVerticalSource, {
          movedFirstBand: attempt === 1 && row.bandOrdinal === 0,
          anchorY,
          occupiedBottom: cursor,
          anchorAdvance: row.heldAnchorAdvance,
          // A shifted header must still fit together with its first body row.
          height:
            row.height +
            (row.bandOrdinal === 0 && row.tableVerticalSource.vertical_relative === 2
              ? keepNextHeight
              : 0),
          pageTop: column.y,
          pageBottom: column.y + column.height,
          paperTop: current.paper.y,
          paperBottom: current.paper.y + current.paper.height,
        });
        if (reservation.state === 'reserved') break;
        if (reservation.state !== 'next-page') return unavailable(reservation.error);
        if (deferrable()) {
          defers = true;
          break;
        }
        if (attempt === 1) return unavailable('TableVerticalFlowPageOverflow');
        if (!nextColumn()) return unavailable('PageFlowLimit');
      }
      if (
        !defers &&
        current.columns.length > 1 &&
        columnOrdinal === current.columns.length - 1 &&
        previous === key &&
        result.at(-1)?.pageOrdinal === current.ordinal &&
        // The paragraph may end in the preceding column while the
        // bottom-right table is the first item in this one.
        (result.at(-1).columnOrdinal === columnOrdinal ||
          (result.at(-1).columnOrdinal === columnOrdinal - 1 &&
            cursor === current.columns[columnOrdinal].y)) &&
        row.bandOrdinal === 0 &&
        !row.cutMargins &&
        row.tableVerticalSource.vertical_relative === 1 &&
        row.tableVerticalSource.vertical_alignment === 2 &&
        row.tableVerticalSource.horizontal_relative === 1 &&
        row.tableVerticalSource.horizontal_alignment === 2 &&
        row.tableVerticalSource.geometry.horizontal_offset === 0 &&
        row.tableVerticalSource.text_wrap === 1 &&
        row.tableVerticalSource.flow_with_text === true &&
        row.tableVerticalSource.allow_overlap === false &&
        !columnBottom
      ) {
        const column = current.columns[columnOrdinal];
        const previousColumn = current.columns[columnOrdinal - 1];
        const right = current.page.x + current.page.width;
        const tableLeft = right - hwpUnitPixels(row.tableVerticalSource.geometry.width);
        if (
          Math.abs(column.x + column.width - right) < 1e-6 &&
          tableLeft >= previousColumn.x + previousColumn.width
        ) {
          columnFoot = { column, y: reservation.y };
          zoneBottom = Math.max(zoneBottom, reservation.bottom);
        }
      }
      if (!defers)
        row = {
          ...row,
          // 셀은 본래의 하단 위치에 투영하고, 앞서 놓은 기준 글줄만 본문에서 센다.
          height:
            columnFoot?.column === current.columns[columnOrdinal] ||
            (row.emptyFootFrame &&
              previous === key &&
              current.columns.length === 1 &&
              result.at(-1)?.pageOrdinal === current.ordinal &&
              result.at(-1)?.kind === 'text')
              ? 0
              : row.height + reservation.gap,
          verticalReservationGap: reservation.gap,
        };
    }
    if (defers) {
      // The table did not take the space below its last preceding line.
      const extra = source.deferral.restoreSpacing,
        prior = result.at(-1);
      if (
        Number.isFinite(extra) &&
        extra > 0 &&
        prior?.kind === 'text' &&
        prior.section === row.section &&
        prior.paragraph === row.paragraph &&
        prior.pageOrdinal === current.ordinal &&
        prior.columnOrdinal === columnOrdinal &&
        Math.abs(prior.y + prior.height - cursor) < 1e-6
      ) {
        result[result.length - 1] = { ...prior, height: prior.height + extra };
        cursor += extra;
        zoneBottom = Math.max(zoneBottom, cursor);
      }
      deferred.push(row);
      pending = source.deferral.line ?? undefined;
      previous = key;
      continue;
    }
    const column = current.columns[columnOrdinal];
    if (columnBottom && !logicalAnchor) {
      const bottom = columnBottom(row, {
        column,
        pageOrdinal: current.ordinal,
        columnOrdinal,
        columnCount: current.columns.length,
        placedRows: result,
      });
      if (!Number.isFinite(bottom) || bottom < column.y || bottom > column.y + column.height)
        return unavailable('InvalidPageColumnBottom');
      // Hiding already checked the previous line's ink. Its trailing space
      // may put this zero-height line past the same reserved boundary.
      if (
        cursor + requiredRowHeight(row, keepNextHeight) > bottom &&
        (hiddenAtBottom === undefined || bottom < hiddenAtBottom)
      )
        return unavailable('PageColumnReservationOverflow');
    }
    const anchorKey = `${current.ordinal}:${columnOrdinal}:${key}`;
    if (!paragraphAnchors.has(anchorKey)) paragraphAnchors.set(anchorKey, cursor);
    const sourceEnd = source.endUnit ?? source.paragraphSource?.text.length;
    if (
      source.paragraphSource &&
      (!Number.isInteger(sourceEnd) ||
        sourceEnd > source.paragraphSource.text.length ||
        !Number.isInteger(row.endUnit) ||
        row.endUnit > sourceEnd ||
        row.endUnit < source.startUnit ||
        (row.endUnit === source.startUnit && source.startUnit < sourceEnd))
    )
      return invalidRow(row, 'source-text-range');
    const expanded =
      row.positionedFragments === undefined
        ? { state: 'expanded', rows: [row] }
        : positionedRowFragments(source, row, maxRows - result.length - flowAnchors.length);
    if (expanded.state !== 'expanded') return expanded;
    positioned ||= row.positionedFragments !== undefined;
    for (const fragment of expanded.rows)
      (logicalAnchor ? flowAnchors : result).push({
        ...fragment,
        x: column.x,
        y: cursor,
        ...(rowY || measurePositionedRow ? { flowAnchorY } : {}),
        columnOrdinal,
        zoneOrdinal,
        pageOrdinal: current.ordinal,
        referenceBoxes: { paper: current.paper, page: current.page, column },
      });
    const zeroAdvanceInk = hwp5ZeroAdvanceInkHeight(row);
    cursor += row.height;
    // The space below the last line does not count: what comes below keeps its own distance.
    zoneBottom = Math.max(
      zoneBottom,
      zeroAdvanceInk === null ? cursor - row.height + shownRowHeight(row) : cursor + zeroAdvanceInk,
    );
    previous = key;
    pageHasContent ||= row.height > 0 || zeroAdvanceInk !== null;
    const terminalBreak =
      source.paragraphSource &&
      sourceEnd === source.paragraphSource.text.length &&
      row.startUnit < sourceEnd &&
      isHardLineBreak(source.paragraphSource.text.slice(-1));
    if (source.paragraphSource && (row.endUnit < sourceEnd || terminalBreak)) {
      pending = { ...source, startUnit: row.endUnit };
    }
  }
  if (deferred.length) {
    // The last row stays last: what is measured next goes on below it.
    const last = result.pop();
    while (deferred.length) if (!next()) return unavailable('PageFlowLimit');
    if (last) result.push(last);
  }
  return {
    state: 'paginated',
    rows: result,
    pages,
    limited,
    ...(flowAnchors.length ? { flowAnchors } : {}),
    ...(positioned || columnZones || initialColumns.boxes.length > 1 ? { spatialRows: true } : {}),
    height: pages.length ? pages.at(-1).paper.y + pages.at(-1).paper.height : y,
  };
}
