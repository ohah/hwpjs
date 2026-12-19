import { hwpUnitPixels } from './hwp-units.mjs';
import { rowLeft, rowTextTop, rowTop } from './row-geometry.mjs';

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
