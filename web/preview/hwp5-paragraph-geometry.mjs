// Bits 5 and 6 keep a Latin word whole while they are zero, bit 7 a Hangul one, and seven more say how
// much of a space may go before a line breaks. The first two of the second set keep it on one line.
const lineBreak = ({ attributes, secondAttributes }) =>
  Number.isInteger(attributes)
    ? {
        lineBreak: {
          latinWord: ((attributes >>> 5) & 3) !== 2,
          hangulWord: ((attributes >>> 7) & 1) === 0,
          condense: Math.min(75, (attributes >>> 9) & 0x7f),
          ...((secondAttributes & 3) === 1 ? { singleLine: true } : {}),
        },
      }
    : {};

// A display-only copy shared by existing and pending native HWP5 paragraphs.
export function hwp5ParagraphGeometry(shape) {
  return shape
    ? {
        ...shape,
        ...lineBreak(shape),
        ...((shape.attributes >>> 22) & 1 ? { fontLineHeight: true } : {}),
        spacingFormat: 'hwp5',
        breakSettings: { page_break_before: shape.page_break_before === true },
      }
    : shape;
}
