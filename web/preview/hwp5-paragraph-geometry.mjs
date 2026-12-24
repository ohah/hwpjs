// Bits 5 and 6 keep a Latin word whole while they are zero, bit 7 a Hangul one, and seven more say how
// much of a space may go before a line breaks.
const lineBreak = ({ attributes }) =>
  Number.isInteger(attributes)
    ? {
        lineBreak: {
          latinWord: ((attributes >>> 5) & 3) !== 2,
          hangulWord: ((attributes >>> 7) & 1) === 0,
          condense: Math.min(75, (attributes >>> 9) & 0x7f),
        },
      }
    : {};

// A display-only copy shared by existing and pending native HWP5 paragraphs.
export function hwp5ParagraphGeometry(shape) {
  return shape
    ? {
        ...shape,
        ...lineBreak(shape),
        spacingFormat: 'hwp5',
        breakSettings: { page_break_before: shape.page_break_before === true },
      }
    : shape;
}
