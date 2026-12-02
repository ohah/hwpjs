import { isFixedNoOverlapTextboxWrap } from './fixed-textbox-wrap-policy.mjs';
import { drawingPageReference } from './drawing-page-reference.mjs';
import { placeFloatingDrawing, drawingPagePlacementOptions } from './drawing-placement.mjs';
import { drawingCollisionInventory } from './drawing-collision-inventory.mjs';
import { drawingCellCollisionScope } from './drawing-cell-collision-scope.mjs';
import { restrictDrawingLayout } from './drawing-restricted-layout.mjs';
import { drawingHasOwnWrap } from './drawing-own-wrap.mjs';
import { drawingNeedsCollision } from './drawing-collision-policy.mjs';
import { withInlineDrawingCollisionSources } from './inline-drawing-collision-sources.mjs';

/** Reservation and final drawing use the same nominal placement and restriction policy. */
export function resolveDrawingWrapReservations(
  drawings,
  paragraphs,
  body,
  content,
  groupFootprints = [],
) {
  const fail = (error) => ({ state: 'unavailable', error });
  const needsRestriction = (drawing) =>
    drawingHasOwnWrap(drawing) &&
    (drawing.source.position?.flags?.[1] === true ||
      (drawing.source.hwpxPolygon === true && drawingNeedsCollision(drawing.source)) ||
      isFixedNoOverlapTextboxWrap(drawing.source));
  const restricted = drawings.some(needsRestriction);
  const selected = restricted ? drawings : drawings.filter(drawingHasOwnWrap);
  const prepared = [];
  for (const drawing of selected) {
    const reference = drawingPageReference(drawing, paragraphs, body.rows);
    if (reference.state !== 'selected') return reference;
    const placed = placeFloatingDrawing(drawing, reference.boxes, drawingPagePlacementOptions);
    if (placed.state !== 'placed') return fail(placed.state);
    prepared.push({
      drawing,
      result: { ...placed, state: 'placed', rows: [], pageOrdinal: reference.host.pageOrdinal },
    });
  }
  const placements = prepared.map(({ drawing, result }) => ({
    section: drawing.section,
    drawingNode: drawing.drawingNode,
    pageOrdinal: result.pageOrdinal,
    rectangle: result.rectangle,
  }));
  if (restricted) {
    const layout = { ...body, placedDrawings: [...(body.placedDrawings ?? []), ...placements] };
    const collisionContent = withInlineDrawingCollisionSources(content, body);
    const inventory = drawingCollisionInventory(collisionContent, layout);
    if (inventory.state !== 'collected') return inventory;
    inventory.footprints.push(...groupFootprints);
    if (
      selected.some((drawing) => drawing.source.hwpxPolygon === true && needsRestriction(drawing))
    ) {
      const located = new Set(placements.map((item) => `${item.section}:${item.drawingNode}`));
      if (
        content.polygonSourceErrors?.length ||
        content.rectangleSourceErrors?.length ||
        content.ellipses?.length ||
        content.ellipseSourceErrors?.length ||
        content.curveTextSources?.length ||
        content.curveTextSourceErrors?.length ||
        content.oles?.length ||
        [...(content.rectangles ?? []), ...(content.polygons ?? [])].some(
          (item) =>
            !located.has(`${item.section}:${item.drawingNode}`) &&
            !inventory.groupNodes?.has(`${item.section}:${item.drawingNode}`),
        )
      )
        return fail('IncompletePolygonCollisionInventory');
    }
    for (const [index, item] of prepared.entries()) {
      if (!needsRestriction(item.drawing)) continue;
      const scope = drawingCellCollisionScope(item.drawing, collisionContent, layout, inventory);
      if (scope.state !== 'scoped') return scope;
      const result = restrictDrawingLayout(item.drawing, item.result, scope.inventory, scope.body);
      const polygon = item.drawing.source.hwpxPolygon === true;
      const nextPage = () => {
        const later = (result.blockers ?? []).map((blocker) =>
          blocker.kind === 'drawing' && blocker.section === item.drawing.section
            ? selected.find(
                (drawing) =>
                  drawing.section === blocker.section &&
                  drawing.drawingNode === blocker.node &&
                  drawing.hostParagraph === item.drawing.hostParagraph &&
                  drawing.anchorUnit > item.drawing.anchorUnit,
              )
            : null,
        );
        const defer =
          later.length && later.every(Boolean)
            ? later.reduce((first, peer) => (peer.anchorUnit < first.anchorUnit ? peer : first))
            : null;
        return {
          ...fail('PolygonNeedsNextPage'),
          section: item.drawing.section,
          drawingNode: item.drawing.drawingNode,
          pageOrdinal: item.result.pageOrdinal,
          ...(defer ? { deferDrawingNode: defer.drawingNode } : {}),
        };
      };
      if (result.state !== 'placed')
        return polygon && result.error === 'DrawingNeedsNextPage' ? nextPage() : result;
      if (polygon && result.restrictedShiftY !== 0) {
        const paper = body.pages.find(
          (page) => page.section === item.drawing.section && page.ordinal === result.pageOrdinal,
        )?.paper;
        const footprint = result.collisionFootprint;
        if (
          !paper ||
          footprint.y < paper.y ||
          footprint.y + footprint.height > paper.y + paper.height
        )
          return nextPage();
      }
      item.result = result;
      placements[index].rectangle = result.rectangle;
      const own = inventory.footprints.find(
        (f) =>
          f.kind === 'drawing' &&
          f.section === item.drawing.section &&
          f.node === item.drawing.drawingNode,
      );
      own.rectangle = result.collisionFootprint;
    }
  }
  return {
    state: 'reserved',
    reservations: prepared
      .filter(({ drawing }) => drawingHasOwnWrap(drawing))
      .map(({ drawing, result }) => ({
        section: drawing.section,
        drawingNode: drawing.drawingNode,
        pageOrdinal: result.pageOrdinal,
        rectangle: result.rectangle,
        ...(drawing.source.hwpxPolygon === true && result.restrictedShiftY
          ? { polygonShiftY: result.restrictedShiftY }
          : {}),
        flow: {
          textWrap: drawing.source.flow.text_wrap,
          textFlow: drawing.source.flow.text_flow,
          outsideMargins: drawing.source.flow.outside_margins,
        },
      })),
  };
}
