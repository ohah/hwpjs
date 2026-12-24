import { hwpUnitPixels } from './hwp-units.mjs';

const LIMIT = 4 / 3;
const close = (ratio) => ratio >= 1 / LIMIT && ratio <= LIMIT;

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
 * script does not change it, and is left alone.
 */
export function fitEquationFrame(layout, frame) {
  const { width, ascent, descent } = layout.box;
  if (!frame || !(width > 0) || !(ascent > 0) || !(ascent + descent > 0)) return layout;
  const across = frame.width / width,
    down = frame.height / (ascent + descent);
  if (!close(across) || !close(down)) return layout;
  const box = {
    ...layout.box,
    width: frame.width,
    ascent: frame.ascent,
    descent: frame.height - frame.ascent,
  };
  const moveY = (y) => (y + ascent) * down - frame.ascent;
  const within = (value, low, high) => Math.max(low, Math.min(high, value));
  const stroke = (item) => {
    const half = item.thickness / 2;
    return {
      ...item,
      points: item.points.map((point) => ({
        ...point,
        x: within(point.x * across, half, box.width - half),
        y: within(moveY(point.y), half - box.ascent, box.descent - half),
      })),
    };
  };
  return {
    ...layout,
    box,
    glyphs: layout.glyphs.map((glyph) => ({
      ...glyph,
      x: glyph.x * across,
      baseline: moveY(glyph.baseline),
      ...(glyph.width === undefined
        ? {}
        : { width: glyph.width * across, space: glyph.space * across }),
    })),
    rules: layout.rules.map((rule) => ({
      ...rule,
      x: rule.x * across,
      y: moveY(rule.y),
      width: Math.min(rule.width * across, box.width - rule.x * across),
    })),
    ...(layout.paths ? { paths: layout.paths.map(stroke) } : {}),
    ...(layout.curves ? { curves: layout.curves.map(stroke) } : {}),
    ...(layout.rectangles
      ? {
          rectangles: layout.rectangles.map((rectangle) => {
            const x = rectangle.x * across,
              y = moveY(rectangle.y);
            return {
              ...rectangle,
              x,
              y,
              width: Math.min(rectangle.width * across, box.width - x),
              height: Math.min(moveY(rectangle.y + rectangle.height), box.descent) - y,
            };
          }),
        }
      : {}),
  };
}
