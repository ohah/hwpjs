import { drawingTextTransform } from './drawing-text-transform.mjs';
import { solidColumnSeparator, columnSeparatorWidth } from './owned-column-separators.mjs';
import { columnReferenceBoxes } from './column-reference-boxes.mjs';
import { drawingColumnContext } from './drawing-column-context.mjs';
import { projectHwp5MasterPages } from './hwp5-master-page-projection.mjs';
import { projectHwp5ColumnFlow } from './hwp5-column-flow.mjs';
import { hwpUnitPixels as px } from './hwp-units.mjs';
import { pageParagraphCoverage } from './page-paragraph-coverage.mjs';
import { printBoundsContain, printDrawingKey } from './print-page-scene.mjs';
import { rowLeft, rowVisualHeight } from './row-geometry.mjs';

function columnMarker(content, members, scaled) {
  const [first, second] = members;
  const matches = content.columnDisplaySources?.filter(
    (s) =>
      s.section === first.section &&
      (s.current_paragraph === first.paragraph || s.current_paragraph === second?.paragraph),
  );
  const marker = first.structuralAnchors?.[0],
    source = matches?.[0];
  return (
    matches?.length === 1 &&
    source.current_paragraph === first.paragraph &&
    source.current_unit === 0 &&
    source.paragraph_node ===
      content.currentParagraphFlows?.find(
        (flow) => flow.section === first.section && flow.paragraph === first.paragraph,
      )?.source_node &&
    source.display_unit === 0 &&
    source.display_end === 1 &&
    source.flags === 0x1008 &&
    (scaled ? solidColumnSeparator(source) : source.line_type === 0) &&
    first.structuralAnchors?.length === 1 &&
    !second?.structuralAnchors?.length &&
    marker.kind === 'column' &&
    marker.control_node === source.source_node &&
    marker.paragraph === first.paragraph &&
    marker.unit === 0 &&
    marker.current_unit === 0 &&
    first.sourceOffsets?.length === 2 &&
    first.sourceOffsets[0].at === 0 &&
    first.sourceOffsets[0].source === 0 &&
    first.sourceOffsets[1].at === 1 &&
    first.sourceOffsets[1].source === 8 &&
    first.text.startsWith('\ufffc')
  );
}

// A captioned floating rectangle uses the original rectangle for text
// layout. Only the vertical axis may be scaled, with a paper-relative origin.
function verticalScale(source) {
  const { geometry: g, position, rendering, rendering_corners: corners } = source;
  const m = rendering?.matrix;
  if (
    position?.relations?.length !== 4 ||
    !position.relations.every((v) => v === 0) ||
    position.flags?.length !== 4 ||
    ![null, false].includes(position.flags[3]) ||
    position.flags[0] !== false ||
    position.flags[1] !== false ||
    position.flags[2] !== true ||
    !Number.isSafeInteger(g?.vertical_offset) ||
    !Number.isSafeInteger(g?.horizontal_offset) ||
    !Number.isSafeInteger(g?.width) ||
    !Number.isSafeInteger(g?.height) ||
    m?.length !== 6 ||
    m[0] !== 1 ||
    m[1] !== 0 ||
    m[2] !== 0 ||
    m[3] !== 0 ||
    m[5] !== 0 ||
    !Number.isFinite(m[4]) ||
    m[4] <= 1 ||
    rendering.angle !== 0 ||
    rendering.matrix_error != null ||
    source.caption?.full_size !== false ||
    source.text.vertical_alignment !== 1 ||
    source.flow?.text_flow !== 0 ||
    !Number.isSafeInteger(source.flow.z_order)
  )
    return false;
  const local = drawingTextTransform(source, { x: 0, y: 0 });
  return (
    local.state === 'mapped' &&
    local.width === px(g.width) &&
    local.height === px(g.height) &&
    [
      [0, 0],
      [g.width, 0],
      [g.width, g.height * m[4]],
      [0, g.height * m[4]],
    ].every((pair, i) => pair.every((v, j) => near(v, corners?.[i]?.[j])))
  );
}

