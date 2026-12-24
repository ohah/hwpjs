import { ellipseRenderingGeometry } from './ellipse-rendering-geometry.mjs';
import { drawingPageReference } from './drawing-page-reference.mjs';
import { placeFloatingDrawing, drawingPagePlacementOptions } from './drawing-placement.mjs';
import { signedInt32 } from './signed-int32.mjs';
import { hwpUnitPixels } from './hwp-units.mjs';
import { inlinePictureRowPlacement } from './inline-picture-row-placement.mjs';

/** The place an ellipse takes in a line of text, with the space around it. Null for a floating one. */
export function inlineEllipseBox(source) {
  const { geometry, flow } = source ?? {};
  const margins = flow?.outside_margins;
  if (
    geometry?.treat_as_character !== true ||
    geometry.width_relative !== 4 ||
    geometry.height_relative !== 2 ||
    ![geometry.width, geometry.height].every((value) => Number.isSafeInteger(value) && value > 0) ||
    margins?.length !== 4 ||
    !margins.every((value) => Number.isSafeInteger(value) && value >= 0)
  )
    return null;
  const [left, right, top, bottom] = margins.map(hwpUnitPixels);
  return {
    left,
    top,
    width: hwpUnitPixels(geometry.width) + left + right,
    height: hwpUnitPixels(geometry.height) + top + bottom,
  };
}

function placeFloating(drawing, paragraphs, rows) {
  const selected = drawingPageReference(drawing, paragraphs, rows);
  if (selected.state !== 'selected') return selected;
  const placement = placeFloatingDrawing(drawing, selected.boxes, drawingPagePlacementOptions);
  return placement.state === 'placed'
    ? { ...placement, pageOrdinal: selected.host.pageOrdinal }
    : { state: 'unavailable', error: placement.state };
}

function placeInline({ section, hostParagraph: paragraph, anchorUnit }, box, rows) {
  const hosts = rows.filter(
    (row) =>
      row.kind === 'text' &&
      row.section === section &&
      row.paragraph === paragraph &&
      row.startUnit <= anchorUnit &&
      anchorUnit < row.endUnit,
  );
  if (hosts.length !== 1) return { state: 'unavailable', error: 'AmbiguousInlineEllipseHost' };
  const placed = inlinePictureRowPlacement(
    { picture: { section, paragraph, anchorUnit }, width: box.width, height: box.height },
    hosts[0],
    0,
  );
  if (placed.state !== 'placed') return placed;
  const { x, y } = placed.rectangle;
  return { ...placed, rectangle: { x: x + box.left, y: y + box.top } };
}

export function projectEllipsePage(section, row, paragraphs, rows) {
  const fail = (error) => ({ state: 'unavailable', error });
  if (
    !Number.isSafeInteger(section) ||
    section < 0 ||
    row?.sourceOnly !== true ||
    !Number.isSafeInteger(row.node) ||
    row.node < 0 ||
    row.owner?.anchor_node !== row.node ||
    !Number.isSafeInteger(row.owner.paragraph) ||
    row.owner.paragraph < 1
  )
    return fail('UnsupportedEllipseOwner');
  const source = row.common,
    order = signedInt32(source?.flow?.z_order);
  const inline = inlineEllipseBox(source);
  if (
    order === null ||
    (!inline &&
      (source?.geometry?.treat_as_character !== false || ![2, 3].includes(source?.flow?.text_wrap)))
  )
    return fail('UnsupportedEllipsePagePolicy');
  const geometry = ellipseRenderingGeometry(row);
  if (geometry.state !== 'resolved') return geometry;
  const drawing = {
    section,
    drawingNode: row.node,
    hostParagraph: row.owner.paragraph - 1,
    anchorUnit: row.owner.anchor_unit,
    source,
  };
  const placement = inline
    ? placeInline(drawing, inline, rows)
    : placeFloating(drawing, paragraphs, rows);
  if (placement.state !== 'placed') return placement;
  const origin = placement.rectangle,
    center = [geometry.center[0] + origin.x, geometry.center[1] + origin.y];
  const bounds = {
    ...geometry.bounds,
    x: geometry.bounds.x + origin.x,
    y: geometry.bounds.y + origin.y,
  };
  if (![...center, ...Object.values(bounds)].every(Number.isFinite))
    return fail('InvalidEllipsePageBounds');
  return {
    state: 'placed',
    section,
    node: row.node,
    paragraph: drawing.hostParagraph,
    anchorUnit: drawing.anchorUnit,
    pageOrdinal: placement.pageOrdinal,
    layer: source.flow.text_wrap === 2 ? 'behind' : 'front',
    zOrder: order,
    center,
    u: geometry.u,
    v: geometry.v,
    bounds,
  };
}
