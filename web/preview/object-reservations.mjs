import { layoutDrawingWrapBody } from './drawing-wrap-body-flow.mjs';
import { resolveComponentWrapReservations } from './component-wrap-reservations.mjs';
import { drawingCollisionInventory } from './drawing-collision-inventory.mjs';
import { projectFloatingObjectPage } from './ole-page-projection.mjs';

/** Rows cut at the edge of the paper stand where they stood, so an object can hang from them. */
export const withoutPaperClip = (layout) =>
  layout.rows.some((row) => row.pageClip !== undefined)
    ? { ...layout, rows: layout.rows.map((row) => ({ ...row, pageClip: undefined })) }
    : layout;

/**
 * A line below a table of its own paragraph begins behind the anchor of that table and has no
 * height when it holds nothing else. An object of the paragraph still hangs from it.
 */
export function withTableAnchors(paragraphs, layout) {
  const texts = new Map(paragraphs.map((row) => [`${row.section}:${row.paragraph}`, row.text]));
  const ends = new Map();
  let changed = false;
  const rows = layout.rows.map((row) => {
    if (row.kind !== 'text') return row;
    const id = `${row.section}:${row.paragraph}`;
    const from = ends.get(id) ?? 0;
    ends.set(id, Math.max(from, row.endUnit));
    // A line that holds nothing but anchors has no height either, wherever it stands.
    const bare = !row.textHeight && /^\ufffc+$/.test(row.text);
    const before = texts.get(id)?.slice(from, row.startUnit) ?? '';
    const behindTable = before && !/[^\ufffc]/.test(before);
    if (!behindTable && !bare) return row;
    changed = true;
    return {
      ...row,
      ...(behindTable && { startUnit: from, text: before + row.text }),
      textHeight: row.textHeight || 1,
    };
  });
  return changed ? { ...layout, rows } : layout;
}

/** The strict layout has given up already, so what is not known to take room takes none. */
function knownCollisionInventory(content, layout) {
  const inventory = drawingCollisionInventory(content, layout);
  if (inventory.state === 'collected') return inventory;
  const pictures = (layout.flowPictures ?? [])
    .filter(({ rectangle, flow }) => rectangle && [0, 1].includes(flow?.textWrap))
    .map(({ section, pageOrdinal, pictureNode, rectangle }) => ({
      section,
      pageOrdinal,
      node: pictureNode,
      kind: 'picture',
      rectangle,
    }));
  const tables = (layout.tableCollisionFootprints ?? []).map((item) => ({
    ...item,
    kind: 'table',
    node: item.tableNode,
  }));
  return { state: 'collected', footprints: [...pictures, ...tables] };
}

/** The body with the lines around `objects`, which are drawn by the caller. */
export function layoutAroundObjects(body, objects, measure, layoutBody) {
  const result = layoutDrawingWrapBody(
    objects.map((object) => ({
      section: object.section,
      drawingNode: object.node,
      hostParagraph: object.paragraph,
      anchorUnit: object.anchorUnit,
      source: object.source,
    })),
    body.paragraphs,
    (flow) => {
      const layout = layoutBody(flow);
      return layout.drawingWrapReservations?.length || layout.chartWrapReservations?.length
        ? { state: 'unavailable', error: 'UnsupportedNestedPlaceholderFlow' }
        : layout;
    },
    {
      measure,
      placeholders: true,
      paragraphFlows: body.paragraphFlows,
      resolveReservations(layout) {
        const reservation = resolveComponentWrapReservations(
          objects.map((object) => ({ ...object, state: 'located' })),
          body.paragraphs,
          withTableAnchors(body.paragraphs, withoutPaperClip(layout)),
          knownCollisionInventory(body, layout),
          projectFloatingObjectPage,
          'placeholder',
        );
        if (reservation.error === 'DrawingNeedsNextPage')
          return { ...reservation, error: 'PolygonNeedsNextPage', drawingNode: reservation.node };
        return reservation.state === 'reserved'
          ? {
              ...reservation,
              reservations: reservation.reservations.map(({ node, ...row }) => ({
                ...row,
                drawingNode: node,
              })),
            }
          : reservation;
      },
    },
  );
  if (result.state !== 'paginated') return result;
  const layout = { ...result, placeholderReservations: result.drawingWrapReservations };
  delete layout.drawingWrapReservations;
  delete layout.drawingWrapIterations;
  return layout;
}
