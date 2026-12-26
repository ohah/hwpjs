import { hwp5PrintCellPictureOwner } from './print-hwp5-cell-picture.mjs';
import { hwp5PictureBaseMatches } from './hwp5-picture-absent-tail-profile.mjs';
import { sourceTableCellInsets } from './table-source-insets.mjs';

const same = (values, expected) =>
  Array.isArray(values) &&
  values.length === expected.length &&
  expected.every((value, i) => values[i] === value);
const zeroMargins = [0, 0, 0, 0];
const only = (rows, match) => {
  const matches = rows?.filter(match);
  return matches?.length === 1 ? matches[0] : null;
};

// These are observed pairs of control flags and component attributes. In
// particular the two inline cell controls differ in the dormant overlap bit.
function matchesControl(source, inline, cell, singleInline) {
  const attr = source.component_attributes;
  if (!inline)
    return (
      cell &&
      source.flags === 0x042a2210 &&
      attr === 0x24080000 &&
      source.offset_x > 0 &&
      source.component_offset_x === -source.offset_x
    );
  if (source.offset_x !== 0) return false;
  if (!cell)
    return source.flags === (singleInline ? 0x040a6311 : 0x042a2211) && attr === 0x24080000;
  return (
    (source.flags === 0x042a6311 && attr === 0x24000000) ||
    (source.flags === 0x042a2311 && attr === 0x24080000)
  );
}

function matchesExtent(extent, current, nominal) {
  // The component stores the truncated scale product. A product one
  // floating-point step below an integer is still painted at its true size.
  return (
    Number.isSafeInteger(nominal) &&
    nominal > 0 &&
    Number.isFinite(extent) &&
    current === Math.trunc(extent) &&
    Math.abs(extent - nominal) <= Number.EPSILON * nominal
  );
}

// A separate observed body profile shares the component attributes, but has
// explicit image dimensions and no fractional crop or centered alignment.
function fullInlineImage(picture, raw, tail) {
  const { image_width: w, image_height: h } = tail;
  return (
    tail.fileVersion === 0x05010001 &&
    tail.layout === 'with_alpha9' &&
    tail.image_alpha === 0 &&
    raw.extra_bytes === 18 &&
    raw.border_color === 0 &&
    // Stored width is dormant with this NONE border.
    raw.border_width === 33 &&
    raw.border_attributes === 0xd1000040 &&
    picture.tailPolicy === 'selected-tail' &&
    picture.unselectedPictureTail === 0 &&
    picture.paintError === null &&
    Number.isSafeInteger(w) &&
    w > 0 &&
    Number.isSafeInteger(h) &&
    h > 0 &&
    same(raw.crop, [0, 0, w, h]) &&
    same(picture.crop?.clip, [0, w, 0, h]) &&
    same(picture.crop.imageDimensions, [w, h]) &&
    picture.crop.zeroSizeUnitsPerPixel === null
  );
}

