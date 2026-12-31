import { hwpUnitPixels } from './hwp-units.mjs';
import { signedInt32 } from './signed-int32.mjs';
import { sourceTableCellInsetUnits } from './table-source-insets.mjs';

// A layout copy can be converted from SQUARE to a block before measurement.
// Keep this evidence on the copy, never on a source table or its cells.
const frame = Symbol('picture table');
const key = (s, p) => `${s}:${p}`;
const sides = (v) =>
  Array.isArray(v) &&
  v.length === 4 &&
  [0, 1, 2, 3].every((i) => Number.isInteger(v[i]) && v[i] >= 0 && v[i] <= 0x7fffffff);
function index(rows) {
  const m = new Map();
  for (const row of rows) {
    if (!row) continue;
    const k = key(row.section, row.paragraph);
    m.set(k, m.has(k) ? null : row);
  }
  return m;
}

function pictureCell(table, owners, pictures) {
  const source = table?.sourceGeometry,
    g = source?.geometry;
  if (
    table?.rows !== 2 ||
    table.columns !== 1 ||
    table.cells?.length !== 2 ||
    table.partial ||
    table.parentTableNode != null ||
    table.sourceCaption ||
    table.pagination?.page_break !== 'cell' ||
    table.pagination.cell_spacing !== 0 ||
    ![0, 1].includes(source?.text_wrap) ||
    source.vertical_relative !== 2 ||
    source.horizontal_relative !== 2 ||
    source.vertical_alignment !== 0 ||
    source.horizontal_alignment !== 0 ||
    source.flow_with_text !== true ||
    source.allow_overlap !== false ||
    g?.treat_as_character !== false ||
    g.width_relative !== 4 ||
    g.height_relative !== 2 ||
    !(g.width > 0 && g.height > 0) ||
    !table.cells.every(
      (c, i) =>
        c?.row === i &&
        c.column === 0 &&
        c.rowSpan === 1 &&
        c.columnSpan === 1 &&
        c.width === g.width &&
        c.paragraphs?.length === 1 &&
        c.sourceMargin?.header === false &&
        c.sourceTextDirection === 0,
    )
  )
    return null;
  const [cell, label] = table.cells;
  const id = key(table.section, cell.paragraphs[0]);
  const p = owners.get(id),
    pic = pictures.get(id);
  const caption = owners.get(key(table.section, label.paragraphs[0]));
  if (
    p?.text !== '\ufffc' ||
    p.clipped ||
    p.tableCell?.tableNode !== table.tableNode ||
    p.tableCell.listNode !== cell.listNode ||
    caption?.tableCell?.tableNode !== table.tableNode ||
    caption.tableCell.listNode !== label.listNode ||
    caption.clipped ||
    !/[^\s\ufffc]/u.test(caption.text ?? '') ||
    pic?.state !== 'located' ||
    pic.anchorUnit !== 0 ||
    pic.caption ||
    pic.flow?.textWrap !== 1 ||
    pic.position?.flags?.[1] !== true ||
    !sides(pic.position.relations) ||
    !pic.position.relations.every((v, i) => v === (i < 2 ? 2 : 0)) ||
    !sides(pic.flow.outsideMargins) ||
    !pic.flow.outsideMargins.every((v) => v === 0) ||
    pic.geometry?.treatAsCharacter !== false ||
    pic.geometry.heightRelative !== 2 ||
    !Number.isInteger(pic.geometry.height) ||
    !(pic.geometry.height > 0 && pic.geometry.height <= 0x7fffffff)
  )
    return null;
  return pic.geometry;
}

function paired(a, b) {
  const left = a.sourceGeometry,
    right = b.sourceGeometry;
  const x = signedInt32(left.geometry.horizontal_offset),
    next = signedInt32(right.geometry.horizontal_offset);
  const y = signedInt32(left.geometry.vertical_offset),
    offset = signedInt32(right.geometry.vertical_offset);
  const m = left.out_margin,
    n = right.out_margin;
  if (
    ![x, next, y, offset].every(Number.isInteger) ||
    x < 0 ||
    y <= 0 ||
    offset >= 0 ||
    ![m, n].every(sides) ||
    m[2] !== n[2] ||
    x + m[0] + left.geometry.width + m[1] > next ||
    Math.abs(offset + left.geometry.height) > m[2] + m[3]
  )
    return null;
  return { right: hwpUnitPixels(next + n[0] + right.geometry.width + n[1]) };
}

