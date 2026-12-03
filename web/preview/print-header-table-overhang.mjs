import { hwpUnitPixels } from './hwp-units.mjs';
import { partitionPageAreaOwnership } from './page-area-ownership.mjs';
import { printHeaderTextboxPages } from './print-header-textbox.mjs';
import { printBoundsContain } from './print-page-scene.mjs';
import { rowVisualHeight } from './row-geometry.mjs';
import { tableBorderPaintIndex, tableBorderPlanForBox } from './table-border-plan.mjs';

const sides = ['x', 'y', 'width', 'height'];
const close = (a, b) => Number.isFinite(a) && Math.abs(a - b) <= 1e-8;
const right = (box) => box.x + box.width;
const bottom = (box) => box.y + box.height;
const inside = (outer, box) =>
  box && printBoundsContain(outer, box.x, box.y, right(box), bottom(box));
const intersects = (box, left, top, rightEdge, bottomEdge) =>
  box.x < rightEdge && right(box) > left && box.y < bottomEdge && bottom(box) > top;

function ownsCurrentHeaderTable(layout, owner, table, cell, rectangle, page, sheetSection) {
  const matchesPage = (item) =>
    item.section === owner.section &&
    item.sheetSection === sheetSection &&
    item.pageOrdinal === page.ordinal;
  const boxes = (layout.boxes ?? []).filter(
    (box) => matchesPage(box) && box.tableNode === table.tableNode,
  );
  const box = boxes[0];
  const anchors = (layout.tableAnchors ?? []).filter(
    (item) => matchesPage(item) && item.tableNode === table.tableNode,
  );
  const anchor = anchors[0];
  if (
    boxes.length !== 1 ||
    box.pageArea !== 'header' ||
    box.listNode !== cell.listNode ||
    box.continuesBefore ||
    box.continuesAfter ||
    box.transform !== undefined ||
    box.pageClip !== undefined ||
    !sides.every((field) => close(box[field], rectangle[field])) ||
    anchors.length !== 1 ||
    anchor.pageArea !== 'header' ||
    anchor.anchorUnit !== table.anchorUnit ||
    anchor.hostParagraph !== table.hostParagraph
  )
    return null;
  const rows = (layout.rows ?? []).filter((row) => matchesPage(row) && row.pageArea === 'header');
  const ownedDrawings = (layout.placedDrawings ?? []).filter(
    (drawing) => matchesPage(drawing) && drawing.pageArea === 'header',
  );
  const drawings = new Map(owner.drawings.map((drawing) => [drawing.drawingNode, drawing]));
  if (
    drawings.size !== owner.drawings.length ||
    ownedDrawings.length !== drawings.size ||
    new Set(ownedDrawings.map((drawing) => drawing.drawingNode)).size !== ownedDrawings.length ||
    ownedDrawings.some((drawing) => {
      const source = drawings.get(drawing.drawingNode);
      return (
        !source ||
        !source.source.text ||
        source.hostParagraph !== drawing.hostParagraph ||
        source.anchorUnit !== drawing.anchorUnit ||
        !inside(box, drawing.rectangle)
      );
    })
  )
    return null;
  const sourceRows = new Map(owner.paragraphs.map((p) => [p.paragraph, p]));
  const tableHosts = rows.filter(
    (row) =>
      row.paragraph === table.hostParagraph &&
      row.startUnit <= table.anchorUnit &&
      table.anchorUnit < row.endUnit,
  );
  const cellRows = [];
  if (
    tableHosts.length !== 1 ||
    sourceRows.get(table.hostParagraph)?.text[table.anchorUnit] !== '\ufffc' ||
    rows.some((row) => {
      const source = sourceRows.get(row.paragraph);
      if (
        !source ||
        row.kind !== 'text' ||
        row.transform !== undefined ||
        row.pageClip !== undefined ||
        row.numberPrefix
      )
        return true;
      const rowBottom = row.y + rowVisualHeight(row);
      if (row.drawingNode !== undefined)
        return (
          source.drawingText?.drawingNode !== row.drawingNode ||
          !drawings.has(row.drawingNode) ||
          !printBoundsContain(box, row.x, row.y, right(row), rowBottom)
        );
      if (row.paragraph === table.hostParagraph)
        return (
          row.startUnit !== table.anchorUnit ||
          row.text !== '\ufffc' ||
          !printBoundsContain(page.header, row.x, row.y, row.x, rowBottom)
        );
      const hosts = ownedDrawings.filter((drawing) => drawing.hostParagraph === row.paragraph);
      const units = new Set(hosts.map((drawing) => drawing.anchorUnit));
      if (
        row.listNode !== cell.listNode ||
        row.tableNode !== table.tableNode ||
        row.text !== source.text.slice(row.startUnit, row.endUnit) ||
        !printBoundsContain(box, row.x, row.y, row.x, rowBottom) ||
        [...row.text].filter((unit) => unit === '\ufffc').length !== units.size ||
        [...units].some((unit) => row.text[unit - row.startUnit] !== '\ufffc') ||
        (row.tabPlacements?.length ?? 0) !== row.text.split('\t').length - 1 ||
        row.tabPlacements?.some(
          (tab) => tab.state !== 'placed' || tab.leader !== 'NONE' || tab.source !== 'declared',
        )
      )
        return true;
      cellRows.push(row);
      return false;
    })
  )
    return null;
  return { box, cellRows };
}

