import { drawingAxisGeometry } from './drawing-axis-geometry.mjs';
import { createDrawingObservationQuery } from './drawing-observation.mjs';
import { drawingOutlinePoints } from './drawing-outline-paint.mjs';
import { drawingHasNoShadow } from './drawing-shadow-policy.mjs';
import { isFixedNoOverlapTextboxWrap } from './fixed-textbox-wrap-policy.mjs';
import { hwpUnitPixels } from './hwp-units.mjs';
import { printDrawingKey } from './print-page-scene.mjs';
import { createProjectionPairIndex } from './projection-pair-index.mjs';
import { rowVisualHeight } from './row-geometry.mjs';

export function printTextboxSources(content) {
  const rows = (content.drawings ?? []).filter((row) => row.source?.text != null);
  const expected = new Map();
  if (!rows.length) return expected;
  const h5 = content.format === 'hwp5';
  const query = createDrawingObservationQuery(content);
  const flows = createProjectionPairIndex(
    (h5 ? content.currentParagraphFlows : content.paragraphFlows) ?? [],
    'section',
    'paragraph',
  );
  const aliases = createProjectionPairIndex(content.rectangles ?? [], 'section', 'drawingNode');
  for (const row of rows) {
    const { section, drawingNode, source } = row;
    const key = printDrawingKey(row);
    const observed = query.get(section, drawingNode);
    const owned = observed?.readText();
    const host = flows.find(section, row.hostParagraph);
    const common = aliases.find(section, drawingNode);
    const wrap = source.flow?.text_wrap;
    if (
      expected.has(key) ||
      observed?.row !== row ||
      !observed.activationSafe ||
      host.count !== 1 ||
      host.first.host !== 'body' ||
      host.first.top_level !== true ||
      source.group_context !== null ||
      source.caption != null ||
      source.geometry?.treat_as_character !== false ||
      !source.rectangle?.points ||
      !drawingAxisGeometry(source) ||
      !drawingHasNoShadow(source.paint) ||
      !drawingOutlinePoints(source, { x: 0, y: 0 }) ||
      source.text.text_direction !== 0 ||
      source.text.line_wrap !== 0 ||
      owned?.state !== 'available' ||
      owned.paragraphs.length !== 1 ||
      !owned.paragraphs[0].text.trim() ||
      Array.from(owned.paragraphs[0].text).some(
        (unit) => unit.charCodeAt(0) < 32 || unit === '\ufffc',
      ) ||
      (wrap !== 3 && !isFixedNoOverlapTextboxWrap(source)) ||
      (h5
        ? row.hwp5Style?.fill_flags !== 0
        : source.paint.fill_node !== null ||
          common.count !== 1 ||
          common.first.anchorNode !== drawingNode ||
          common.first.hostParagraph !== row.hostParagraph ||
          common.first.anchorUnit !== row.anchorUnit)
    )
      throw Error('PrintObjectCoverageUnverified:textboxes');
    expected.set(key, { row, text: owned.paragraphs[0] });
  }
  return expected;
}

const dimensions = ['x', 'y', 'width', 'height'];

function contains(frame, left, top, right, bottom) {
  return (
    [left, top, right, bottom].every(Number.isFinite) &&
    left <= right &&
    top <= bottom &&
    left >= frame.x &&
    top >= frame.y &&
    right <= frame.x + frame.width &&
    bottom <= frame.y + frame.height
  );
}

export function indexPrintTextboxes(pages, expected, placements, outlines, rows) {
  const scenes = pages.map(() => ({ outlines: [], rows: new Map() }));
  const outlineByKey = new Map();
  for (const item of outlines) {
    const key = printDrawingKey(item.drawing);
    if (!expected.has(key) || outlineByKey.has(key))
      throw Error(`PrintTextboxPaintIncomplete:${key}`);
    outlineByKey.set(key, item);
  }
  const rowsByKey = new Map();
  for (const row of rows) {
    if (row.drawingNode === undefined) continue;
    const key = printDrawingKey(row);
    if (!expected.has(key) || rowsByKey.has(key)) throw Error(`PrintTextboxPaintIncomplete:${key}`);
    rowsByKey.set(key, row);
  }
  const pending = new Map(expected);
  for (const placement of placements) {
    const key = printDrawingKey(placement);
    const owner = pending.get(key);
    const row = rowsByKey.get(key);
    const outline = outlineByKey.get(key);
    const sheet = pages[placement.pageOrdinal];
    const frame = placement.rectangle;
    if (
      !owner ||
      !row ||
      !outline ||
      outline.drawing !== owner.row ||
      sheet?.ordinal !== placement.pageOrdinal ||
      sheet.section !== placement.section ||
      placement.hostParagraph !== owner.row.hostParagraph ||
      placement.anchorUnit !== owner.row.anchorUnit ||
      placement.fill?.state !== 'none' ||
      !frame ||
      !dimensions.every(
        (field) => Number.isFinite(frame[field]) && frame[field] === outline.origin?.[field],
      ) ||
      frame.width <= 0 ||
      frame.height <= 0 ||
      row.kind !== 'text' ||
      row.pageOrdinal !== placement.pageOrdinal ||
      row.paragraph !== owner.text.paragraph ||
      row.startUnit !== 0 ||
      row.endUnit !== owner.text.text.length ||
      row.text !== owner.text.text ||
      row.numberPrefix ||
      row.transform !== undefined ||
      row.pageClip !== undefined ||
      row.drawingTextOverflow ||
      !Array.isArray(row.boundaries) ||
      row.boundaries.length < 2 ||
      row.boundaries[0]?.unit !== row.startUnit ||
      row.boundaries.at(-1)?.unit !== row.endUnit ||
      row.boundaries.some(
        (boundary, index) =>
          !Number.isSafeInteger(boundary.unit) ||
          !Number.isFinite(boundary.x) ||
          (index > 0 &&
            (boundary.unit <= row.boundaries[index - 1].unit ||
              boundary.x < row.boundaries[index - 1].x)),
      ) ||
      !contains(frame, row.x, row.y, row.x + row.width, row.y + rowVisualHeight(row))
    )
      throw Error(`PrintTextboxPaintIncomplete:${key}`);
    const source = owner.row.source;
    const half = hwpUnitPixels(source.stroke.width) / 2;
    const corners = drawingOutlinePoints(source, outline.origin);
    if (
      !corners ||
      corners.some(([x, y]) => !contains(sheet, x - half, y - half, x + half, y + half))
    )
      throw Error(`PrintTextboxOutsidePaper:${key}`);
    scenes[placement.pageOrdinal].outlines.push(outline);
    scenes[placement.pageOrdinal].rows.set(row, { key, frame });
    pending.delete(key);
  }
  if (pending.size) throw Error(`PrintTextboxPaintIncomplete:${pending.keys().next().value}`);
  return scenes;
}

export function assertPrintTextboxGlyph({ key, frame }, geometry, x, y) {
  const {
    actualBoundingBoxLeft,
    actualBoundingBoxRight,
    actualBoundingBoxAscent,
    actualBoundingBoxDescent,
  } = geometry.metrics;
  const scale = geometry.horizontalScale * geometry.calibration;
  if (
    !contains(
      frame,
      x - actualBoundingBoxLeft * scale,
      y - actualBoundingBoxAscent,
      x + actualBoundingBoxRight * scale,
      y + actualBoundingBoxDescent,
    )
  )
    throw Error(`PrintTextboxGlyphOutsideFrame:${key}`);
}
