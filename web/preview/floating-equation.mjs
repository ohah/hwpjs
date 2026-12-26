import { hwpUnitPixels } from './hwp-units.mjs';
import { rowLeft, rowTextTop, rowTop } from './row-geometry.mjs';
import { drawingPageReference } from './drawing-page-reference.mjs';
import { drawingPagePlacementOptions, placeFloatingDrawing } from './drawing-placement.mjs';

export function simpleEquationPaint({ plan, layout }) {
  return (
    plan?.ready === true &&
    plan.blockers?.length === 0 &&
    !plan.recovered_open_groups &&
    plan.requests?.length > 0 &&
    plan.requests.every(
      (request) =>
        typeof request.text === 'string' &&
        /^[a-zA-Z0-9+=−-]+$/.test(request.text) &&
        (request.role !== 'identifier' || request.text.toLowerCase() !== 'image'),
    ) &&
    layout?.glyphs?.length === plan.requests.length &&
    layout.box?.width > 0 &&
    layout.box.ascent + layout.box.descent > 0 &&
    !layout.rectangles?.length &&
    !layout.paths?.length &&
    !layout.curves?.length
  );
}

const uint = (n) => Number.isInteger(n) && n >= 0 && n <= 0xffffffff;

export function floatingEquationFrame(paragraph, equation) {
  if (!paragraph?.floatingEquationFrames?.length) return null;
  const placed = paragraph.floatingEquationFrames.find((frame) => frame.node === equation.node);
  if (placed?.place) return placedEquationFrame(placed, equation);
  const ladder = ladderEquationPaint(equation);
  if (!ladder && !simpleEquationPaint(equation)) return null;
  const matches = paragraph.floatingEquationFrames.filter((frame) => frame.node === equation.node);
  if (matches.length !== 1) return null;
  const { width, height, margins } = matches[0];
  if (
    ![width, height].every((n) => uint(n) && n > 0) ||
    !Array.isArray(margins) ||
    margins.length !== 4 ||
    !margins.every(uint)
  )
    return null;
  const cssWidth = hwpUnitPixels(width);
  const cssHeight = hwpUnitPixels(height);
  const { box } = equation.layout;
  const inkHeight = box.ascent + box.descent;
  if (!ladder && (box.width > cssWidth || inkHeight > cssHeight)) return null;
  return {
    width: cssWidth,
    height: cssHeight,
    margins: margins.map(hwpUnitPixels),
    ...(ladder ? { scale: Math.min(1, cssWidth / box.width, cssHeight / inkHeight) } : {}),
  };
}

/** Any formula in front of or behind the text fits into the frame that the file gives it. */
function placedEquationFrame({ node, width, height, margins, place }, { plan, layout }) {
  const { box } = layout ?? {};
  const tall = (box?.ascent ?? 0) + (box?.descent ?? 0);
  if (plan?.ready !== true || !(box?.width > 0) || !(tall > 0)) return null;
  const size = [hwpUnitPixels(width), hwpUnitPixels(height)];
  const scale = Math.min(1, size[0] / box.width, size[1] / tall);
  return {
    node,
    width: size[0],
    height: size[1],
    margins: margins.map(hwpUnitPixels),
    place,
    ...(scale < 1 && { scale }),
  };
}

/** What a floating formula keeps for its place, in the form that drawings have. */
export function floatingEquationSource(content, { section, equationNode }) {
  for (const paragraph of content?.paragraphs ?? []) {
    if (paragraph.section !== section || !paragraph.floatingEquationFrames) continue;
    const frame = paragraph.floatingEquationFrames.find((item) => item.node === equationNode);
    if (frame?.place) return placedSource(frame);
  }
  return null;
}
/** Whether a formula stands in front of or behind the text and not in one of its lines. */
export const equationFloats = (paragraph, node) =>
  paragraph?.floatingEquationFrames?.some((frame) => frame.node === node && frame.place) === true;
const placedSource = ({ width, height, margins, place }) => ({
  geometry: {
    width,
    height,
    width_relative: 4,
    height_relative: 2,
    treat_as_character: false,
    horizontal_offset: place.x,
    vertical_offset: place.y,
  },
  position: { relations: place.relations },
  flow: { text_wrap: place.wrap, z_order: place.order, outside_margins: margins },
});

/** Where a formula with distances of its own lies on its page. */
export function placeEquationOnPage(content, layout, paragraph, unit, frame) {
  const stored = paragraph.floatingEquationFrames.find((item) => item.node === frame.node);
  const drawing = {
    section: paragraph.section,
    hostParagraph: paragraph.paragraph,
    anchorUnit: unit,
    source: placedSource(stored),
  };
  const host = drawingPageReference(drawing, content.paragraphs, layout.rows);
  if (host.state !== 'selected') return null;
  const placed = placeFloatingDrawing(drawing, host.boxes, drawingPagePlacementOptions);
  if (placed.state !== 'placed') return null;
  const { x, y, width, height } = placed.rectangle;
  const [left, right, top, bottom] = frame.margins;
  return {
    x,
    y,
    row: host.host,
    order: stored.place.order,
    behind: stored.place.wrap === 2,
    ...(frame.scale === undefined ? {} : { scale: frame.scale }),
    bounds: {
      x: x - left,
      y: y - top,
      width: left + width + right,
      height: top + height + bottom,
    },
  };
}

function ladderEquationPaint({ plan, layout }) {
  if (
    plan?.ready !== true ||
    plan.blockers?.length !== 0 ||
    plan.recovered_open_groups ||
    !plan.requests?.length ||
    !plan.requests.every((request) => request.role === 'number' && /^[0-9]+$/.test(request.text)) ||
    layout?.glyphs?.length !== plan.requests.length ||
    !(layout.box?.width > 0) ||
    !(layout.box.ascent + layout.box.descent > 0) ||
    layout.rules?.length !== 0 ||
    layout.paths?.length ||
    layout.curves?.length ||
    layout.rectangles?.length !== 3
  )
    return false;
  const [upper, lower, upright] = layout.rectangles;
  return (
    upper.x === lower.x &&
    upright.x === upper.x &&
    upper.width === lower.width &&
    upper.height === lower.height &&
    upright.width === upper.height &&
    upper.width > upright.width &&
    upright.width > 0 &&
    upright.y < upper.y &&
    upper.y + upper.height < lower.y &&
    Math.abs(upright.y + upright.height - lower.y - lower.height) < 1e-7
  );
}

export function placeFloatingEquation(frame, row, index, unit) {
  if (
    row.startUnit !== 0 ||
    row.transform !== undefined ||
    row.pageClip !== undefined ||
    row.text?.[unit] !== '\ufffc' ||
    !Number.isSafeInteger(row.pageOrdinal)
  )
    return null;
  const at = row.boundaries?.findIndex((boundary) => boundary.unit === unit);
  if (
    row.boundaries?.[at]?.x !== 0 ||
    row.boundaries[at + 1]?.unit !== unit + 1 ||
    row.boundaries[at + 1].x !== 0
  )
    return null;
  const [left, right, top, bottom] = frame.margins;
  const x = rowLeft(row) + left;
  const y = rowTop(row, index) + rowTextTop(row) + top;
  if (![x, y, x + frame.width + right, y + frame.height + bottom].every(Number.isFinite))
    return null;
  return {
    x,
    y,
    ...(frame.scale === undefined ? {} : { scale: frame.scale }),
    bounds: {
      x: x - left,
      y: y - top,
      width: left + frame.width + right,
      height: top + frame.height + bottom,
    },
  };
}
