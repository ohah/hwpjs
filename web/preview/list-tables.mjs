import { inlineShapeBox, placeInlineShape } from './inline-shape-box.mjs';
import { layoutInlineTablePageContent } from './inline-table-page-content.mjs';
import { measureNestedInlineTableObject } from './nested-inline-table-object-measurement.mjs';
import { measureNestedTable } from './nested-table-measurement.mjs';
import { singleCellPictureColumn } from './single-cell-picture-column.mjs';
import { isSingleInlineTableHost } from './single-inline-table-host.mjs';
import { textMeasurement } from './text-measurement.mjs';
import { paragraphSpacing } from './paragraph-geometry.mjs';

const at = (section, number) => `${section}:${number}`;
const mark = ({ section, hostParagraph, anchorUnit }) =>
  `${section}:${hostParagraph}:${anchorUnit}`;

/** Beside the text of a box there is no page to float on. Such a table shows at its mark. */
const inLine = ({ sourceGeometry: source }) =>
  source?.geometry && !source.geometry.treat_as_character
    ? { ...source, geometry: { ...source.geometry, treat_as_character: true } }
    : source;

const NOTE = /^section:\d+:(?:footnote|endnote):/;

// In the local planning view even a floating table becomes an inline box.
// Keep the original wrapping mode for the line occupied by that box alone.
export function endnoteTableHost(row, table) {
  const source = table.sourceGeometry;
  if (
    row.text !== '\ufffc' ||
    table.anchorUnit !== 0 ||
    !/^section:\d+:endnote:/.test(row.selectionOwner ?? '') ||
    source?.geometry?.treat_as_character !== false ||
    source.text_wrap !== 1 ||
    source.flow_with_text !== true ||
    source.vertical_relative !== 2 ||
    source.vertical_alignment !== 0 ||
    source.geometry.vertical_offset !== 0 ||
    paragraphSpacing(row.paragraphShape).kind !== 0
  )
    return row;
  return { ...row, paragraphShape: { ...row.paragraphShape, blockEndnoteTable: true } };
}

/**
 * Text of drawings, of notes and of headers and footers. A header with nothing but one table has
 * its own path.
 */
function listHosts(content) {
  const hosts = new Map(),
    areas = new Set(
      (content.paragraphFlows ?? [])
        .filter((flow) => ['header', 'footer'].includes(flow.host))
        .map((flow) => at(flow.section, flow.paragraph)),
    );
  const roots = new Map();
  for (const row of content.paragraphs) {
    const key = at(row.section, row.paragraph),
      area = areas.has(key) && (row.selectionOwner ?? 'area');
    if (row.tableCell || row.tableCaption || row.drawingCaption) continue;
    if (row.drawingText || NOTE.test(row.selectionOwner ?? '')) hosts.set(key, { row });
    else if (area) {
      hosts.set(key, { row, area });
      roots.set(area, (roots.get(area) ?? 0) + 1);
    }
  }
  return { hosts, alone: (area) => roots.get(area) === 1 };
}

/**
 * Tables in the text of a text box, a note, a header or a footer. The layout of that text
 * keeps the room of each table in its line. Its cells are placed from the line
 * afterwards. Null when there is no such table.
 */
export function liftListTables(content, measure, maxRows) {
  if (!content.tables?.length || typeof measure !== 'function') return null;
  const { hosts, alone } = listHosts(content);
  if (!hosts.size) return null;
  const found = [];
  const blockHosts = new Map();
  for (const table of content.tables) {
    const host = hosts.get(at(table.section, table.hostParagraph));
    if (
      !host ||
      host.row.clipped ||
      host.row.text?.[table.anchorUnit] !== '\ufffc' ||
      (host.area && alone(host.area) && isSingleInlineTableHost(host.row, table))
    )
      continue;
    const box = inlineShapeBox({
      geometry: inLine(table)?.geometry,
      flow: { outside_margins: table.sourceGeometry?.out_margin },
    });
    if (box) {
      found.push(table);
      const projected = endnoteTableHost(host.row, table);
      if (projected !== host.row) blockHosts.set(host.row, projected);
    }
  }
  if (!found.length) return null;

  const children = new Map();
  for (const table of content.tables) {
    if (table.parentTableNode == null) continue;
    const key = at(table.section, table.parentTableNode);
    children.set(key, [...(children.get(key) ?? []), table]);
  }
  const lifted = new Map();
  const collect = (table) => {
    const key = at(table.section, table.tableNode);
    if (lifted.has(key)) return;
    lifted.set(key, table);
    for (const child of children.get(key) ?? []) collect(child);
  };
  found.forEach(collect);
  const inside = new Set();
  const within = (row) => {
    const owner = row.tableCell ?? row.tableCaption;
    return owner && lifted.has(at(row.section, owner.tableNode));
  };
  for (const row of content.paragraphs) if (within(row)) inside.add(at(row.section, row.paragraph));
  // Shapes in these cells have no place on the page yet.
  for (const key of [
    'drawings',
    'rectangles',
    'lines',
    'ellipses',
    'polygons',
    'containers',
    'oles',
  ])
    if (
      content[key]?.some((row) => inside.has(at(row.section, row.hostParagraph ?? row.paragraph)))
    )
      return null;

  const roots = found.map((table) => ({
    ...table,
    sourceGeometry: inLine(table),
    parentTableNode: null,
    parentListNode: null,
  }));
  const rootOf = new Map(roots.map((table) => [at(table.section, table.tableNode), table]));
  const cells = {
    ...content,
    tables: [...lifted].map(([key, table]) => rootOf.get(key) ?? table),
    paragraphs: content.paragraphs.filter(within),
  };
  const entries = [],
    boxes = new Map();
  let used = 0;
  for (const table of roots) {
    const measured = measureNestedTable(cells, table, measure, {
      maxRows: Math.max(1, maxRows - used),
      overflow: 'visible',
      pictureReferences: singleCellPictureColumn,
    });
    if (measured.state !== 'measured') return { failure: measured };
    const object = measureNestedInlineTableObject(
      table,
      measured,
      content.paragraphs,
      measure,
      Math.max(1, maxRows - used),
    );
    if (object.state !== 'object-measured') return { failure: object };
    used += object.rowCount;
    const { width, height, outerInsets: margins } = object;
    const box = { left: margins.left, top: margins.top, width, height };
    entries.push({ table, measured, box, margins, captionReservation: object.captionReservation });
    boxes.set(mark(table), box);
  }
  const outside = (row) => !inside.has(at(row.section, row.paragraph));
  return {
    content: {
      ...content,
      tables: content.tables.filter((table) => !lifted.has(at(table.section, table.tableNode))),
      paragraphs: content.paragraphs.filter(outside).map((row) => blockHosts.get(row) ?? row),
      ...(content.paragraphFlows && { paragraphFlows: content.paragraphFlows.filter(outside) }),
      ...(content.pictures && { pictures: content.pictures.filter(outside) }),
      ...(content.hwp5Drawings && {
        hwp5Drawings: content.hwp5Drawings.filter(
          (row) => !inside.has(at(row.section, row.hostParagraph)),
        ),
      }),
    },
    measure: (text, paragraph, unit, kind) => {
      const box =
        kind === 'text' &&
        text !== '' &&
        boxes.get(`${paragraph.section}:${paragraph.paragraph}:${unit}`);
      if (!box) return measure(text, paragraph, unit, kind);
      const { height } = textMeasurement(measure('', paragraph, unit, kind));
      return { width: box.width, height: Math.max(box.height, height), spacingBasisHeight: height };
    },
    complete: (layout) =>
      layout.state === 'paginated' ? placeListTables(layout, entries, maxRows) : layout,
  };
}

