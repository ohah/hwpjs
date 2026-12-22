import { hwp5CellPictureRun, pictureCellMembers } from '../../js/picture-cell-members.mjs';
import { matchesSpanningPictureCell } from '../../js/spanning-picture-cell.mjs';
import { hwp5PictureBaseMatches } from './hwp5-picture-absent-tail-profile.mjs';
import { placedCellPicture } from './print-inline-cell-picture.mjs';
import { sourceTableCellInsets } from './table-source-insets.mjs';
import { placeFloatingPicture } from './picture-placement.mjs';
import { printBoundsContain } from './print-page-scene.mjs';

// The strict geometry is absent for a table with unknown flags. Its cells still
// use the inner margins of the source table.
function inlineCellInsets(table, cell) {
  return sourceTableCellInsets(
    table.sourceGeometry
      ? table
      : { sourceGeometry: { in_margin: table.layoutSource?.inner_margins } },
    cell,
  );
}

export function hwp5PrintCellPictureOwner(
  content,
  picture,
  flow,
  inline = false,
  runs = new Map(),
) {
  if (
    flow?.host !== 'table_cell' ||
    flow.top_level !== false ||
    (!inline && picture.anchorUnit !== 0)
  )
    return null;
  const { section, paragraph } = picture;
  const hosts = content.paragraphs.filter(
    (p) => p.section === section && p.paragraph === paragraph,
  );
  const [host] = hosts;
  const wrapped = !inline && picture.flow?.textWrap === 0;
  const address = host?.tableCell;
  if (
    hosts.length !== 1 ||
    host.clipped ||
    (inline
      ? host.text?.[picture.anchorUnit] !== '\ufffc'
      : wrapped
        ? !host.text?.startsWith('\ufffc')
        : host.text !== '\ufffc') ||
    !address ||
    address.listNode !== flow.list_node ||
    ((address.rowSpan !== 1 || address.columnSpan !== 1) &&
      (!inline || !matchesSpanningPictureCell(content, host)))
  )
    return null;
  const tables = (content.tables ?? []).filter(
    (table) => table.section === section && table.tableNode === address.tableNode,
  );
  const [table] = tables;
  if (tables.length !== 1 || table.partial || table.parentTableNode != null) return null;
  const cells = table.cells.filter(
    (cell) =>
      cell.listNode === address.listNode &&
      cell.row === address.row &&
      cell.column === address.column &&
      cell.rowSpan === address.rowSpan &&
      cell.columnSpan === address.columnSpan &&
      (inline
        ? cell.paragraphs?.includes(paragraph)
        : (wrapped || cell.paragraphs?.length === 1) && cell.paragraphs?.[0] === paragraph),
  );
  const roots = content.currentParagraphFlows.filter(
    (source) => source.section === section && source.paragraph === table.hostParagraph,
  );
  const body = content.paragraphs.filter(
    (p) => p.section === section && p.paragraph === table.hostParagraph,
  );
  if (
    cells.length !== 1 ||
    roots.length !== 1 ||
    roots[0].top_level !== true ||
    roots[0].host !== 'body' ||
    body.length !== 1 ||
    body[0].clipped ||
    body[0].tableCell ||
    body[0].text?.[table.anchorUnit] !== '\ufffc'
  )
    return null;
  if (inline) {
    const insets = inlineCellInsets(table, cells[0]);
    let group = runs.get(cells[0]);
    if (!group) {
      const members = pictureCellMembers(content, cells[0], host);
      if (!members) return null;
      const multiple =
        host.text.indexOf('\ufffc') !== host.text.lastIndexOf('\ufffc') ||
        members.some((row) => row !== host && row.text.includes('\ufffc'));
      const run = multiple ? hwp5CellPictureRun(content, host, members) : null;
      if (multiple && !run) return null;
      group = { members, run };
      runs.set(cells[0], group);
    }
    const { members, run } = group;
    if (!members.includes(host) || (run && !run.units.has(picture))) return null;
    return insets
      ? {
          table,
          address,
          cell: cells[0],
          body: body[0],
          root: roots[0],
          inline: true,
          run,
          host,
          members,
          insets,
        }
      : null;
  }
  if (!wrapped) return { table, address, cell: cells[0], body: body[0], root: roots[0] };
  const source = cells[0];
  const insets = sourceTableCellInsets(table, source);
  const members = content.paragraphs.filter(
    (p) =>
      p.section === section &&
      p.tableCell?.tableNode === address.tableNode &&
      p.tableCell.listNode === address.listNode,
  );
  if (
    !insets ||
    new Set(source.paragraphs).size !== source.paragraphs.length ||
    members.length !== source.paragraphs.length ||
    members.some(
      (p, i) =>
        p.paragraph !== source.paragraphs[i] ||
        p.clipped ||
        typeof p.text !== 'string' ||
        /[\t\ufffc]/u.test(p.text.slice(i === 0 ? 1 : 0)),
    )
  )
    return null;
  return { table, address, wrapped, insets, members };
}