function matchesScale(content, picture, source, raw, singleInline) {
  const belongs = (r) => r.section === picture.section && r.component_node === picture.pictureNode;
  const component = only(content.hwp5DrawingComponents, belongs);
  const local = only(content.hwp5DrawingLocalTransforms, belongs);
  const tail = only(content.hwp5PictureTails, belongs);
  if (
    !component ||
    !local ||
    !tail ||
    [component, local, tail, raw].some((r) => r.owner_node !== source.control_node) ||
    component.kind_id !== source.kind_id ||
    component.second_id !== source.kind_id ||
    component.group_count !== 0 ||
    component.local_version !== 1 ||
    component.offset_x !== source.component_offset_x ||
    component.offset_y !== source.component_offset_y ||
    component.attributes !== source.component_attributes ||
    component.extra_bytes !== 0 ||
    component.matrix_pairs !== 1 ||
    component.rotation_angle !== 0 ||
    ['original_width', 'original_height', 'current_width', 'current_height'].some(
      (k) => component[k] !== source[k],
    ) ||
    tail.picture_node !== picture.recordNode ||
    tail.effects_flags !== 0 ||
    tail.shadow !== null ||
    tail.extra_bytes !== 0 ||
    tail.border_opacity !== 0 ||
    !picture.tailSource ||
    Object.keys(tail).some((k) => tail[k] !== picture.tailSource[k]) ||
    raw.component_node !== picture.pictureNode ||
    raw.picture_node !== picture.recordNode ||
    !Number.isSafeInteger(raw.bin_data_id) ||
    raw.bin_data_id <= 0 ||
    raw.brightness !== 0 ||
    raw.contrast !== 0 ||
    raw.effect !== 0 ||
    !same(raw.margins, zeroMargins) ||
    !picture.source ||
    !hwp5PictureBaseMatches(raw, picture.source)
  )
    return false;
  if (singleInline) {
    if (!fullInlineImage(picture, raw, tail)) return false;
  } else if (
    tail.fileVersion !== 0x05000300 ||
    tail.layout !== 'effects_only' ||
    tail.image_width !== null ||
    tail.image_height !== null ||
    tail.image_alpha !== null ||
    raw.extra_bytes !== 9 ||
    raw.border_width !== 0 ||
    raw.border_attributes !== 0
  )
    return false;
  const { original_width: w, original_height: h } = source;
  const sx = local.matrix?.[0],
    sy = local.matrix?.[4];
  const corners = [
    [0, 0],
    [w, 0],
    [w, h],
    [0, h],
  ];
  return (
    w > 0 &&
    h > 0 &&
    sx > 0 &&
    sy > 0 &&
    same(local.matrix, [sx, 0, 0, 0, sy, 0]) &&
    matchesExtent(w * sx, source.current_width, source.width) &&
    matchesExtent(h * sy, source.current_height, source.height) &&
    raw.points?.length === 4 &&
    picture.renderingCorners?.length === 4 &&
    corners.every(
      ([x, y], i) =>
        same(raw.points[i], [x, y]) && same(picture.renderingCorners[i], [x * sx, y * sy]),
    )
  );
}

function originalMarker(host, flow, unit) {
  return (
    flow.generated === false &&
    flow.template_node === flow.source_node &&
    host.currentReference?.kind === 'original' &&
    host.currentReference.section === flow.section &&
    host.currentReference.id === String(flow.source_node) &&
    !host.clipped &&
    host.sourceOffsets?.length === unit + 2 &&
    host.sourceOffsets.every((o, i) => o.at === i && o.source === i * 8)
  );
}

function centeredCell(owner, flow, host) {
  const { table, address, cell, body, root } = owner;
  const source = cell.layoutSource;
  const control = table.anchorSource;
  const insets = sourceTableCellInsets(table, cell);
  if (
    !insets ||
    !source ||
    !control ||
    !originalMarker(body, root, table.anchorUnit) ||
    body.text !== '\ufffc' ||
    table.anchorUnit !== 0 ||
    flow.source_node !== address.listNode + 1 ||
    control.table_record_node !== table.tableNode ||
    control.control_node !== flow.parent_node ||
    control.paragraph !== table.hostParagraph ||
    control.source_unit !== 0 ||
    control.current_unit !== 0 ||
    table.layoutSource?.table_node !== flow.parent_node ||
    table.layoutSource.table_record_node !== table.tableNode ||
    !same(table.layoutSource.inner_margins, table.sourceGeometry.in_margin) ||
    source.table_record_node !== table.tableNode ||
    source.list_node !== address.listNode ||
    source.text_direction !== 0 ||
    source.line_wrap !== 0 ||
    source.header !== false ||
    source.has_margin !== false ||
    cell.sourceMargin?.has_margin !== false ||
    !same(source.margins, table.sourceGeometry.in_margin) ||
    !same(cell.sourceMargin.margin, source.margins) ||
    cell.sourceLineWrap !== 0 ||
    cell.sourceTextDirection !== 0 ||
    cell.sourceVerticalAlignment !== source.vertical_alignment ||
    source.unknown !== 0 ||
    ![1, 2].includes(source.vertical_alignment) ||
    only(
      table.cells,
      (c) =>
        c.listNode === address.listNode ||
        (c.row === address.row && c.column === address.column) ||
        c.paragraphs?.includes(host.paragraph),
    ) !== cell
  )
    return null;
  return { ...owner, insets };
}

