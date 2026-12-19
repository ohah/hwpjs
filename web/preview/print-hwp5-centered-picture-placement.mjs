import { centeredRaster, fullRaster } from './print-picture-raster.mjs';
import { hwpUnitPixels } from './hwp-units.mjs';
import { paragraphLineAdvance, paragraphLineGeometry } from './paragraph-geometry.mjs';
import { picturePaintPlan } from './picture-paint-plan.mjs';
import { currentCenteredPictureSource } from './print-hwp5-centered-picture-source.mjs';
import { placedHwp5CellPicture } from './print-hwp5-cell-picture.mjs';
import { printBoundsContain } from './print-page-scene.mjs';

const sameBox = (a, b) => !!a && !!b && ['x', 'y', 'width', 'height'].every((k) => a[k] === b[k]);
// Only independent sums of CSS offsets may differ by floating-point rounding.
// Paper and cell containment and the actual draw coordinates stay exact.
const near = (a, b) =>
  Number.isFinite(a) &&
  Number.isFinite(b) &&
  Math.abs(a - b) <= 4 * Number.EPSILON * Math.max(1, Math.abs(a), Math.abs(b));

function inColumn(item, page) {
  const refs = item?.referenceBoxes;
  return (
    item?.pageOrdinal === page.ordinal &&
    item.columnOrdinal === 0 &&
    item.pageArea === undefined &&
    item.transform === undefined &&
    item.pageClip === undefined &&
    sameBox(refs?.paper, page.paper) &&
    sameBox(refs.page, page.page) &&
    sameBox(refs.column, page.columns[0])
  );
}

function matchesCellFrame({ cellOwner, host }, box, row, rect, inline, page) {
  const { insets, cell } = cellOwner;
  const left = box.x + insets.left,
    top = box.y + insets.top;
  const width = box.width - insets.left - insets.right;
  const height = box.height - insets.top - insets.bottom;
  const slack = height - rect.height;
  const offset = cell.sourceVerticalAlignment === 1 ? slack / 2 : slack;
  if (
    !inColumn(box, page) ||
    !near(box.width, hwpUnitPixels(cell.width)) ||
    !printBoundsContain(box, rect.x, rect.y, rect.x + rect.width, rect.y + rect.height) ||
    !near(row.y, top + offset) ||
    (slack < 0 && !near(height, rect.height)) ||
    rect.x < left ||
    rect.x + rect.width > left + width
  )
    return false;
  if (inline) return row.x === left && near(row.width, width) && row.height === rect.height;
  // Alignment moves the empty marker row, never its cell-local COLUMN origin.
  const shift = paragraphLineGeometry(
    { alignment: host.paragraphShape.alignment },
    width,
    0,
    false,
  ).x;
  return (
    row.textHeight === row.height &&
    row.paragraphX === undefined &&
    near(row.paragraphReferenceX, -shift) &&
    near(row.paragraphReferenceWidth, width) &&
    near(row.x, left + shift) &&
    near(row.width, width - shift) &&
    near(row.x + row.paragraphReferenceX, left)
  );
}

// The single-section body producer omits the redundant page owner. Check
// the same unique paragraph section as host-print and both native sources.
function firstBodyPage(content, layout, page, section) {
  return (
    layout.pages[0] === page &&
    content.sectionSources?.length === 1 &&
    content.sectionSources[0].section === section &&
    content.pageSources?.length === 1 &&
    content.pageSources[0].section === section &&
    content.paragraphs.every((p) => p.section === section) &&
    layout.pages.every((p) => p.section === undefined || p.section === section)
  );
}

function followsBodyRow(rows, row, page, shape) {
  const previous = rows[rows.indexOf(row) - 1];
  return (
    previous?.kind === 'text' &&
    inColumn(previous, page) &&
    previous.section === row.section &&
    previous.paragraph + 1 === row.paragraph &&
    previous.tableNode === undefined &&
    previous.drawingNode === undefined &&
    previous.lastLine === true &&
    previous.height > 0 &&
    previous.y >= page.columns[0].y &&
    previous.y + previous.height === row.y &&
    row.lastLine === true &&
    row.paragraphShape?.alignment === shape.alignment &&
    row.height === paragraphLineAdvance(shape, row.textHeight, null, row)
  );
}

function matchesRow(source, row, rect, page, box, inline, rows) {
  const { host, cellOwner } = source;
  if (
    !row ||
    !inColumn(row, page) ||
    row.kind !== 'text' ||
    row.section !== host.section ||
    row.paragraph !== host.paragraph ||
    row.memoPane ||
    row.numberPrefix ||
    row.drawingNode !== undefined ||
    row.startUnit !== 0 ||
    row.endUnit !== host.text.length ||
    row.text !== host.text ||
    row.boundaries?.length !== host.text.length + 1 ||
    !row.boundaries.every(
      (b, i) => b.unit === i && b.x === (inline && i === host.text.length ? rect.width : 0),
    ) ||
    row.textTop !== 0 ||
    row.y !== rect.y ||
    !Number.isFinite(row.height) ||
    row.height <= 0 ||
    (inline &&
      (row.textHeight !== rect.height ||
        row.paragraphReferenceX !== 0 ||
        row.paragraphX !==
          paragraphLineGeometry(host.paragraphShape, row.width, rect.width, true).x ||
        rect.x !== row.x + row.paragraphX ||
        row.height < rect.height))
  )
    return false;
  if (cellOwner) return matchesCellFrame(source, box, row, rect, inline, page);
  const [column] = page.columns;
  return (
    row.tableNode === undefined &&
    row.listNode === undefined &&
    row.x === column.x &&
    (source.singleInline
      ? followsBodyRow(rows, row, page, host.paragraphShape)
      : row.y === column.y) &&
    row.width === column.width &&
    printBoundsContain(column, rect.x, rect.y, rect.x + rect.width, rect.y + rect.height)
  );
}