export function printColumnSource(content, drawing, owned, caption) {
  const h5 = content.format === 'hwp5';
  const { section, drawingNode, source } = drawing;
  const { geometry, text, flow } = source;
  const scaled = caption != null;
  const single = !scaled && owned?.paragraphs?.length === 1;
  if (
    scaled
      ? !caption.number || !verticalScale(source)
      : geometry?.horizontal_offset !== 0 ||
        geometry?.vertical_offset !== 0 ||
        source.caption != null
  )
    return null;
  if (
    content.drawings.length !== 1 ||
    owned?.state !== 'available' ||
    owned.paragraphs.length !== (scaled || single ? 1 : 2) ||
    geometry?.treat_as_character !== !scaled ||
    geometry.width_relative !== 4 ||
    geometry.height_relative !== 2 ||
    flow?.text_wrap !== (h5 || scaled ? 3 : 0) ||
    flow.outside_margins?.length !== 4 ||
    flow.outside_margins.some((v) => v !== 0) ||
    source.stroke?.style !== 1 ||
    (source.rectangle_ratio ?? source.round_rate) !== 0 ||
    source.rendering_polygon !== undefined ||
    !text.margin_present ||
    text.margins?.length !== 4 ||
    !text.margins.every((v) => Number.isSafeInteger(v) && v >= 0)
  )
    return null;
  const members = content.paragraphs.filter(
    (p) => p.section === section && p.drawingText?.drawingNode === drawingNode,
  );
  if (
    members.length !== owned.paragraphs.length ||
    (h5 && !single && !columnMarker(content, members, scaled))
  )
    return null;
  for (const [i, p] of members.entries()) {
    const plain = h5 && !single && i === 0 ? p.text.slice(1) : p.text;
    if (
      owned.paragraphs[i].paragraph !== p.paragraph ||
      !plain.trim() ||
      plain.includes('\ufffc') ||
      Array.from(plain).some((char) => char.charCodeAt(0) < 32) ||
      p.automaticNumberPrefixes?.length ||
      p.fieldLabels?.length ||
      (h5 ? p.paragraphShape?.headingKind !== 0 : p.paragraphShape?.heading?.kind !== 'none')
    )
      return null;
  }
  let flows = content.paragraphFlows;
  if (h5) {
    try {
      flows = projectHwp5ColumnFlow(single ? projectHwp5MasterPages(content).content : content, {
        drawings: true,
        tableCells: true,
        captions: scaled,
      });
    } catch {
      return null;
    }
  }
  const context = drawingColumnContext(drawing, members, flows);
  const declaration = context.declaration;
  if (single) {
    // A simple inline textbox has no column control to hide. Its original
    // rectangle may be scaled on both axes. Use the final axis-aligned frame.
    const member = members[0];
    if (
      context.state !== 'selected' ||
      context.source !== 'implicit-single-list' ||
      member.structuralAnchors?.length ||
      member.clipped ||
      member.drawingText.listNode !== text.list_node ||
      text.vertical_alignment !== 1 ||
      text.margins.some((v) => v !== 0) ||
      source.position?.relations?.length !== 4 ||
      !source.position.relations.every((v, i) => v === [2, 3, 0, 0][i]) ||
      source.position.flags?.length !== 4 ||
      !source.position.flags.every((v, i) => v === (h5 && i === 3 ? null : false)) ||
      source.flow.text_flow !== 0 ||
      !Number.isSafeInteger(source.flow.z_order) ||
      !content.tables?.length
    )
      return null;
    return { members, declaration, h5, scaled };
  }
  if (
    context.state !== 'selected' ||
    declaration?.count !== 2 ||
    declaration.same_size !== true ||
    declaration.direction !== 'left' ||
    declaration.kind !== 'newspaper' ||
    declaration.ambiguous !== false ||
    !Number.isSafeInteger(declaration.gap) ||
    declaration.gap <= 0
  )
    return null;
  if (!h5) {
    const [one, two] = members.map((p) =>
      flows.find((f) => f.section === section && f.paragraph === p.paragraph),
    );
    if (
      !Number.isSafeInteger(declaration.declaration_node) ||
      declaration.owner_node !== one.source_node ||
      one.column_changes?.length !== 1 ||
      one.column_changes[0].unit !== 0 ||
      JSON.stringify(one.column_changes[0].declaration) !== JSON.stringify(declaration) ||
      (scaled
        ? declaration.separator !== 'solid_black_0_12mm'
        : declaration.separator !== undefined || two.column_changes?.length !== 0)
    )
      return null;
  }
  return { members, declaration, h5, scaled };
}

