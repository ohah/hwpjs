import { layoutDrawingCaption } from './drawing-caption-layout.mjs';
import { hwpUnitPixels } from './hwp-units.mjs';

const units = (pixels) => Math.max(0, Math.ceil(pixels / hwpUnitPixels(1)));

/** The object with room around it for its caption, which is laid out on its own. */
export function withCaptionRoom(content, object, measure, maxRows) {
  const { caption, source } = object;
  const margins = source?.flow?.outside_margins;
  if (!caption || !Array.isArray(margins) || !(source.geometry.width > 0)) return object;
  const [width, height] = [source.geometry.width, source.geometry.height].map(hwpUnitPixels);
  const placed = layoutDrawingCaption(
    { section: object.section, drawingNode: object.node, source: { caption, flow: source.flow } },
    content.paragraphs,
    { x: 0, y: 0, width, height },
    measure,
    { maxRows },
  );
  if (placed.state !== 'positioned') return object;
  const { x, y, width: across, height: down } = placed.bounds;
  const room = [-x, x + across - width, -y, y + down - height].map(units);
  return {
    ...object,
    captionRows: placed.rows,
    source: {
      ...source,
      flow: { ...source.flow, outside_margins: margins.map((margin, side) => margin + room[side]) },
    },
  };
}

/** The lines of the captions beside their objects, once those have a place. */
export function placedCaptionRows(places, rows) {
  return places.flatMap(({ object, rectangle, pageOrdinal }) => {
    if (!object.captionRows || !rectangle) return [];
    const host = rows.find(
      (row) =>
        row.section === object.section &&
        row.paragraph === object.paragraph &&
        row.pageOrdinal === pageOrdinal,
    );
    return object.captionRows.map((row) => ({
      ...row,
      x: row.x + rectangle.x,
      y: row.y + rectangle.y,
      pageOrdinal,
      columnOrdinal: host?.columnOrdinal,
      referenceBoxes: host?.referenceBoxes,
    }));
  });
}
