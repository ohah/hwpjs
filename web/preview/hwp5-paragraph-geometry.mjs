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

// Bits 16 to 18 keep a lone line with its neighbours, a paragraph with the next one, and its lines
// together, as the settings of HWPX with these names do.
const together = (attributes) =>
  Number.isInteger(attributes)
    ? {
        widow_orphan: ((attributes >>> 16) & 1) === 1,
        keep_with_next: ((attributes >>> 17) & 1) === 1,
        keep_lines: ((attributes >>> 18) & 1) === 1,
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
        breakSettings: {
          ...together(shape.attributes),
          page_break_before: shape.page_break_before === true,
        },
      }
    : shape;
}
