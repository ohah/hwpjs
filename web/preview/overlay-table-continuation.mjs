import { layoutFloatingCellPages } from './floating-cell-page-layout.mjs';

// A front table may run over the empty paragraphs on the following page.
// Project on the existing single-column pages without moving the body cursor.
export function continueOverlayCells(content, table, measured, reference, placed, pages, maxRows) {
  const source = table.sourceGeometry;
  const { page, paragraph } = reference.referenceBoxes;
  if (
    source.text_wrap !== 3 ||
    source.flow_with_text !== true ||
    source.hold_anchor === true ||
    source.horizontal_relative !== 3 ||
    source.horizontal_alignment !== 0 ||
    source.geometry.horizontal_offset !== 0 ||
    source.geometry.vertical_offset < 0 ||
    source.geometry.vertical_offset > 0x7fffffff ||
    table.pagination.page_break !== 'cell' ||
    placed.rectangle.y + placed.rectangle.height <= page.y + page.height ||
    content.pageSettings?.length !== 1 ||
    reference.pageOrdinal + 1 >= pages.length
  )
    return placed;

  const host = content.paragraphs.find(
    (p) => p.section === table.section && p.paragraph === table.hostParagraph,
  );
  if (!/^ *\ufffc *$/u.test(host?.text)) return placed;
  const split = layoutFloatingCellPages(table, measured, content.pageSettings[0], host, {
    pageOrdinal: reference.pageOrdinal,
    anchorY: paragraph.y,
    maxRows,
    maxPages: Math.min(pages.length, 2000),
    front: true,
  });
  if (
    split.state !== 'placed' ||
    split.pages.length < 2 ||
    split.firstPageOrdinal !== reference.pageOrdinal ||
    split.rows.length + (split.repeatedTableHeaderRows?.length ?? 0) > maxRows ||
    split.rows.length !== placed.rows.length ||
    split.flowPictures?.length !== placed.flowPictures?.length
  )
    return placed;

  const same = (a, b) =>
    ['x', 'y', 'width', 'height'].every((key) => Math.abs(a?.[key] - b?.[key]) < 1e-7);
  for (const next of split.pages) {
    const current = pages[next.ordinal];
    if (
      current?.section !== table.section ||
      current.columns?.length !== 1 ||
      !same(current.columns[0], next.page) ||
      !same(current.page, next.page) ||
      !same(current.paper, next.paper)
    )
      return placed;
  }
  const first = split.boxes.find(
    (box) =>
      box.pageOrdinal === reference.pageOrdinal &&
      box.tableNode === table.tableNode &&
      Math.abs(box.x - placed.rectangle.x) < 1e-7 &&
      Math.abs(box.y - placed.rectangle.y) < 1e-7,
  );
  if (!first) return placed;

  const tag = (item) => ({
    ...item,
    tablePaintLayer: placed.tablePaintLayer,
    tablePaintZOrder: placed.tablePaintZOrder,
    positionOwnerTableNode: table.tableNode,
  });
  return {
    ...placed,
    rows: split.rows.map(tag),
    boxes: split.boxes.map(tag),
    flowPictures: split.flowPictures?.map(tag),
    repeatedTableHeaderRows: split.repeatedTableHeaderRows?.map(tag),
    repeatedTableHeaderBoxes: split.repeatedTableHeaderBoxes?.map(tag),
  };
}
