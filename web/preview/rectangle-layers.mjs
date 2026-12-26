import { placeGroupedRoot } from './grouped-root-placement.mjs';
import { drawingPageReference } from './drawing-page-reference.mjs';
import { drawingPageAnchor } from './drawing-page-anchor.mjs';
import { placeFloatingDrawing, drawingPagePlacementOptions } from './drawing-placement.mjs';
import { drawingAxisGeometry } from './drawing-axis-geometry.mjs';
import { drawingRotatedGeometry } from './drawing-rotated-geometry.mjs';
import { drawingFillPlan } from './drawing-fill-plan.mjs';
import { drawingOutlinePoints } from './drawing-outline-paint.mjs';
import { drawingPathPoints } from './drawing-path-points.mjs';
import { signedInt32 } from './signed-int32.mjs';
import { projectGroupedRectangle } from './grouped-rectangle-page-projection.mjs';
import { groupedPaintLayer, reservesGroup } from './grouped-paint-layer.mjs';
import { drawingShadowSupported } from './drawing-shadow-policy.mjs';
import { inlineShapeBox, placeInlineShape } from './inline-shape-box.mjs';
import { drawingPlace, eachPageInstance } from './repeated-shapes.mjs';
import { underTextTableOrder } from './cell-object-layer.mjs';

export function previewRectangleLayers(content, layout) {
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
    const flow = grouped ? root.flow : source.flow;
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
        !drawingRotatedGeometry(source)) ||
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
    const placement = grouped
      ? source.hwpxPolygon === true
        ? placeGroupedRoot(root, selected.host.referenceBoxes, selected.host, {
            section: drawing.section,
            paragraph: drawing.hostParagraph,
            unit: drawing.anchorUnit,
          })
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
    if (source.hwpxPolygon === true) {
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