export function needsCenteredPicture(content, picture, root, cellOwner) {
  const attr = 0x24080000;
  if (picture.geometry?.treatAsCharacter)
    return (
      !!cellOwner ||
      (root.source?.flags === 0x042a6311 &&
        (content.version === '5.0.3.0' || picture.tailSource?.fileVersion === 0x05000300)) ||
      root.source?.component_attributes === attr ||
      picture.transform?.unknownComponentAttributes === attr
    );
  return (
    !!cellOwner &&
    !cellOwner.wrapped &&
    picture.transform?.angle === 0 &&
    (content.version === '5.0.3.0' || picture.tailSource?.fileVersion === 0x05000300) &&
    (picture.geometry?.horizontalOffset > 0 || root.source?.offset_x > 0)
  );
}

export function centeredPictureSource(content, picture, root, raw, flow, cellOwner) {
  const { section, paragraph, anchorUnit, geometry: g } = picture;
  const { source, anchor } = root;
  const host = only(content.paragraphs, (p) => p.section === section && p.paragraph === paragraph);
  const shape = host?.paragraphShape;
  const inline = g?.treatAsCharacter;
  const singleInline = content.version === '5.1.0.1' && !cellOwner && inline === true;
  if (
    (!singleInline && content.version !== '5.0.3.0') ||
    !source ||
    !raw ||
    !g ||
    !anchor ||
    !host ||
    content.hwp5DrawingLocalErrors?.length ||
    content.hwp5DrawingErrors?.length ||
    !originalMarker(host, flow, anchorUnit) ||
    shape?.alignment !== (singleInline ? 0 : 3) ||
    ['left', 'right', 'indent', 'before', 'after'].some((k) => shape[k] !== 0) ||
    source.paragraph_node !== flow.source_node ||
    source.control_node !== root.controlNode ||
    picture.owner?.anchorNode !== picture.pictureNode ||
    picture.owner?.paragraph !== paragraph ||
    picture.owner?.anchorUnit !== anchorUnit ||
    picture.state !== 'located' ||
    root.hostParagraph !== paragraph ||
    root.anchorUnit !== anchorUnit ||
    source.kind_id !== 0x24706963 ||
    source.component_node !== picture.pictureNode ||
    source.control_node + 1 !== picture.pictureNode ||
    picture.recordNode !== picture.pictureNode + 1 ||
    anchor.control_node !== source.control_node ||
    anchor.component_node !== picture.pictureNode ||
    anchor.paragraph !== paragraph ||
    anchor.source_unit !== anchor.current_unit ||
    anchor.current_unit !== anchorUnit * 8 ||
    picture.caption ||
    picture.captionPartial ||
    picture.bitmapTone !== undefined ||
    !matchesControl(source, inline, cellOwner, singleInline) ||
    source.object_extra_bytes !== 0 ||
    source.component_extra_bytes !== 0 ||
    source.matrix_pairs !== 1 ||
    source.prevent_page_break !== 0 ||
    source.rotation_angle !== 0 ||
    source.offset_y !== 0 ||
    !same(source.outer_margins, zeroMargins) ||
    !same(picture.flow?.outsideMargins, zeroMargins) ||
    picture.flow.textWrap !== (singleInline ? 0 : 1) ||
    picture.flow.textFlow !== 0 ||
    picture.flow.zOrder !== source.z_order ||
    g.widthRelative !== 4 ||
    g.heightRelative !== 2 ||
    g.width !== source.width ||
    g.height !== source.height ||
    g.verticalOffset !== 0 ||
    g.horizontalOffset !== source.offset_x ||
    !same(picture.position?.relations, [2, singleInline || (inline && cellOwner) ? 3 : 2, 0, 0]) ||
    // Whether others may lie over the picture changes nothing where it stands alone.
    typeof picture.position.flags[2] !== 'boolean' ||
    !same(picture.position.flags.toSpliced(2, 1), [false, true, null]) ||
    picture.transform?.unknownComponentAttributes !== source.component_attributes ||
    picture.transform.angle !== 0 ||
    picture.transform.identity !== false ||
    !matchesScale(content, picture, source, raw, singleInline)
  )
    return null;
  if (cellOwner) {
    if (cellOwner.wrapped || flow.parent_node == null) return null;
    const cell = centeredCell(cellOwner, flow, host);
    return cell && { host, cellOwner: cell };
  }
  if (
    !inline ||
    flow.host !== 'body' ||
    flow.top_level !== true ||
    flow.parent_node !== null ||
    flow.list_node !== null ||
    host.tableCell
  )
    return null;
  if (singleInline) {
    if (
      source.component_offset_x !== 0 ||
      source.component_offset_y !== 0 ||
      !same(picture.renderingCorners[2], [source.width, source.height]) ||
      flow.break_flags !== 0 ||
      flow.section_break ||
      flow.multicolumn_break ||
      flow.page_break ||
      flow.column_break ||
      host.textSourcePolicyError ||
      host.drawingText ||
      host.drawingCaption ||
      host.tableCaption ||
      host.pageArea ||
      host.equations?.length ||
      host.pageControls?.length ||
      host.structuralAnchors?.length ||
      anchorUnit !== 0 ||
      host.text !== '\ufffc'
    )
      return null;
    return { host, cellOwner: null, singleInline };
  }
  // The only preceding units in this opening body row are the nonprinting
  // section and column controls, each with its own eight-unit source span.
  if (
    !flow.section_break ||
    !flow.multicolumn_break ||
    anchorUnit !== 2 ||
    host.text !== '\ufffc\ufffc\ufffc' ||
    host.structuralAnchors?.length !== 2 ||
    !['section', 'column'].every((kind, i) => {
      const a = host.structuralAnchors[i];
      return (
        a?.kind === kind &&
        a.paragraph === paragraph &&
        a.unit === i &&
        a.source_unit === i * 8 &&
        a.current_unit === i * 8
      );
    })
  )
    return null;
  return { host, cellOwner: null };
}

export function currentCenteredPictureSource(content, picture, source) {
  const { section, pictureNode, paragraph } = picture;
  const owner = only(
    content.hwp5Drawings,
    (r) => r.section === section && r.componentNode === pictureNode,
  );
  const raw = only(
    content.hwp5Pictures,
    (r) => r.section === section && r.pictureNode === pictureNode,
  );
  const flow = only(
    content.currentParagraphFlows,
    (r) => r.section === section && r.paragraph === paragraph,
  );
  if (
    !owner ||
    !raw ||
    !flow ||
    raw.recordNode !== picture.recordNode ||
    only(content.pictures, (r) => r.section === section && r.pictureNode === pictureNode) !==
      picture
  )
    return false;
  const cell = hwp5PrintCellPictureOwner(content, picture, flow);
  const live = centeredPictureSource(content, picture, owner, raw.source, flow, cell);
  return (
    live?.host === source.host &&
    live.singleInline === source.singleInline &&
    live.cellOwner?.cell === source.cellOwner?.cell &&
    live.cellOwner?.table === source.cellOwner?.table &&
    (!live.cellOwner ||
      ['left', 'right', 'top', 'bottom'].every(
        (k) => live.cellOwner.insets[k] === source.cellOwner.insets[k],
      ))
  );
}
