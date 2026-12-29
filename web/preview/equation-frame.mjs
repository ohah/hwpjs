import { hwpUnitPixels } from './hwp-units.mjs';

const LIMIT = 4 / 3;
const WIDEST = 2;
const UNSEEN = 0.1;
const close = (ratio, most = LIMIT) => ratio >= 1 / LIMIT && ratio <= most;

/** The box that the file keeps for an equation, or null when it does not give one in absolute units. */
export function storedEquationFrame(style) {
  const size = style?.source_size;
  if (size?.width_relative_to !== 'ABSOLUTE' || size.height_relative_to !== 'ABSOLUTE') return null;
  const [width, height, line] = [size.width, size.height, style.base_line].map(Number);
  if (![width, height, line].every((value) => Number.isInteger(value) && value > 0) || line >= 100)
    return null;
  const pixels = hwpUnitPixels(height);
  return { width: hwpUnitPixels(width), ascent: (pixels * line) / 100, height: pixels };
}

/**
 * Stretch a layout to the box of the file, so that the line and the text after the equation stand
 * where Hancom Office put them. A box that is far off belongs to another script, since editing the
 * script does not change it, and is left alone. Of 148 boxes the 3 of this kind are 12 times as wide
 * or a tenth of it, while the others are up to 1.7 times as wide as calculated. What is not stretched
 * that far stands in the middle. No script makes a box less than a tenth as high: Hancom Office left
 * two of them in a file beside the equation that took their place, each on a line of 32 units.
 */
export function fitEquationFrame(layout, frame) {
  const { width, ascent, descent } = layout.box;
  if (!frame || !(width > 0) || !(ascent > 0) || !(ascent + descent > 0)) return layout;
  const across = Math.min(LIMIT, frame.width / width),
    down = frame.height / (ascent + descent);
  if (down < UNSEEN)
    return {
      ...layout,
      box: {
        ...layout.box,
        width: frame.width,
        ascent: frame.ascent,
        descent: frame.height - frame.ascent,
      },
      hidden: true,
    };
  // A scripted integral can be taller than its measured curve by up to 40%.
  // Only allow that extra height when the width fits without relying on the
  // wider, centred fallback. A frame from a previous script can still be stale.
  const widthRatio = frame.width / width;
  const heightLimit = layout.curves?.length && close(widthRatio) ? 1.4 : LIMIT;
  if (!close(widthRatio, WIDEST) || !close(down, heightLimit)) return layout;
  const inset = (frame.width - width * across) / 2;
  const box = {
    ...layout.box,
    width: frame.width,
    ascent: frame.ascent,
    descent: frame.height - frame.ascent,
  };
  const moveX = (x) => x * across + (inset > 1e-9 ? inset : 0),
    moveY = (y) => (y + ascent) * down - frame.ascent;
  const within = (value, low, high) => Math.max(low, Math.min(high, value));
  // Canvas validates the sum. Subtracting the start and adding it back can
  // round past the edge, particularly for rules crossing the baseline.
  const fittedSpan = (start, size, limit) => {
    const span = Math.min(size, limit - start);
    return start + span > limit ? span * (1 - Number.EPSILON) : span;
  };
  const stroke = (item) => {
    const half = item.thickness / 2;
    return {
      ...item,
      points: item.points.map((point) => ({
        ...point,
        x: within(moveX(point.x), half, box.width - half),
        y: within(moveY(point.y), half - box.ascent, box.descent - half),
      })),
    };
  };
  return {
    ...layout,
    box,
    glyphs: layout.glyphs.map((glyph) => ({
      ...glyph,
      x: moveX(glyph.x),
      baseline: moveY(glyph.baseline),
      ...(glyph.width === undefined
        ? {}
        : { width: glyph.width * across, space: glyph.space * across }),
    })),
    rules: layout.rules.map((rule) => ({
      ...rule,
      x: moveX(rule.x),
      y: moveY(rule.y),
      width: fittedSpan(moveX(rule.x), rule.width * across, box.width),
    })),
    ...(layout.paths ? { paths: layout.paths.map(stroke) } : {}),
    ...(layout.curves ? { curves: layout.curves.map(stroke) } : {}),
    ...(layout.rectangles
      ? {
          rectangles: layout.rectangles.map((rectangle) => {
            const x = moveX(rectangle.x),
              y = moveY(rectangle.y);
            return {
              ...rectangle,
              x,
              y,
              width: fittedSpan(x, rectangle.width * across, box.width),
              height: fittedSpan(y, moveY(rectangle.y + rectangle.height) - y, box.descent),
            };
          }),
        }
      : {}),
  };
}