function placeListTables(layout, entries, maxRows) {
  const unavailable = (error, table) => ({
    state: 'unavailable',
    error,
    section: table.section,
    paragraph: table.hostParagraph,
    tableNode: table.tableNode,
  });
  const laidOut = new Set(
    layout.rows.filter((row) => row.kind === 'text').map((row) => at(row.section, row.paragraph)),
  );
  const placedLines = new Map(),
    rows = [],
    boxes = [...(layout.boxes ?? [])],
    captions = [...(layout.tableCaptionBounds ?? [])],
    flowPictures = [...(layout.flowPictures ?? [])];
  for (const { table, measured, box, margins, captionReservation } of entries) {
    // A header repeats on its pages, so every line that holds the mark gets the table.
    const hosts = layout.rows.filter(
      (row) =>
        row.kind === 'text' &&
        row.section === table.section &&
        row.paragraph === table.hostParagraph &&
        row.startUnit <= table.anchorUnit &&
        table.anchorUnit < row.endUnit,
    );
    if (!hosts.length) {
      // The first page can hide its header or footer. Text without a line on any page has no
      // place for its table either.
      if (!laidOut.has(at(table.section, table.hostParagraph))) continue;
      return unavailable('MissingListTableHost', table);
    }
    for (const host of hosts) {
      if (host.transform !== undefined) return unavailable('UnsupportedTurnedListTable', table);
      const placed = placeInlineShape(table, box, [host]);
      if (placed.state !== 'placed') return unavailable(placed.error, table);
      // The painter leaves out the mark of a table that it knows from the line.
      placedLines.set(host, [
        ...(placedLines.get(host) ?? host.inlineTables ?? []),
        { tableNode: table.tableNode, unit: table.anchorUnit },
      ]);
      const { x, y } = placed.rectangle;
      const projected = layoutInlineTablePageContent(
        table,
        measured,
        {
          objectNode: table.tableNode,
          section: table.section,
          paragraph: table.hostParagraph,
          unit: table.anchorUnit,
          pageOrdinal: host.pageOrdinal,
          columnOrdinal: host.columnOrdinal,
          referenceBoxes: host.referenceBoxes,
          rectangle: {
            x: x - margins.left,
            y: y - margins.top,
            width: box.width,
            height: box.height,
          },
        },
        margins,
        {
          maxRows: Math.max(1, maxRows - layout.rows.length - rows.length),
          captionReservation,
          bounded: false,
        },
      );
      if (projected.state !== 'placed') return projected;
      const owner = Object.fromEntries(
        ['pageArea', 'pageNumber', 'drawingPaintLayer', 'drawingPaintZOrder']
          .filter((key) => host[key] !== undefined)
          .map((key) => [key, host[key]]),
      );
      rows.push(...projected.rows.map((row) => ({ ...row, ...owner })));
      boxes.push(...projected.boxes.map((cell) => ({ ...cell, ...owner })));
      captions.push(...(projected.tableCaptionBounds ?? []));
      flowPictures.push(
        ...(projected.flowPictures ?? []).map((picture) => ({ ...picture, ...owner })),
      );
    }
  }
  for (const row of layout.rows) {
    const inlineTables = placedLines.get(row);
    rows.push(inlineTables ? { ...row, inlineTables } : row);
  }
  return {
    ...layout,
    rows: rows.toSorted((a, b) => a.pageOrdinal - b.pageOrdinal || a.y - b.y || a.x - b.x),
    boxes,
    ...(flowPictures.length ? { flowPictures } : {}),
    ...(captions.length ? { tableCaptionBounds: captions } : {}),
    spatialRows: true,
  };
}
