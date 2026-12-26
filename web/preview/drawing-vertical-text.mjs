import { layoutDrawingText } from './drawing-text-layout.mjs';
import { textMeasurement } from './text-measurement.mjs';

/** Text that runs down, with its lines from right to left. */
export const isVerticalText = (text) => text?.text_direction === 1 || text?.text_direction === 2;

// Hangul, Hanja, kana and their marks stand upright in a vertical line.
const upright =
  /^[\u1100-\u11ff\u2e80-\u9fff\ua960-\ua97f\uac00-\ud7ff\uf900-\ufaff\ufe30-\ufe4f\uff00-\uffef]|^[\u{20000}-\u{3ffff}]/u;
const lying =
  /^[\u3008-\u3011\u3014-\u301c\u3030\u30fc\uff08\uff09\uff0d\uff3b\uff3d\uff5b-\uff60]/;
const stop = /^[.,\u3001\u3002\uff0c\uff0e]$/;

/** Sizes for a line that runs down. With `all` every letter stands and takes the room of its height. */
export const verticalTextMeasure = (measure, all) =>
  all
    ? (text, paragraph, unit, kind) => {
        const size = measure(text, paragraph, unit, kind);
        if (kind !== 'text' || !text.trim() || upright.test(text) || text === '\ufffc') return size;
        const { width, height } = textMeasurement(size);
        return {
          ...(typeof size === 'object' ? size : { height }),
          width: Math.max(width, height),
        };
      }
    : measure;

/** The lines are laid out as horizontal ones and turned by a quarter. */
export function layoutVerticalDrawingText(
  drawing,
  paragraphs,
  declaration,
  rectangle,
  measure,
  options,
) {
  const { source } = drawing,
    all = source.text.text_direction === 2,
    [left, right, top, bottom] = source.text.margins ?? [];
  const result = layoutDrawingText(
    {
      ...drawing,
      source: {
        ...source,
        text: { ...source.text, text_direction: 0, margins: [top, bottom, right, left] },
      },
    },
    paragraphs,
    declaration,
    { x: 0, y: 0, width: rectangle.height, height: rectangle.width },
    verticalTextMeasure(measure, all),
    options,
  );
  if (result.state !== 'placed') return result;
  const transform = [0, 1, -1, 0, rectangle.x + rectangle.width, rectangle.y];
  return {
    ...result,
    rows: result.rows.map((row) => ({
      ...row,
      transform: [...transform],
      vertical: all ? 'all' : 'upright',
    })),
    transform,
  };
}

/** Turns one letter back within its turned line. `paint` draws it as in a horizontal line. */
export function paintVerticalGlyph(ctx, vertical, text, { x, y, width, height }, paint) {
  const mark = stop.test(text);
  if (!vertical || !(mark || (!lying.test(text) && (vertical === 'all' || upright.test(text)))))
    return paint();
  ctx.save();
  try {
    ctx.translate(x + width / 2, y + height / 2);
    ctx.rotate(-Math.PI / 2);
    // A full stop follows at the upper right of its place.
    if (mark) ctx.translate(height * 0.5, -height * 0.6);
    ctx.translate(-x - width / 2, -y - height / 2);
    return paint();
  } finally {
    ctx.restore();
  }
}
