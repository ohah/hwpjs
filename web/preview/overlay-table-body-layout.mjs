import { followWrappedTable } from './overlay-table-companion.mjs';
import { continueOverlayCells } from './overlay-table-continuation.mjs';
import { blockTable } from './block-table-source.mjs';
import { layoutInlineGroupTableCells } from './inline-group-table-cell-layout.mjs';
import { sourceInlineTableCollisionFootprints } from './source-inline-table-collision-footprints.mjs';
import { outsideMarginPixels } from './picture-placement.mjs';
import { measureWithoutAnchors } from './anchor-unit-lookup.mjs';
import { tableSourceFailure } from './table-source-failure.mjs';
import { measureNestedTable } from './nested-table-measurement.mjs';
import { projectOverlayTablePage } from './overlay-table-page.mjs';
import { projectFloatingPicturePage } from './picture-page-projection.mjs';
import { tableAnchorCoverage } from './table-anchor-coverage.mjs';
import { pageParagraphCoverage } from './page-paragraph-coverage.mjs';

export const isOverlayTable = (table) =>
  table?.parentTableNode == null &&
  table.sourceGeometry?.geometry?.treat_as_character === false &&
  [2, 3].includes(table.sourceGeometry.text_wrap);

// A front table can continue before a hard page break without displacing
// body text. Use the normal cell paginator only after the intact placement
// proves that the table runs off the page. Keep the source and its paint order.
function continueFrontTable(content, table, placed, reference, paginate) {
  const source = table.sourceGeometry;
  const page = reference.referenceBoxes.page;
  if (
    source.text_wrap !== 3 ||
    source.flow_with_text !== true ||
    source.allow_overlap !== false ||
    source.hold_anchor === true ||
    source.vertical_relative !== 2 ||
    source.vertical_alignment !== 0 ||
    source.horizontal_relative !== 3 ||
    source.horizontal_alignment !== 0 ||
    source.geometry.vertical_offset !== 0 ||
    source.geometry.horizontal_offset !== 0 ||
    table.pagination.page_break !== 'cell' ||
    table.rows < 2 ||
    placed.rectangle.y + placed.rectangle.height <= page.y + page.height
  )
    return;
  const body = content.paragraphFlows?.filter(
    (flow) => flow.section === table.section && flow.top_level === true && flow.host === 'body',
  );
  if (!body) return;
  const index = body.findIndex((flow) => flow.paragraph === table.hostParagraph);
  if (index < 0 || body[index].single_column !== true) return;
  const next = body[index + 1];
  if (
    next?.page_break !== true ||
    next.single_column !== true ||
    next.column_break !== false ||
    !content.paragraphs.some(
      (p) =>
        p.section === table.section && p.paragraph === table.hostParagraph && p.text === '\ufffc',
    )
  )
    return;

  const split = paginate({
    ...content,
    tables: content.tables.map((t) => (t === table ? blockTable(t) : t)),
  });
  if (split?.state !== 'paginated' || split.limited) return;
  const owns = (item) => item.section === table.section && item.tableNode === table.tableNode;
  const boxes = split.boxes?.filter(owns);
  if (!boxes?.length || !boxes.some((box) => box.pageOrdinal > reference.pageOrdinal)) return;
  const tag = (item) =>
    owns(item)
      ? {
          ...item,
          tablePaintLayer: placed.tablePaintLayer,
          tablePaintZOrder: placed.tablePaintZOrder,
          positionOwnerTableNode: table.tableNode,
        }
      : item;
  return { ...split, rows: split.rows.map(tag), boxes: split.boxes.map(tag) };
}