// Every preceding eight-unit GSO adds seven units to the raw offset.
// Rejoin physical records here, independently of the display aliases.
export function matchesInlineCellSource(owner, picture, flow, root, raw) {
  const { host, table, cell } = owner;
  const { anchor, source } = root;
  const ref = host.currentReference;
  const unit = picture.anchorUnit;
  const sourceUnit = owner.run ? owner.run.units.get(picture) : unit;
  const [left, top, right, bottom] = raw?.crop ?? [];
  const clip = picture.crop?.clip;
  return (
    flow.generated === false &&
    flow.template_node === flow.source_node &&
    flow.source_node === source.paragraph_node &&
    ref?.kind === 'original' &&
    ref.section === picture.section &&
    ref.id === String(flow.source_node) &&
    flow.parent_node === table.anchorSource?.control_node &&
    table.anchorSource?.table_record_node === table.tableNode &&
    table.anchorSource.paragraph === table.hostParagraph &&
    cell.layoutSource?.table_record_node === table.tableNode &&
    cell.layoutSource.list_node === flow.list_node &&
    (owner.run != null ||
      (host.sourceOffsets?.length === 2 &&
        host.sourceOffsets[0].at === 0 &&
        host.sourceOffsets[0].source === 0 &&
        host.sourceOffsets[1].at === unit + 1 &&
        host.sourceOffsets[1].source === unit + 8)) &&
    anchor?.paragraph === picture.paragraph &&
    anchor.control_node === root.controlNode &&
    anchor.component_node === picture.pictureNode &&
    anchor.source_unit === sourceUnit &&
    anchor.current_unit === sourceUnit &&
    source.control_node === root.controlNode &&
    source.component_node === picture.pictureNode &&
    source.offset_x === 0 &&
    source.offset_y === 0 &&
    source.width === picture.geometry.width &&
    source.height === picture.geometry.height &&
    raw?.component_node === picture.pictureNode &&
    raw.picture_node === picture.recordNode &&
    raw.crop?.length === 4 &&
    clip?.length === 4 &&
    clip[0] === left &&
    clip[1] === right &&
    clip[2] === top &&
    clip[3] === bottom &&
    !!picture.source &&
    hwp5PictureBaseMatches(raw, picture.source)
  );
}

function indexWrappedRows(owner, rows, ordinal, cell, bounds, inkRows) {
  if (!inkRows) return false;
  let index = 0;
  // Bind the complete UTF-16 intervals, including empty paragraphs and soft wraps.
  for (const p of owner.members) {
    let unit = 0;
    do {
      const row = rows[index++];
      if (
        !row ||
        row.numberPrefix ||
        row.memoPane ||
        !Number.isSafeInteger(row.endUnit) ||
        (p.text.length > 0 && row.endUnit === unit) ||
        row.kind !== 'text' ||
        row.pageOrdinal !== ordinal ||
        row.pageClip !== undefined ||
        row.transform !== undefined ||
        row.pageArea !== undefined ||
        row.paragraph !== p.paragraph ||
        row.startUnit !== unit ||
        row.endUnit < unit ||
        row.endUnit > p.text.length ||
        row.text !== p.text.slice(unit, row.endUnit) ||
        inkRows.has(row)
      )
        return false;
      unit = row.endUnit;
      inkRows.set(row, { key: cell.section + ':' + cell.listNode, frame: cell, excluded: bounds });
    } while (unit < p.text.length);
  }
  return index === rows.length;
}

export function verifyHwp5PrintCellPicture(owner, item, placement, layout, sheet, bounds, inkRows) {
  const { picture, visualBounds } = item;
  const placed = placedCellPicture(owner, picture, layout, sheet);
  if (
    !placed ||
    placement.cell?.tableNode !== placed.cell.tableNode ||
    placement.cell?.listNode !== placed.cell.listNode
  )
    return false;
  const { cell, rows, row } = placed;
  const { ordinal } = sheet;
  // Text wrapping and alignment can move the marker row. The source
  // padding identifies the unshifted cell-local column in these cases.
  const frame = {
    x: owner.insets ? cell.x + owner.insets.left : row.x,
    y: row.y,
    width: row.width,
    height: row.height,
  };
  const projected = placeFloatingPicture(picture, { paragraph: frame, column: frame });
  // A centered floating marker has no visible glyphs. Still require its
  // single physical row to be visited in the same pass as the bitmap.
  if (!owner.wrapped && owner.insets && inkRows) {
    if (inkRows.has(row)) return false;
    inkRows.set(row, { key: cell.section + ':' + cell.listNode, frame: cell, excluded: bounds });
  }
  const { x, y, width, height } = visualBounds;
  return (
    printBoundsContain(cell, x, y, x + width, y + height) &&
    printBoundsContain(cell, ...bounds) &&
    printBoundsContain(sheet, ...bounds) &&
    projected.state === 'placed' &&
    ['x', 'y', 'width', 'height'].every((key) => projected.rectangle[key] === item[key]) &&
    (!owner.wrapped || indexWrappedRows(owner, rows, ordinal, cell, bounds, inkRows))
  );
}
