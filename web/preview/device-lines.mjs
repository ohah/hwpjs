import { lineStrokeParts } from './line-strokes.mjs';

const identity = { parts: (line, width) => lineStrokeParts(line, width), across: null, down: null };

/**
 * Lines on the pixels of a screen. A line is at least one pixel thick, and the strokes of a compound
 * one are a pixel apart, as Hangul shows them. Without a plain scale every line keeps its measures.
 */
export function deviceLines(ctx) {
  const at = ctx.getTransform?.();
  if (!at || at.b || at.c || !(at.a > 0) || at.a !== at.d) return identity;
  const dot = 1 / at.a;
  // The edge of a stroke falls between two pixels.
  const settle = (shift) => (center, thick) =>
    // Cells that share an edge compute it apart, so a tie must not go both ways.
    (Math.floor((center - thick / 2) * at.a + shift + 0.5001) - shift) * dot + thick / 2;
  return {
    parts(line, width) {
      const parts = lineStrokeParts(line, width);
      if (!parts || width * at.a >= 4 * parts.length) return parts;
      const least = Math.max(width, (2 * parts.length - 1) * dot);
      return lineStrokeParts(line, least).map((part) => ({
        ...part,
        width: Math.max(1, Math.round(part.width * at.a)) * dot,
      }));
    },
    across: settle(at.e),
    down: settle(at.f),
  };
}

/** The width of one pixel of the canvas, or 0 when its scale is not known. */
export function pixelWidth(ctx) {
  const at = ctx.getTransform?.();
  const scale = at ? Math.hypot(at.a, at.b) : 0;
  return scale > 0 ? 1 / scale : 0;
}
