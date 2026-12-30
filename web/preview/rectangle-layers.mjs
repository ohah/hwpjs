import { placeGroupedRoot } from './grouped-root-placement.mjs';
import { drawingPageReference } from './drawing-page-reference.mjs';
import { drawingPageAnchor } from './drawing-page-anchor.mjs';
import { placeFloatingDrawing, drawingPagePlacementOptions } from './drawing-placement.mjs';
import { drawingAxisGeometry, sameUnit } from './drawing-axis-geometry.mjs';
import { drawingRotatedGeometry, knownTurn } from './drawing-rotated-geometry.mjs';
import { drawingFillPlan } from './drawing-fill-plan.mjs';
import { drawingOutlinePoints } from './drawing-outline-paint.mjs';
import { drawingPathPoints } from './drawing-path-points.mjs';
import { hwpUnitPixels } from './hwp-units.mjs';
import { signedInt32 } from './signed-int32.mjs';
import { projectGroupedRectangle } from './grouped-rectangle-page-projection.mjs';
import { groupedPaintLayer, reservesGroup } from './grouped-paint-layer.mjs';
import { drawingShadowSupported } from './drawing-shadow-policy.mjs';
import { inlineShapeBox, placeInlineShape } from './inline-shape-box.mjs';
import { drawingPlace, eachPageInstance } from './repeated-shapes.mjs';
import { underTextTableOrder } from './cell-object-layer.mjs';

// A negative scale in renderingInfo can mirror a plain outline even when
// flip is off. Only accept the exact four corners of its declared box. A
// text box or fill needs its own transform policy.
function reflectedOutline(source) {
  const { rendering, rectangle, geometry } = source;
  const m = rendering?.matrix,
    corners = source.rendering_corners;
  if (
    source.text != null ||
    source.caption != null ||
    source.paint?.fill_node !== null ||
    source.paint.shadow_type !== 0 ||
    source.stroke?.style !== 1 ||
    source.rectangle_ratio_invalid ||
    source.rectangle_ratio !== 0 ||
    source.rendering_polygon !== undefined ||
    !geometry ||
    geometry.treat_as_character !== false ||
    source.flow?.text_wrap !== 3 ||
    !knownTurn(rendering) ||
    rendering.angle !== 0 ||
    rendering.flip.includes(true) ||
    rendering.matrix_error !== null ||
    !Array.isArray(m) ||
    m.length !== 6 ||
    !m.every(Number.isFinite) ||
    m[1] !== 0 ||
    m[3] !== 0 ||
    !m[0] ||
    !m[4] ||
    !(m[0] < 0 || m[4] < 0) ||
    rectangle?.present !== true ||
    rectangle.unknown_children !== 0 ||
    rectangle.points?.length !== 4 ||
    rectangle.point_present?.length !== 4 ||
    !Array.isArray(corners) ||
    corners.length !== 4
  )
    return false;
  const size = [geometry.width, geometry.height];
  if (!size.every((n) => Number.isSafeInteger(n) && n > 0)) return false;
  for (let i = 0; i < 4; i++) {
    const pt = rectangle.points[i],
      transformed = corners[i];
    if (
      rectangle.point_present[i] !== true ||
      !Array.isArray(pt) ||
      pt.length !== 2 ||
      !Array.isArray(transformed) ||
      transformed.length !== 2
    )
      return false;
    for (let axis = 0; axis < 2; axis++) {
      const scale = m[axis * 4];
      const far = axis === 0 ? i === 1 || i === 2 : i >= 2;
      const reversed = scale < 0;
      const edge = far !== reversed ? size[axis] : 0;
      if (
        !Number.isFinite(pt[axis]) ||
        !Number.isFinite(transformed[axis]) ||
        !sameUnit(transformed[axis], edge) ||
        !sameUnit(transformed[axis], pt[axis] * scale + m[axis * 3 + 2])
      )
        return false;
    }
  }
  return true;
}