export function pictureTableRows(content) {
  if (
    !Array.isArray(content.pictures) ||
    !content.pictures.length ||
    !Array.isArray(content.paragraphs) ||
    !Array.isArray(content.tables) ||
    !content.tables.some(
      (t) =>
        t?.rows === 2 &&
        t.columns === 1 &&
        (t.cells?.[0]?.height > t.sourceGeometry?.geometry?.height ||
          signedInt32(t.sourceGeometry?.geometry?.vertical_offset) < 0),
    )
  )
    return content;
  const owners = index(content.paragraphs),
    pictures = index(content.pictures);
  let tables;
  const replace = (i, t, flags, cells = t.cells) => {
    tables ??= content.tables.slice();
    tables[i] = { ...t, cells, sourceGeometry: { ...t.sourceGeometry, [frame]: flags } };
  };
  for (const [i, t] of content.tables.entries()) {
    const pic = pictureCell(t, owners, pictures);
    if (!pic) continue;
    const s = t.sourceGeometry,
      [first, label] = t.cells;
    const host = owners.get(key(t.section, t.hostParagraph));
    if (host?.tableCell || host?.clipped || t.anchorUnit !== 0) continue;
    if (
      s.text_wrap === 1 &&
      host?.text === '\ufffc' &&
      first.height > s.geometry.height &&
      first.height <= 0x7fffffff &&
      s.geometry.height < pic.height
    ) {
      // A stored first fragment may be shorter than the picture itself. The
      // following blank part of a split cell is not a second piece of the image.
      const dy = signedInt32(pic.verticalOffset);
      const insets = sourceTableCellInsetUnits(t, first);
      if (
        !insets ||
        !sides(s.out_margin) ||
        dy === null ||
        dy > 0 ||
        dy < -s.out_margin[2] - insets[2]
      )
        continue;
      const height = pic.height + dy + insets[2] + insets[3];
      if (height > s.geometry.height && height < first.height)
        replace(i, t, {}, [{ ...first, height }, label]);
    }
    if (s.text_wrap !== 0 || host?.text !== '\ufffc\ufffc') continue;
    const b = content.tables[i + 1];
    if (
      b?.section !== t.section ||
      b.hostParagraph !== t.hostParagraph ||
      b.anchorUnit !== 1 ||
      b.sourceGeometry?.text_wrap !== 0 ||
      !pictureCell(b, owners, pictures)
    )
      continue;
    const pair = paired(t, b);
    if (pair) {
      replace(i, t, { pair, first: true });
      replace(i + 1, b, { pair, first: false });
    }
  }
  return tables ? { ...content, tables } : content;
}

export const keepPictureTable = (source) => !!source?.[frame];

export const containsPictureCaption = (table) => table.sourceGeometry?.[frame]?.caption === true;

// With a split table, a saved paragraph offset can refer to the bottom of
// the previous page. A picture completely above its sole cell cannot be
// placed there when flow-with-text and non-overlap are both set.
export function containPictureCaptions(content, objects) {
  const outside = (o) => {
    const { geometry: g, flow, position } = o.source ?? {};
    return (
      o.inCell &&
      o.kind === 'pictures' &&
      o.source.cellColumnLeft &&
      o.anchorUnit === 0 &&
      o.caption?.side === 3 &&
      o.captionRows?.length &&
      g?.treat_as_character === false &&
      g.height_relative === 2 &&
      Number.isSafeInteger(g.height) &&
      g.height > 0 &&
      signedInt32(g.vertical_offset) < -g.height &&
      flow?.text_wrap === 1 &&
      sides(flow.outside_margins) &&
      position.flags[1] === true &&
      position.flags[2] === false &&
      position.relations[0] === 2 &&
      position.relations[2] === 0
    );
  };
  if (!content.tables?.length || !objects.some(outside)) return { content, objects };
  const paragraphs = index(content.paragraphs);
  const owned = index(objects);
  const moved = new Set();
  const tables = content.tables.map((t) => {
    const cell = t.cells?.[0],
      s = t.sourceGeometry,
      g = s?.geometry;
    if (
      t.rows !== 1 ||
      t.columns !== 1 ||
      t.cells?.length !== 1 ||
      t.partial ||
      t.parentTableNode != null ||
      t.sourceCaption ||
      t.anchorUnit !== 0 ||
      t.pagination?.page_break !== 'cell' ||
      t.pagination.cell_spacing !== 0 ||
      cell?.paragraphs?.length !== 1 ||
      cell.sourceTextDirection !== 0 ||
      s?.flow_with_text !== true ||
      s.allow_overlap !== false ||
      s.text_wrap !== 1 ||
      s.vertical_relative !== 2 ||
      s.horizontal_relative !== 2 ||
      s.vertical_alignment !== 0 ||
      g?.treat_as_character !== false ||
      g.height_relative !== 2 ||
      cell.width !== g.width
    )
      return t;
    const host = paragraphs.get(key(t.section, t.hostParagraph));
    const id = key(t.section, cell.paragraphs[0]);
    const p = paragraphs.get(id),
      pic = owned.get(id);
    if (
      host?.text !== '\ufffc' ||
      host.clipped ||
      host.tableCell ||
      p?.text !== '\ufffc' ||
      p.clipped ||
      p.tableCell?.tableNode !== t.tableNode ||
      p.tableCell.listNode !== cell.listNode ||
      !pic ||
      !outside(pic)
    )
      return t;
    const margins = pic.source.flow.outside_margins,
      image = pic.source.geometry;
    const inset = sourceTableCellInsetUnits(t, cell);
    const x = signedInt32(image.horizontal_offset);
    if (
      !inset ||
      x === null ||
      x < 0 ||
      !(image.width > 0) ||
      x + image.width + inset[0] + inset[1] > cell.width
    )
      return t;
    const height = image.height + margins[2] + margins[3] + inset[2] + inset[3];
    if (
      !Number.isSafeInteger(height) ||
      height > 0x7fffffff ||
      !(cell.height === inset[2] + inset[3] || (cell.height > height && image.height > g.height))
    )
      return t;
    moved.add(pic);
    return {
      ...t,
      cells: [{ ...cell, height }],
      sourceGeometry: { ...s, [frame]: { caption: true } },
    };
  });
  if (!moved.size) return { content, objects };
  return {
    content: { ...content, tables },
    objects: objects.map((o) =>
      moved.has(o)
        ? { ...o, source: { ...o.source, geometry: { ...o.source.geometry, vertical_offset: 0 } } }
        : o,
    ),
  };
}