const near = (a, b) => Math.abs(a - b) < 1e-8;

// A mixed inline placement has no floating fill plan. The source check
// requires an unfilled shape and the host row must reserve its entire frame.
export function indexColumnTextbox(owner, pages, placements, outlines, rows, scenes, sameTextRow) {
  const {
    row: drawing,
    columns: { members, declaration, h5, scaled },
  } = owner;
  const { section, drawingNode, hostParagraph, anchorUnit, source } = drawing;
  const key = printDrawingKey(drawing);
  const [placement] = placements,
    [outline] = outlines;
  const hosts = rows.filter(
    (r) =>
      r.section === section &&
      r.paragraph === hostParagraph &&
      r.startUnit <= anchorUnit &&
      r.endUnit > anchorUnit,
  );
  const [host] = hosts;
  const box = placement?.rectangle;
  const ordinal = placement?.pageOrdinal;
  const page = pages[ordinal];
  const fail = () => {
    throw Error(`PrintTextboxPaintIncomplete:${key}`);
  };
  if (
    placements.length !== 1 ||
    outlines.length !== 1 ||
    hosts.length !== 1 ||
    !box ||
    placement.section !== section ||
    placement.drawingNode !== drawingNode ||
    placement.hostParagraph !== hostParagraph ||
    placement.anchorUnit !== anchorUnit ||
    (scaled
      ? placement.fill?.state !== 'none'
      : placement.fill !== undefined || placement.captionRectangle) ||
    placement.behindTextbox ||
    placement.pageArea ||
    placement.pageClip ||
    outline.drawing !== drawing ||
    (outline.pageOrdinal !== undefined && outline.pageOrdinal !== ordinal) ||
    outline.zOrder !== source.flow.z_order ||
    outline.origin !== box ||
    page?.ordinal !== ordinal ||
    page.section !== section ||
    host.kind !== 'text' ||
    host.pageOrdinal !== ordinal ||
    host.pageArea ||
    host.transform ||
    host.pageClip ||
    host.startUnit !== anchorUnit ||
    host.endUnit !== anchorUnit + 1 ||
    host.text !== '\ufffc' ||
    host.boundaries?.length !== 2 ||
    host.boundaries[0].unit !== anchorUnit ||
    host.boundaries[1].unit !== anchorUnit + 1 ||
    host.boundaries[0].x !== 0 ||
    (scaled
      ? !near(host.boundaries[1].x, 0) ||
        !near(box.x, page.x + px(source.geometry.horizontal_offset)) ||
        !near(box.y, page.y + px(source.geometry.vertical_offset)) ||
        !near(box.height, px(source.rendering_corners[2][1]))
      : !near(host.boundaries[1].x, box.width) ||
        !near(rowLeft(host), box.x) ||
        !near(host.y, box.y) ||
        host.height < box.height ||
        !near(box.height, px(source.geometry.height))) ||
    !near(box.width, px(source.geometry.width))
  )
    fail();
  const half = px(source.stroke.width) / 2;
  // The HWPX scale is decimal. Include the actual outline in addition to
  // the rounded nominal frame used for the inline advance.
  const [outlineWidth, outlineHeight] = source.rendering_corners[2].map(px);
  if (
    !printBoundsContain(
      page,
      box.x - half,
      box.y - half,
      box.x + Math.max(box.width, outlineWidth) + half,
      box.y + Math.max(box.height, outlineHeight) + half,
    )
  )
    fail();
  const [l, r, t, b] = source.text.margins.map(px);
  const local = scaled ? drawingTextTransform(source, box) : null;
  if (scaled && local.state !== 'mapped') fail();
  const frameBox = scaled ? { x: 0, y: 0, width: local.width, height: local.height } : box;
  const body = {
    x: frameBox.x + l,
    y: frameBox.y + t,
    width: frameBox.width - l - r,
    height: frameBox.height - t - b,
  };
  const columns = columnReferenceBoxes(body, declaration);
  let lines = rows.filter((r) => r.drawingNode !== undefined);
  if (scaled) {
    const label = lines.filter((r) => r.paragraph === owner.caption.paragraph);
    const cap = placement.captionRectangle,
      row = label[0];
    if (
      !cap ||
      label.length !== 1 ||
      row.section !== section ||
      row.drawingNode !== drawingNode ||
      row.listNode !== source.caption.list_node ||
      row.pageArea ||
      !near(cap.x, box.x) ||
      !near(cap.y, box.y + box.height + px(source.caption.gap)) ||
      !near(cap.width, box.width) ||
      !near(cap.height, rowVisualHeight(row)) ||
      !printBoundsContain(page, cap.x, cap.y, cap.x + cap.width, cap.y + cap.height) ||
      !sameTextRow(row, owner.caption, ordinal, cap)
    )
      fail();
    lines = lines.filter((r) => r !== row);
    scenes[ordinal].rows.set(row, {
      key,
      frame: cap,
      part: 'caption',
      number: owner.caption.number,
    });
  }
  if (columns.state !== 'placed' || pageParagraphCoverage(members, lines).state !== 'complete')
    fail();
  if (
    declaration.count === 1 &&
    (lines.length !== 1 || !sameTextRow(lines[0], owner.text, ordinal, body))
  )
    fail();
  const scene = scenes[ordinal];
  let column = 0,
    bottom = body.y;
  for (const line of lines.toSorted(
    (a, b) => a.paragraph - b.paragraph || a.startUnit - b.startUnit,
  )) {
    const i = line.columnOrdinal,
      area = columns.boxes[i];
    if (
      !area ||
      !Number.isInteger(i) ||
      i < column ||
      (i === 1 && scene.rows.size === (scaled ? 1 : 0))
    )
      fail();
    if (i !== column) {
      column = i;
      bottom = body.y;
    }
    if (
      line.kind !== 'text' ||
      line.pageOrdinal !== ordinal ||
      line.drawingNode !== drawingNode ||
      line.listNode !== source.text.list_node ||
      (scaled
        ? line.transform?.length !== 6 || !local.transform.every((v, j) => v === line.transform[j])
        : line.transform !== undefined) ||
      line.pageClip ||
      line.pageArea ||
      line.numberPrefix ||
      line.drawingTextOverflow ||
      !near(line.x, area.x) ||
      !near(line.width, area.width) ||
      !(line.y >= bottom - 1e-8) ||
      !(
        rowVisualHeight(line) > 0 && line.y + rowVisualHeight(line) <= body.y + body.height + 1e-8
      ) ||
      !Array.isArray(line.boundaries) ||
      line.boundaries.length < 2 ||
      line.boundaries[0].unit !== line.startUnit ||
      line.boundaries.at(-1).unit !== line.endUnit ||
      !line.boundaries.every(
        (v, j, a) =>
          Number.isFinite(v.x) &&
          Number.isSafeInteger(v.unit) &&
          (!j || (v.x >= a[j - 1].x && v.unit > a[j - 1].unit)),
      )
    )
      fail();
    bottom = line.y + rowVisualHeight(line);
    // Trailing spaces have an advance but no ink. Check actual glyph ink in
    // each column, allowing side bearings up to the middle of the gutter.
    const middle =
      declaration.count === 1
        ? frameBox.x + frameBox.width
        : columns.boxes[1].x - px(declaration.gap) / 2;
    const clearance = scaled ? columnSeparatorWidth / 2 : 0;
    const frame = {
      ...frameBox,
      x: i ? middle + clearance : frameBox.x,
      width: (i ? frameBox.x + frameBox.width - middle : middle - frameBox.x) - clearance,
    };
    scene.rows.set(line, {
      key,
      frame,
      ...(scaled ? { worldFrame: box } : {}),
      part: 'text:' + line.paragraph + ':' + line.startUnit,
      columnMarker:
        h5 &&
        declaration.count === 2 &&
        line.paragraph === members[0].paragraph &&
        line.startUnit === 0,
    });
  }
  if (column !== declaration.count - 1) fail();
  scene.outlines.push(outline);
  scene.outlineParts.set(outline, key + ':outline');
  return scenes;
}