export function previewRectangleLayers(content, layout, unreserved) {
  const result = { behind: [], front: [], unavailable: [] };
  const textNodes = new Set((content.drawings ?? []).map((d) => `${d.section}:${d.drawingNode}`));
  const shapes = [...(content.rectangles ?? []), ...(content.polygons ?? [])];
  for (const [drawing, view] of eachPageInstance(shapes, layout, drawingPlace)) {
    if (textNodes.has(`${drawing.section}:${drawing.drawingNode}`)) continue;
    const reject = (error) =>
      result.unavailable.push({
        section: drawing.section,
        drawingNode: drawing.drawingNode,
        error,
      });
    const source = drawing.source;
    const grouped = source.group_context !== null;
    const roots = grouped
      ? (content.containers ?? []).filter(
          (c) =>
            c.section === drawing.section && c.containerNode === source.group_context.root_anchor,
        )
      : [];
    if (grouped && roots.length !== 1) {
      reject('AmbiguousRectangleGroupRoot');
      continue;
    }
    const root = roots[0]?.source;
    // The renderer sees the source object, even when the page was composed
    // with paperFormLayers. Use the same layer without changing the document.
    const formPolygon =
      !grouped && layout.approximatePaperForm === true && source.hwp5Polygon === true;
    const flow = grouped ? root.flow : formPolygon ? { ...source.flow, text_wrap: 2 } : source.flow;
    // A shape in the text line needs no boxes around it.
    const inline = grouped ? null : inlineShapeBox(source);
    const selected = (inline ? drawingPageAnchor : drawingPageReference)(
      drawing,
      content.paragraphs,
      view.rows,
    );
    if (selected.state !== 'selected') {
      reject(selected.error);
      continue;
    }
    const tableOrder =
      inline || (grouped && root.geometry?.treat_as_character === true)
        ? underTextTableOrder(selected.host)
        : null;
    const flowLayer = grouped
      ? groupedPaintLayer(root, reservesGroup(selected.host, roots[0].containerNode))
      : !inline && flow.text_wrap === 2
        ? 'behind'
        : inline ||
            flow.text_wrap === 3 ||
            (source.hwpxPolygon === true && [0, 1].includes(flow.text_wrap))
          ? 'front'
          : null;
    const layer = flowLayer !== null && tableOrder !== null ? 'behind' : flowLayer;
    if (
      (!grouped &&
        source.hwpxPolygon !== true &&
        source.hwp5Polygon !== true &&
        !drawingAxisGeometry(source) &&
        !drawingRotatedGeometry(source) &&
        !(content.format === 'hwpx' && reflectedOutline(source))) ||
      !drawingShadowSupported(source.paint) ||
      layer === null
    ) {
      reject('UnsupportedRectangleLayerPolicy');
      continue;
    }
    const zOrder = tableOrder ?? signedInt32(flow.z_order);
    if (zOrder === null) {
      reject('MissingRectanglePaintOrder');
      continue;
    }
    // The stroke, not the extent of the two points, gives an axis-aligned
    // segment its thickness. Only group members use the group origin.
    const segment =
      (grouped ||
        (!inline &&
          (formPolygon || source.polygon_line_cap === 'butt') &&
          source.curved === false)) &&
      source.rendering_polygon?.length === 2 &&
      source.polygon_closed === false &&
      source.stroke?.style === 1 &&
      source.stroke.width > 0 &&
      (source.hwpxPolygon === true || source.hwp5Polygon === true);
    const reference =
      grouped && segment
        ? drawingPageReference({ ...drawing, source: root }, content.paragraphs, view.rows)
        : selected;
    if (reference.state !== 'selected') {
      reject(reference.error);
      continue;
    }
    const placement = grouped
      ? source.hwpxPolygon === true || segment
        ? placeGroupedRoot(
            root,
            segment ? reference.boxes : selected.host.referenceBoxes,
            selected.host,
            {
              section: drawing.section,
              paragraph: drawing.hostParagraph,
              unit: drawing.anchorUnit,
            },
          )
        : projectGroupedRectangle(drawing, root, content.paragraphs, view.rows)
      : inline
        ? placeInlineShape(drawing, inline, view.rows)
        : placeFloatingDrawing(drawing, selected.boxes, drawingPagePlacementOptions);
    if (placement.state !== 'placed') {
      reject(placement.state);
      continue;
    }
    let shiftY = 0;
    // One in a line of the text has its room there and pushes no text away.
    if (!grouped && !inline && source.hwpxPolygon === true && [0, 1].includes(flow.text_wrap)) {
      const reservations = (layout.drawingWrapReservations ?? []).filter(
        (item) =>
          item.section === drawing.section &&
          item.drawingNode === drawing.drawingNode &&
          item.pageOrdinal === selected.host.pageOrdinal,
      );
      const { x, y, width, height } = placement.rectangle;
      const reserved = reservations[0]?.rectangle;
      shiftY = reservations[0]?.polygonShiftY ?? 0;
      if (
        reservations.length !== 1 ||
        !reserved ||
        !Number.isFinite(shiftY) ||
        (shiftY !== 0 && source.position.flags[1] !== true && source.position.flags[2] !== false) ||
        [x, y + shiftY, width, height].some(
          (v, i) =>
            !(Math.abs(v - [reserved.x, reserved.y, reserved.width, reserved.height][i]) <= 1e-8),
        )
      ) {
        if (reservations.length === 0 && content.format === 'hwpx')
          unreserved?.push({ drawing, placement, pageOrdinal: selected.host.pageOrdinal });
        reject('UnverifiedPolygonWrapReservation');
        continue;
      }
    }
    const fill = drawingFillPlan(content, drawing);
    if (fill.state === 'unavailable') {
      reject(fill.error);
      continue;
    }
    const original = placement.origin ?? placement.rectangle;
    const origin = shiftY === 0 ? original : { ...original, y: original.y + shiftY };
    let rectangle = placement.rectangle;
    if (source.hwpxPolygon === true || segment) {
      const points = drawingPathPoints(source, origin);
      if (!points) {
        reject('InvalidPolygonPath');
        continue;
      }
      const xs = points.map(([x]) => x),
        ys = points.map(([, y]) => y);
      const x = Math.min(...xs),
        y = Math.min(...ys);
      rectangle = { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
      if (segment && (rectangle.width === 0 || rectangle.height === 0) && fill.state === 'none') {
        // A flat cap stops at the endpoint. Only the perpendicular axis grows.
        const width = hwpUnitPixels(source.stroke.width);
        if (rectangle.width === 0) rectangle = { ...rectangle, x: x - width / 2, width };
        else rectangle = { ...rectangle, y: y - width / 2, height: width };
      }
      if (rectangle.width <= 0 || rectangle.height <= 0) {
        reject('DegeneratePolygonBounds');
        continue;
      }
    }
    if (source.stroke?.style !== 0 && !drawingOutlinePoints(source, origin)) {
      reject(source.stroke_error ?? 'UnsupportedRectangleOutline');
      continue;
    }
    result[layer].push({
      drawing,
      rectangle,
      ...(placement.quad && { quad: placement.quad }),
      origin,
      fill,
      zOrder,
      ...(tableOrder === null ? {} : { inTable: true }),
      pageOrdinal: selected.host.pageOrdinal,
    });
  }
  for (const list of [result.behind, result.front]) list.sort((a, b) => a.zOrder - b.zOrder);
  return result;
}