/** Check the settled physical geometry for a narrow right overhang of an original header cell. */
export function printHeaderTableOverhangs(layout, content) {
  if (content?.format !== 'hwpx' || content.tableBindingsErrors?.length) return null;
  const partition = partitionPageAreaOwnership(content);
  if (partition.state !== 'partitioned') return null;
  const borders = tableBorderPaintIndex(content);
  const seen = new Set();
  const checked = new Map();
  for (const {
    section,
    pageOrdinal,
    tableNode,
    pageArea,
    rectangle,
    sheetSection,
  } of layout.pageAreaOverflow) {
    const key = `${section}:${pageOrdinal}:${tableNode}`;
    const page = layout.pages?.[pageOrdinal];
    const band = page?.header;
    if (
      seen.has(key) ||
      pageArea !== 'header' ||
      page?.section !== (sheetSection ?? section) ||
      page.ordinal !== pageOrdinal ||
      !band ||
      !rectangle ||
      !close(rectangle.x, band.x) ||
      rectangle.y < band.y ||
      bottom(rectangle) > bottom(band) ||
      !inside(page.paper, rectangle)
    )
      return null;
    seen.add(key);
    const groups = partition.areas.filter(
      (area) =>
        area.section === section &&
        area.host === 'header' &&
        area.tables.some((table) => table.tableNode === tableNode),
    );
    const [group] = groups;
    if (
      groups.length !== 1 ||
      group.tables.length !== 1 ||
      group.pictures.length ||
      group.lines.length ||
      group.containers.length
    )
      return null;
    const declarations = content.pageAreaDeclarations ?? [];
    const matches = declarations.filter(
      (item) => item.section === section && item.sourceElement === group.area.owner_node,
    );
    if (
      matches.length !== 1 ||
      !printHeaderTextboxPages(
        { group, groups: partition.areas, declaration: matches[0], declarations },
        layout,
      )?.includes(pageOrdinal)
    )
      return null;
    const [table] = group.tables;
    const source = table.sourceGeometry;
    const width = source?.geometry?.width;
    const [cell] = table.cells ?? [];
    const nominalWidth = Math.min(band.width, hwpUnitPixels(group.area.width));
    const nominalRight = band.x + nominalWidth;
    const overhang = Math.round((right(rectangle) - nominalRight) / hwpUnitPixels(1));
    if (
      !Number.isSafeInteger(overhang) ||
      overhang <= 0 ||
      overhang > 113 ||
      !close(rectangle.width, hwpUnitPixels(width)) ||
      !close(rectangle.height, hwpUnitPixels(source.geometry.height)) ||
      !close(right(rectangle) - nominalRight, hwpUnitPixels(overhang)) ||
      source.geometry.treat_as_character !== false ||
      source.text_wrap !== 1 ||
      source.allow_overlap !== false ||
      !Array.isArray(source.out_margin) ||
      source.out_margin.length !== 4 ||
      source.out_margin.some((value) => value !== 0) ||
      table.cells.length !== 1 ||
      cell.row !== 0 ||
      cell.column !== 0 ||
      cell.rowSpan !== 1 ||
      cell.columnSpan !== 1 ||
      cell.width !== width
    )
      return null;
    const result = ownsCurrentHeaderTable(
      layout,
      group,
      table,
      cell,
      rectangle,
      page,
      sheetSection,
    );
    if (!result) return null;
    const { box, cellRows } = result;
    if (
      !close(box.referenceBoxes?.column?.x, band.x) ||
      !close(box.referenceBoxes?.column?.width, nominalWidth)
    )
      return null;
    const border = tableBorderPlanForBox(borders, box);
    const [stroke] = border.strokes ?? [];
    if (
      border.state !== 'strokes' ||
      border.strokes.length !== 1 ||
      border.fill ||
      border.diagonalDiagnostic ||
      border.diagonals?.length ||
      stroke.edge !== 3 ||
      stroke.compound ||
      stroke.pattern ||
      !close(stroke.width, (0.4 * 96) / 25.4) ||
      !printBoundsContain(
        page.paper,
        rectangle.x,
        bottom(rectangle) - stroke.width / 2,
        right(rectangle),
        bottom(rectangle) + stroke.width / 2,
      ) ||
      bottom(rectangle) + stroke.width / 2 > bottom(band)
    )
      return null;
    const paintTop = rectangle.y - stroke.width / 2;
    const paintBottom = bottom(rectangle) + stroke.width / 2;
    if (
      layout.boxes.some(
        (foreign) =>
          foreign !== box &&
          foreign.pageOrdinal === pageOrdinal &&
          intersects(foreign, nominalRight, paintTop, right(rectangle), paintBottom),
      ) ||
      (layout.placedDrawings ?? []).some(
        (foreign) =>
          foreign.pageOrdinal === pageOrdinal &&
          foreign.pageArea !== 'header' &&
          foreign.rectangle &&
          intersects(foreign.rectangle, nominalRight, paintTop, right(rectangle), paintBottom),
      )
    )
      return null;
    checked.set(box, { key, cellRows });
  }
  return checked.size ? checked : null;
}