/** Paginate normal body first; overlay cells never become cursor reservations. */
export function layoutOverlayTableBody(
  content,
  measure,
  maxRows,
  layoutBody,
  { minimumCellHeight, measureCellFlow } = {},
) {
  const fail = (error) => ({ state: 'unavailable', error });
  if (
    !Number.isSafeInteger(maxRows) ||
    maxRows < 1 ||
    typeof measure !== 'function' ||
    typeof layoutBody !== 'function' ||
    !Array.isArray(content?.tables) ||
    !Array.isArray(content.paragraphs)
  )
    return fail('InvalidOverlayTableBody');
  const sourceFailure = tableSourceFailure(content);
  if (sourceFailure) return sourceFailure;
  const roots = content.tables.filter(isOverlayTable),
    removed = new Set(roots.map((t) => `${t.section}:${t.tableNode}`));
  if (!roots.length) return fail('MissingOverlayTableSources');
  for (let size = -1; size !== removed.size;) {
    size = removed.size;
    for (const table of content.tables)
      if (removed.has(`${table.section}:${table.parentTableNode}`))
        removed.add(`${table.section}:${table.tableNode}`);
  }
  const local = new Set(
    content.paragraphs
      .filter((p) => removed.has(`${p.section}:${p.tableCell?.tableNode}`))
      .map((p) => `${p.section}:${p.paragraph}`),
  );
  const inOverlay = (d) => local.has(`${d.section}:${d.hostParagraph}`);
  if (
    content.containers?.length &&
    content.containers.every(inOverlay) &&
    content.containers.every(
      (c) =>
        c.source?.group_context === null &&
        c.source.geometry?.treat_as_character === true &&
        !c.source.caption,
    ) &&
    !content.drawings?.some(inOverlay) &&
    !content.lines?.some(inOverlay)
  ) {
    // Reserve the group during cell measurement. Project its children after the overlay moves.
    // Standalone drawings remain in the main flow, including their text paragraphs.
    const cells = { ...content, drawings: [] };
    return layoutInlineGroupTableCells(cells, measure, maxRows, (_core, glyph, limit, options) => {
      const page = layoutOverlayTableBody(
        { ...content, containers: [] },
        glyph,
        limit,
        layoutBody,
        {
          minimumCellHeight,
          measureCellFlow: options.measureCellFlow,
        },
      );
      return page.state === 'paginated' ? options.completeLayout(page) : page;
    });
  }
  if (
    content.drawings?.some(inOverlay) ||
    content.containers?.some(inOverlay) ||
    content.lines?.some(inOverlay) ||
    content.pictures?.some(
      (p) => local.has(`${p.section}:${p.paragraph}`) && p.geometry?.treatAsCharacter !== true,
    )
  )
    return fail('UnsupportedOverlayTableDrawings');
  const anchors = roots.map((t) => ({
    section: t.section,
    paragraph: t.hostParagraph,
    anchorUnit: t.anchorUnit,
    node: t.tableNode,
  }));
  for (const anchor of anchors) {
    const owners = content.paragraphs.filter(
      (p) => p.section === anchor.section && p.paragraph === anchor.paragraph,
    );
    if (
      owners.length !== 1 ||
      owners[0].tableCell ||
      !Number.isSafeInteger(anchor.anchorUnit) ||
      owners[0].text?.[anchor.anchorUnit] !== '\ufffc'
    )
      return fail('InvalidOverlayTableHost');
  }
  const body = {
    ...content,
    tables: content.tables.filter((t) => !removed.has(`${t.section}:${t.tableNode}`)),
    paragraphs: content.paragraphs.filter((p) => !local.has(`${p.section}:${p.paragraph}`)),
    paragraphFlows: content.paragraphFlows?.filter(
      (p) => !local.has(`${p.section}:${p.paragraph}`),
    ),
    pictures: content.pictures?.filter((p) => !local.has(`${p.section}:${p.paragraph}`)),
    floatingDrawingAnchors: [...(content.floatingDrawingAnchors ?? []), ...anchors],
  };
  const bodyMeasure = measureWithoutAnchors(measure, anchors);
  const base = layoutBody(body, bodyMeasure, maxRows);
  if (base?.state !== 'paginated') return base;
  if (base.limited || !Array.isArray(base.rows) || !Array.isArray(base.pages))
    return fail('IncompleteOverlayTableBody');
  const result = {
    ...base,
    rows: base.rows.map((row) => {
      const owned = anchors.filter(
        (a) =>
          a.section === row.section &&
          a.paragraph === row.paragraph &&
          row.startUnit <= a.anchorUnit &&
          a.anchorUnit < row.endUnit,
      );
      return owned.length
        ? {
            ...row,
            inlineTables: [
              ...(row.inlineTables ?? []),
              ...owned.map((a) => ({ tableNode: a.node, unit: a.anchorUnit })),
            ],
          }
        : row;
    }),
    boxes: [...(base.boxes ?? [])],
    tableAnchors: [...(base.tableAnchors ?? [])],
    flowPictures: [...(base.flowPictures ?? [])],
  };
  const overlayBounds = new Map();
  for (const table of roots) {
    const source = table.sourceGeometry,
      g = source.geometry;
    // Reuse the same current UTF-16 owner and paragraph-fragment reference policy as floating shapes.
    const reference = projectFloatingPicturePage(
      {
        state: 'located',
        section: table.section,
        paragraph: table.hostParagraph,
        pictureNode: table.tableNode,
        anchorUnit: table.anchorUnit,
        columnAnchorLine: table.columnAnchorLine,
        geometry: {
          width: g.width,
          height: g.height,
          widthRelative: g.width_relative,
          heightRelative: g.height_relative,
          treatAsCharacter: false,
          horizontalOffset: g.horizontal_offset,
          verticalOffset: g.vertical_offset,
        },
        position: {
          relations: [
            source.vertical_relative,
            source.horizontal_relative,
            source.vertical_alignment,
            source.horizontal_alignment,
          ],
        },
      },
      content.paragraphs,
      base.rows,
    );
    if (reference.state !== 'placed') return { ...reference, tableNode: table.tableNode };
    const remaining = maxRows - result.rows.length - (result.repeatedTableHeaderRows?.length ?? 0);
    if (remaining < 1) return fail('OverlayTableLayoutLimit');
    const measured = measureNestedTable(content, table, measure, {
      maxRows: remaining,
      overflow: 'visible',
      minimumCellHeight,
      measureCellFlow,
    });
    if (measured.state !== 'measured') return { ...measured, tableNode: table.tableNode };
    const host = base.rows.find(
      (row) =>
        row.section === table.section &&
        row.paragraph === table.hostParagraph &&
        row.startUnit <= table.anchorUnit &&
        row.endUnit > table.anchorUnit,
    );
    let placed = projectOverlayTablePage(table, measured, reference.referenceBoxes, {
      pageOrdinal: reference.pageOrdinal,
      columnOrdinal: host?.columnOrdinal ?? 0,
      maxRows: remaining,
    });
    if (placed.state !== 'placed') return { ...placed, tableNode: table.tableNode };
    if (
      removed.size === 1 &&
      !measureCellFlow &&
      !content.pictures?.some((p) => local.has(`${p.section}:${p.paragraph}`))
    ) {
      const split = continueFrontTable(content, table, placed, reference, (body) =>
        layoutBody(body, measure, maxRows),
      );
      if (split) return split;
    }
    placed = followWrappedTable(
      table,
      content.tables,
      base,
      host,
      reference,
      placed,
      (boxes, location) =>
        projectOverlayTablePage(table, measured, boxes, { ...location, maxRows: remaining }),
    );
    placed = continueOverlayCells(
      content,
      table,
      measured,
      reference,
      placed,
      base.pages,
      remaining,
    );
    const [left, right, top, bottom] = outsideMarginPixels(source.out_margin);
    overlayBounds.set(`${table.section}:${table.tableNode}`, {
      table,
      outerInsets: { left, right, top, bottom },
    });
    result.rows.push(...placed.rows);
    result.boxes.push(...placed.boxes);
    result.flowPictures.push(...(placed.flowPictures ?? []));
    if (placed.repeatedTableHeaderRows?.length) {
      for (const key of ['repeatedTableHeaderRows', 'repeatedTableHeaderBoxes'])
        result[key] = [...(result[key] ?? []), ...placed[key]];
    }
    result.tableAnchors.push({
      section: table.section,
      tableNode: table.tableNode,
      hostParagraph: table.hostParagraph,
      anchorUnit: table.anchorUnit,
    });
  }
  const controls = tableAnchorCoverage(content, result);
  if (controls.state !== 'covered') return controls;
  const coverage = pageParagraphCoverage(content.paragraphs, [...result.rows, ...controls.rows]);
  if (coverage.state !== 'complete') return coverage;
  return {
    ...result,
    ...sourceInlineTableCollisionFootprints({ tables: overlayBounds }, result, content),
    rows: result.rows.toSorted((a, b) => a.pageOrdinal - b.pageOrdinal || a.y - b.y || a.x - b.x),
    spatialRows: true,
  };
}
