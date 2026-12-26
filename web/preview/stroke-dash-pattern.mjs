import { lineDash, lineStrokeParts } from './line-strokes.mjs';

// Common display IDs, in the order of line_style_values.zig.
const lines = Object.freeze([
  'NONE',
  'SOLID',
  'DOT',
  'DASH',
  'DASH_DOT',
  'DASH_DOT_DOT',
  'LONG_DASH',
  'CIRCLE',
  'DOUBLE_SLIM',
  'SLIM_THICK',
  'THICK_SLIM',
  'SLIM_THICK_SLIM',
]);

/** The name of a style in the files. */
export const strokeStyleName = (style) => lines[style] ?? null;
/** The dash of an outline that is one stroke, `width` pixels wide; null for any other. */
export const strokeDashPattern = (style, width = 1) => lineDash(lines[style], width);
/** The strokes of a straight outline. A negative offset is outside a closed one. */
export const drawingStrokeParts = (style, width = 1) => lineStrokeParts(lines[style], width);