export function pictureTableRemainder(source, band) {
  const info = source?.[frame];
  return info?.pair && { right: info.pair.right, top: band.y, bottom: band.y + band.height };
}

// SQUARE leaves a narrow column to the right of both pictures. Retain
// individual empty lines and their carets until actual text resumes.
export function emptyLineBesidePictures(previous, row, flow, column, cursor) {
  const strip = previous?.pictureTableRemainder;
  const anchor =
    previous.tableIndex !== undefined &&
    previous.paragraph === row.paragraph &&
    row.kind === 'gap' &&
    row.ownLine === true &&
    row.text === '';
  const empty =
    flow.empty_line_eligible === true &&
    row.kind === 'text' &&
    row.text === '' &&
    row.startUnit === 0 &&
    row.endUnit === 0;
  if (
    !strip ||
    !(anchor || empty) ||
    flow.page_break ||
    flow.column_break ||
    Math.abs(cursor - strip.bottom) > 1e-6 ||
    row.numberPrefix ||
    row.sourceObjectAnchor ||
    row.paragraphSource?.text ||
    row.tableNode !== undefined ||
    row.keepNextHeight ||
    row.positionedFragments ||
    row.height <= 0 ||
    row.section !== previous.section
  )
    return null;
  const width = column.width - strip.right;
  const y = strip.top;
  if (!(width >= (anchor ? row.pageFitHeight : row.textHeight) && y + row.height <= cursor + 1e-6))
    return null;
  return {
    ...row,
    y,
    x: column.x,
    width,
    paragraphX: strip.right,
    paragraphReferenceX: strip.right,
    paragraphReferenceWidth: width,
    flowAnchorY: y,
    columnOrdinal: previous.columnOrdinal,
    zoneOrdinal: previous.zoneOrdinal,
    pageOrdinal: previous.pageOrdinal,
    referenceBoxes: previous.referenceBoxes,
    pictureTableRemainder: { ...strip, top: y + row.height },
  };
}

export function fitsBesidePictureTable(band, row, column, cursor) {
  const a = band?.tableVerticalSource?.[frame],
    b = row.tableVerticalSource?.[frame];
  if (
    !a?.first ||
    b?.first !== false ||
    a.pair !== b.pair ||
    a.pair.right > column.width + 1e-6 ||
    band.bandOrdinal !== 0 ||
    row.bandOrdinal !== 0 ||
    row.section !== band.section ||
    row.paragraph !== band.paragraph ||
    Math.abs(band.y + band.height - cursor) > 1e-6
  )
    return false;
  const top = band.y + (band.verticalReservationGap ?? 0);
  return top + row.height <= cursor + 1e-6;
}