const unique = (values, match) => {
  const found = values?.filter(match);
  return found?.length === 1 ? found[0] : null;
};

function matchesFloating(item, layout, row, page, rect, visual, placement) {
  // The pair index may hold a shallow read-only copy. Bind its rectangle
  // to the sole live reservation and independently check its current owner.
  const { picture } = item;
  const live = unique(
    layout.flowPictures,
    (p) =>
      p.section === picture.section &&
      (p.pictureNode === picture.pictureNode ||
        (p.paragraph === picture.paragraph && p.anchorUnit === picture.anchorUnit)),
  );
  return (
    live?.rectangle === placement.rectangle &&
    live.pictureNode === picture.pictureNode &&
    inColumn(live, page) &&
    sameBox(item, rect) &&
    sameBox(item.visualBounds, visual) &&
    item.pageOrdinal === page.ordinal &&
    item.columnOrdinal === 0 &&
    item.pageArea === undefined &&
    item.paintOrigin === undefined &&
    item.transform === undefined &&
    item.pageClip === undefined &&
    item.zOrder === picture.flow.zOrder &&
    live.cell?.tableNode === row.tableNode &&
    live.cell?.listNode === row.listNode &&
    live.paragraph === row.paragraph &&
    live.anchorUnit === picture.anchorUnit
  );
}

// Retain the exact row and cell identities until successful page paint.
// Geometry is checked independently of the renderer's draw receipts.
export function bindCenteredPicture({
  content,
  source,
  item,
  placement,
  inlineRow,
  layout,
  sheet,
  bitmap,
  bitmapFor,
  checks,
}) {
  const { picture } = item;
  const { section, pictureNode, recordNode, paragraph, anchorUnit } = picture;
  const { ordinal } = sheet;
  const right = picture.source.crop[2],
    bottom = picture.source.crop[3];
  const rasterMatches = () =>
    source.singleInline
      ? Number.isSafeInteger(bitmap?.width) &&
        Number.isSafeInteger(bitmap.height) &&
        right === bitmap.width * 75 &&
        bottom === bitmap.height * 75 &&
        fullRaster(picture, bitmap)
      : centeredRaster(picture, bitmap);
  const inline = picture.geometry.treatAsCharacter;
  const page = layout.pages?.[ordinal];
  const placed = () =>
    source.cellOwner && placedHwp5CellPicture(source.cellOwner, picture, layout, sheet);
  const initial = placed();
  const row = inline ? inlineRow : initial?.row;
  const paper = { ...sheet };
  const dataId = picture.source.bin_data_id;
  const dx = picture.geometry.horizontalOffset;
  const rect = { ...placement.rectangle };
  const visual = inline ? null : { ...item.visualBounds };
  const fail = () => {
    throw Error('PrintPicturePaintIncomplete:' + section + ':' + pictureNode);
  };
  const check = (current, binding) => {
    const plan = picturePaintPlan(picture);
    if (
      !rasterMatches() ||
      picture.source.crop[2] !== right ||
      picture.source.crop[3] !== bottom ||
      !page ||
      page !== layout.pages[ordinal] ||
      page.ordinal !== ordinal ||
      (source.singleInline
        ? !firstBodyPage(content, layout, page, section)
        : page.section !== section ||
          (!source.cellOwner && layout.pages.find((p) => p.section === section) !== page)) ||
      page.columns?.length !== 1 ||
      !page.columns[0] ||
      !sameBox(page.paper, current) ||
      !sameBox(current, paper) ||
      current.ordinal !== ordinal ||
      current.section !== section ||
      !row ||
      unique(
        layout.rows,
        (r) => r.kind === 'text' && r.section === section && r.paragraph === paragraph,
      ) !== row ||
      (source.cellOwner &&
        (!binding ||
          binding.row !== row ||
          binding.cell !== initial.cell ||
          binding.anchor !== initial.anchor)) ||
      !matchesRow(source, row, rect, page, binding?.cell, inline, layout.rows) ||
      !sameBox(placement.rectangle, rect) ||
      placement.pageOrdinal !== ordinal ||
      item.picture !== picture ||
      picture.section !== section ||
      picture.pictureNode !== pictureNode ||
      picture.recordNode !== recordNode ||
      picture.paragraph !== paragraph ||
      picture.anchorUnit !== anchorUnit ||
      picture.geometry?.horizontalOffset !== dx ||
      picture.source?.bin_data_id !== dataId ||
      plan.state !== 'quad' ||
      item.paintPlan?.state !== 'quad' ||
      plan.corners !== item.paintPlan.corners ||
      plan.width !== rect.width ||
      plan.height !== rect.height ||
      item.paintPlan.width !== rect.width ||
      item.paintPlan.height !== rect.height ||
      (inline
        ? placement.origin?.x !== rect.x ||
          placement.origin.y !== rect.y ||
          item.width !== rect.width ||
          item.height !== rect.height ||
          layout.flowPictures?.some(
            (p) =>
              p.section === section &&
              (p.pictureNode === pictureNode ||
                (p.paragraph === paragraph && p.anchorUnit === anchorUnit)),
          )
        : !matchesFloating(item, layout, row, page, rect, visual, placement))
    )
      fail();
  };
  check(sheet, initial);
  checks?.[ordinal].push((current) => {
    if (!currentCenteredPictureSource(content, picture, source) || bitmapFor(picture) !== bitmap)
      fail();
    check(current, placed());
  });
}
