import { standsApart } from './apart-text.mjs';
import { DISPLAY_BOUNDS } from './display-bounds.mjs';
import { hwpUnitPixels } from './hwp-units.mjs';
import { inlineShapeBox, placeInlineShape } from './inline-shape-box.mjs';
import { layoutPlacedShape } from './placeholder-text-layout.mjs';
import { textMeasurement } from './text-measurement.mjs';

const at = (section, number) => `${section}:${number}`;
const mark = ({ section, hostParagraph, anchorUnit }) =>
  `${section}:${hostParagraph}:${anchorUnit}`;

/**
 * Boxes and rectangles that stand like a character in the text of a box, a header, a footer, a
 * note or a caption. That text keeps the room of each in its line, and they are placed from the
 * line afterwards. Null when there is none.
 */
function liftListDrawings(content, measure, maxRows) {
  const hosts = new Map(content.paragraphs.map((row) => [at(row.section, row.paragraph), row]));
  const found = [];
  for (const drawing of content.drawings ?? []) {
    const host = hosts.get(at(drawing.section, drawing.hostParagraph));
    if (
      drawing.source?.group_context !== null ||
      drawing.source.caption ||
      !host ||
      host.clipped ||
      host.text?.[drawing.anchorUnit] !== '\ufffc' ||
      !standsApart(host)
    )
      continue;
    const box = inlineShapeBox(drawing.source);
    if (box) found.push({ drawing, box });
  }
  if (!found.length) return null;

  const nodes = new Set(found.map(({ drawing }) => at(drawing.section, drawing.drawingNode)));
  const boxes = new Map(found.map(({ drawing, box }) => [mark(drawing), box]));
  const inside = new Set(
    content.paragraphs
      .filter((row) => row.drawingText && nodes.has(at(row.section, row.drawingText.drawingNode)))
      .map((row) => at(row.section, row.paragraph)),
  );
  const outside = (row) => !inside.has(at(row.section, row.paragraph));
  const stays = (row) => !nodes.has(at(row.section, row.drawingNode ?? row.componentNode));
  const lifted = {
    ...content,
    paragraphs: content.paragraphs.filter(outside),
    drawings: content.drawings.filter(stays),
  };
  for (const key of ['paragraphFlows', 'pictures'])
    if (content[key]) lifted[key] = content[key].filter(outside);
  if (content.hwp5Drawings) lifted.hwp5Drawings = content.hwp5Drawings.filter(stays);
  const measured = (text, paragraph, unit, kind) => {
    const box =
      kind === 'text' &&
      text !== '' &&
      boxes.get(`${paragraph.section}:${paragraph.paragraph}:${unit}`);
    if (!box) return measure(text, paragraph, unit, kind);
    const { height } = textMeasurement(measure('', paragraph, unit, kind));
    return { width: box.width, height: Math.max(box.height, height), spacingBasisHeight: height };
  };
  return {
    content: lifted,
    measure: measured,
    complete: (layout) => placeListDrawings(content, layout, found, measured, maxRows),
  };
}

function placeListDrawings(content, layout, found, measure, maxRows) {
  const unavailable = (error, { section, hostParagraph: paragraph, drawingNode }) => ({
    state: 'unavailable',
    error,
    section,
    paragraph,
    drawingNode,
  });
  const rows = [...layout.rows],
    placedDrawings = [];
  // A box in the text of another one comes after it, so its line is there already.
  for (const { drawing, box } of found) {
    // A header repeats on its pages, so every line that holds the mark gets the drawing.
    const hosts = rows.filter(
      (row) =>
        row.kind === 'text' &&
        row.section === drawing.section &&
        row.paragraph === drawing.hostParagraph &&
        row.startUnit <= drawing.anchorUnit &&
        drawing.anchorUnit < row.endUnit,
    );
    if (!hosts.length) return unavailable('MissingListDrawingHost', drawing);
    for (const host of hosts) {
      if (host.transform !== undefined) return unavailable('UnsupportedTurnedListDrawing', drawing);
      const placed = placeInlineShape(drawing, box, [host]);
      if (placed.state !== 'placed') return unavailable(placed.error, drawing);
      const { width, height } = drawing.source.geometry;
      const rectangle = {
        ...placed.rectangle,
        width: hwpUnitPixels(width),
        height: hwpUnitPixels(height),
      };
      const shape = layoutPlacedShape(
        content,
        drawing,
        { rectangle, pageOrdinal: host.pageOrdinal, host },
        rows,
        { measure, maxRows: maxRows - rows.length },
      );
      if (!shape) return unavailable('UnsupportedListDrawingText', drawing);
      const owner = Object.fromEntries(
        ['pageArea', 'pageNumber', 'drawingPaintLayer', 'drawingPaintZOrder']
          .filter((key) => host[key] !== undefined)
          .map((key) => [key, host[key]]),
      );
      rows.push(...shape.rows.map((row) => ({ ...row, ...owner })));
      placedDrawings.push({
        section: drawing.section,
        drawingNode: drawing.drawingNode,
        hostParagraph: drawing.hostParagraph,
        anchorUnit: drawing.anchorUnit,
        rectangle: shape.rectangle,
        pageOrdinal: host.pageOrdinal,
        ...(host.pageArea !== undefined && { pageArea: host.pageArea }),
        ...(shape.fill && { fill: shape.fill }),
      });
    }
  }
  return {
    ...layout,
    rows: rows.toSorted((a, b) => a.pageOrdinal - b.pageOrdinal || a.y - b.y || a.x - b.x),
    placedDrawings: [...(layout.placedDrawings ?? []), ...placedDrawings],
    spatialRows: true,
  };
}

/** The strict layout decides first. Only what it refuses is tried again without these drawings. */
export function withListDrawings(layoutPage) {
  return (content, measure, maxRows = DISPLAY_BOUNDS.maxRows, options) => {
    const layout = layoutPage(content, measure, maxRows, options);
    if (layout.state === 'paginated' || layout.error?.startsWith('Pending')) return layout;
    const lifted =
      typeof measure === 'function' ? liftListDrawings(content, measure, maxRows) : null;
    if (!lifted) return layout;
    const around = layoutPage(lifted.content, lifted.measure, maxRows, options);
    if (around.state !== 'paginated' || around.limited) return layout;
    const placed = lifted.complete(around);
    return placed.state === 'paginated' ? placed : layout;
  };
}
