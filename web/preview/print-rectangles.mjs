import { drawingAxisGeometry } from './drawing-axis-geometry.mjs';
import { drawingFillPlan } from './drawing-fill-plan.mjs';
import { validDrawingFill } from './drawing-fill-validation.mjs';
import { createDrawingSelectionObservationQuery } from './drawing-observation.mjs';
import { drawingOutlinePoints } from './drawing-outline-paint.mjs';
import { drawingShadowSupported } from './drawing-shadow-policy.mjs';
import { selectDrawingBrush, selectedSolidFill } from './drawing-solid-fill.mjs';
import { selectedPatternFill } from './drawing-pattern-fill.mjs';
import { hwpUnitPixels } from './hwp-units.mjs';
import { createProjectionPairIndex } from './projection-pair-index.mjs';
import { printDrawingKey } from './print-page-scene.mjs';

export function printRectangleSources(content, textboxes = new Map()) {
  const h5 = content.format === 'hwp5';
  const inventory = (h5 ? content.drawings : content.rectangles) ?? [];
  if (
    !Array.isArray(inventory) ||
    (h5
      ? content.rectangles?.length
      : content.drawings?.some((row) => !textboxes.has(printDrawingKey(row))))
  )
    throw Error('PrintObjectCoverageUnverified:drawings');
  const rows = inventory.filter((row) => !textboxes.has(printDrawingKey(row)));
  const expected = new Map();
  if (!rows.length) return expected;
  const query = createDrawingSelectionObservationQuery(content);
  const flows = createProjectionPairIndex(
    (h5 ? content.currentParagraphFlows : content.paragraphFlows) ?? [],
    'section',
    'paragraph',
  );
  for (const row of rows) {
    const { section, drawingNode, source } = row;
    const key = printDrawingKey(row);
    const observed = query.get(section, drawingNode);
    const host = flows.find(section, row.hostParagraph);
    if (
      expected.has(key) ||
      observed?.row !== row ||
      !observed.activationSafe ||
      host.count !== 1 ||
      host.first.host !== 'body' ||
      host.first.top_level !== true ||
      source.group_context !== null ||
      source.text != null ||
      source.rectangle_ratio_invalid ||
      (source.rectangle_ratio ?? 0) !== 0 ||
      source.caption != null ||
      source.rendering_polygon !== undefined ||
      source.flow?.text_wrap !== 3 ||
      source.geometry?.treat_as_character !== false ||
      !source.rectangle?.points ||
      !drawingAxisGeometry(source) ||
      !drawingShadowSupported(source.paint)
    )
      throw Error('PrintObjectCoverageUnverified:drawings');
    const fill = h5 ? drawingFillPlan(content, row) : hwpxPrintRectangleFill(content, row);
    const paintableFill =
      fill.state === 'solid' || (fill.state === 'pattern' && fill.kind === 'CROSS_DIAGONAL');
    const outline = source.stroke?.style !== 0;
    if (
      (h5 && ![0, 1].includes(row.hwp5Style?.fill_flags)) ||
      (fill.state !== 'none' && (!paintableFill || !validDrawingFill(fill))) ||
      (outline ? !drawingOutlinePoints(source, { x: 0, y: 0 }) : fill.state === 'none')
    )
      throw Error('PrintObjectCoverageUnverified:drawings');
    expected.set(key, { row, fill, outline });
  }
  return expected;
}

function hwpxPrintRectangleFill(content, row) {
  const source = selectDrawingBrush(content, row);
  const solid = selectedSolidFill(source);
  return solid.error === 'UnsupportedDrawingSolidFill' ? selectedPatternFill(source) : solid;
}

const frameKeys = ['x', 'y', 'width', 'height'];

function assertFrame(sheet, placement, expected) {
  const { rectangle: frame, origin = frame } = placement;
  const { x, y, width, height } = frame ?? {};
  const source = expected.row.source;
  const half = expected.outline ? hwpUnitPixels(source.stroke.width) / 2 : 0;
  const corners = source.rendering_corners;
  const epsilon = 1e-7;
  if (
    !sheet ||
    sheet.section !== expected.row.section ||
    ![x, y, width, height, origin?.x, origin?.y].every(Number.isFinite) ||
    width <= 0 ||
    height <= 0 ||
    Math.abs(origin.x - x) > epsilon ||
    Math.abs(origin.y - y) > epsilon ||
    Math.abs(width - hwpUnitPixels(corners[1][0])) > epsilon ||
    Math.abs(height - hwpUnitPixels(corners[3][1])) > epsilon ||
    x - half < sheet.x ||
    y - half < sheet.y ||
    x + width + half > sheet.x + sheet.width ||
    y + height + half > sheet.y + sheet.height ||
    placement.fill?.state !== expected.fill.state ||
    (expected.fill.state !== 'none' && placement.fill.color !== expected.fill.color) ||
    (expected.fill.state === 'pattern' &&
      (placement.fill.kind !== expected.fill.kind ||
        placement.fill.background !== expected.fill.background))
  )
    throw Error(`PrintRectanglePaintIncomplete:${printDrawingKey(expected.row)}`);
}

export function indexPrintRectangles(
  pages,
  content,
  expected,
  rectangles,
  placedDrawings,
  outlines,
) {
  const h5 = content.format === 'hwp5';
  const scenes = pages.map(() => ({ rectangles: [], drawingFills: [], drawingOutlines: [] }));
  const placements = new Map();
  if (
    rectangles.behind.length ||
    rectangles.unavailable.length ||
    outlines.behind.length ||
    outlines.unavailable.length ||
    (h5 ? rectangles.front.length : placedDrawings.length || outlines.front.length)
  )
    throw Error('PrintRectanglePaintIncomplete');
  for (const item of h5 ? placedDrawings : rectangles.front) {
    const key = printDrawingKey(h5 ? item : item.drawing);
    const owner = expected.get(key);
    if (
      !owner ||
      placements.has(key) ||
      (h5
        ? item.hostParagraph !== owner.row.hostParagraph || item.anchorUnit !== owner.row.anchorUnit
        : item.drawing !== owner.row) ||
      pages[item.pageOrdinal]?.ordinal !== item.pageOrdinal
    )
      throw Error(`PrintRectanglePaintIncomplete:${key}`);
    assertFrame(pages[item.pageOrdinal], item, owner);
    placements.set(key, item);
    if (!h5) scenes[item.pageOrdinal].rectangles.push(item);
    else if (owner.fill.state !== 'none') scenes[item.pageOrdinal].drawingFills.push(item);
  }
  const outlined = new Set();
  for (const item of outlines.front) {
    const key = printDrawingKey(item.drawing);
    const placement = placements.get(key);
    const owner = expected.get(key);
    if (
      !owner?.outline ||
      owner.row !== item.drawing ||
      !placement ||
      outlined.has(key) ||
      !frameKeys.every((field) => item.origin?.[field] === placement.rectangle[field])
    )
      throw Error(`PrintRectanglePaintIncomplete:${key}`);
    scenes[placement.pageOrdinal].drawingOutlines.push(item);
    outlined.add(key);
  }
  for (const [key, owner] of expected)
    if (!placements.has(key) || (h5 && owner.outline && !outlined.has(key)))
      throw Error(`PrintRectanglePaintIncomplete:${key}`);
  return scenes;
}
